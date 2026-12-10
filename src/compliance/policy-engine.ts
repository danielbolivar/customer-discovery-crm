import {
  DISCOVERY_CHANNELS,
  DOMAIN_STATUSES,
  LEAD_STAGES,
  MAILBOX_STATUSES,
  TRANSPORT_PROVIDERS,
} from '../types/domain.ts';
import type {
  LeadStage,
  PolicyEvaluationInput,
  PolicyEvaluationResult,
  PolicyViolation,
  PolicyViolationCode,
  SenderDomain,
  SenderMailbox,
} from '../types/domain.ts';
import { extractDomainFromEmail } from '../db/repositories.ts';

export const FREE_WEBMAIL_DOMAINS: ReadonlySet<string> = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'ymail.com',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'proton.me',
  'protonmail.com',
  'aol.com',
]);

const ENGAGED_LEAD_STAGES: ReadonlySet<LeadStage> = new Set([
  LEAD_STAGES.REPLIED,
  LEAD_STAGES.INTERVIEW_SCHEDULED,
  LEAD_STAGES.INTERVIEWED,
  LEAD_STAGES.LEVEL_3_SAMPLE,
  LEAD_STAGES.LEVEL_4_5_COMMITTED,
]);

const TOUCH_5_ELIGIBLE_STAGES: ReadonlySet<LeadStage> = new Set([
  LEAD_STAGES.INTERVIEWED,
  LEAD_STAGES.LEVEL_3_SAMPLE,
  LEAD_STAGES.LEVEL_4_5_COMMITTED,
]);

const BLOCKED_LEAD_STAGES: ReadonlySet<LeadStage> = new Set([
  LEAD_STAGES.OPTED_OUT,
  LEAD_STAGES.BOUNCED,
  LEAD_STAGES.DISQUALIFIED,
]);

const STRICT_EMAIL_REGEX =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

const MUSTACHE_TOKEN_REGEX = /\{\{[^}]+\}\}/;
const BRACKET_TOKEN_REGEX = /\[([^\[\]\r\n]{1,100})\]/g;
const NUMERIC_BRACKET_REGEX =
  /^\s*\d+(?:[.,]\d+)?(?:\s*[-–—/]\s*\d+(?:[.,]\d+)?)?\s*(?:[+%]|min|hrs?|h|d|days|dias|días)?\s*$/i;

