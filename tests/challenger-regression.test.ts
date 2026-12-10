import assert from 'node:assert/strict';
import http from 'node:http';
import { describe, it } from 'node:test';
import { evaluateOutboundPolicy } from '../src/compliance/policy-engine.ts';
import { classifyInboundReply, processInboundEvent } from '../src/compliance/suppression.ts';
import { openDatabase } from '../src/db/client.ts';
import { createRepositories } from '../src/db/repositories.ts';
import { evaluateCampaignScorecard } from '../src/domain/scorecard.ts';
import { importSamplePack } from '../src/importers/discovery-importer.ts';
import { buildRfc2822Message } from '../src/transports/gmail-oauth2.ts';
import { DryRunTransport, reserveAndDispatch } from '../src/transports/transport.ts';
import {
  BUYER_ROLES,
  CAMPAIGN_MODES,
  DISCOVERY_CHANNELS,
  DOMAIN_STATUSES,
  EXPERIMENT_STATUSES,
  EXPERIMENT_TYPES,
  LANGUAGES,
  LEAD_STAGES,
  MAILBOX_STATUSES,
  SIGNAL_VERDICTS,
  TOUCH_STATUSES,
  TRANSPORT_PROVIDERS,
} from '../src/types/domain.ts';
import { startCrmWebServer } from '../src/web/server.ts';

function rawHttpRequest(opts: {
  port: number;
  method: string;
  path: string;
  headers?: Record<string, string>;
  body?: string;
}): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port: opts.port,
        method: opts.method,
        path: opts.path,
        headers: { Connection: 'close', ...(opts.headers ?? {}) },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString('utf8'),
          }),
        );
        res.on('error', reject);
      },
    );
    req.on('error', reject);
    if (opts.body !== undefined) {
      req.write(opts.body);
    }
    req.end();
  });
}

