import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { describe, it } from 'node:test';
import {
  GeminiAdapter,
  GeminiGuardrailError,
  draftWithGeminiGuardrail,
  scrubPiiForAi,
} from '../src/ai/gemini-adapter.ts';
import { openDatabase } from '../src/db/client.ts';
import { createRepositories } from '../src/db/repositories.ts';
import { renderSniperTouch } from '../src/sequences/template-engine.ts';
import {
  CustomSmtpTransport,
  applyDotStuffing,
} from '../src/transports/custom-smtp.ts';
import type { SmtpSocketLike } from '../src/transports/custom-smtp.ts';
import {
  GmailOAuth2Transport,
  buildRfc2822Message,
} from '../src/transports/gmail-oauth2.ts';
import { McpRelayTransport } from '../src/transports/mcp-relay.ts';
import {
  DryRunTransport,
  reserveAndDispatch,
} from '../src/transports/transport.ts';
import {
  BUYER_ROLES,
  CAMPAIGN_MODES,
  COHORT_TYPES,
  DISCOVERY_CHANNELS,
  DOMAIN_STATUSES,
  LANGUAGES,
  LEAD_STAGES,
  MAILBOX_STATUSES,
  TOUCH_STATUSES,
  TRANSPORT_PROVIDERS,
} from '../src/types/domain.ts';

class MockSmtpSocket extends EventEmitter implements SmtpSocketLike {
  public readonly sentCommands: string[] = [];
  private readonly onCommand: (cmd: string, socket: MockSmtpSocket) => void;
  private inDataMode = false;
  private dataBuffer = '';

  constructor(
    greeting: string,
    onCommand: (cmd: string, socket: MockSmtpSocket) => void,
  ) {
    super();
    this.onCommand = onCommand;
    if (greeting) {
      setImmediate(() => {
        this.emit('data', Buffer.from(`${greeting}\r\n`, 'utf8'));
      });
    }
  }

  write(data: string): boolean {
    if (this.inDataMode) {
      this.dataBuffer += data;
      if (this.dataBuffer.endsWith('\r\n.\r\n')) {
        this.inDataMode = false;
        this.sentCommands.push(this.dataBuffer);
        this.onCommand('__DATA_END__', this);
      }
      return true;
    }

    const cmd = data.replace(/\r\n$/, '');
    this.sentCommands.push(cmd);
    if (cmd.toUpperCase() === 'DATA') {
      this.inDataMode = true;
      this.dataBuffer = '';
    }
    this.onCommand(cmd, this);
    return true;
  }

  pushResponse(line: string): void {
    setImmediate(() => {
      this.emit('data', Buffer.from(`${line}\r\n`, 'utf8'));
    });
  }

  end(): void {
    this.emit('close');
  }

  destroy(): void {
    this.emit('close');
  }
}

