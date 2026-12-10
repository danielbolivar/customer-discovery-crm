import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../src/db/client.ts';
import { createRepositories } from '../src/db/repositories.ts';
import { getOceanFunnelMetrics } from '../src/domain/ocean-funnel.ts';
import { evaluateCampaignScorecard } from '../src/domain/scorecard.ts';
import {
  importDiscoveryDirectory,
  importSamplePack,
  normalizeTemplatePlaceholders,
} from '../src/importers/discovery-importer.ts';
import {
  CAMPAIGN_MODES,
  COHORT_TYPES,
  DISCOVERY_CHANNELS,
  LANGUAGES,
} from '../src/types/domain.ts';

const NUMERIC_RANGE_BRACKET =
  /^\s*\d+(?:[.,]\d+)?(?:\s*[-–—/]\s*\d+(?:[.,]\d+)?)?\s*(?:[+%]|min|hrs?|h|d|days|dias|días)?\s*$/i;

const KNOWN_TEMPLATE_VARIABLES = new Set([
  'first_name',
  'contact_name',
  'contact_title',
  'lead_role',
  'company_name',
  'company',
  'company_domain',
  'public_trigger',
  'mined_jargon',
  'region',
  'language',
  'channel',
  'sender_name',
  'sender_display_name',
  'sender_email',
  'sender_identity_line',
  'sender_linkedin_handle',
  'physical_address',
  'erp_or_stack',
  'industry',
  'workflow',
  'suggested_day_1',
  'day_option_1',
  'suggested_day_2',
  'day_option_2',
  'peer_role',
  'field_pattern',
  'common_myth',
  'trial_phase',
  'trial_id',
  'indication',
  'site_count',
  'corridor',
  'contact_1',
  'contact_2',
]);

function findUnmappedBracketSlots(text: string): string[] {
  const matches: string[] = [];
  for (const m of text.matchAll(/\[([^\[\]\r\n]{1,100})\]/g)) {
    const inner = m[1] ?? '';
    if (/[A-Za-zÀ-ÖØ-öø-ÿ]/.test(inner) && !NUMERIC_RANGE_BRACKET.test(inner)) {
      matches.push(m[0]);
    }
  }
  return matches;
}

function findUnknownMustacheVars(text: string): string[] {
  const unknown: string[] = [];
  for (const m of text.matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g)) {
    const key = m[1] ?? '';
    if (!KNOWN_TEMPLATE_VARIABLES.has(key)) {
      unknown.push(key);
    }
  }
  return unknown;
}

const THIS_DIR = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(THIS_DIR, '..');
const SAMPLE_PACK_PATH = resolve(PROJECT_ROOT, 'samples/campaigns/sample-pack.json');
const REAL_DISCOVERY_DIR = process.env.CRM_DISCOVERY_TEST_DIR ?? '';

