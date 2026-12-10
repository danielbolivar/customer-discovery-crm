import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { openDatabase, withImmediateTransaction } from '../src/db/client.ts';
import { createRepositories } from '../src/db/repositories.ts';
import { initializeSchema, SCHEMA_TABLES } from '../src/db/schema.ts';
import {
  BUYER_ROLES,
  CAMPAIGN_MODES,
  CAMPAIGN_STATUSES,
  COHORT_TYPES,
  DISCOVERY_CHANNELS,
  DOMAIN_STATUSES,
  EXPERIMENT_STATUSES,
  EXPERIMENT_TYPES,
  INBOUND_CLASSIFICATIONS,
  LANGUAGES,
  LEAD_STAGES,
  MAILBOX_STATUSES,
  OCEAN_LEVELS,
  OCEAN_STATUSES,
  SIGNAL_VERDICTS,
  SUPPRESSION_REASONS,
  TOUCH_STATUSES,
  TRANSPORT_PROVIDERS,
} from '../src/types/domain.ts';

describe('M1 Foundation: SQLite schema, repositories, and SDK/Zod compatibility', () => {
  it('initializes all 12 tables idempotently with WAL mode and foreign keys', () => {
    const tmpDir = mkdtempSync(join(tmpdir(), 'cdc-m1-'));
    try {
      const dbPath = join(tmpDir, 'crm.db');
      const db = openDatabase(dbPath);
      initializeSchema(db); // second call must be a no-op

      const modeRow = db.prepare('PRAGMA journal_mode;').get() as { journal_mode: string };
      assert.equal(modeRow.journal_mode.toLowerCase(), 'wal');

      const fkRow = db.prepare('PRAGMA foreign_keys;').get() as { foreign_keys: number };
      assert.equal(fkRow.foreign_keys, 1);

      const tables = db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name ASC",
        )
        .all() as Array<{ name: string }>;
      const tableNames = tables.map((t) => t.name);

      for (const expectedTable of SCHEMA_TABLES) {
        assert.ok(tableNames.includes(expectedTable), `Missing table: ${expectedTable}`);
      }

      db.close();
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('supports full CRUD across all 12 tables and enforces cohort_type invariant', () => {
    const db = openDatabase(':memory:');
    const repos = createRepositories(db);

    const campaign = repos.campaigns.upsert({
      id: 'CAMP-001',
      name: 'CustomsOS Mode B',
      mode: CAMPAIGN_MODES.MODE_B,
      status: CAMPAIGN_STATUSES.RUNNING,
      linkedIdeaId: 'IDEA-001',
      wedgeSummary: 'BOM-to-Origin-to-Drawback',
      redTeamProhibitions: ['No live 8-10 digit HTS auto-classification'],
      targetAcvMinUsd: 24000,
      targetAcvMaxUsd: 75000,
      targetPrimaryN: 15,
      targetPartnerN: 5,
      minRegions: 2,
      scorecardOverrides: {
        targetN: 15,
        pain4MinPct: 60,
        excludeItarEarFromExperiments: true,
      },
    });
    assert.equal(campaign.id, 'CAMP-001');
    assert.equal(campaign.scorecardOverrides?.pain4MinPct, 60);

    const broadOcean = repos.oceans.upsert({
      id: 'OCN-BROAD',
      campaignId: campaign.id,
      name: 'Global Importers & Trade Compliance',
      level: OCEAN_LEVELS.BROAD_OCEAN,
      status: OCEAN_STATUSES.EXPLORING,
      regionScope: ['US', 'MX', 'EU'],
      languages: [LANGUAGES.EN, LANGUAGES.ES],
      estimatedAccounts: 5000,
    });
    const childOcean = repos.oceans.upsert({
      id: 'OCN-WEDGE',
      parentId: broadOcean.id,
      campaignId: campaign.id,
      name: 'Nearshoring IMMEX/USMCA Mid-Market',
      level: OCEAN_LEVELS.WEDGE_COHORT,
      status: OCEAN_STATUSES.ACTIVE_SNIPER,
      regionScope: ['MX', 'US'],
      languages: [LANGUAGES.ES, LANGUAGES.EN],
      narrowingRationale: 'High BOM/origin mismatch urgency',
    });
    assert.equal(childOcean.parentId, broadOcean.id);
    assert.equal(repos.oceans.list(campaign.id).length, 2);

    const icpLead = repos.leads.upsert({
      id: 'LEAD-1',
      campaignId: campaign.id,
      oceanId: childOcean.id,
      companyName: 'Acme Hardware',
      companySizeEmployees: 180,
      region: 'US',
      language: LANGUAGES.EN,
      contactName: 'Jane Doe',
      contactTitle: 'Global Trade Compliance Director',
      contactEmail: 'Jane.Doe@acme.example',
      buyerRole: BUYER_ROLES.CHAMPION,
      channel: DISCOVERY_CHANNELS.COLD_EMAIL,
      publicTrigger: 'Hiring Trade Compliance Manager (USMCA/Drawback)',
      icpTags: ['usmca', 'drawback'],
    });
    assert.equal(icpLead.cohortType, COHORT_TYPES.PRIMARY_ICP);
    assert.equal(icpLead.contactFirstName, 'Jane');
    assert.equal(icpLead.contactEmail, 'jane.doe@acme.example');

    const partnerLead = repos.leads.upsert({
      id: 'LEAD-PARTNER',
      campaignId: campaign.id,
      oceanId: childOcean.id,
      companyName: 'Borderline Customs Brokers',
      region: 'MX',
      language: LANGUAGES.ES,
      buyerRole: BUYER_ROLES.CHANNEL_PARTNER,
      channel: DISCOVERY_CHANNELS.LINKEDIN,
      publicTrigger: 'Licensed Customs Broker expanding Monterrey desk',
    });
    assert.equal(partnerLead.cohortType, COHORT_TYPES.CHANNEL_PARTNER);

    const domain = repos.domains.upsert({
      id: 'DOM-1',
      domain: 'outreach.founder-lab.example',
      isPrimaryCorporateDomain: false,
      isFreeWebmail: false,
      spfVerified: true,
      dkimVerified: true,
      dmarcVerified: true,
      dailyDomainLimit: 40,
      physicalAddress: 'Av. Reforma 100, CDMX',
      status: DOMAIN_STATUSES.ACTIVE,
    });
    const mailbox = repos.mailboxes.upsert({
      id: 'MBX-1',
      domainId: domain.id,
      emailAddress: 'founder@outreach.founder-lab.example',
      displayName: 'Alex Founder',
      senderIdentityLine: 'Alex Founder | LinkedIn: @alexfounder',
      providerType: TRANSPORT_PROVIDERS.DRY_RUN,
      dailyLimit: 25,
      hourlyLimit: 6,
      warmupEnabled: true,
      status: MAILBOX_STATUSES.ACTIVE,
    });
    assert.equal(mailbox.domainId, domain.id);

    const template = repos.templates.upsert({
      id: 'TPL-1',
      campaignId: campaign.id,
      touchNumber: 1,
      dayOffset: 0,
      channel: DISCOVERY_CHANNELS.COLD_EMAIL,
      language: LANGUAGES.EN,
      cohortTarget: COHORT_TYPES.PRIMARY_ICP,
      subjectTemplate: 'Question on {{public_trigger}} at {{company_name}}',
      bodyTemplate: 'Hi {{first_name}}, saw {{public_trigger}}.',
      requiresTrigger: true,
      allowExternalLinks: false,
      maxWords: 160,
    });
    assert.equal(
      repos.templates.find({
        campaignId: campaign.id,
        touchNumber: 1,
        language: LANGUAGES.EN,
        cohortTarget: COHORT_TYPES.PRIMARY_ICP,
      })?.id,
      template.id,
    );

    const touch = repos.touches.create({
      id: 'TCH-1',
      leadId: icpLead.id,
      campaignId: campaign.id,
      mailboxId: mailbox.id,
      templateId: template.id,
      touchNumber: 1,
      channel: DISCOVERY_CHANNELS.COLD_EMAIL,
      language: LANGUAGES.EN,
      renderedSubject: 'Question on hiring at Acme Hardware',
      renderedBody: 'Hi Jane, saw hiring.',
      transportMode: TRANSPORT_PROVIDERS.DRY_RUN,
      status: TOUCH_STATUSES.DRY_RUN_SENT,
      sentAt: '2026-12-09T10:00:00.000Z',
    });
    assert.equal(touch.status, TOUCH_STATUSES.DRY_RUN_SENT);

    // Dry-run quota isolation check
    assert.equal(
      repos.touches.countSentSince({
        mailboxId: mailbox.id,
        transportMode: TRANSPORT_PROVIDERS.DRY_RUN,
        sinceIso: '2026-12-09T00:00:00.000Z',
      }),
      1,
    );
    assert.equal(
      repos.touches.countSentSince({
        mailboxId: mailbox.id,
        transportMode: TRANSPORT_PROVIDERS.GMAIL_OAUTH2_API,
        sinceIso: '2026-12-09T00:00:00.000Z',
      }),
      0,
    );

    repos.suppressions.add({
      email: 'optout@blocked.example',
      reason: SUPPRESSION_REASONS.OPT_OUT_REPLY,
      sourceText: 'no thanks',
    });
    assert.equal(repos.suppressions.isSuppressed('OPTOUT@blocked.example'), true);
    assert.equal(repos.suppressions.isSuppressed('other@blocked.example'), false);

    repos.suppressions.add({
      email: '@entire-domain-block.example',
      domain: 'entire-domain-block.example',
      reason: SUPPRESSION_REASONS.MANUAL_DO_NOT_CONTACT,
    });
    assert.equal(repos.suppressions.isSuppressed('anyone@entire-domain-block.example'), true);

    const inbound = repos.inbound.create({
      leadId: icpLead.id,
      touchId: touch.id,
      fromEmail: 'jane.doe@acme.example',
      subject: 'Re: Question',
      bodySnippet: 'Thursday 10am works',
      classification: INBOUND_CLASSIFICATIONS.POSITIVE_BOOKING,
      autoSuppressed: false,
    });
    assert.equal(inbound.classification, INBOUND_CLASSIFICATIONS.POSITIVE_BOOKING);

    const interview = repos.interviews.create({
      campaignId: campaign.id,
      oceanId: childOcean.id,
      leadId: icpLead.id,
      language: LANGUAGES.EN,
      region: 'US',
      channel: DISCOVERY_CHANNELS.COLD_EMAIL,
      buyerRole: BUYER_ROLES.CHAMPION,
      signalVerdict: SIGNAL_VERDICTS.VALID_SIGNAL,
      painScore: 4,
      commitmentLevel: 3,
      statusQuoAnnualCostUsd: 120000,
      verbatimQuotes: ['We reconcile BOM origins manually in Excel every month'],
    });
    assert.equal(interview.painScore, 4);

    const exp = repos.experiments.upsert({
      id: 'EXP-001',
      campaignId: campaign.id,
      leadId: icpLead.id,
      experimentType: EXPERIMENT_TYPES.SHADOW_AUDIT,
      mutualNdaSigned: true,
      itarEarCleared: true,
      phiCleared: true,
      zeroPublicLlmVerified: true,
      retentionPurgeDueAt: '2026-12-01T00:00:00.000Z',
      humanHoursSpent: 4,
      projectedGrossMarginPct: 78,
      successMetricPassed: true,
      status: EXPERIMENT_STATUSES.COMPLETED,
    });
    assert.equal(exp.projectedGrossMarginPct, 78);
    assert.equal(repos.experiments.listOverdueRetention('2026-12-09T00:00:00.000Z').length, 1);

    const audit = repos.audit.append({
      eventType: 'TEST_EVENT',
      actor: 'unit-test',
      entityType: 'campaign',
      entityId: campaign.id,
      payload: { ok: true },
    });
    assert.ok(audit.id > 0);
    assert.equal(repos.audit.list({ entityId: campaign.id }).length, 1);

    db.close();
  });

  it('enforces idx_active_touch_unique and supports retries after BLOCKED_BY_POLICY', () => {
    const db = openDatabase(':memory:');
    const repos = createRepositories(db);

    repos.campaigns.upsert({
      id: 'CAMP-U',
      name: 'Uniqueness Test',
      mode: CAMPAIGN_MODES.MODE_A,
    });
    const lead = repos.leads.upsert({
      id: 'LEAD-U',
      campaignId: 'CAMP-U',
      companyName: 'Test Co',
      buyerRole: BUYER_ROLES.END_USER,
    });

    // Blocked attempt does NOT block a later SCHEDULED/SENT attempt
    repos.touches.create({
      leadId: lead.id,
      campaignId: 'CAMP-U',
      touchNumber: 1,
      channel: DISCOVERY_CHANNELS.COLD_EMAIL,
      language: LANGUAGES.EN,
      transportMode: TRANSPORT_PROVIDERS.DRY_RUN,
      status: TOUCH_STATUSES.BLOCKED_BY_POLICY,
    });

    repos.touches.create({
      leadId: lead.id,
      campaignId: 'CAMP-U',
      touchNumber: 1,
      channel: DISCOVERY_CHANNELS.COLD_EMAIL,
      language: LANGUAGES.EN,
      transportMode: TRANSPORT_PROVIDERS.DRY_RUN,
      status: TOUCH_STATUSES.SCHEDULED,
    });

    assert.throws(() => {
      repos.touches.create({
        leadId: lead.id,
        campaignId: 'CAMP-U',
        touchNumber: 1,
        channel: DISCOVERY_CHANNELS.COLD_EMAIL,
        language: LANGUAGES.EN,
        transportMode: TRANSPORT_PROVIDERS.DRY_RUN,
        status: TOUCH_STATUSES.DRY_RUN_SENT,
      });
    }, /UNIQUE constraint failed/);

    db.close();
  });

  it('commits and rolls back cleanly inside withImmediateTransaction', () => {
    const db = openDatabase(':memory:');
    const repos = createRepositories(db);

    withImmediateTransaction(db, () => {
      repos.campaigns.upsert({
        id: 'CAMP-TX-OK',
        name: 'Committed Campaign',
        mode: CAMPAIGN_MODES.MODE_A,
      });
    });
    assert.ok(repos.campaigns.getById('CAMP-TX-OK'));

    assert.throws(() => {
      withImmediateTransaction(db, () => {
        repos.campaigns.upsert({
          id: 'CAMP-TX-ROLLBACK',
          name: 'Rolled Back',
          mode: CAMPAIGN_MODES.MODE_A,
        });
        throw new Error('force rollback');
      });
    }, /force rollback/);

    assert.equal(repos.campaigns.getById('CAMP-TX-ROLLBACK'), null);
    db.close();
  });

  it('verifies @modelcontextprotocol/sdk McpServer + zod v4 integration under Node 26', () => {
    const server = new McpServer({
      name: 'customer-discovery-crm-test',
      version: '0.1.0',
    });

    server.registerTool(
      'ping_crm',
      {
        title: 'Ping CRM',
        description: 'Health check tool for zod + McpServer compatibility',
        inputSchema: {
          echo: z.string().min(1),
        },
      },
      async ({ echo }) => ({
        content: [{ type: 'text', text: `pong:${echo}` }],
      }),
    );

    assert.ok(server);
    const leadStageVal = LEAD_STAGES.SOURCED;
    assert.equal(leadStageVal, 'SOURCED');
  });

  it('preserves lead stage and domain DNS flags on upsert when optional fields are omitted', () => {
    const db = openDatabase(':memory:');
    const repos = createRepositories(db);

    repos.campaigns.upsert({
      id: 'CAMP-PRESERVE',
      name: 'Preserve Test',
      mode: CAMPAIGN_MODES.MODE_B,
    });

    repos.leads.upsert({
      id: 'LEAD-OPT',
      campaignId: 'CAMP-PRESERVE',
      companyName: 'OptOut Co',
      buyerRole: BUYER_ROLES.CHAMPION,
      stage: LEAD_STAGES.OPTED_OUT,
    });
    const enrichedOptOut = repos.leads.upsert({
      id: 'LEAD-OPT',
      campaignId: 'CAMP-PRESERVE',
      companyName: 'OptOut Co Enriched',
      buyerRole: BUYER_ROLES.CHAMPION,
      contactEmail: 'ops@optout.example',
    });
    assert.equal(enrichedOptOut.stage, LEAD_STAGES.OPTED_OUT);
    assert.equal(enrichedOptOut.contactEmail, 'ops@optout.example');

    repos.leads.upsert({
      id: 'LEAD-INT',
      campaignId: 'CAMP-PRESERVE',
      companyName: 'Interviewed Co',
      buyerRole: BUYER_ROLES.ECONOMIC_BUYER,
      stage: LEAD_STAGES.INTERVIEWED,
    });
    const enrichedInterviewed = repos.leads.upsert({
      id: 'LEAD-INT',
      campaignId: 'CAMP-PRESERVE',
      companyName: 'Interviewed Co Updated',
      buyerRole: BUYER_ROLES.ECONOMIC_BUYER,
      notes: 'Updated notes only',
    });
    assert.equal(enrichedInterviewed.stage, LEAD_STAGES.INTERVIEWED);

    repos.domains.upsert({
      domain: 'verified.example.com',
      spfVerified: true,
      dkimVerified: true,
      dmarcVerified: true,
      status: DOMAIN_STATUSES.ACTIVE,
      physicalAddress: 'Old Address',
    });
    const updatedDomain = repos.domains.upsert({
      domain: 'verified.example.com',
      physicalAddress: 'New Address 456',
    });
    assert.equal(updatedDomain.spfVerified, true);
    assert.equal(updatedDomain.dkimVerified, true);
    assert.equal(updatedDomain.dmarcVerified, true);
    assert.equal(updatedDomain.status, DOMAIN_STATUSES.ACTIVE);
    assert.equal(updatedDomain.physicalAddress, 'New Address 456');

    const domMbx = repos.mailboxes.upsert({
      domainId: updatedDomain.id,
      emailAddress: 'sender@verified.example.com',
    });
    repos.touches.create({
      leadId: 'LEAD-INT',
      campaignId: 'CAMP-PRESERVE',
      mailboxId: domMbx.id,
      touchNumber: 1,
      channel: DISCOVERY_CHANNELS.COLD_EMAIL,
      language: LANGUAGES.EN,
      transportMode: TRANSPORT_PROVIDERS.DRY_RUN,
      status: TOUCH_STATUSES.SCHEDULED,
      scheduledFor: '2026-12-09T12:00:00.000Z',
    });
    assert.equal(
      repos.touches.countSentSince({
        mailboxId: domMbx.id,
        transportMode: TRANSPORT_PROVIDERS.GMAIL_OAUTH2_API,
        sinceIso: '2026-12-09T00:00:00.000Z',
      }),
      0,
    );

    db.close();
  });
});
