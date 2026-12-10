import { createHash } from 'node:crypto';
import { LANGUAGES } from '../types/domain.ts';
import type {
  Language,
  Lead,
  OutboundTouch,
  RenderedTouchResult,
  SenderDomain,
  SenderMailbox,
  SequenceTemplate,
} from '../types/domain.ts';

export interface RenderSniperTouchParams {
  template: SequenceTemplate;
  lead: Lead;
  mailbox: SenderMailbox;
  domain: SenderDomain;
  parentTouch?: OutboundTouch | null;
  now?: Date;
  customVars?: Record<string, string | undefined>;
  appendFooterIfMissing?: boolean;
}

const OPTOUT_CHECK_REGEX =
  /(?:\b(?:opt[- ]?out|unsubscribe|no thanks|no gracias|no volver a escribir|(?:dar(?:me|se|te)?|solicitar)\s+de\s+baja|de\s+baja|baja\s+inmediata|te retiro|no me escribas|no m[aá]s correos|qu[ií]tame|stop emailing|remove you)\b|\b(?:responde|reply|escribe|write)\s+["'“”]?no["'“”]?)/i;

export function extractLinkedInHandle(
  senderIdentityLine: string,
  displayName: string,
): string {
  const handleMatch = senderIdentityLine.match(/@([A-Za-z0-9_.-]+)/);
  if (handleMatch) {
    return `@${handleMatch[1]}`;
  }
  const slugMatch = senderIdentityLine.match(/linkedin\.com\/in\/([A-Za-z0-9_.-]+)/i);
  if (slugMatch) {
    return `@${slugMatch[1]}`;
  }
  const base = (displayName || senderIdentityLine || 'founder')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
  return `@${base || 'founder'}`;
}

export function computeDeterministicJitterSeconds(
  seed: string,
  minJitterSeconds: number,
  maxJitterSeconds: number,
): number {
  const min = Math.max(0, Math.floor(minJitterSeconds));
  const max = Math.max(min, Math.floor(maxJitterSeconds));
  if (max === min) return min;

  const digest = createHash('sha256').update(seed).digest();
  const num = digest.readUInt32BE(0);
  const span = max - min + 1;
  return min + (num % span);
}

function buildTemplateVariables(
  params: RenderSniperTouchParams,
): Record<string, string | undefined> {
  const { lead, mailbox, domain, customVars } = params;
  const lang: Language = params.template.language ?? lead.language ?? LANGUAGES.EN;
  const isEs = lang === LANGUAGES.ES;

  const firstName =
    lead.contactFirstName?.trim() ||
    lead.contactName?.trim().split(/\s+/)[0] ||
    (isEs ? 'equipo' : 'there');

  const contactName =
    lead.contactName?.trim() || lead.contactFirstName?.trim() || firstName;

  const senderName =
    mailbox.displayName.trim() || mailbox.senderIdentityLine.trim() || mailbox.emailAddress;

  const senderIdentityLine =
    mailbox.senderIdentityLine.trim() || senderName;

  const senderLinkedInHandle =
    customVars?.sender_linkedin_handle ??
    extractLinkedInHandle(mailbox.senderIdentityLine, mailbox.displayName);

  const fallbackIndustry =
    lead.icpTags.length > 0
      ? lead.icpTags[0]
      : isEs
        ? 'operaciones industriales'
        : 'industrial operations';

  const fallbackWorkflow =
    lead.minedJargon?.trim() ||
    (isEs ? 'conciliación operativa manual' : 'manual operational reconciliation');

  const baseVars: Record<string, string | undefined> = {
    first_name: firstName,
    contact_name: contactName,
    contact_title: lead.contactTitle || lead.buyerRole,
    lead_role: lead.contactTitle || lead.buyerRole,
    company_name: lead.companyName,
    company: lead.companyName,
    company_domain: lead.companyDomain ?? '',
    // Keep public_trigger strictly raw so policy engine catches missing/short triggers
    public_trigger: lead.publicTrigger,
    mined_jargon: lead.minedJargon?.trim() || fallbackWorkflow,
    erp_or_stack: lead.minedJargon?.trim() || 'SAP / NetSuite / Odoo',
    industry: fallbackIndustry,
    workflow: fallbackWorkflow,
    region: lead.region || 'US/EU',
    language: lang,
    channel: lead.channel,
    sender_name: senderName,
    sender_display_name: senderName,
    sender_email: mailbox.emailAddress,
    sender_identity_line: senderIdentityLine,
    sender_linkedin_handle: senderLinkedInHandle,
    physical_address: domain.physicalAddress,
    suggested_day_1: isEs ? 'jueves' : 'Thursday',
    suggested_day_2: isEs ? 'viernes' : 'Friday',
    day_option_1: isEs ? 'jueves' : 'Thursday',
    day_option_2: isEs ? 'viernes' : 'Friday',
    peer_role: lead.contactTitle || (isEs ? 'equipos de operaciones' : 'operations leaders'),
    field_pattern:
      lead.minedJargon?.trim() ||
      (isEs ? 'cuellos de botella entre ERP y auditoría' : 'manual cross-system handoffs'),
    common_myth: isEs
      ? 'que Excel basta hasta que llega una auditoría'
      : 'that spreadsheets scale until the next audit',
    trial_phase: 'Phase II/III',
    trial_id: 'NCT/EUCT',
    indication: lead.minedJargon?.trim() || (isEs ? 'el protocolo clínico' : 'the clinical protocol'),
    site_count: '10+',
    corridor: lead.region || 'US-MX / EU',
    contact_1: isEs ? 'un colega del área' : 'a peer in your network',
    contact_2: isEs ? 'otro líder operativo' : 'another operations leader',
  };

  if (customVars) {
    for (const [key, value] of Object.entries(customVars)) {
      if (value !== undefined) {
        baseVars[key] = value;
      }
    }
  }

  return baseVars;
}

function interpolateTemplate(
  raw: string,
  vars: Record<string, string | undefined>,
): string {
  return raw.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (fullMatch, rawKey: string) => {
    const value = vars[rawKey];
    if (value === undefined) {
      return fullMatch;
    }
    return value;
  });
}

function appendCompliantFooterIfNeeded(
  body: string,
  params: RenderSniperTouchParams,
): string {
  if (params.appendFooterIfMissing === false) {
    return body;
  }

  const lang = params.template.language ?? params.lead.language ?? LANGUAGES.EN;
  const physicalAddress = params.domain.physicalAddress.trim();
  const identity =
    params.mailbox.senderIdentityLine.trim() || params.mailbox.displayName.trim();

  const hasAddress =
    physicalAddress.length > 0 &&
    body.toLowerCase().includes(physicalAddress.toLowerCase());
  const hasOptOut = OPTOUT_CHECK_REGEX.test(body);

  if (hasAddress && hasOptOut) {
    return body;
  }

  const footerLines: string[] = [];
  if (identity && !body.toLowerCase().includes(identity.toLowerCase())) {
    footerLines.push(identity);
  }
  if (!hasAddress && physicalAddress.length > 0) {
    footerLines.push(physicalAddress);
  }
  if (!hasOptOut) {
    footerLines.push(
      lang === LANGUAGES.ES
        ? 'Si no es relevante, responde "no" y te retiro al instante.'
        : 'If this is not relevant, reply "no thanks" to opt out immediately.',
    );
  }

  if (footerLines.length === 0) {
    return body;
  }

  const trimmedBody = body.replace(/\s+$/, '');
  return `${trimmedBody}\n\n--\n${footerLines.join('\n')}`;
}

export function renderSniperTouch(params: RenderSniperTouchParams): RenderedTouchResult {
  const now = params.now ?? new Date();
  const vars = buildTemplateVariables(params);

  let subject = interpolateTemplate(params.template.subjectTemplate, vars).trim();
  let body = interpolateTemplate(params.template.bodyTemplate, vars).trim();

  let threadId: string | null = null;
  let inReplyTo: string | null = null;

  if (
    (params.template.touchNumber === 2 || params.template.touchNumber === 3) &&
    params.parentTouch
  ) {
    threadId =
      params.parentTouch.threadId ?? params.parentTouch.providerMessageId ?? null;
    inReplyTo = params.parentTouch.providerMessageId ?? null;

    if (!subject && params.parentTouch.renderedSubject) {
      const baseSubject = params.parentTouch.renderedSubject.replace(/^Re:\s*/i, '');
      subject = `Re: ${baseSubject}`;
    }
  }

  body = appendCompliantFooterIfNeeded(body, params);

  const seed = `${params.lead.id}:${params.template.campaignId}:${params.template.touchNumber}:${params.template.id}`;
  const jitterSeconds = computeDeterministicJitterSeconds(
    seed,
    params.mailbox.minJitterSeconds,
    params.mailbox.maxJitterSeconds,
  );
  const scheduledFor = new Date(now.getTime() + jitterSeconds * 1000).toISOString();

  return {
    subject,
    body,
    threadId,
    inReplyTo,
    jitterSeconds,
    scheduledFor,
  };
}