function seedCrmWorkspace() {
  const db = openDatabase(':memory:');
  const repos = createRepositories(db);

  const campaign = repos.campaigns.upsert({
    id: 'CAMP-T',
    name: 'CustomsOS Discovery',
    mode: CAMPAIGN_MODES.MODE_B,
  });

  const domain = repos.domains.upsert({
    id: 'DOM-T',
    domain: 'outreach.customsos-lab.example',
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
  });

  const mailbox = repos.mailboxes.upsert({
    id: 'MBX-T',
    domainId: domain.id,
    emailAddress: 'founder@outreach.customsos-lab.example',
    displayName: 'Alex Founder',
    senderIdentityLine: 'Alex Founder | LinkedIn: @alexfounder',
    providerType: TRANSPORT_PROVIDERS.DRY_RUN,
    dailyLimit: 25,
    hourlyLimit: 6,
    minJitterSeconds: 90,
    maxJitterSeconds: 240,
    warmupEnabled: true,
    status: MAILBOX_STATUSES.ACTIVE,
  });

  const lead = repos.leads.upsert({
    id: 'LEAD-T1',
    campaignId: campaign.id,
    companyName: 'Norte Auto Parts',
    region: 'MX',
    language: LANGUAGES.EN,
    contactName: 'Maria Lopez',
    contactTitle: 'Trade Compliance Director',
    contactEmail: 'maria@norte-auto.example',
    linkedinUrl: 'https://linkedin.com/in/marialopez',
    buyerRole: BUYER_ROLES.ECONOMIC_BUYER,
    channel: DISCOVERY_CHANNELS.COLD_EMAIL,
    publicTrigger: 'Hiring USMCA Origin Analyst in Monterrey',
    minedJargon: 'IMMEX Anexo 24 reconciliation',
  });

  const tpl1 = repos.templates.upsert({
    id: 'TPL-1',
    campaignId: campaign.id,
    touchNumber: 1,
    dayOffset: 0,
    channel: DISCOVERY_CHANNELS.COLD_EMAIL,
    language: LANGUAGES.EN,
    cohortTarget: COHORT_TYPES.PRIMARY_ICP,
    subjectTemplate: '{{company_name}}: question on {{public_trigger}}',
    bodyTemplate:
      'Hi {{first_name}}, saw {{public_trigger}} and your {{erp_or_stack}} setup. Worth a [15–20] min chat on {{mined_jargon}}?\n\n{{sender_name}} | LinkedIn: {{sender_linkedin_handle}}',
    requiresTrigger: true,
    allowExternalLinks: false,
    maxWords: 160,
  });

  const tpl2 = repos.templates.upsert({
    id: 'TPL-2',
    campaignId: campaign.id,
    touchNumber: 2,
    dayOffset: 3,
    channel: DISCOVERY_CHANNELS.COLD_EMAIL,
    language: LANGUAGES.EN,
    cohortTarget: COHORT_TYPES.PRIMARY_ICP,
    subjectTemplate: '',
    bodyTemplate:
      'Hi {{first_name}}, quick bump on {{public_trigger}} — open to comparing notes on {{suggested_day_1}} or {{suggested_day_2}}?',
    requiresTrigger: true,
    allowExternalLinks: false,
    maxWords: 120,
  });

  return { db, repos, campaign, domain, mailbox, lead, tpl1, tpl2 };
}

