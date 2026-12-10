import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import {
  BUYER_ROLES,
  CustomSmtpTransport,
  DISCOVERY_CHANNELS,
  DryRunTransport,
  GmailOAuth2Transport,
  LANGUAGES,
  LEAD_STAGES,
  TOUCH_STATUSES,
  createRepositories,
  importSamplePack,
  openDatabase,
  reserveAndDispatch,
  runCli,
  runDryRunVerify,
} from '../src/index.ts';
import { COHORT_TYPES } from '../src/types/domain.ts';

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(THIS_DIR, '..');
const SAMPLE_PACK_PATH = resolve(PROJECT_ROOT, 'samples/campaigns/sample-pack.json');
const DIST_CLI_PATH = resolve(PROJECT_ROOT, 'dist/cli.js');

function collectFilesRecursive(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      results.push(...collectFilesRecursive(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

describe('Gate 1 Acceptance: R1 Open-Source MIT Repo, R2 Multi-Touch & CLI, R3 ToS & Compiled Dist', () => {
  it('R1: satisfies MIT open-source repository structure, documentation, and secrets hygiene', () => {
    const license = readFileSync(resolve(PROJECT_ROOT, 'LICENSE'), 'utf8');
    assert.match(license, /MIT License/);
    assert.match(license, /Permission is hereby granted, free of charge/);

    const gitignore = readFileSync(resolve(PROJECT_ROOT, '.gitignore'), 'utf8');
    for (const ignored of ['node_modules/', 'dist/', '.env', '*.db']) {
      assert.ok(gitignore.includes(ignored), `.gitignore missing ${ignored}`);
    }

    const envExample = readFileSync(resolve(PROJECT_ROOT, '.env.example'), 'utf8');
    assert.match(envExample, /CRM_TRANSPORT=DRY_RUN/);
    assert.match(envExample, /CRM_WEB_HOST=127\.0\.0\.1/);
    assert.match(envExample, /ALLOW_AI_DRAFTING=false/);
    assert.match(envExample, /GEMINI_DPA_ZDR_CONFIRMED=false/);
    assert.match(envExample, /^GMAIL_OAUTH_ACCESS_TOKEN=\s*$/m);
    assert.match(envExample, /^SMTP_PASS=\s*$/m);
    assert.match(envExample, /^GEMINI_API_KEY=\s*$/m);

    for (const docPath of [
      'README.md',
      'docs/ARCHITECTURE.md',
      'docs/TOS_COMPLIANCE.md',
      'docs/MCP_INTEGRATION.md',
      'docs/GUIDE.es.md',
    ]) {
      const fullPath = resolve(PROJECT_ROOT, docPath);
      assert.equal(existsSync(fullPath), true, `Missing required doc: ${docPath}`);
      assert.ok(readFileSync(fullPath, 'utf8').trim().length > 200, `Doc too short: ${docPath}`);
    }

    // Zero internal agent files or live secrets/DB artifacts in repo root
    for (const forbidden of ['AGENTS.md', 'GEMINI.md', '.env']) {
      assert.equal(
        existsSync(resolve(PROJECT_ROOT, forbidden)),
        false,
        `Forbidden artifact present in repo root: ${forbidden}`,
      );
    }
    const rootEntries = readdirSync(PROJECT_ROOT);
    assert.equal(
      rootEntries.some((name) => /\.db(-wal|-shm)?$/i.test(name)),
      false,
      'SQLite database artifact should not exist in repo root',
    );

    // Zero hardcoded secret tokens or local user home paths in deliverable files
    const deliverableFiles = [
      resolve(PROJECT_ROOT, 'README.md'),
      resolve(PROJECT_ROOT, '.env.example'),
      ...collectFilesRecursive(resolve(PROJECT_ROOT, 'src')),
      ...collectFilesRecursive(resolve(PROJECT_ROOT, 'docs')),
      ...collectFilesRecursive(resolve(PROJECT_ROOT, 'samples')),
    ];
    const secretPattern =
      /(AIza[0-9A-Za-z_-]{20,}|ya29\.[0-9A-Za-z_-]{15,}|ghp_[0-9A-Za-z]{20,}|sk-[0-9A-Za-z]{20,}|BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY)/;
    const localHomePattern = /(?:\/home\/[a-zA-Z0-9._-]+|\/Users\/[a-zA-Z0-9._-]+)/;

    for (const file of deliverableFiles) {
      const content = readFileSync(file, 'utf8');
      assert.equal(secretPattern.test(content), false, `Potential hardcoded secret in ${file}`);
      assert.equal(localHomePattern.test(content), false, `Hardcoded local home path in ${file}`);
    }
  });

  it('R2: executes full 5-touch bilingual sniper lifecycle (Day 0 -> 3 -> 7 -> 14 -> Post-Call Touch 5)', async () => {
    const db = openDatabase(':memory:');
    importSamplePack(db, SAMPLE_PACK_PATH);
    const repos = createRepositories(db);

    const lead = repos.leads.upsert({
      id: 'LEAD-ACC-5TOUCH',
      campaignId: 'SAMPLE-MODE-B',
      oceanId: 'OCN-SMP-SNIPER',
      companyName: 'Sierra Aerospace Tooling',
      region: 'US',
      language: LANGUAGES.EN,
      contactName: 'Rachel Kim',
      contactTitle: 'VP Supply Chain',
      contactEmail: 'rachel.kim@sierra-tooling.example',
      buyerRole: BUYER_ROLES.ECONOMIC_BUYER,
      channel: DISCOVERY_CHANNELS.COLD_EMAIL,
      publicTrigger: 'Hiring NetSuite Trade Compliance Lead in Phoenix',
      minedJargon: 'multi-broker entry reconciliation',
    });

    const tpl4 = repos.templates.upsert({
      id: 'TPL-ACC-T4-LI',
      campaignId: 'SAMPLE-MODE-B',
      touchNumber: 4,
      dayOffset: 14,
      channel: DISCOVERY_CHANNELS.LINKEDIN,
      language: LANGUAGES.EN,
      cohortTarget: COHORT_TYPES.PRIMARY_ICP,
      subjectTemplate: 'LinkedIn follow-up for {{first_name}}',
      bodyTemplate:
        'Hi {{first_name}}, shared a quick note on {{mined_jargon}} at {{company_name}} — happy to compare notes.\n\n{{sender_name}}\n{{physical_address}}\nReply "opt out" anytime.',
      requiresTrigger: false,
      allowExternalLinks: false,
      maxWords: 120,
    });

    const dryRun = new DryRunTransport();
    const day0 = new Date('2026-12-01T10:00:00.000Z');
    const day3 = new Date('2026-12-04T10:00:00.000Z');
    const day11 = new Date('2026-12-11T10:00:00.000Z');
    const day25 = new Date('2026-12-25T10:00:00.000Z');
    const day26 = new Date('2026-12-26T10:00:00.000Z');

    // Touch 1 (Day 0)
    const t1 = await reserveAndDispatch(db, {
      leadId: lead.id,
      mailboxId: 'MBX-SAMPLE-1',
      templateId: 'TPL-SMP-B-T1-EN',
      transport: dryRun,
      now: day0,
    });
    assert.equal(t1.ok, true);
    assert.equal(t1.touch.status, TOUCH_STATUSES.DRY_RUN_SENT);
    assert.equal(repos.leads.getById(lead.id)?.stage, LEAD_STAGES.TOUCH_1_SENT);

    // Touch 2 (Day 3, same thread)
    const t2 = await reserveAndDispatch(db, {
      leadId: lead.id,
      mailboxId: 'MBX-SAMPLE-1',
      templateId: 'TPL-SMP-B-T2-EN',
      transport: dryRun,
      now: day3,
    });
    assert.equal(t2.ok, true);
    assert.equal(t2.touch.threadId, t1.touch.threadId);
    assert.equal(t2.touch.inReplyTo, t1.touch.providerMessageId);
    assert.equal(repos.leads.getById(lead.id)?.stage, LEAD_STAGES.TOUCH_2_SENT);

    // Touch 3 (Day 7 from Touch 2, same thread)
    const t3 = await reserveAndDispatch(db, {
      leadId: lead.id,
      mailboxId: 'MBX-SAMPLE-1',
      templateId: 'TPL-SMP-B-T3-EN',
      transport: dryRun,
      now: day11,
    });
    assert.equal(t3.ok, true);
    assert.equal(t3.touch.threadId, t2.touch.threadId);
    assert.equal(t3.touch.inReplyTo, t2.touch.providerMessageId);
    assert.equal(repos.leads.getById(lead.id)?.stage, LEAD_STAGES.TOUCH_3_SENT);

    // Touch 4 (Day 14 from Touch 3, alternate LinkedIn channel)
    const t4 = await reserveAndDispatch(db, {
      leadId: lead.id,
      mailboxId: 'MBX-SAMPLE-1',
      templateId: tpl4.id,
      transport: dryRun,
      now: day25,
    });
    assert.equal(t4.ok, true);
    assert.equal(t4.touch.channel, DISCOVERY_CHANNELS.LINKEDIN);
    assert.equal(repos.leads.getById(lead.id)?.stage, LEAD_STAGES.TOUCH_4_SENT);

    // Touch 5 blocked before interview, then allowed after interview
    const t5Blocked = await reserveAndDispatch(db, {
      leadId: lead.id,
      mailboxId: 'MBX-SAMPLE-1',
      templateId: 'TPL-SMP-B-T5-EN',
      transport: dryRun,
      now: day26,
    });
    assert.equal(t5Blocked.ok, false);
    assert.equal(t5Blocked.blockedByPolicy, true);
    assert.ok(
      t5Blocked.policyResult.violations.some((v) => v.code === 'TOUCH_5_REQUIRES_INTERVIEW'),
    );

    repos.leads.updateStage(lead.id, LEAD_STAGES.INTERVIEWED);
    const t5Ok = await reserveAndDispatch(db, {
      leadId: lead.id,
      mailboxId: 'MBX-SAMPLE-1',
      templateId: 'TPL-SMP-B-T5-EN',
      transport: dryRun,
      now: day26,
    });
    assert.equal(t5Ok.ok, true);
    assert.equal(t5Ok.touch.touchNumber, 5);
    assert.equal(t5Ok.touch.status, TOUCH_STATUSES.DRY_RUN_SENT);

    db.close();
  });

  it('R2/R3: executes CLI ocean, scorecard, sequence, and inbound commands end-to-end offline', async () => {
    const tempDir = mkdtempSync(join(tmpdir(), 'cdcrm-acc-cli-'));
    const dbFile = join(tempDir, 'acceptance.db');

    try {
      const stdout: string[] = [];
      const stderr: string[] = [];
      const io = {
        stdout: (m: string) => stdout.push(m),
        stderr: (m: string) => stderr.push(m),
      };

      assert.equal(await runCli(['init', '--db', dbFile], io), 0);
      assert.equal(await runCli(['import-sample', '--db', dbFile], io), 0);

      assert.equal(await runCli(['ocean', 'list', '--db', dbFile, '--campaign', 'SAMPLE-MODE-B'], io), 0);
      const listOut = JSON.parse(stdout[stdout.length - 1]!) as { count: number };
      assert.ok(listOut.count >= 4);

      assert.equal(
        await runCli(
          [
            'ocean',
            'narrow',
            '--db',
            dbFile,
            '--campaign',
            'SAMPLE-MODE-B',
            '--parent',
            'OCN-SMP-SNIPER',
            '--name',
            'CLI ES Mexico Sniper Batch',
            '--level',
            'SNIPER_BATCH',
            '--region',
            'MX',
            '--lang',
            'ES',
            '--exclude-itar',
          ],
          io,
        ),
        0,
      );
      const narrowOut = JSON.parse(stdout[stdout.length - 1]!) as { movedLeadCount: number };
      assert.equal(narrowOut.movedLeadCount, 1);

      assert.equal(await runCli(['ocean', 'stats', '--db', dbFile, '--campaign', 'SAMPLE-MODE-B'], io), 0);
      const statsOut = JSON.parse(stdout[stdout.length - 1]!) as { primaryInterviewsValid: number };
      assert.equal(statsOut.primaryInterviewsValid, 2);

      assert.equal(
        await runCli(['campaign', 'scorecard', '--db', dbFile, '--campaign', 'SAMPLE-MODE-B'], io),
        0,
      );
      const scOut = JSON.parse(stdout[stdout.length - 1]!) as {
        metrics: { primaryInterviewsValid: number };
        partnerCohort: { validInterviews: number };
      };
      assert.equal(scOut.metrics.primaryInterviewsValid, 2);
      assert.equal(scOut.partnerCohort.validInterviews, 1);

      // Render + Dispatch Spanish Touch 1 in DRY_RUN
      assert.equal(
        await runCli(
          [
            'sequence',
            'render',
            '--db',
            dbFile,
            '--lead',
            'LEAD-SMP-2',
            '--mailbox',
            'MBX-SAMPLE-1',
            '--template',
            'TPL-SMP-B-T1-ES',
          ],
          io,
        ),
        0,
      );
      const renderOut = JSON.parse(stdout[stdout.length - 1]!) as {
        policyResult: { allowed: boolean };
        rendered: { body: string };
      };
      assert.equal(renderOut.policyResult.allowed, true);
      assert.ok(renderOut.rendered.body.includes('Anexo 24'));

      assert.equal(
        await runCli(
          [
            'sequence',
            'dispatch',
            '--db',
            dbFile,
            '--lead',
            'LEAD-SMP-2',
            '--mailbox',
            'MBX-SAMPLE-1',
            '--template',
            'TPL-SMP-B-T1-ES',
          ],
          io,
        ),
        0,
      );
      const dispatchOut = JSON.parse(stdout[stdout.length - 1]!) as {
        ok: boolean;
        touch: { status: string };
      };
      assert.equal(dispatchOut.ok, true);
      assert.equal(dispatchOut.touch.status, TOUCH_STATUSES.DRY_RUN_SENT);

      // Inbound ES opt-out via CLI suppresses future dispatches
      assert.equal(
        await runCli(
          [
            'inbound',
            'process',
            '--db',
            dbFile,
            '--from',
            'cmendoza@bajio-industrial.example',
            '--body',
            'No gracias, darme de baja',
            '--lead',
            'LEAD-SMP-2',
          ],
          io,
        ),
        0,
      );
      const inboundOut = JSON.parse(stdout[stdout.length - 1]!) as { autoSuppressed: boolean };
      assert.equal(inboundOut.autoSuppressed, true);

      assert.equal(stderr.length, 0);
    } finally {
      rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('R3: fails closed when live credentials are absent and runs dry-run-verify with zero network fetch', async () => {
    const db = openDatabase(':memory:');
    importSamplePack(db, SAMPLE_PACK_PATH);
    const repos = createRepositories(db);
    const domain = repos.domains.getByName('outreach.founder-lab.example')!;
    const mailbox = repos.mailboxes.getById('MBX-SAMPLE-1')!;
    const lead = repos.leads.getById('LEAD-SMP-1')!;

    // Live Gmail & SMTP transports fail closed when credentials/host are missing
    const gmailNoCreds = new GmailOAuth2Transport({ accessToken: '' });
    const gmailRes = await gmailNoCreds.send({
      touchId: 'T-NO-CREDS-1',
      campaignId: 'SAMPLE-MODE-B',
      leadId: lead.id,
      mailbox,
      domain,
      toEmail: lead.contactEmail!,
      toName: lead.contactName,
      subject: 'Test',
      body: 'Body',
      inReplyTo: null,
      threadId: null,
      references: null,
      listUnsubscribeEmail: mailbox.emailAddress,
      now: new Date('2026-12-09T12:00:00.000Z'),
    });
    assert.equal(gmailRes.ok, false);
    assert.equal(gmailRes.errorCode, 'MISSING_OAUTH_TOKEN');

    const smtpNoHost = new CustomSmtpTransport({ host: '' });
    const smtpRes = await smtpNoHost.send({
      touchId: 'T-NO-CREDS-2',
      campaignId: 'SAMPLE-MODE-B',
      leadId: lead.id,
      mailbox,
      domain,
      toEmail: lead.contactEmail!,
      toName: lead.contactName,
      subject: 'Test',
      body: 'Body',
      inReplyTo: null,
      threadId: null,
      references: null,
      listUnsubscribeEmail: mailbox.emailAddress,
      now: new Date('2026-12-09T12:00:00.000Z'),
    });
    assert.equal(smtpRes.ok, false);
    assert.equal(smtpRes.errorCode, 'MISSING_SMTP_HOST');
    db.close();

    // Stub globalThis.fetch to prove runDryRunVerify makes zero network requests
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () => {
      throw new Error('Network calls are forbidden during dry-run verification');
    };
    try {
      const report = await runDryRunVerify();
      assert.equal(report.ok, true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it('R3: runs compiled dist/cli.js dry-run-verify and dist/cli.js mcp over stdio cleanly', async (t) => {
    if (!existsSync(DIST_CLI_PATH)) {
      t.skip('dist/cli.js not built yet; run npm run build first');
      return;
    }

    const dryOut = execFileSync(process.execPath, [DIST_CLI_PATH, 'dry-run-verify'], {
      cwd: PROJECT_ROOT,
      encoding: 'utf8',
    });
    const parsedDry = JSON.parse(dryOut) as {
      ok: boolean;
      steps: { mcpInMemoryRoundtrip: { toolsCount: number; resourcesCount: number } };
    };
    assert.equal(parsedDry.ok, true);
    assert.equal(parsedDry.steps.mcpInMemoryRoundtrip.toolsCount, 9);
    assert.equal(parsedDry.steps.mcpInMemoryRoundtrip.resourcesCount, 3);

    // Real stdio MCP subprocess test against compiled dist/cli.js mcp with temp DB
    const tempDir = mkdtempSync(join(tmpdir(), 'cdcrm-mcp-stdio-'));
    const dbFile = join(tempDir, 'mcp-stdio.db');
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [DIST_CLI_PATH, 'mcp', '--db', dbFile],
      cwd: PROJECT_ROOT,
      stderr: 'pipe',
    });
    const client = new Client({ name: 'acceptance-stdio-client', version: '0.1.0' });

    try {
      await client.connect(transport);
      const tools = await client.listTools();
      const resources = await client.listResources();
      assert.equal(tools.tools.length, 9);
      assert.equal(resources.resources.length, 3);

      const tosRes = await client.readResource({ uri: 'crm://compliance/tos-policy' });
      assert.equal(tosRes.contents.length, 1);
      const tosText = (tosRes.contents[0] as { text?: string }).text ?? '{}';
      const tosJson = JSON.parse(tosText) as { defaultTransport: string };
      assert.equal(tosJson.defaultTransport, 'DRY_RUN');
    } finally {
      await client.close();
      await transport.close();
      rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