describe('Gate 2 Challenger Regression & Adversarial Probes', () => {
  it('[REGRESSION][HIGH] allows Day 0 -> Day 3 -> Day 7 sniper cadence with cumulative dayOffset templates', async () => {
    const db = openDatabase(':memory:');
    try {
      importSamplePack(db, './samples/campaigns/sample-pack.json');
      const dry = new DryRunTransport();

      const day0 = new Date('2026-12-01T10:00:00.000Z');
      const day3 = new Date('2026-12-04T10:00:00.000Z');
      const day7 = new Date('2026-12-08T10:00:00.000Z');

      const t1 = await reserveAndDispatch(db, {
        leadId: 'LEAD-SMP-1',
        mailboxId: 'MBX-SAMPLE-1',
        templateId: 'TPL-SMP-B-T1-EN',
        transport: dry,
        now: day0,
      });
      assert.equal(t1.ok, true);

      const t2 = await reserveAndDispatch(db, {
        leadId: 'LEAD-SMP-1',
        mailboxId: 'MBX-SAMPLE-1',
        templateId: 'TPL-SMP-B-T2-EN',
        transport: dry,
        now: day3,
      });
      assert.equal(t2.ok, true);

      // TPL-SMP-B-T3-EN has dayOffset = 7 (Day 7 from Touch 1 / Day 0, i.e. 4 days after Touch 2)
      const t3 = await reserveAndDispatch(db, {
        leadId: 'LEAD-SMP-1',
        mailboxId: 'MBX-SAMPLE-1',
        templateId: 'TPL-SMP-B-T3-EN',
        transport: dry,
        now: day7,
      });
      assert.equal(
        t3.ok,
        true,
        `Expected Touch 3 on Day 7 to succeed, got violations: ${JSON.stringify(t3.policyResult.violations)}`,
      );
      assert.equal(t3.touch.threadId, t1.touch.threadId);
    } finally {
      db.close();
    }
  });

  it('[REGRESSION][HIGH] blocks or neutralizes RFC 5322 display-name header injection (<, >, comma)', () => {
    const db = openDatabase(':memory:');
    try {
      importSamplePack(db, './samples/campaigns/sample-pack.json');
      const repos = createRepositories(db);
      const domain = repos.domains.getById('DOM-SAMPLE-OUTREACH')!;
      const mailbox = repos.mailboxes.getById('MBX-SAMPLE-1')!;
      const lead = repos.leads.getById('LEAD-SMP-1')!;
      const tpl1 = repos.templates.getById('TPL-SMP-B-T1-EN')!;

      const poisonedLead = { ...lead, contactName: 'Elena <bcc@evil.example>, Victim' };
      const poisonedMailbox = { ...mailbox, displayName: 'Alex <spoof@evil.example>, Admin' };

      const policy = evaluateOutboundPolicy({
        lead: poisonedLead,
        domain,
        mailbox: poisonedMailbox,
        template: tpl1,
        renderedSubject: 'Quick question',
        renderedBody: `Hi Elena, saw ${lead.publicTrigger}.\n${domain.physicalAddress}\nReply "opt out".`,
        touchNumber: 1,
        transportMode: TRANSPORT_PROVIDERS.DRY_RUN,
        isSuppressed: false,
        hourlySentCount: 0,
        dailyMailboxSentCount: 0,
        dailyDomainSentCount: 0,
      });

      let mimeAllowsMultiAddress = false;
      try {
        const mime = buildRfc2822Message({
          touchId: 'TCH-INJ-1',
          campaignId: 'SAMPLE-MODE-B',
          leadId: lead.id,
          mailbox: poisonedMailbox,
          domain,
          toEmail: lead.contactEmail!,
          toName: poisonedLead.contactName,
          subject: 'Quick question',
          body: `Hi Elena\n${domain.physicalAddress}\nReply "opt out".`,
          inReplyTo: null,
          threadId: null,
          references: null,
          listUnsubscribeEmail: mailbox.emailAddress,
          now: new Date('2026-12-09T10:00:00.000Z'),
        });
        const fromTo = mime.split('\r\n').slice(0, 2).join('\n');
        mimeAllowsMultiAddress =
          fromTo.includes('<bcc@evil.example>') || fromTo.includes('<spoof@evil.example>');
      } catch {
        mimeAllowsMultiAddress = false;
      }

      assert.equal(
        policy.allowed === false || mimeAllowsMultiAddress === false,
        true,
        'Display-name injection with <evil@address> must be rejected by policy or prevented in RFC 2822 headers',
      );
    } finally {
      db.close();
    }
  });

  it('[REGRESSION][MEDIUM] classifies comma opt-out variants ("No, gracias" / "No, thanks") as OPT_OUT and cancels pending touches', () => {
    assert.equal(classifyInboundReply('No, gracias'), 'OPT_OUT');
    assert.equal(classifyInboundReply('No, thanks'), 'OPT_OUT');

    const db = openDatabase(':memory:');
    try {
      importSamplePack(db, './samples/campaigns/sample-pack.json');
      const repos = createRepositories(db);
      const pending = repos.touches.create({
        leadId: 'LEAD-SMP-2',
        campaignId: 'SAMPLE-MODE-B',
        mailboxId: 'MBX-SAMPLE-1',
        templateId: 'TPL-SMP-B-T2-ES',
        touchNumber: 2,
        channel: DISCOVERY_CHANNELS.COLD_EMAIL,
        language: LANGUAGES.ES,
        renderedSubject: 'Re: Duda',
        renderedBody: 'Body',
        transportMode: TRANSPORT_PROVIDERS.DRY_RUN,
        status: TOUCH_STATUSES.SCHEDULED,
      });

      const res = processInboundEvent(db, {
        fromEmail: 'cmendoza@bajio-industrial.example',
        bodyText: 'No, gracias',
      });
      assert.equal(res.classification, 'OPT_OUT');
      assert.equal(res.autoSuppressed, true);
      assert.equal(res.cancelledTouchesCount, 1);
      assert.equal(repos.touches.getById(pending.id)?.status, TOUCH_STATUSES.CANCELLED);
      assert.equal(res.updatedLead?.stage, LEAD_STAGES.OPTED_OUT);
    } finally {
      db.close();
    }
  });

  it('enforces concurrent hourlyLimit boundary (at most 1 of 5 parallel dispatches succeeds)', async () => {
    const db = openDatabase(':memory:');
    try {
      importSamplePack(db, './samples/campaigns/sample-pack.json');
      const repos = createRepositories(db);
      const dry = new DryRunTransport();
      const now = new Date('2026-12-09T10:00:00.000Z');

      const dom = repos.domains.upsert({
        id: 'DOM-CONC',
        domain: 'conc.founder-lab.example',
        spfVerified: true,
        dkimVerified: true,
        dmarcVerified: true,
        warmupStageDay: 30,
        physicalAddress: '548 Market St, SF',
        status: DOMAIN_STATUSES.ACTIVE,
      });
      const mbx = repos.mailboxes.upsert({
        id: 'MBX-CONC',
        domainId: dom.id,
        emailAddress: 'conc@conc.founder-lab.example',
        displayName: 'Conc Tester',
        senderIdentityLine: 'Conc Tester | @conc',
        dailyLimit: 10,
        hourlyLimit: 3,
        warmupEnabled: false,
        status: MAILBOX_STATUSES.ACTIVE,
      });

      const leads = Array.from({ length: 7 }, (_, i) =>
        repos.leads.upsert({
          id: `LEAD-CONC-${i}`,
          campaignId: 'SAMPLE-MODE-B',
          companyName: `Conc Co ${i}`,
          region: 'US',
          language: LANGUAGES.EN,
          contactFirstName: `Pat${i}`,
          contactEmail: `pat${i}@conc-target.example`,
          buyerRole: BUYER_ROLES.CHAMPION,
          publicTrigger: `Hiring compliance ops lead #${i}`,
          minedJargon: 'BOM audit',
        }),
      );

      await reserveAndDispatch(db, {
        leadId: leads[0]!.id,
        mailboxId: mbx.id,
        templateId: 'TPL-SMP-B-T1-EN',
        transport: dry,
        now,
      });
      await reserveAndDispatch(db, {
        leadId: leads[1]!.id,
        mailboxId: mbx.id,
        templateId: 'TPL-SMP-B-T1-EN',
        transport: dry,
        now,
      });

      const results = await Promise.all(
        leads.slice(2).map((lead) =>
          reserveAndDispatch(db, {
            leadId: lead.id,
            mailboxId: mbx.id,
            templateId: 'TPL-SMP-B-T1-EN',
            transport: dry,
            now,
          }),
        ),
      );
      const okCount = results.filter((r) => r.ok).length;
      const blockedCount = results.filter((r) =>
        r.policyResult.violations.some((v) => v.code === 'HOURLY_RATE_LIMIT_EXCEEDED'),
      ).length;
      assert.equal(okCount, 1);
      assert.equal(blockedCount, 4);
    } finally {
      db.close();
    }
  });

  it('hardens localhost web server against CSRF, oversized/malformed JSON, and XSS', async () => {
    const db = openDatabase(':memory:');
    importSamplePack(db, './samples/campaigns/sample-pack.json');
    const { server, url } = await startCrmWebServer(db, { host: '127.0.0.1', port: 0 });
    const port = Number(new URL(url).port);

    try {
      const evilHost = await rawHttpRequest({
        port,
        method: 'GET',
        path: '/api/campaigns',
        headers: { Host: 'evil.example' },
      });
      assert.equal(evilHost.status, 403);

      const evilOrigin = await rawHttpRequest({
        port,
        method: 'POST',
        path: '/api/leads',
        headers: {
          Host: `127.0.0.1:${port}`,
          Origin: 'http://evil.example',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          campaignId: 'SAMPLE-MODE-B',
          companyName: 'Evil',
          buyerRole: 'CHAMPION',
        }),
      });
      assert.equal(evilOrigin.status, 403);

      const malformed = await rawHttpRequest({
        port,
        method: 'POST',
        path: '/api/leads',
        headers: { Host: `127.0.0.1:${port}`, 'Content-Type': 'application/json' },
        body: '{invalid-json',
      });
      assert.equal(malformed.status, 400);

      const oversized = await rawHttpRequest({
        port,
        method: 'POST',
        path: '/api/leads',
        headers: { Host: `127.0.0.1:${port}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          campaignId: 'SAMPLE-MODE-B',
          companyName: 'Huge',
          buyerRole: 'CHAMPION',
          notes: 'x'.repeat(1_100_000),
        }),
      });
      assert.equal(oversized.status, 400);

      const xssCreate = await rawHttpRequest({
        port,
        method: 'POST',
        path: '/api/leads',
        headers: { Host: `127.0.0.1:${port}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          campaignId: 'SAMPLE-MODE-B',
          companyName: '<script>alert(1)</script>',
          buyerRole: 'CHAMPION',
          notes: '<img src=x onerror=alert(2)>',
          publicTrigger: 'Hiring engineer',
        }),
      });
      assert.equal(xssCreate.status, 201);

      const htmlRes = await rawHttpRequest({
        port,
        method: 'GET',
        path: '/',
        headers: { Host: `127.0.0.1:${port}` },
      });
      assert.equal(htmlRes.status, 200);
      assert.equal(htmlRes.body.includes('<script>alert(1)</script>'), false);
    } finally {
      server.closeAllConnections?.();
      await new Promise<void>((resolve) => server.close(() => resolve()));
      db.close();
    }
  });

  it('handles scorecard edge cases: empty campaign, 100% CHANNEL_PARTNER, END_USER-only pain=5, and overdue NDA purge', () => {
    const db = openDatabase(':memory:');
    try {
      const repos = createRepositories(db);
      repos.campaigns.upsert({ id: 'EMPTY', name: 'Empty', mode: CAMPAIGN_MODES.MODE_B });
      assert.equal(evaluateCampaignScorecard(db, 'EMPTY').verdict, 'INSUFFICIENT_SAMPLE');

      repos.campaigns.upsert({ id: 'PARTNERS', name: 'Partners', mode: CAMPAIGN_MODES.MODE_B });
      for (let i = 0; i < 15; i += 1) {
        repos.interviews.create({
          campaignId: 'PARTNERS',
          language: LANGUAGES.EN,
          region: 'US',
          channel: DISCOVERY_CHANNELS.COLD_EMAIL,
          buyerRole: BUYER_ROLES.CHANNEL_PARTNER,
          signalVerdict: SIGNAL_VERDICTS.VALID_SIGNAL,
          painScore: 5,
          commitmentLevel: 5,
          statusQuoAnnualCostUsd: 250_000,
        });
      }
      const partnerRes = evaluateCampaignScorecard(db, 'PARTNERS');
      assert.equal(partnerRes.metrics.primaryInterviewsValid, 0);
      assert.equal(partnerRes.verdict, 'INSUFFICIENT_SAMPLE');

      repos.campaigns.upsert({ id: 'ENDUSER', name: 'EndUser', mode: CAMPAIGN_MODES.MODE_B });
      for (let i = 0; i < 15; i += 1) {
        repos.interviews.create({
          campaignId: 'ENDUSER',
          language: LANGUAGES.EN,
          region: i < 8 ? 'US' : 'EU',
          channel: DISCOVERY_CHANNELS.COLD_EMAIL,
          buyerRole: BUYER_ROLES.END_USER,
          signalVerdict: SIGNAL_VERDICTS.VALID_SIGNAL,
          painScore: 5,
          commitmentLevel: 4,
          statusQuoAnnualCostUsd: 150_000,
        });
      }
      repos.experiments.upsert({
        id: 'EXP-DUE',
        campaignId: 'ENDUSER',
        experimentType: EXPERIMENT_TYPES.SHADOW_AUDIT,
        mutualNdaSigned: true,
        itarEarCleared: true,
        zeroPublicLlmVerified: true,
        retentionPurgeDueAt: '2026-11-01T00:00:00.000Z',
        purgedAt: null,
        projectedGrossMarginPct: 80,
        successMetricPassed: true,
        status: EXPERIMENT_STATUSES.COMPLETED,
      });

      const euRes = evaluateCampaignScorecard(db, 'ENDUSER', {
        asOfDate: new Date('2026-12-09T00:00:00.000Z'),
      });
      assert.equal(euRes.endUserOnlyHold, true);
      assert.equal(euRes.verdict, 'HOLD_END_USER_ONLY');
      assert.equal(euRes.experimentsSummary.overduePurgeCount, 1);
    } finally {
      db.close();
    }
  });
});