describe('M3 Importers: standalone sample pack & real discovery corpus', () => {
  it('imports standalone samples/campaigns/sample-pack.json idempotently with valid templates', () => {
    const db = openDatabase(':memory:');
    const repos = createRepositories(db);

    const first = importSamplePack(db, SAMPLE_PACK_PATH);
    assert.equal(first.campaignsImported, 2);
    assert.equal(first.oceansImported, 5);
    assert.equal(first.leadsImported, 6);
    assert.equal(first.templatesImported, 8);
    assert.equal(first.interviewsImported, 4);
    assert.equal(first.experimentsImported, 1);
    assert.equal(first.domainsImported, 1);
    assert.equal(first.mailboxesImported, 1);
    assert.equal(first.suppressionsImported, 1);

    // Second import is idempotent for interviews & suppressions
    const second = importSamplePack(db, SAMPLE_PACK_PATH);
    assert.equal(second.interviewsImported, 0);
    assert.equal(repos.campaigns.list().length, 2);
    assert.equal(repos.leads.list({ campaignId: 'SAMPLE-MODE-B' }).length, 5);

    const funnel = getOceanFunnelMetrics(db, 'SAMPLE-MODE-B');
    assert.equal(funnel.primaryInterviewsValid, 2);
    assert.equal(funnel.partnerInterviewsValid, 1);
    assert.equal(funnel.excludedInterviews, 1);

    const scorecard = evaluateCampaignScorecard(db, 'SAMPLE-MODE-B');
    assert.equal(scorecard.excludedCounts.warmFavor, 1);
    assert.equal(scorecard.partnerCohort.validInterviews, 1);

    for (const tpl of repos.templates.list('SAMPLE-MODE-B')) {
      assert.deepEqual(findUnmappedBracketSlots(tpl.subjectTemplate), []);
      assert.deepEqual(findUnmappedBracketSlots(tpl.bodyTemplate), []);
      assert.deepEqual(findUnknownMustacheVars(tpl.subjectTemplate), []);
      assert.deepEqual(findUnknownMustacheVars(tpl.bodyTemplate), []);
    }

    db.close();
  });

  it('normalizes bracket placeholders while keeping numeric ranges like [15–20] untouched', () => {
    const normalized = normalizeTemplatePlaceholders(
      'Hola [Nombre] de [Empresa], vi [Trigger Real: "vacante NetSuite"]. Hablo con [15–20] pares sobre [SAP / NetSuite / Odoo]. Saludos, [Tu Nombre] | [Tu Perfil LinkedIn]',
    );
    assert.equal(
      normalized,
      'Hola {{first_name}} de {{company_name}}, vi {{public_trigger}}. Hablo con [15–20] pares sobre {{erp_or_stack}}. Saludos, {{sender_name}} | LinkedIn: {{sender_linkedin_handle}}',
    );
    assert.deepEqual(findUnmappedBracketSlots(normalized), []);
    assert.deepEqual(findUnknownMustacheVars(normalized), []);
  });

  it('imports real startup-ideas/discovery corpus (CAMP-000..CAMP-004, SPRINT-01 seed accounts & playbook fallbacks)', (t) => {
    if (!REAL_DISCOVERY_DIR || !existsSync(REAL_DISCOVERY_DIR)) {
      t.skip(
        'Set CRM_DISCOVERY_TEST_DIR=/path/to/discovery to run the external Markdown discovery corpus integration test',
      );
      return;
    }

    const db = openDatabase(':memory:');
    const repos = createRepositories(db);

    const summary = importDiscoveryDirectory(db, REAL_DISCOVERY_DIR);
    assert.equal(summary.campaignsImported, 5);
    assert.ok(summary.oceansImported >= 10);
    assert.equal(summary.leadsImported, 9); // 7 single rows + Zone 5 Technologies + NODA AI split
    assert.ok(summary.templatesImported >= 30);

    // Verify CAMP-000..CAMP-004 metadata & overrides
    const camp0 = repos.campaigns.getById('CAMP-000');
    assert.ok(camp0);
    assert.equal(camp0.mode, CAMPAIGN_MODES.MODE_A);
    assert.equal(camp0.linkedIdeaId, null);

    const camp1 = repos.campaigns.getById('CAMP-001');
    assert.ok(camp1);
    assert.equal(camp1.linkedIdeaId, 'IDEA-001');
    assert.equal(camp1.scorecardOverrides?.excludeItarEarFromExperiments, true);
    assert.ok(camp1.redTeamProhibitions.some((p) => p.includes('H350722')));

    const camp2 = repos.campaigns.getById('CAMP-002');
    assert.ok(camp2);
    assert.equal(camp2.linkedIdeaId, 'IDEA-006');
    assert.equal(camp2.scorecardOverrides?.pain4MinPct, 66.7);
    assert.equal(camp2.scorecardOverrides?.minStatusQuoMedianUsd, 660_000);

    const camp3 = repos.campaigns.getById('CAMP-003');
    assert.ok(camp3);
    assert.equal(camp3.linkedIdeaId, 'IDEA-009');
    assert.equal(camp3.scorecardOverrides?.minStatusQuoMedianUsd, 360_000);

    const camp4 = repos.campaigns.getById('CAMP-004');
    assert.ok(camp4);
    assert.equal(camp4.linkedIdeaId, 'IDEA-010');
    assert.equal(camp4.targetPrimaryN, 20);
    assert.equal(camp4.scorecardOverrides?.targetN, 20);
    assert.equal(camp4.scorecardOverrides?.level3MinPct, 40);
    assert.equal(camp4.scorecardOverrides?.minStatusQuoMedianUsd, 90_000);
    assert.deepEqual(camp4.scorecardOverrides?.requiredRegionCounts, { 'US/MX': 10, EU: 10 });

    // Verify SPRINT-01 §2.1 seed accounts: null email/name + split Zone 5 Technologies / NODA AI
    const camp1Leads = repos.leads.list({ campaignId: 'CAMP-001' });
    const zone5 = camp1Leads.find((l) => l.companyName === 'Zone 5 Technologies');
    const noda = camp1Leads.find((l) => l.companyName === 'NODA AI');
    const genscript = camp1Leads.find((l) => l.companyName === 'GenScript');
    const openaiEu = camp1Leads.find((l) => l.companyName.includes('OpenAI'));

    assert.ok(zone5);
    assert.ok(noda);
    assert.ok(genscript);
    assert.ok(openaiEu);

    assert.equal(zone5.itarEarRestricted, true);
    assert.equal(noda.itarEarRestricted, true);
    assert.equal(genscript.itarEarRestricted, false);
    assert.equal(openaiEu.region, 'EU');
    assert.equal(zone5.contactName, null);
    assert.equal(zone5.contactEmail, null);
    assert.equal(noda.contactName, null);
    assert.equal(noda.contactEmail, null);
    assert.ok(zone5.triggerSourceUrl?.includes('zone5technologies'));
    assert.ok(noda.triggerSourceUrl?.includes('noda-ai'));

    // Verify Playbook fallback templates on CAMP-002..CAMP-004 & CHANNEL_PARTNER scope
    for (const cid of ['CAMP-002', 'CAMP-003', 'CAMP-004']) {
      const t2Es = repos.templates.find({
        campaignId: cid,
        touchNumber: 2,
        language: LANGUAGES.ES,
        cohortTarget: COHORT_TYPES.PRIMARY_ICP,
        channel: DISCOVERY_CHANNELS.COLD_EMAIL,
      });
      const t3En = repos.templates.find({
        campaignId: cid,
        touchNumber: 3,
        language: LANGUAGES.EN,
        cohortTarget: COHORT_TYPES.PRIMARY_ICP,
        channel: DISCOVERY_CHANNELS.COLD_EMAIL,
      });
      const t4En = repos.templates.find({
        campaignId: cid,
        touchNumber: 4,
        language: LANGUAGES.EN,
        cohortTarget: COHORT_TYPES.PRIMARY_ICP,
        channel: DISCOVERY_CHANNELS.LINKEDIN,
      });
      assert.ok(t2Es, `Expected Day 3 ES fallback template for ${cid}`);
      assert.ok(t3En, `Expected Day 7 EN fallback template for ${cid}`);
      assert.ok(t4En, `Expected Day 14 LinkedIn EN template for ${cid}`);
    }

    // CHANNEL_PARTNER exists for CAMP-001..003, not CAMP-000/004
    for (const cid of ['CAMP-001', 'CAMP-002', 'CAMP-003']) {
      const partnerTpl = repos.templates
        .list(cid)
        .find((t) => t.cohortTarget === COHORT_TYPES.CHANNEL_PARTNER);
      assert.ok(partnerTpl, `Expected CHANNEL_PARTNER template on ${cid}`);
    }
    assert.equal(
      repos.templates.list('CAMP-004').some((t) => t.cohortTarget === COHORT_TYPES.CHANNEL_PARTNER),
      false,
    );

    // Verify ZERO remaining instructional brackets, ZERO unknown mustache vars, and Touch-1 URL-free LinkedIn
    for (const cid of ['CAMP-000', 'CAMP-001', 'CAMP-002', 'CAMP-003', 'CAMP-004']) {
      const templates = repos.templates.list(cid);
      for (const tpl of templates) {
        assert.deepEqual(
          findUnmappedBracketSlots(tpl.subjectTemplate),
          [],
          `Unmapped subject bracket in ${tpl.id}: ${tpl.subjectTemplate}`,
        );
        assert.deepEqual(
          findUnmappedBracketSlots(tpl.bodyTemplate),
          [],
          `Unmapped body bracket in ${tpl.id}: ${tpl.bodyTemplate}`,
        );
        assert.deepEqual(
          findUnknownMustacheVars(tpl.subjectTemplate),
          [],
          `Unknown subject mustache var in ${tpl.id}: ${tpl.subjectTemplate}`,
        );
        assert.deepEqual(
          findUnknownMustacheVars(tpl.bodyTemplate),
          [],
          `Unknown body mustache var in ${tpl.id}: ${tpl.bodyTemplate}`,
        );
        if (tpl.touchNumber === 1) {
          assert.equal(/https?:\/\//i.test(tpl.bodyTemplate), false, `Touch 1 has URL in ${tpl.id}`);
        }
      }
    }

    db.close();
  });
});
