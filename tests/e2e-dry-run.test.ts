import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runCli, runDryRunVerify } from '../src/cli.ts';
import { openDatabase } from '../src/db/client.ts';
import { createRepositories } from '../src/db/repositories.ts';
import { importSamplePack } from '../src/importers/discovery-importer.ts';
import {
  BUYER_ROLES,
  DISCOVERY_CHANNELS,
  EXPERIMENT_STATUSES,
  EXPERIMENT_TYPES,
  LANGUAGES,
  OCEAN_LEVELS,
  SIGNAL_VERDICTS,
  SUPPRESSION_REASONS,
} from '../src/types/domain.ts';
import { startCrmWebServer } from '../src/web/server.ts';
import { escapeHtml, renderDashboardHtml } from '../src/web/ui.ts';

function getSamplePackPath(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), '../samples/campaigns/sample-pack.json');
}

function rawHttpRequest(params: {
  port: number;
  method: string;
  path: string;
  headers?: Record<string, string>;
  body?: string;
}): Promise<{ status: number; body: string }> {
  return new Promise((resolveReq, rejectReq) => {
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: params.port,
        method: params.method,
        path: params.path,
        headers: params.headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(c as Buffer));
        res.on('end', () => {
          resolveReq({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString('utf8'),
          });
        });
      },
    );
    req.on('error', rejectReq);
    if (params.body !== undefined) {
      req.write(params.body);
    }
    req.end();
  });
}

