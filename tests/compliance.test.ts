import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  FREE_WEBMAIL_DOMAINS,
  computeWarmupDailyCap,
  evaluateOutboundPolicy,
  hasHeaderInjection,
  validateEmailAddress,
} from '../src/compliance/policy-engine.ts';
import { classifyInboundReply, processInboundEvent } from '../src/compliance/suppression.ts';
import { openDatabase } from '../src/db/client.ts';
import { createRepositories } from '../src/db/repositories.ts';
import {
  BUYER_ROLES,
  CAMPAIGN_MODES,
  COHORT_TYPES,
  DISCOVERY_CHANNELS,
  DOMAIN_STATUSES,
  INBOUND_CLASSIFICATIONS,
  LANGUAGES,
  LEAD_STAGES,
  MAILBOX_STATUSES,
  TOUCH_STATUSES,
  TRANSPORT_PROVIDERS,
} from '../src/types/domain.ts';
import type {
  Lead,
  PolicyEvaluationInput,
  SenderDomain,
  SenderMailbox,
  SequenceTemplate,
} from '../src/types/domain.ts';

function makeFixtures(): {
  lead: Lead;
  domain: SenderDomain;
  mailbox: SenderMailbox;
  template: SequenceTemplate;
  baseInput: PolicyEvaluationInput;
} {
  const now = new Date('2026-12-09T12:00:00.000Z');
  const lead: Lead = {
    id: 'LEAD-1',
    campaignId: 'CAMP-1',
    oceanId: null,
    companyName: 'Acme Logistics',
    companyDomain: 'acme.example',
    companySizeEmployees: 220,
    companyRevenueBand: null,
    region: 'US',
    language: LANGUAGES.EN,
    contactName: 'Jane Doe',
    contactFirstName: 'Jane',
    contactTitle: 'VP Compliance',
    contactEmail: 'jane.doe@acme.example',
    linkedinUrl: 'https://linkedin.com/in/janedoe',
    buyerRole: BUYER_ROLES.ECONOMIC_BUYER,
    cohortType: COHORT_TYPES.PRIMARY_ICP,
    channel: DISCOVERY_CHANNELS.COLD_EMAIL,
    publicTrigger: 'Hiring Trade Compliance Lead for USMCA audits',
    triggerSourceUrl: null,
    triggerVerifiedAt: null,
    minedJargon: 'USMCA origin reconciliation',
    itarEarRestricted: false,
    phiPresent: false,
    stage: LEAD_STAGES.SOURCED,
    referredByLeadId: null,
    icpTags: ['usmca'],
    notes: '',
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  const domain: SenderDomain = {
    id: 'DOM-1',
    domain: 'outreach.founder-lab.example',
    isPrimaryCorporateDomain: false,
    isFreeWebmail: false,
    spfVerified: true,
    dkimVerified: true,
    dmarcVerified: true,
    dailyDomainLimit: 40,
    warmupStartedAt: '2026-11-01T00:00:00.000Z',
    warmupStageDay: 30,
    physicalAddress: 'Av. Reforma 100, CDMX',
    status: DOMAIN_STATUSES.ACTIVE,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  const mailbox: SenderMailbox = {
    id: 'MBX-1',
    domainId: 'DOM-1',
    emailAddress: 'alex@outreach.founder-lab.example',
    displayName: 'Alex Founder',
    senderIdentityLine: 'Alex Founder | LinkedIn: @alexfounder',
    providerType: TRANSPORT_PROVIDERS.DRY_RUN,
    dailyLimit: 25,
    hourlyLimit: 6,
    minJitterSeconds: 90,
    maxJitterSeconds: 240,
    warmupEnabled: true,
    status: MAILBOX_STATUSES.ACTIVE,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  const template: SequenceTemplate = {
    id: 'TPL-1',
    campaignId: 'CAMP-1',
    oceanId: null,
    touchNumber: 1,
    dayOffset: 0,
    channel: DISCOVERY_CHANNELS.COLD_EMAIL,
    language: LANGUAGES.EN,
    cohortTarget: COHORT_TYPES.PRIMARY_ICP,
    subjectTemplate: 'Question on {{public_trigger}}',
    bodyTemplate: 'Hi {{first_name}}, saw {{public_trigger}}.',
    requiresTrigger: true,
    allowExternalLinks: false,
    maxWords: 180,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  const baseInput: PolicyEvaluationInput = {
    lead,
    domain,
    mailbox,
    template,
    renderedSubject: 'Question on USMCA origin reconciliation at Acme Logistics',
    renderedBody:
      'Hi Jane, saw your team is hiring a Trade Compliance Lead. Could we compare notes for [15–20] min?\n\n--\nAlex Founder | LinkedIn: @alexfounder\nAv. Reforma 100, CDMX\nReply "no thanks" to opt out.',
    touchNumber: 1,
    transportMode: TRANSPORT_PROVIDERS.DRY_RUN,
    isSuppressed: false,
    hourlySentCount: 0,
    dailyMailboxSentCount: 0,
    dailyDomainSentCount: 0,
    priorTouch: null,
    hasActiveTouchForNumber: false,
    now,
  };

  return { lead, domain, mailbox, template, baseInput };
}

describe('M2 Compliance: Policy Engine & Suppression Classifier', () => {
  it('validates single email addresses and detects header injection', () => {
    assert.equal(validateEmailAddress('jane.doe@acme.example'), true);
    assert.equal(validateEmailAddress('Jane <jane@acme.example>'), false);
    assert.equal(validateEmailAddress('a@b.com, c@d.com'), false);
    assert.equal(validateEmailAddress('not-an-email'), false);
    assert.equal(validateEmailAddress('jane@acme.example\r\nBcc: evil@attacker.com'), false);

    assert.equal(hasHeaderInjection('normal subject'), false);
    assert.equal(hasHeaderInjection('bad\r\nBcc: x@y.com'), true);
    assert.equal(hasHeaderInjection('bad\0null'), true);
    assert.ok(FREE_WEBMAIL_DOMAINS.has('gmail.com'));
  });

  it('computes warmup daily caps across Day 1-7, 8-14, 15-21, and 22+', () => {
    const { mailbox, domain } = makeFixtures();
    const now = new Date('2026-12-09T12:00:00.000Z');

    assert.equal(
      computeWarmupDailyCap(mailbox, { ...domain, warmupStartedAt: null, warmupStageDay: 3 }, now),
      5,
    );
    assert.equal(
      computeWarmupDailyCap(mailbox, { ...domain, warmupStartedAt: null, warmupStageDay: 10 }, now),
      10,
    );
    assert.equal(
      computeWarmupDailyCap(mailbox, { ...domain, warmupStartedAt: null, warmupStageDay: 18 }, now),
      20,
    );
    assert.equal(
      computeWarmupDailyCap(mailbox, { ...domain, warmupStartedAt: null, warmupStageDay: 25 }, now),
      25,
    );
    assert.equal(
      computeWarmupDailyCap(
        { ...mailbox, warmupEnabled: false, dailyLimit: 30 },
        { ...domain, warmupStageDay: 1 },
        now,
      ),
      30,
    );
  });

  it('passes valid sniper touch including numeric ranges like [15–20] and [5-10]', () => {
    const { baseInput } = makeFixtures();
    const result = evaluateOutboundPolicy({
      ...baseInput,
      renderedBody: `${baseInput.renderedBody} Also takes [5-10] min.`,
    });
    assert.equal(result.allowed, true);
    assert.deepEqual(result.violations, []);
    assert.equal(result.effectiveDailyLimit, 25);
  });

  it('enforces every PolicyViolationCode fail-closed', () => {
    const { baseInput, lead, domain, mailbox, template } = makeFixtures();

    const cases: Array<{ code: string; input: PolicyEvaluationInput }> = [
      {
        code: 'MISSING_CONTACT_EMAIL',
        input: { ...baseInput, lead: { ...lead, contactEmail: null } },
      },
      {
        code: 'INVALID_EMAIL_OR_HEADER_INJECTION',
        input: { ...baseInput, renderedSubject: 'Hi\r\nBcc: spy@evil.example' },
      },
      {
        code: 'SUPPRESSED_RECIPIENT',
        input: { ...baseInput, isSuppressed: true },
      },
      {
        code: 'LEAD_OPTED_OUT_OR_BOUNCED',
        input: { ...baseInput, lead: { ...lead, stage: LEAD_STAGES.OPTED_OUT } },
      },
      {
        code: 'LEAD_ALREADY_ENGAGED',
        input: {
          ...baseInput,
          touchNumber: 2,
          template: { ...template, touchNumber: 2, dayOffset: 3 },
          lead: { ...lead, stage: LEAD_STAGES.REPLIED },
          priorTouch: {
            touchNumber: 1,
            status: TOUCH_STATUSES.DRY_RUN_SENT,
            sentAt: '2026-12-01T12:00:00.000Z',
          },
        },
      },
      {
        code: 'TOUCH_5_REQUIRES_INTERVIEW',
        input: {
          ...baseInput,
          touchNumber: 5,
          template: { ...template, touchNumber: 5, dayOffset: 0 },
          lead: { ...lead, stage: LEAD_STAGES.TOUCH_1_SENT },
        },
      },
      {
        code: 'FREE_WEBMAIL_DOMAIN_BLOCKED',
        input: {
          ...baseInput,
          domain: { ...domain, domain: 'gmail.com', isFreeWebmail: true },
          mailbox: { ...mailbox, emailAddress: 'alex@gmail.com' },
        },
      },
      {
        code: 'PRIMARY_DOMAIN_ISOLATION',
        input: {
          ...baseInput,
          domain: { ...domain, isPrimaryCorporateDomain: true },
        },
      },
      {
        code: 'MAILBOX_DOMAIN_MISMATCH',
        input: {
          ...baseInput,
          mailbox: { ...mailbox, emailAddress: 'alex@other-domain.example' },
        },
      },
      {
        code: 'MAILBOX_PAUSED_OR_RATE_LIMITED',
        input: {
          ...baseInput,
          mailbox: { ...mailbox, status: MAILBOX_STATUSES.RATE_LIMITED },
        },
      },
      {
        code: 'DNS_AUTH_INCOMPLETE',
        input: {
          ...baseInput,
          domain: { ...domain, dmarcVerified: false },
        },
      },
      {
        code: 'HOURLY_RATE_LIMIT_EXCEEDED',
        input: { ...baseInput, hourlySentCount: 6 },
      },
      {
        code: 'DAILY_MAILBOX_LIMIT_EXCEEDED',
        input: {
          ...baseInput,
          domain: { ...domain, warmupStartedAt: null, warmupStageDay: 2 },
          dailyMailboxSentCount: 5,
        },
      },
      {
        code: 'DAILY_DOMAIN_LIMIT_EXCEEDED',
        input: { ...baseInput, dailyDomainSentCount: 40 },
      },
      {
        code: 'MISSING_PUBLIC_TRIGGER',
        input: {
          ...baseInput,
          lead: { ...lead, publicTrigger: 'short' },
        },
      },
      {
        code: 'UNRENDERED_PLACEHOLDER',
        input: {
          ...baseInput,
          renderedBody: `${baseInput.renderedBody} Using [SAP / NetSuite] and {{missing_var}}.`,
        },
      },
      {
        code: 'AI_SLOP_DETECTED',
        input: {
          ...baseInput,
          renderedBody: `Hope this email finds you well! We will 10x your ROI.\n\n${baseInput.renderedBody}`,
        },
      },
      {
        code: 'TOUCH_1_EXTERNAL_LINK_FORBIDDEN',
        input: {
          ...baseInput,
          renderedBody: `Book here: https://calendly.com/founder/15min\n\n${baseInput.renderedBody}`,
        },
      },
      {
        code: 'MISSING_IDENTITY_OR_OPTOUT',
        input: {
          ...baseInput,
          renderedBody: 'Hi Jane, saw your hiring post for USMCA compliance.',
        },
      },
      {
        code: 'SEQUENCE_ORDER_OR_CADENCE_VIOLATION',
        input: {
          ...baseInput,
          touchNumber: 2,
          template: { ...template, touchNumber: 2, dayOffset: 3 },
          priorTouch: {
            touchNumber: 1,
            status: TOUCH_STATUSES.DRY_RUN_SENT,
            sentAt: '2026-12-08T12:00:00.000Z', // only 1 day elapsed, needs 3
          },
        },
      },
      {
        code: 'ACTIVE_TOUCH_ALREADY_EXISTS',
        input: { ...baseInput, hasActiveTouchForNumber: true },
      },
    ];

    for (const testCase of cases) {
      const res = evaluateOutboundPolicy(testCase.input);
      assert.equal(res.allowed, false, `Expected failure for ${testCase.code}`);
      assert.ok(
        res.violations.some((v) => v.code === testCase.code),
        `Expected violation code ${testCase.code}, got: ${res.violations.map((v) => v.code).join(', ')}`,
      );
    }

    // Primary domain override allows sending when explicitly passed
    const overrideRes = evaluateOutboundPolicy({
      ...baseInput,
      domain: { ...domain, isPrimaryCorporateDomain: true },
      allowPrimaryDomainOverride: true,
    });
    assert.equal(overrideRes.allowed, true);

    // Touch 5 is allowed when lead is INTERVIEWED
    const touch5Res = evaluateOutboundPolicy({
      ...baseInput,
      touchNumber: 5,
      template: { ...template, touchNumber: 5, dayOffset: 0 },
      lead: { ...lead, stage: LEAD_STAGES.INTERVIEWED },
    });
    assert.equal(touch5Res.allowed, true);

    // Spanish word "baja visibilidad" must NOT falsely pass opt-out requirement
    const bajaVisibilidadRes = evaluateOutboundPolicy({
      ...baseInput,
      renderedBody:
        'Hola equipo, vimos baja visibilidad en la cadena de suministro.\n\n--\nAlex Founder\nAv. Reforma 100, CDMX',
    });
    assert.equal(bajaVisibilidadRes.allowed, false);
    assert.ok(
      bajaVisibilidadRes.violations.some((v) => v.code === 'MISSING_IDENTITY_OR_OPTOUT'),
    );

    // Display-name injection with <evil@address> / commas must trigger INVALID_EMAIL_OR_HEADER_INJECTION
    const displayInjectionRes = evaluateOutboundPolicy({
      ...baseInput,
      mailbox: { ...mailbox, displayName: 'Alex <spoof@evil.example>, Admin' },
    });
    assert.equal(displayInjectionRes.allowed, false);
    assert.ok(
      displayInjectionRes.violations.some((v) => v.code === 'INVALID_EMAIL_OR_HEADER_INJECTION'),
    );
  });

  it('classifies ES/EN opt-outs, hard bounces, referrals, and positive bookings and auto-suppresses', () => {
    assert.equal(classifyInboundReply('No'), INBOUND_CLASSIFICATIONS.OPT_OUT);
    assert.equal(
      classifyInboundReply('Por favor darme de baja y no volver a escribir'),
      INBOUND_CLASSIFICATIONS.OPT_OUT,
    );
    assert.equal(classifyInboundReply('Please unsubscribe me'), INBOUND_CLASSIFICATIONS.OPT_OUT);
    assert.equal(
      classifyInboundReply('550 5.1.1 User unknown', 'Delivery Status Notification (Failure)'),
      INBOUND_CLASSIFICATIONS.HARD_BOUNCE,
    );
    assert.equal(
      classifyInboundReply("I'm cc'ing Maria who handles trade compliance"),
      INBOUND_CLASSIFICATIONS.REFERRAL_POINTER,
    );
    assert.equal(
      classifyInboundReply('Thursday 10am on Zoom works for me for 15 min'),
      INBOUND_CLASSIFICATIONS.POSITIVE_BOOKING,
    );

    const db = openDatabase(':memory:');
    const repos = createRepositories(db);
    repos.campaigns.upsert({ id: 'CAMP-S', name: 'Suppression Test', mode: CAMPAIGN_MODES.MODE_B });
    const lead = repos.leads.upsert({
      id: 'LEAD-S',
      campaignId: 'CAMP-S',
      companyName: 'Beta Mfg',
      contactEmail: 'carlos@beta.example',
      buyerRole: BUYER_ROLES.CHAMPION,
      stage: LEAD_STAGES.TOUCH_1_SENT,
    });
    repos.touches.create({
      id: 'TCH-PENDING',
      leadId: lead.id,
      campaignId: 'CAMP-S',
      touchNumber: 2,
      channel: DISCOVERY_CHANNELS.COLD_EMAIL,
      language: LANGUAGES.ES,
      transportMode: TRANSPORT_PROVIDERS.DRY_RUN,
      status: TOUCH_STATUSES.SCHEDULED,
    });

    const outcome = processInboundEvent(db, {
      fromEmail: 'carlos@beta.example',
      subject: 'Re: Pregunta rápida',
      bodyText: 'No gracias, darme de baja por favor.',
    });

    assert.equal(outcome.classification, INBOUND_CLASSIFICATIONS.OPT_OUT);
    assert.equal(outcome.autoSuppressed, true);
    assert.equal(outcome.cancelledTouchesCount, 1);
    assert.equal(outcome.updatedLead?.stage, LEAD_STAGES.OPTED_OUT);
    assert.equal(repos.suppressions.isSuppressed('carlos@beta.example'), true);
    assert.equal(repos.touches.getById('TCH-PENDING')?.status, TOUCH_STATUSES.CANCELLED);
    assert.ok(repos.audit.list({ entityId: lead.id }).length >= 1);

    db.close();
  });
});