const AI_SLOP_PATTERNS: readonly RegExp[] = [
  /\bhope this (?:email )?finds you well\b/i,
  /\bespero que este correo te encuentre bien\b/i,
  /\bi noticed your company is innovating\b/i,
  /\b10x your roi\b/i,
  /\brevolutionize your\b/i,
  /\bsupercharge your\b/i,
  /\bsynergize\b/i,
  /\bleverage synergies\b/i,
  /\bgame[- ]changing solution\b/i,
  /\bunlock exponential growth\b/i,
  /\bbumping this to the top of your inbox\b/i,
  /\bi['’]?d love to pick your brain\b/i,
  /\bdelighted to reach out\b/i,
];

const EXTERNAL_LINK_REGEX =
  /(?:https?:\/\/|calendly\.com|cal\.com|hubspot\.com\/meetings|meetings\.hubspot\.com|acuityscheduling\.com)/i;

const OPTOUT_INSTRUCTION_REGEX =
  /(?:\b(?:opt[- ]?out|unsubscribe|no thanks|no gracias|no volver a escribir|(?:dar(?:me|se|te)?|solicitar)\s+de\s+baja|de\s+baja|baja\s+inmediata|te retiro|no me escribas|no m[aá]s correos|qu[ií]tame|stop emailing|remove you)\b|\b(?:responde|reply|escribe|write)\s+["'“”]?no["'“”]?)/i;

export function hasHeaderInjection(value: string | null | undefined): boolean {
  if (typeof value !== 'string') return false;
  return /[\r\n\0]/.test(value);
}

export function hasDisplayNameInjection(value: string | null | undefined): boolean {
  if (typeof value !== 'string') return false;
  return /[<>,;@\r\n\0]/.test(value);
}

export function validateEmailAddress(email: string | null | undefined): boolean {
  if (typeof email !== 'string') return false;
  if (hasHeaderInjection(email)) return false;
  const trimmed = email.trim();
  if (trimmed.length === 0 || trimmed.length > 254) return false;
  if (/\s/.test(trimmed)) return false;
  if (!STRICT_EMAIL_REGEX.test(trimmed)) return false;
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0 || atIndex > 64) return false;
  const domainPart = trimmed.slice(atIndex + 1);
  if (domainPart.length > 253 || domainPart.includes('..')) return false;
  return true;
}

export function computeWarmupDailyCap(
  mailbox: Pick<SenderMailbox, 'dailyLimit' | 'warmupEnabled'>,
  domain: Pick<SenderDomain, 'warmupStartedAt' | 'warmupStageDay'>,
  now: Date = new Date(),
): number {
  const configuredDaily = Math.max(0, Math.floor(mailbox.dailyLimit));
  if (!mailbox.warmupEnabled) {
    return configuredDaily;
  }

  let day = Math.max(1, Math.floor(domain.warmupStageDay || 1));
  if (domain.warmupStartedAt) {
    const startedMs = Date.parse(domain.warmupStartedAt);
    if (Number.isFinite(startedMs)) {
      const elapsedDays = Math.floor((now.getTime() - startedMs) / 86_400_000) + 1;
      day = Math.max(day, elapsedDays);
    }
  }

  let warmupCap: number;
  if (day <= 7) {
    warmupCap = 5;
  } else if (day <= 14) {
    warmupCap = 10;
  } else if (day <= 21) {
    warmupCap = 20;
  } else {
    warmupCap = configuredDaily;
  }

  return Math.min(configuredDaily, warmupCap);
}

function findUnrenderedPlaceholders(text: string): string[] {
  const matches: string[] = [];
  const mustache = text.match(MUSTACHE_TOKEN_REGEX);
  if (mustache) {
    matches.push(mustache[0]);
  }

  BRACKET_TOKEN_REGEX.lastIndex = 0;
  let match = BRACKET_TOKEN_REGEX.exec(text);
  while (match !== null) {
    const inner = match[1] ?? '';
    if (!NUMERIC_BRACKET_REGEX.test(inner) && /[A-Za-zÀ-ÖØ-öø-ÿ]/.test(inner)) {
      matches.push(match[0]);
    }
    match = BRACKET_TOKEN_REGEX.exec(text);
  }

  return matches;
}

function addViolation(
  violations: PolicyViolation[],
  code: PolicyViolationCode,
  message: string,
  field?: string,
): void {
  if (!violations.some((v) => v.code === code)) {
    violations.push(field ? { code, message, field } : { code, message });
  }
}

export function evaluateOutboundPolicy(input: PolicyEvaluationInput): PolicyEvaluationResult {
  const violations: PolicyViolation[] = [];
  const warnings: string[] = [];
  const now = input.now ?? new Date();
  const effectiveDailyLimit = computeWarmupDailyCap(input.mailbox, input.domain, now);
  const isColdEmail =
    input.template.channel === DISCOVERY_CHANNELS.COLD_EMAIL ||
    input.lead.channel === DISCOVERY_CHANNELS.COLD_EMAIL;

  // 1. Suppression & Recipient Email Check + Header Injection Defense
  const headerInjectionDetected =
    hasHeaderInjection(input.lead.contactEmail) ||
    hasDisplayNameInjection(input.lead.contactName) ||
    hasDisplayNameInjection(input.lead.contactFirstName) ||
    hasHeaderInjection(input.lead.companyName) ||
    hasHeaderInjection(input.renderedSubject) ||
    hasHeaderInjection(input.mailbox.emailAddress) ||
    hasDisplayNameInjection(input.mailbox.displayName) ||
    hasHeaderInjection(input.domain.domain) ||
    input.renderedBody.includes('\0');

  if (headerInjectionDetected) {
    addViolation(
      violations,
      'INVALID_EMAIL_OR_HEADER_INJECTION',
      'CRLF or null-byte header injection detected in recipient, sender, or subject fields.',
      'contactEmail',
    );
  }

  let recipientEmailValid = true;
  if (isColdEmail) {
    const email = input.lead.contactEmail;
    if (!email || email.trim() === '') {
      recipientEmailValid = false;
      addViolation(
        violations,
        'MISSING_CONTACT_EMAIL',
        'Cold email dispatch requires a valid contact_email on the lead.',
        'contactEmail',
      );
    } else if (!hasHeaderInjection(email) && !validateEmailAddress(email)) {
      recipientEmailValid = false;
      addViolation(
        violations,
        'MISSING_CONTACT_EMAIL',
        `Recipient contact_email "${email}" failed strict single-address RFC validation.`,
        'contactEmail',
      );
    }
  }

  if (input.isSuppressed) {
    addViolation(
      violations,
      'SUPPRESSED_RECIPIENT',
      'Recipient email or domain is present in the global suppression_list.',
      'contactEmail',
    );
  }

  // 2. Stage, Opt-Out & Auto-Stop Check
  let leadStageEligible = true;
  if (BLOCKED_LEAD_STAGES.has(input.lead.stage)) {
    leadStageEligible = false;
    addViolation(
      violations,
      'LEAD_OPTED_OUT_OR_BOUNCED',
      `Lead stage "${input.lead.stage}" is permanently blocked from outbound contact.`,
      'stage',
    );
  }

  if (
    input.touchNumber >= 2 &&
    input.touchNumber <= 4 &&
    ENGAGED_LEAD_STAGES.has(input.lead.stage)
  ) {
    leadStageEligible = false;
    addViolation(
      violations,
      'LEAD_ALREADY_ENGAGED',
      `Cold follow-up touch ${input.touchNumber} is auto-stopped because lead stage is "${input.lead.stage}".`,
      'stage',
    );
  }

  if (input.touchNumber === 5 && !TOUCH_5_ELIGIBLE_STAGES.has(input.lead.stage)) {
    leadStageEligible = false;
    addViolation(
      violations,
      'TOUCH_5_REQUIRES_INTERVIEW',
      `Touch 5 referral ask is only allowed after an interview (current stage: "${input.lead.stage}").`,
      'stage',
    );
  }

  // 3. Custom Domain & Anti-Webmail Check
  const normalizedDomain = input.domain.domain.trim().toLowerCase();
  const mailboxDomain = extractDomainFromEmail(input.mailbox.emailAddress);
  let customDomainAllowed = true;

  if (
    input.domain.isFreeWebmail ||
    FREE_WEBMAIL_DOMAINS.has(normalizedDomain) ||
    FREE_WEBMAIL_DOMAINS.has(mailboxDomain)
  ) {
    customDomainAllowed = false;
    addViolation(
      violations,
      'FREE_WEBMAIL_DOMAIN_BLOCKED',
      `Consumer webmail domain "${normalizedDomain || mailboxDomain}" is forbidden for outbound dispatch.`,
      'domain',
    );
  }

  if (input.domain.isPrimaryCorporateDomain && input.allowPrimaryDomainOverride !== true) {
    customDomainAllowed = false;
    addViolation(
      violations,
      'PRIMARY_DOMAIN_ISOLATION',
      `Primary corporate domain "${normalizedDomain}" is isolated; use a dedicated secondary outreach domain.`,
      'domain',
    );
  }

  if (mailboxDomain !== normalizedDomain || input.mailbox.domainId !== input.domain.id) {
    customDomainAllowed = false;
    addViolation(
      violations,
      'MAILBOX_DOMAIN_MISMATCH',
      `Mailbox "${input.mailbox.emailAddress}" does not match sender domain "${normalizedDomain}".`,
      'mailbox',
    );
  }

  if (
    input.mailbox.status !== MAILBOX_STATUSES.ACTIVE ||
    input.domain.status === DOMAIN_STATUSES.PAUSED ||
    input.domain.status === DOMAIN_STATUSES.SUSPENDED
  ) {
    customDomainAllowed = false;
    addViolation(
      violations,
      'MAILBOX_PAUSED_OR_RATE_LIMITED',
      `Mailbox (${input.mailbox.status}) or domain (${input.domain.status}) is not eligible to send.`,
      'mailbox',
    );
  }

  // 4. DNS Authentication Check
  const dnsAuthComplete =
    input.domain.spfVerified && input.domain.dkimVerified && input.domain.dmarcVerified;
  if (!dnsAuthComplete) {
    addViolation(
      violations,
      'DNS_AUTH_INCOMPLETE',
      'Sender domain must have verified SPF, DKIM, and DMARC before dispatch.',
      'domain',
    );
  }

  // 5. Warm-Up & Rate-Limit Check
  let withinRateLimits = true;
  if (input.hourlySentCount >= input.mailbox.hourlyLimit) {
    withinRateLimits = false;
    addViolation(
      violations,
      'HOURLY_RATE_LIMIT_EXCEEDED',
      `Mailbox hourly limit reached (${input.hourlySentCount}/${input.mailbox.hourlyLimit}).`,
      'mailbox',
    );
  }
  if (input.dailyMailboxSentCount >= effectiveDailyLimit) {
    withinRateLimits = false;
    addViolation(
      violations,
      'DAILY_MAILBOX_LIMIT_EXCEEDED',
      `Mailbox daily warm-up/cap limit reached (${input.dailyMailboxSentCount}/${effectiveDailyLimit}).`,
      'mailbox',
    );
  }
  if (input.dailyDomainSentCount >= input.domain.dailyDomainLimit) {
    withinRateLimits = false;
    addViolation(
      violations,
      'DAILY_DOMAIN_LIMIT_EXCEEDED',
      `Domain daily limit reached (${input.dailyDomainSentCount}/${input.domain.dailyDomainLimit}).`,
      'domain',
    );
  }

  // 6. Anti-"AI Slop" & Unrendered Placeholder Check
  const publicTriggerPresent =
    !input.template.requiresTrigger || input.lead.publicTrigger.trim().length >= 8;
  if (!publicTriggerPresent) {
    addViolation(
      violations,
      'MISSING_PUBLIC_TRIGGER',
      'Lead must have a verifiable public_trigger (>= 8 chars) before rendering or sending.',
      'publicTrigger',
    );
  }

  const unrenderedTokens = findUnrenderedPlaceholders(
    `${input.renderedSubject}\n${input.renderedBody}`,
  );
  const noUnrenderedPlaceholders = unrenderedTokens.length === 0;
  if (!noUnrenderedPlaceholders) {
    addViolation(
      violations,
      'UNRENDERED_PLACEHOLDER',
      `Unrendered template placeholders found: ${unrenderedTokens.join(', ')}`,
      'renderedBody',
    );
  }

  const combinedText = `${input.renderedSubject}\n${input.renderedBody}`;
  const slopMatch = AI_SLOP_PATTERNS.find((pattern) => pattern.test(combinedText));
  const noAiSlop = !slopMatch;
  if (!noAiSlop) {
    addViolation(
      violations,
      'AI_SLOP_DETECTED',
      `Banned generic AI/spam phrase detected: ${slopMatch?.source ?? 'matched'}`,
      'renderedBody',
    );
  }

  // 7. Touch-1 Hygiene & Legal Footer Check
  const touch1LinksCompliant = !(
    input.touchNumber === 1 &&
    !input.template.allowExternalLinks &&
    EXTERNAL_LINK_REGEX.test(combinedText)
  );
  if (!touch1LinksCompliant) {
    addViolation(
      violations,
      'TOUCH_1_EXTERNAL_LINK_FORBIDDEN',
      'Touch 1 forbids external URLs or calendar scheduling links unless explicitly allowed.',
      'renderedBody',
    );
  }

  const physicalAddress = input.domain.physicalAddress.trim();
  const hasSenderIdentity =
    input.mailbox.displayName.trim().length > 0 ||
    input.mailbox.senderIdentityLine.trim().length > 0;
  const hasAddressInBody =
    physicalAddress.length > 0 &&
    input.renderedBody.toLowerCase().includes(physicalAddress.toLowerCase());
  const hasOptOutInBody = OPTOUT_INSTRUCTION_REGEX.test(input.renderedBody);
  const identityAndOptOutPresent = hasSenderIdentity && hasAddressInBody && hasOptOutInBody;

  if (!identityAndOptOutPresent) {
    addViolation(
      violations,
      'MISSING_IDENTITY_OR_OPTOUT',
      'Email body must include sender identity, domain physical_address, and an ES/EN opt-out instruction.',
      'renderedBody',
    );
  }

  // 8. Cadence, Sequence Order & Active Touch Check
  let sequenceAndCadenceValid = true;
  if (input.touchNumber >= 2 && input.touchNumber <= 4) {
    const prior = input.priorTouch;
    const expectedPriorNumber = input.touchNumber - 1;
    const modeMatches =
      prior &&
      prior.touchNumber === expectedPriorNumber &&
      (input.transportMode === TRANSPORT_PROVIDERS.DRY_RUN
        ? prior.status === 'DRY_RUN_SENT' || prior.status === 'SENT'
        : prior.status === 'SENT');

    if (!modeMatches || !prior?.sentAt) {
      sequenceAndCadenceValid = false;
      addViolation(
        violations,
        'SEQUENCE_ORDER_OR_CADENCE_VIOLATION',
        `Touch ${input.touchNumber} requires prior touch ${expectedPriorNumber} to be sent in ${input.transportMode} mode.`,
        'touchNumber',
      );
    } else {
      const priorSentMs = Date.parse(prior.sentAt);
      const anchorSentAt = input.firstTouch?.sentAt ?? prior.sentAt;
      const anchorSentMs = Date.parse(anchorSentAt);
      const elapsedDays = (now.getTime() - anchorSentMs) / 86_400_000;
      if (
        !Number.isFinite(priorSentMs) ||
        now.getTime() < priorSentMs ||
        !Number.isFinite(elapsedDays) ||
        elapsedDays < input.template.dayOffset
      ) {
        sequenceAndCadenceValid = false;
        addViolation(
          violations,
          'SEQUENCE_ORDER_OR_CADENCE_VIOLATION',
          `Touch ${input.touchNumber} requires >= ${input.template.dayOffset} elapsed days from anchor (actual: ${Number.isFinite(elapsedDays) ? elapsedDays.toFixed(2) : 'invalid'}d).`,
          'dayOffset',
        );
      }
    }
  }

  const noActiveTouchDuplicate = input.hasActiveTouchForNumber !== true;
  if (!noActiveTouchDuplicate) {
    addViolation(
      violations,
      'ACTIVE_TOUCH_ALREADY_EXISTS',
      `An active touch (SCHEDULED/SENT/DRY_RUN_SENT) already exists for touch ${input.touchNumber}.`,
      'touchNumber',
    );
  }

  const wordCount = input.renderedBody.trim().split(/\s+/).filter(Boolean).length;
  if (input.template.maxWords > 0 && wordCount > input.template.maxWords) {
    warnings.push(
      `Rendered body (${wordCount} words) exceeds template maxWords (${input.template.maxWords}).`,
    );
  }

  return {
    allowed: violations.length === 0,
    violations,
    warnings,
    effectiveDailyLimit,
    checks: {
      recipientEmailValid,
      noHeaderInjection: !headerInjectionDetected,
      notSuppressed: !input.isSuppressed,
      leadStageEligible,
      customDomainAllowed,
      dnsAuthComplete,
      withinRateLimits,
      publicTriggerPresent,
      noUnrenderedPlaceholders,
      noAiSlop,
      touch1LinksCompliant,
      identityAndOptOutPresent,
      sequenceAndCadenceValid,
      noActiveTouchDuplicate,
    },
  };
}