describe('M4 Web Server, CSRF Protection, UI & CLI Dry-Run E2E', () => {
  it('escapes HTML cleanly and renders bilingual ES/EN dashboard HTML', () => {
    assert.equal(escapeHtml('<script>alert("xss")</script>'), '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;');
    const htmlEn = renderDashboardHtml('EN');
    const htmlEs = renderDashboardHtml('ES');
    assert.ok(htmlEn.includes('<html lang="en">'));
    assert.ok(htmlEs.includes('<html lang="es">'));
    assert.ok(htmlEn.includes('Scorecard &amp; Checkpoint Evaluation'));
    assert.ok(htmlEn.includes('DRY_RUN'));
  });

  it('serves REST routes on 127.0.0.1, enforces Host/Origin CSRF guards, and flags overdue purges', async () => {
    const db = openDatabase(':memory:');
    importSamplePack(db, getSamplePackPath());
    const repos = createRepositories(db);

    // Seed one overdue Level-3 NDA experiment
    repos.experiments.upsert({
      id: 'EXP-OVERDUE-WEB',
      campaignId: 'SAMPLE-MODE-B',
      leadId: 'LEAD-SMP-1',
      experimentType: EXPERIMENT_TYPES.SHADOW_AUDIT,
      mutualNdaSigned: true,
      itarEarCleared: true,
      phiCleared: true,
      zeroPublicLlmVerified: true,
      retentionPurgeDueAt: '2026-11-01T00:00:00.000Z',
      purgedAt: null,
      projectedGrossMarginPct: 75,
      successMetricPassed: true,
      status: EXPERIMENT_STATUSES.COMPLETED,
    });

    const fixedNow = new Date('2026-12-09T12:00:00.000Z');
    const started = await startCrmWebServer(db, {
      host: '127.0.0.1',
      port: 0,
      now: () => fixedNow,
    });

    try {
      assert.equal(started.host, '127.0.0.1');

      // 1. GET / UI HTML
      const uiRes = await fetch(`${started.url}/`);
      assert.equal(uiRes.status, 200);
      assert.match(uiRes.headers.get('content-type') ?? '', /text\/html/);
      const uiHtml = await uiRes.text();
      assert.ok(uiHtml.includes('Customer Discovery CRM'));

      // 2. Host header validation (reject non-local Host)
      const badHostRes = await rawHttpRequest({
        port: started.port,
        method: 'GET',
        path: '/api/health',
        headers: { Host: 'evil.example:4310' },
      });
      assert.equal(badHostRes.status, 403);

      // 3. CSRF Origin validation on mutating POST routes
      const crossOriginRes = await rawHttpRequest({
        port: started.port,
        method: 'POST',
        path: '/api/leads',
        headers: {
          Host: `127.0.0.1:${started.port}`,
          Origin: 'https://attacker.example',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          campaignId: 'SAMPLE-MODE-B',
          companyName: 'Blocked CSRF Co',
          buyerRole: BUYER_ROLES.CHAMPION,
        }),
      });
      assert.equal(crossOriginRes.status, 403);

      const nullOriginRes = await rawHttpRequest({
        port: started.port,
        method: 'POST',
        path: '/api/leads',
        headers: {
          Host: `127.0.0.1:${started.port}`,
          Origin: 'null',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          campaignId: 'SAMPLE-MODE-B',
          companyName: 'Blocked Null Origin',
          buyerRole: BUYER_ROLES.CHAMPION,
        }),
      });
      assert.equal(nullOriginRes.status, 403);

      // 4. Malformed JSON -> 400
      const badJsonRes = await rawHttpRequest({
        port: started.port,
        method: 'POST',
        path: '/api/leads',
        headers: {
          Host: `127.0.0.1:${started.port}`,
          Origin: started.url,
          'Content-Type': 'application/json',
        },
        body: '{bad json',
      });
      assert.equal(badJsonRes.status, 400);

      // 5. Diagnostics & overdue SLA check
      const diagRes = await fetch(`${started.url}/api/diagnostics`);
      assert.equal(diagRes.status, 200);
      const diag = (await diagRes.json()) as {
        ok: boolean;
        counts: { overduePurgeCount: number };
        overdueRetentionExperiments: Array<{ id: string }>;
      };
      assert.equal(diag.ok, false);
      assert.equal(diag.counts.overduePurgeCount, 1);
      assert.equal(diag.overdueRetentionExperiments[0]!.id, 'EXP-OVERDUE-WEB');

      // 6. Campaigns & Oceans & Narrow
      const campRes = await fetch(`${started.url}/api/campaigns`);
      assert.equal(campRes.status, 200);
      const campData = (await campRes.json()) as { count: number };
      assert.equal(campData.count, 2);

      const narrowRes = await fetch(`${started.url}/api/oceans/narrow`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: started.url },
        body: JSON.stringify({
          campaignId: 'SAMPLE-MODE-B',
          parentOceanId: 'OCN-SMP-BROAD',
          name: 'Web EU Narrowed Cohort',
          level: OCEAN_LEVELS.SUB_SEGMENT,
          narrowingRationale: 'Narrow EU accounts via REST API',
          filter: { region: 'EU', excludeItarEar: true },
        }),
      });
      assert.equal(narrowRes.status, 201);

      const oceansRes = await fetch(`${started.url}/api/oceans?campaignId=SAMPLE-MODE-B`);
      assert.equal(oceansRes.status, 200);
      const oceansData = (await oceansRes.json()) as { hierarchy: unknown[]; metrics: unknown };
      assert.ok(oceansData.hierarchy.length >= 1);
      assert.ok(oceansData.metrics);

      // 7. Leads POST + GET
      const createLeadRes = await fetch(`${started.url}/api/leads`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: started.url },
        body: JSON.stringify({
          id: 'LEAD-WEB-1',
          campaignId: 'SAMPLE-MODE-B',
          companyName: 'Web Rest Industrial',
          region: 'US',
          language: LANGUAGES.EN,
          contactName: 'Dana Park',
          contactEmail: 'dana.park@webrest.example',
          buyerRole: BUYER_ROLES.ECONOMIC_BUYER,
          publicTrigger: 'Hiring ERP Integration Manager for multi-plant NetSuite rollout',
          minedJargon: 'multi-plant NetSuite BOM handoffs',
        }),
      });
      assert.equal(createLeadRes.status, 201);

      const listLeadsRes = await fetch(`${started.url}/api/leads?campaignId=SAMPLE-MODE-B`);
      assert.equal(listLeadsRes.status, 200);
      const listLeadsData = (await listLeadsRes.json()) as { leads: Array<{ id: string }> };
      assert.ok(listLeadsData.leads.some((l) => l.id === 'LEAD-WEB-1'));

      // 8. Domains, Mailboxes & Suppression
      const domRes = await fetch(`${started.url}/api/domains`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: started.url },
        body: JSON.stringify({
          id: 'DOM-WEB-2',
          domain: 'reach.webrest.example',
          spfVerified: true,
          dkimVerified: true,
          dmarcVerified: true,
          physicalAddress: '100 Main St, Austin, TX',
        }),
      });
      assert.equal(domRes.status, 201);

      const mbxRes = await fetch(`${started.url}/api/mailboxes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: started.url },
        body: JSON.stringify({
          id: 'MBX-WEB-2',
          domainId: 'DOM-WEB-2',
          emailAddress: 'founder@reach.webrest.example',
          displayName: 'Founder',
        }),
      });
      assert.equal(mbxRes.status, 201);

      const supPostRes = await fetch(`${started.url}/api/suppression`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: started.url },
        body: JSON.stringify({
          email: 'manual-block@example.org',
          reason: SUPPRESSION_REASONS.MANUAL_DO_NOT_CONTACT,
          sourceText: 'Do not contact via web test',
        }),
      });
      assert.equal(supPostRes.status, 201);

      // 9. Touch render + dispatch (dry-run ok 200, then policy block 422 on duplicate)
      const renderRes = await fetch(`${started.url}/api/touches/render`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: started.url },
        body: JSON.stringify({
          leadId: 'LEAD-WEB-1',
          mailboxId: 'MBX-SAMPLE-1',
          templateId: 'TPL-SMP-B-T1-EN',
        }),
      });
      assert.equal(renderRes.status, 200);
      const renderData = (await renderRes.json()) as {
        policyResult: { allowed: boolean };
      };
      assert.equal(renderData.policyResult.allowed, true);

      const dispatchRes = await fetch(`${started.url}/api/touches/dispatch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: started.url },
        body: JSON.stringify({
          leadId: 'LEAD-WEB-1',
          mailboxId: 'MBX-SAMPLE-1',
          templateId: 'TPL-SMP-B-T1-EN',
          dryRun: true,
        }),
      });
      assert.equal(dispatchRes.status, 200);

      // Second dispatch on same touchNumber hits ACTIVE_TOUCH_ALREADY_EXISTS -> 422
      const dupDispatchRes = await fetch(`${started.url}/api/touches/dispatch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: started.url },
        body: JSON.stringify({
          leadId: 'LEAD-WEB-1',
          mailboxId: 'MBX-SAMPLE-1',
          templateId: 'TPL-SMP-B-T1-EN',
          dryRun: true,
        }),
      });
      assert.equal(dupDispatchRes.status, 422);

      // 10. Inbound opt-out
      const inboundRes = await fetch(`${started.url}/api/inbound`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: started.url },
        body: JSON.stringify({
          fromEmail: 'dana.park@webrest.example',
          subject: 'Re: Quick question',
          bodyText: 'No volver a escribir, gracias.',
          leadId: 'LEAD-WEB-1',
        }),
      });
      assert.equal(inboundRes.status, 201);
      const inboundData = (await inboundRes.json()) as { autoSuppressed: boolean };
      assert.equal(inboundData.autoSuppressed, true);

      // 11. Interviews, Experiments, Scorecard
      const intRes = await fetch(`${started.url}/api/interviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: started.url },
        body: JSON.stringify({
          campaignId: 'SAMPLE-MODE-B',
          leadId: 'LEAD-WEB-1',
          language: LANGUAGES.EN,
          region: 'US',
          channel: DISCOVERY_CHANNELS.COLD_EMAIL,
          buyerRole: BUYER_ROLES.ECONOMIC_BUYER,
          signalVerdict: SIGNAL_VERDICTS.VALID_SIGNAL,
          painScore: 4,
          commitmentLevel: 4,
          statusQuoAnnualCostUsd: 150000,
        }),
      });
      assert.equal(intRes.status, 201);

      const expRes = await fetch(`${started.url}/api/experiments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: started.url },
        body: JSON.stringify({
          id: 'EXP-WEB-NEW',
          campaignId: 'SAMPLE-MODE-B',
          experimentType: EXPERIMENT_TYPES.CONCIERGE_MANUAL,
          status: EXPERIMENT_STATUSES.ACTIVE,
        }),
      });
      assert.equal(expRes.status, 201);

      const scRes = await fetch(`${started.url}/api/scorecard/SAMPLE-MODE-B`);
      assert.equal(scRes.status, 200);
      const scData = (await scRes.json()) as {
        experimentsSummary: { overduePurgeCount: number };
      };
      assert.equal(scData.experimentsSummary.overduePurgeCount, 1);

      // 12. 404 on unknown campaign scorecard & 400 on malformed %ZZ URL encoding
      const missingScRes = await fetch(`${started.url}/api/scorecard/NO-SUCH-CAMP`);
      assert.equal(missingScRes.status, 404);

      const malformedScRes = await fetch(`${started.url}/api/scorecard/%ZZ`);
      assert.equal(malformedScRes.status, 400);
      const malformedScData = (await malformedScRes.json()) as { error: string };
      assert.equal(malformedScData.error, 'INVALID_URL_PARAM');

      // 13. Day 0 -> Day 3 -> Day 7 Touch 3 cadence via Web REST API
      const t1WebRes = await fetch(`${started.url}/api/touches/dispatch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: started.url },
        body: JSON.stringify({
          leadId: 'LEAD-SMP-1',
          mailboxId: 'MBX-SAMPLE-1',
          templateId: 'TPL-SMP-B-T1-EN',
          dryRun: true,
          nowIso: '2026-12-01T10:00:00.000Z',
        }),
      });
      assert.equal(t1WebRes.status, 200);
      const t1WebData = (await t1WebRes.json()) as {
        touch: { threadId: string | null };
      };

      const t2WebRes = await fetch(`${started.url}/api/touches/dispatch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: started.url },
        body: JSON.stringify({
          leadId: 'LEAD-SMP-1',
          mailboxId: 'MBX-SAMPLE-1',
          templateId: 'TPL-SMP-B-T2-EN',
          dryRun: true,
          nowIso: '2026-12-04T10:00:00.000Z',
        }),
      });
      assert.equal(t2WebRes.status, 200);
      const t2WebData = (await t2WebRes.json()) as { touch: { id: string } };
      repos.touches.update(t2WebData.touch.id, { threadId: null });

      const t3WebRenderRes = await fetch(`${started.url}/api/touches/render`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: started.url },
        body: JSON.stringify({
          leadId: 'LEAD-SMP-1',
          mailboxId: 'MBX-SAMPLE-1',
          templateId: 'TPL-SMP-B-T3-EN',
          dryRun: true,
          nowIso: '2026-12-08T10:00:00.000Z',
        }),
      });
      assert.equal(t3WebRenderRes.status, 200);
      const t3WebRenderData = (await t3WebRenderRes.json()) as {
        rendered: { threadId: string | null };
        policyResult: { allowed: boolean };
      };
      assert.equal(t3WebRenderData.policyResult.allowed, true);
      assert.equal(t3WebRenderData.rendered.threadId, t1WebData.touch.threadId);

      const t3WebDispatchRes = await fetch(`${started.url}/api/touches/dispatch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: started.url },
        body: JSON.stringify({
          leadId: 'LEAD-SMP-1',
          mailboxId: 'MBX-SAMPLE-1',
          templateId: 'TPL-SMP-B-T3-EN',
          dryRun: true,
          nowIso: '2026-12-08T10:00:00.000Z',
        }),
      });
      assert.equal(t3WebDispatchRes.status, 200);
      const t3WebDispatchData = (await t3WebDispatchRes.json()) as {
        ok: boolean;
        touch: { status: string; threadId: string | null };
      };
      assert.equal(t3WebDispatchData.ok, true);
      assert.equal(t3WebDispatchData.touch.status, 'DRY_RUN_SENT');
      assert.equal(t3WebDispatchData.touch.threadId, t1WebData.touch.threadId);
    } finally {
      await new Promise<void>((resolveClose) => started.server.close(() => resolveClose()));
      db.close();
    }
  });

  it('executes full synthetic dry-run-verify CLI pipeline with zero real network calls', async () => {
    const report = await runDryRunVerify();
    assert.equal(report.ok, true);
    assert.equal(report.steps.oceanNarrowing.itarExcluded, true);
    assert.equal(report.steps.policyEngineChecks.freeWebmailBlocked, true);
    assert.equal(report.steps.policyEngineChecks.primaryDomainBlocked, true);
    assert.equal(report.steps.policyEngineChecks.missingTriggerBlocked, true);
    assert.equal(report.steps.policyEngineChecks.aiSlopBlocked, true);
    assert.equal(report.steps.policyEngineChecks.dailyWarmupLimitBlocked, true);
    assert.equal(report.steps.dryRunAndSuppression.suppressedLeadBlocked, true);
    assert.equal(report.steps.mcpInMemoryRoundtrip.toolsCount, 9);
    assert.equal(report.steps.mcpInMemoryRoundtrip.resourcesCount, 3);
    assert.equal(report.steps.mcpInMemoryRoundtrip.dispatchedDryRunOk, true);
    assert.equal(report.steps.mcpInMemoryRoundtrip.inboundAutoSuppressed, true);

    const out: string[] = [];
    const err: string[] = [];
    const exitCode = await runCli(['dry-run-verify'], {
      stdout: (m) => out.push(m),
      stderr: (m) => err.push(m),
    });
    assert.equal(exitCode, 0);
    assert.equal(err.length, 0);
    const parsed = JSON.parse(out.join('\n')) as { ok: boolean };
    assert.equal(parsed.ok, true);
  });

  it('supports CLI init, import-sample, domain add/verify, and diagnostics on temp DB', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'cdcrm-cli-test-'));
    const dbFile = join(tempDir, 'test.db');

    try {
      const stdoutLines: string[] = [];
      const stderrLines: string[] = [];
      const io = {
        stdout: (m: string) => stdoutLines.push(m),
        stderr: (m: string) => stderrLines.push(m),
      };

      assert.equal(await runCli(['init', '--db', dbFile], io), 0);
      assert.equal(await runCli(['import-sample', '--db', dbFile], io), 0);
      assert.equal(
        await runCli(
          [
            'domain',
            'add',
            '--db',
            dbFile,
            '--domain',
            'cli-outreach.example',
            '--address',
            '742 Evergreen Terrace',
          ],
          io,
        ),
        0,
      );
      assert.equal(
        await runCli(
          ['domain', 'verify', '--db', dbFile, '--domain', 'cli-outreach.example', '--spf', '--dkim', '--dmarc'],
          io,
        ),
        0,
      );
      assert.equal(await runCli(['diagnostics', '--db', dbFile], io), 0);
      assert.equal(stderrLines.length, 0);
      const lastDiag = JSON.parse(stdoutLines[stdoutLines.length - 1]!) as {
        counts: { campaigns: number; domains: number };
      };
      assert.equal(lastDiag.counts.campaigns, 2);
      assert.ok(lastDiag.counts.domains >= 2);

      // Verify CLI sequence render supports --provider and Day 7 Touch 3 thread fallback
      const cliDb = openDatabase(dbFile);
      try {
        const cliRepos = createRepositories(cliDb);
        cliRepos.mailboxes.upsert({
          id: 'MBX-CLI-GMAIL',
          domainId: 'DOM-SAMPLE-OUTREACH',
          emailAddress: 'cli@outreach.founder-lab.example',
          displayName: 'CLI Sender',
          senderIdentityLine: 'CLI Sender | @clisender',
          providerType: 'GMAIL_OAUTH2_API',
          status: 'ACTIVE',
        });
        cliRepos.touches.create({
          id: 'TCH-CLI-1',
          leadId: 'LEAD-SMP-1',
          campaignId: 'SAMPLE-MODE-B',
          mailboxId: 'MBX-CLI-GMAIL',
          templateId: 'TPL-SMP-B-T1-EN',
          touchNumber: 1,
          channel: DISCOVERY_CHANNELS.COLD_EMAIL,
          language: LANGUAGES.EN,
          renderedSubject: 'Quick question',
          renderedBody: 'Hi Elena',
          threadId: 'thr-cli-1',
          providerMessageId: '<msg-cli-1@outreach.founder-lab.example>',
          transportMode: 'GMAIL_OAUTH2_API',
          status: 'SENT',
          sentAt: '2026-12-01T10:00:00.000Z',
        });
        cliRepos.touches.create({
          id: 'TCH-CLI-2',
          leadId: 'LEAD-SMP-1',
          campaignId: 'SAMPLE-MODE-B',
          mailboxId: 'MBX-CLI-GMAIL',
          templateId: 'TPL-SMP-B-T2-EN',
          touchNumber: 2,
          channel: DISCOVERY_CHANNELS.COLD_EMAIL,
          language: LANGUAGES.EN,
          renderedSubject: 'Re: Quick question',
          renderedBody: 'Bump',
          threadId: null,
          providerMessageId: '<msg-cli-2@outreach.founder-lab.example>',
          transportMode: 'GMAIL_OAUTH2_API',
          status: 'SENT',
          sentAt: '2026-12-04T10:00:00.000Z',
        });
      } finally {
        cliDb.close();
      }

      const renderOut: string[] = [];
      const renderErr: string[] = [];
      const renderCode = await runCli(
        [
          'sequence',
          'render',
          '--db',
          dbFile,
          '--lead',
          'LEAD-SMP-1',
          '--mailbox',
          'MBX-CLI-GMAIL',
          '--template',
          'TPL-SMP-B-T3-EN',
          '--provider',
          'GMAIL_OAUTH2_API',
          '--now',
          '2026-12-08T10:00:00.000Z',
        ],
        { stdout: (m) => renderOut.push(m), stderr: (m) => renderErr.push(m) },
      );
      assert.equal(renderErr.length, 0);
      assert.equal(renderCode, 0);
      const renderedCli = JSON.parse(renderOut.join('\n')) as {
        transportMode: string;
        rendered: { threadId: string | null };
        policyResult: { allowed: boolean };
      };
      assert.equal(renderedCli.transportMode, 'GMAIL_OAUTH2_API');
      assert.equal(renderedCli.policyResult.allowed, true);
      assert.equal(renderedCli.rendered.threadId, 'thr-cli-1');
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('allows explicitly configured private proxy/Tailscale hostnames via allowedHosts while still blocking foreign hosts/origins', async () => {
    const db = openDatabase(':memory:');
    importSamplePack(db, getSamplePackPath());
    const started = await startCrmWebServer(db, {
      host: '127.0.0.1',
      port: 0,
      allowedHosts: ['crm-node.example.ts.net'],
    });
    const sendRaw = (
      method: string,
      path: string,
      headers: Record<string, string>,
      body?: string,
    ): Promise<number> =>
      new Promise((resolveStatus, reject) => {
        const req = http.request(
          { hostname: '127.0.0.1', port: started.port, method, path, headers },
          (res) => {
            res.resume();
            res.on('end', () => resolveStatus(res.statusCode ?? 0));
          },
        );
        req.on('error', reject);
        if (body) req.write(body);
        req.end();
      });

    try {
      const okHealth = await sendRaw('GET', '/api/health', {
        Host: 'crm-node.example.ts.net:4310',
      });
      assert.equal(okHealth, 200);

      const blockedHost = await sendRaw('GET', '/api/health', {
        Host: 'evil.example:4310',
      });
      assert.equal(blockedHost, 403);

      const payload = JSON.stringify({
        email: 'optout-ts@example.com',
        reason: SUPPRESSION_REASONS.MANUAL_DO_NOT_CONTACT,
      });
      const okPost = await sendRaw(
        'POST',
        '/api/suppression',
        {
          Host: 'crm-node.example.ts.net:4310',
          Origin: 'https://crm-node.example.ts.net:4310',
          'Content-Type': 'application/json',
          'Content-Length': String(Buffer.byteLength(payload)),
        },
        payload,
      );
      assert.equal(okPost, 201);

      const blockedOrigin = await sendRaw(
        'POST',
        '/api/suppression',
        {
          Host: 'crm-node.example.ts.net:4310',
          Origin: 'https://evil.example',
          'Content-Type': 'application/json',
          'Content-Length': String(Buffer.byteLength(payload)),
        },
        payload,
      );
      assert.equal(blockedOrigin, 403);
    } finally {
      await new Promise<void>((resolve) => started.server.close(() => resolve()));
      db.close();
    }
  });
});