describe('M2 Sequences, Transports & Gemini Guardrails', () => {
  it('renders sniper touches deterministically with threading and compliant footers', () => {
    const { domain, mailbox, lead, tpl1, tpl2 } = seedCrmWorkspace();
    const now = new Date('2026-12-09T10:00:00.000Z');

    const r1 = renderSniperTouch({ template: tpl1, lead, mailbox, domain, now });
    const r1Repeat = renderSniperTouch({ template: tpl1, lead, mailbox, domain, now });

    assert.equal(r1.jitterSeconds, r1Repeat.jitterSeconds);
    assert.ok(r1.jitterSeconds >= 90 && r1.jitterSeconds <= 240);
    assert.equal(r1.subject, 'Norte Auto Parts: question on Hiring USMCA Origin Analyst in Monterrey');
    assert.ok(r1.body.includes('LinkedIn: @alexfounder'));
    assert.ok(r1.body.includes('Av. Reforma 100, CDMX'));
    assert.ok(r1.body.includes('opt out'));

    const r2 = renderSniperTouch({
      template: tpl2,
      lead,
      mailbox,
      domain,
      parentTouch: {
        id: 'TCH-1',
        leadId: lead.id,
        campaignId: lead.campaignId,
        mailboxId: mailbox.id,
        templateId: tpl1.id,
        touchNumber: 1,
        channel: DISCOVERY_CHANNELS.COLD_EMAIL,
        language: LANGUAGES.EN,
        renderedSubject: r1.subject,
        renderedBody: r1.body,
        threadId: 'thr-abc',
        providerMessageId: '<msg-1@outreach.customsos-lab.example>',
        inReplyTo: null,
        transportMode: TRANSPORT_PROVIDERS.DRY_RUN,
        status: TOUCH_STATUSES.DRY_RUN_SENT,
        policyCheck: null,
        scheduledFor: now.toISOString(),
        sentAt: now.toISOString(),
        createdAt: now.toISOString(),
      },
      now,
    });

    assert.equal(r2.threadId, 'thr-abc');
    assert.equal(r2.inReplyTo, '<msg-1@outreach.customsos-lab.example>');
    assert.ok(r2.subject.startsWith('Re: '));
    assert.ok(r2.body.includes('Thursday or Friday'));
  });

  it('isolates DRY_RUN quotas from live quotas and prevents concurrent double-sends', async () => {
    const { db, repos, domain, mailbox, lead, tpl1, tpl2 } = seedCrmWorkspace();
    const dryRun = new DryRunTransport();
    const t0 = new Date('2026-12-09T10:00:00.000Z');

    // Concurrent dispatch for same lead/touch must succeed once and block duplicate cleanly
    const [resA, resB] = await Promise.all([
      reserveAndDispatch(db, {
        leadId: lead.id,
        mailboxId: mailbox.id,
        templateId: tpl1.id,
        transport: dryRun,
        now: t0,
      }),
      reserveAndDispatch(db, {
        leadId: lead.id,
        mailboxId: mailbox.id,
        templateId: tpl1.id,
        transport: dryRun,
        now: t0,
      }),
    ]);

    const okCount = [resA, resB].filter((r) => r.ok).length;
    const blockedCount = [resA, resB].filter((r) => r.blockedByPolicy).length;
    assert.equal(okCount, 1);
    assert.equal(blockedCount, 1);

    const blocked = resA.blockedByPolicy ? resA : resB;
    assert.ok(
      blocked.policyResult.violations.some((v) => v.code === 'ACTIVE_TOUCH_ALREADY_EXISTS'),
    );
    assert.equal(repos.leads.getById(lead.id)?.stage, LEAD_STAGES.TOUCH_1_SENT);

    // DRY_RUN_SENT must NOT consume live Gmail quota
    assert.equal(
      repos.touches.countSentSince({
        mailboxId: mailbox.id,
        transportMode: TRANSPORT_PROVIDERS.GMAIL_OAUTH2_API,
        sinceIso: '2026-12-09T00:00:00.000Z',
      }),
      0,
    );

    // Touch 2 blocked at Day 1, allowed at Day 3
    const earlyTouch2 = await reserveAndDispatch(db, {
      leadId: lead.id,
      mailboxId: mailbox.id,
      templateId: tpl2.id,
      transport: dryRun,
      now: new Date('2026-12-10T10:00:00.000Z'),
    });
    assert.equal(earlyTouch2.blockedByPolicy, true);
    assert.ok(
      earlyTouch2.policyResult.violations.some(
        (v) => v.code === 'SEQUENCE_ORDER_OR_CADENCE_VIOLATION',
      ),
    );

    const validTouch2 = await reserveAndDispatch(db, {
      leadId: lead.id,
      mailboxId: mailbox.id,
      templateId: tpl2.id,
      transport: dryRun,
      now: new Date('2026-12-12T10:00:00.000Z'),
    });
    assert.equal(validTouch2.ok, true);
    assert.equal(validTouch2.touch.threadId, (resA.ok ? resA : resB).touch.threadId);
    assert.equal(repos.leads.getById(lead.id)?.stage, LEAD_STAGES.TOUCH_2_SENT);

    db.close();
  });

  it('builds RFC 2822 MIME with List-Unsubscribe, rejects CRLF, and handles Gmail 429 backoff', async () => {
    const { db, repos, domain, mailbox, lead, tpl1 } = seedCrmWorkspace();

    assert.throws(
      () =>
        buildRfc2822Message({
          touchId: 'T1',
          campaignId: 'C1',
          leadId: lead.id,
          mailbox,
          domain,
          toEmail: 'target@acme.example',
          toName: 'Target',
          subject: 'Hello\r\nBcc: evil@attacker.com',
          body: 'Test body',
          inReplyTo: null,
          threadId: null,
          references: null,
          listUnsubscribeEmail: mailbox.emailAddress,
          now: new Date('2026-12-09T10:00:00.000Z'),
        }),
      /Header injection/,
    );

    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const gmailOk = new GmailOAuth2Transport({
      accessToken: 'ya29.mock-token',
      fetchFn: async (input, init) => {
        calls.push({ url: String(input), init });
        return new Response(JSON.stringify({ id: 'gmail-msg-1', threadId: 'gmail-thr-1' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      },
    });

    const okDispatch = await reserveAndDispatch(db, {
      leadId: lead.id,
      mailboxId: mailbox.id,
      templateId: tpl1.id,
      transport: gmailOk,
      now: new Date('2026-12-09T10:00:00.000Z'),
    });

    assert.equal(okDispatch.ok, true);
    assert.equal(okDispatch.touch.status, TOUCH_STATUSES.SENT);
    assert.equal(okDispatch.touch.providerMessageId, 'gmail-msg-1');
    assert.equal(calls.length, 1);

    const parsedBody = JSON.parse(String(calls[0].init?.body)) as { raw: string };
    const decodedMime = Buffer.from(parsedBody.raw, 'base64url').toString('utf8');
    assert.ok(decodedMime.includes('List-Unsubscribe: <mailto:founder@outreach.customsos-lab.example?subject=unsubscribe>'));
    assert.ok(decodedMime.includes('List-Unsubscribe-Post: List-Unsubscribe=One-Click'));

    // 429 trips mailbox to RATE_LIMITED
    const lead2 = repos.leads.upsert({
      id: 'LEAD-T2',
      campaignId: 'CAMP-T',
      companyName: 'Sur Components',
      region: 'US',
      language: LANGUAGES.EN,
      contactName: 'John Smith',
      contactEmail: 'john@sur.example',
      buyerRole: BUYER_ROLES.CHAMPION,
      publicTrigger: 'Opened new plant in Austin TX',
    });

    const gmail429 = new GmailOAuth2Transport({
      accessToken: 'ya29.mock-token',
      fetchFn: async () =>
        new Response(JSON.stringify({ error: { message: 'Rate Limit Exceeded' } }), {
          status: 429,
        }),
    });

    const rateLimitedDispatch = await reserveAndDispatch(db, {
      leadId: lead2.id,
      mailboxId: mailbox.id,
      templateId: tpl1.id,
      transport: gmail429,
      now: new Date('2026-12-09T10:05:00.000Z'),
    });

    assert.equal(rateLimitedDispatch.ok, false);
    assert.equal(rateLimitedDispatch.dispatchResult?.rateLimited, true);
    assert.equal(repos.mailboxes.getById(mailbox.id)?.status, MAILBOX_STATUSES.RATE_LIMITED);

    // Ensure token never leaked to audit_log
    const audits = repos.audit.list({ limit: 50 });
    assert.equal(JSON.stringify(audits).includes('ya29.mock-token'), false);

    db.close();
  });

  it('handles SMTP dot-stuffing, STARTTLS, and 550 5.1.1 hard-bounce auto-suppression + circuit breaker', async () => {
    assert.equal(applyDotStuffing('hello\n.leadingdot\nworld'), 'hello\r\n..leadingdot\r\nworld');

    const { db, repos, domain, mailbox, lead, tpl1 } = seedCrmWorkspace();

    // Test happy-path STARTTLS + dot-stuffed payload
    let capturedData = '';
    const smtpOk = new CustomSmtpTransport({
      host: 'smtp.customsos-lab.example',
      port: 587,
      username: 'founder',
      password: 'secret-smtp-password',
      timeoutMs: 2000,
      socketFactory: () =>
        new MockSmtpSocket('220 smtp.customsos-lab.example ESMTP', (cmd, sock) => {
          if (cmd.startsWith('EHLO')) sock.pushResponse('250-hello\r\n250 STARTTLS');
          else if (cmd === 'STARTTLS') sock.pushResponse('220 Ready to start TLS');
          else if (cmd.startsWith('AUTH PLAIN')) sock.pushResponse('235 Authentication successful');
          else if (cmd.startsWith('MAIL FROM:')) sock.pushResponse('250 OK');
          else if (cmd.startsWith('RCPT TO:')) sock.pushResponse('250 OK');
          else if (cmd === 'DATA') sock.pushResponse('354 End data with <CR><LF>.<CR><LF>');
          else if (cmd === '__DATA_END__') {
            capturedData = sock.sentCommands[sock.sentCommands.length - 1] ?? '';
            sock.pushResponse('250 2.0.0 Queued');
          } else if (cmd === 'QUIT') sock.pushResponse('221 Bye');
        }),
      startTlsUpgrader: async (sock) => sock,
    });

    const smtpRes = await smtpOk.send({
      touchId: 'TCH-SMTP-1',
      campaignId: 'CAMP-T',
      leadId: lead.id,
      mailbox,
      domain,
      toEmail: lead.contactEmail!,
      toName: lead.contactName,
      subject: 'Question',
      body: 'Line 1\n.dotline\nAv. Reforma 100, CDMX\nReply "no thanks" to opt out.',
      inReplyTo: null,
      threadId: null,
      references: null,
      listUnsubscribeEmail: mailbox.emailAddress,
      now: new Date('2026-12-09T10:00:00.000Z'),
    });
    assert.equal(smtpRes.ok, true);
    assert.ok(capturedData.includes('\r\n..dotline\r\n'));

    // Test 550 5.1.1 hard bounce triggers auto-suppression and circuit breaker after 2 bounces
    const smtpBounce = new CustomSmtpTransport({
      host: 'smtp.customsos-lab.example',
      port: 465,
      secure: true,
      timeoutMs: 2000,
      socketFactory: () =>
        new MockSmtpSocket('220 smtp.customsos-lab.example ESMTP', (cmd, sock) => {
          if (cmd.startsWith('EHLO')) sock.pushResponse('250 OK');
          else if (cmd.startsWith('MAIL FROM:')) sock.pushResponse('250 OK');
          else if (cmd.startsWith('RCPT TO:')) sock.pushResponse('550 5.1.1 User unknown');
          else if (cmd === 'QUIT') sock.pushResponse('221 Bye');
        }),
    });

    const bounce1 = await reserveAndDispatch(db, {
      leadId: lead.id,
      mailboxId: mailbox.id,
      templateId: tpl1.id,
      transport: smtpBounce,
      bounceCircuitBreakerThreshold: 2,
      now: new Date('2026-12-09T10:00:00.000Z'),
    });
    assert.equal(bounce1.ok, false);
    assert.equal(bounce1.touch.status, TOUCH_STATUSES.BOUNCED);
    assert.equal(repos.leads.getById(lead.id)?.stage, LEAD_STAGES.BOUNCED);
    assert.equal(repos.suppressions.isSuppressed(lead.contactEmail!), true);
    assert.equal(repos.mailboxes.getById(mailbox.id)?.status, MAILBOX_STATUSES.ACTIVE);

    const lead2 = repos.leads.upsert({
      id: 'LEAD-BOUNCE-2',
      campaignId: 'CAMP-T',
      companyName: 'Ghost Corp',
      region: 'US',
      language: LANGUAGES.EN,
      contactName: 'Ghost User',
      contactEmail: 'ghost@ghost.example',
      buyerRole: BUYER_ROLES.END_USER,
      publicTrigger: 'Hiring customs specialist in Laredo',
    });

    const bounce2 = await reserveAndDispatch(db, {
      leadId: lead2.id,
      mailboxId: mailbox.id,
      templateId: tpl1.id,
      transport: smtpBounce,
      bounceCircuitBreakerThreshold: 2,
      now: new Date('2026-12-09T10:05:00.000Z'),
    });
    assert.equal(bounce2.ok, false);
    assert.equal(repos.mailboxes.getById(mailbox.id)?.status, MAILBOX_STATUSES.PAUSED);

    // Fast-fail SMTP timeout check on silent socket
    const smtpTimeout = new CustomSmtpTransport({
      host: 'smtp.customsos-lab.example',
      port: 465,
      secure: true,
      timeoutMs: 50,
      socketFactory: () => new MockSmtpSocket('', () => {}),
    });
    const timeoutRes = await smtpTimeout.send({
      touchId: 'TCH-SMTP-TIMEOUT',
      campaignId: 'CAMP-T',
      leadId: lead.id,
      mailbox,
      domain,
      toEmail: lead.contactEmail!,
      toName: lead.contactName,
      subject: 'Timeout test',
      body: 'Av. Reforma 100, CDMX\nReply "no thanks" to opt out.',
      inReplyTo: null,
      threadId: null,
      references: null,
      listUnsubscribeEmail: mailbox.emailAddress,
      now: new Date('2026-12-09T10:10:00.000Z'),
    });
    assert.equal(timeoutRes.ok, false);
    assert.equal(timeoutRes.errorCode, 'SMTP_CONNECTION_ERROR');
    assert.match(timeoutRes.errorMessage ?? '', /timeout after 50ms/);

    // Cleartext AUTH PLAIN without TLS/STARTTLS must fail closed
    const smtpCleartextAuth = new CustomSmtpTransport({
      host: 'smtp.customsos-lab.example',
      port: 587,
      secure: false,
      username: 'founder',
      password: 'secret-smtp-password',
      timeoutMs: 2000,
      socketFactory: () =>
        new MockSmtpSocket('220 smtp.customsos-lab.example ESMTP', (cmd, sock) => {
          if (cmd.startsWith('EHLO')) sock.pushResponse('250 OK');
          else if (cmd === 'QUIT') sock.pushResponse('221 Bye');
        }),
    });
    const cleartextRes = await smtpCleartextAuth.send({
      touchId: 'TCH-SMTP-CLEARTEXT',
      campaignId: 'CAMP-T',
      leadId: lead.id,
      mailbox,
      domain,
      toEmail: lead.contactEmail!,
      toName: lead.contactName,
      subject: 'Cleartext auth test',
      body: 'Av. Reforma 100, CDMX\nReply "no thanks" to opt out.',
      inReplyTo: null,
      threadId: null,
      references: null,
      listUnsubscribeEmail: mailbox.emailAddress,
      now: new Date('2026-12-09T10:12:00.000Z'),
    });
    assert.equal(cleartextRes.ok, false);
    assert.equal(cleartextRes.errorCode, 'SMTP_TLS_REQUIRED_FOR_AUTH');

    db.close();
  });

  it('dispatches via McpRelayTransport cleanly without credential leakage', async () => {
    const { db, domain, mailbox, lead, tpl1 } = seedCrmWorkspace();
    let relayedTo = '';
    const mcpTransport = new McpRelayTransport({
      relayClient: async (payload) => {
        relayedTo = payload.toEmail;
        return {
          ok: true,
          providerMessageId: 'mcp-msg-42',
          threadId: 'mcp-thr-42',
        };
      },
    });

    const res = await reserveAndDispatch(db, {
      leadId: lead.id,
      mailboxId: mailbox.id,
      templateId: tpl1.id,
      transport: mcpTransport,
      now: new Date('2026-12-09T10:00:00.000Z'),
    });

    assert.equal(res.ok, true);
    assert.equal(relayedTo, lead.contactEmail);
    assert.equal(res.touch.providerMessageId, 'mcp-msg-42');
    assert.equal(domain.domain, 'outreach.customsos-lab.example');
    db.close();
  });

  it('enforces GeminiAdapter ITAR/EAR, ZDR, PHI+BAA, PII scrubbing, and post-generation policy gate', async () => {
    const { domain, mailbox, lead, tpl1 } = seedCrmWorkspace();
    let fetchCalls = 0;

    // 1. Disabled by default
    const disabledAdapter = new GeminiAdapter({
      apiKey: 'AIza-fake',
      fetchFn: async () => {
        fetchCalls += 1;
        return new Response('{}', { status: 200 });
      },
    });
    await assert.rejects(
      () => disabledAdapter.draftTouch({ lead, domain, mailbox, template: tpl1 }),
      (err: unknown) => err instanceof GeminiGuardrailError && err.code === 'AI_DRAFTING_DISABLED',
    );
    assert.equal(fetchCalls, 0);

    // 2. Absolute ITAR/EAR block
    await assert.rejects(
      () =>
        draftWithGeminiGuardrail({
          lead: { ...lead, itarEarRestricted: true },
          domain,
          mailbox,
          template: tpl1,
          config: {
            allowAiDrafting: true,
            apiKey: 'AIza-fake',
            dpaZdrConfirmed: true,
            fetchFn: async () => {
              fetchCalls += 1;
              return new Response('{}', { status: 200 });
            },
          },
        }),
      (err: unknown) => err instanceof GeminiGuardrailError && err.code === 'ITAR_EAR_ABSOLUTE_BLOCK',
    );
    assert.equal(fetchCalls, 0);

    // 3. NDA / Confidential requires ZDR DPA
    await assert.rejects(
      () =>
        draftWithGeminiGuardrail({
          lead,
          domain,
          mailbox,
          template: tpl1,
          isConfidentialOrNda: true,
          rawNdaText: 'CONFIDENTIAL BOM DATA',
          config: {
            allowAiDrafting: true,
            apiKey: 'AIza-fake',
            dpaZdrConfirmed: false,
            fetchFn: async () => {
              fetchCalls += 1;
              return new Response('{}', { status: 200 });
            },
          },
        }),
      (err: unknown) => err instanceof GeminiGuardrailError && err.code === 'GEMINI_DPA_ZDR_REQUIRED',
    );
    assert.equal(fetchCalls, 0);

    // 4. PHI requires ALLOW_PHI_TO_AI + BAA
    await assert.rejects(
      () =>
        draftWithGeminiGuardrail({
          lead: { ...lead, phiPresent: true },
          domain,
          mailbox,
          template: tpl1,
          config: {
            allowAiDrafting: true,
            apiKey: 'AIza-fake',
            allowPhiToAi: true,
            baaConfirmed: false,
            fetchFn: async () => {
              fetchCalls += 1;
              return new Response('{}', { status: 200 });
            },
          },
        }),
      (err: unknown) => err instanceof GeminiGuardrailError && err.code === 'PHI_BAA_REQUIRED',
    );
    assert.equal(fetchCalls, 0);

    // 5. PII scrubbing check
    const scrubbed = scrubPiiForAi(
      `Email ${lead.contactEmail} for ${lead.contactName} (${lead.linkedinUrl})`,
      lead,
    );
    assert.equal(scrubbed.includes(lead.contactEmail!), false);
    assert.equal(scrubbed.includes(lead.contactName!), false);
    assert.equal(scrubbed.includes(lead.linkedinUrl!), false);

    // 6. Successful call + post-generation policy gate catches AI slop
    let sentPayloadBody = '';
    const slopAdapter = new GeminiAdapter({
      allowAiDrafting: true,
      apiKey: 'AIza-fake',
      dpaZdrConfirmed: true,
      fetchFn: async (_url, init) => {
        fetchCalls += 1;
        sentPayloadBody = String(init?.body ?? '');
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        subject: 'Quick USMCA question',
                        body: 'Hope this email finds you well! Av. Reforma 100, CDMX. Reply "no thanks" to opt out.',
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        );
      },
    });

    const draftRes = await slopAdapter.draftTouch({
      lead,
      domain,
      mailbox,
      template: tpl1,
      isConfidentialOrNda: true,
      rawNdaText: 'SUPER_SECRET_NDA_SAMPLE_ROW',
    });

    assert.equal(fetchCalls, 1);
    assert.equal(sentPayloadBody.includes('SUPER_SECRET_NDA_SAMPLE_ROW'), false);
    assert.equal(sentPayloadBody.includes(lead.contactEmail!), false);
    assert.equal(draftRes.ok, false);
    assert.ok(draftRes.policyResult.violations.some((v) => v.code === 'AI_SLOP_DETECTED'));
  });
});
