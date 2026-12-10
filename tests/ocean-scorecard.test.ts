import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { openDatabase } from '../src/db/client.ts';
import { createRepositories } from '../src/db/repositories.ts';
import {
  getOceanFunnelMetrics,
  listOceanHierarchy,
  narrowOcean,
} from '../src/domain/ocean-funnel.ts';
import { evaluateCampaignScorecard } from '../src/domain/scorecard.ts';
import {
  BUYER_ROLES,
  CAMPAIGN_MODES,
  CAMPAIGN_STATUSES,
  CHECKPOINT_STAGES,
  DISCOVERY_CHANNELS,
  EXPERIMENT_STATUSES,
  EXPERIMENT_TYPES,
  LANGUAGES,
  LEAD_STAGES,
  OCEAN_LEVELS,
  OCEAN_STATUSES,
  SCORECARD_VERDICTS,
  SIGNAL_VERDICTS,
} from '../src/types/domain.ts';

function seedValidPrimaryInterview(
  repos: ReturnType<typeof createRepositories>,
  params: {
    campaignId: string;
    oceanId?: string | null;
    leadId?: string | null;
    region?: string;
    language?: 'ES' | 'EN';
    buyerRole?: 'END_USER' | 'CHAMPION' | 'ECONOMIC_BUYER';
    painScore?: number;
    commitmentLevel?: number;
    statusQuoAnnualCostUsd?: number | null;
    weeklyHoursBurned?: number | null;
    incumbentSufficient?: boolean;
  },
) {
  return repos.interviews.create({
    campaignId: params.campaignId,
    oceanId: params.oceanId ?? null,
    leadId: params.leadId ?? null,
    language: params.language ?? LANGUAGES.EN,
    region: params.region ?? 'US',
    channel: DISCOVERY_CHANNELS.COLD_EMAIL,
    buyerRole: params.buyerRole ?? BUYER_ROLES.CHAMPION,
    signalVerdict: SIGNAL_VERDICTS.VALID_SIGNAL,
    painScore: params.painScore ?? 4,
    commitmentLevel: params.commitmentLevel ?? 3,
    statusQuoAnnualCostUsd:
      params.statusQuoAnnualCostUsd !== undefined ? params.statusQuoAnnualCostUsd : 120_000,
    weeklyHoursBurned: params.weeklyHoursBurned !== undefined ? params.weeklyHoursBurned : 15,
    incumbentSufficient: params.incumbentSufficient ?? false,
    lastIncident90d: true,
  });
}

describe('M3 Ocean Funnel: progressive narrowing, hierarchy, and recursive metrics', () => {
  it('narrows BROAD_OCEAN -> SUB_SEGMENT -> WEDGE_COHORT -> SNIPER_BATCH and aggregates funnel metrics', () => {
    const db = openDatabase(':memory:');
    const repos = createRepositories(db);

    const campaign = repos.campaigns.upsert({
      id: 'CAMP-OCN-1',
      name: 'Ocean Funnel Test',
      mode: CAMPAIGN_MODES.MODE_B,
      status: CAMPAIGN_STATUSES.RUNNING,
      targetAcvMinUsd: 30_000,
    });

    const broad = repos.oceans.upsert({
      id: 'OCN-BROAD',
      campaignId: campaign.id,
      name: 'Global Manufacturers',
      level: OCEAN_LEVELS.BROAD_OCEAN,
      status: OCEAN_STATUSES.EXPLORING,
      regionScope: ['US', 'MX', 'EU'],
      languages: [LANGUAGES.EN, LANGUAGES.ES],
      estimatedAccounts: 5000,
    });

    const l1 = repos.leads.upsert({
      id: 'L-1',
      campaignId: campaign.id,
      oceanId: broad.id,
      companyName: 'Monterrey Precision',
      companySizeEmployees: 180,
      region: 'MX',
      language: LANGUAGES.ES,
      buyerRole: BUYER_ROLES.CHAMPION,
      publicTrigger: 'Hiring Trade Compliance Lead',
      stage: LEAD_STAGES.INTERVIEWED,
      icpTags: ['usmca', 'multi_plant'],
    });
    const l2 = repos.leads.upsert({
      id: 'L-2',
      campaignId: campaign.id,
      oceanId: broad.id,
      companyName: 'Midwest Hardware',
      companySizeEmployees: 240,
      region: 'US',
      language: LANGUAGES.EN,
      buyerRole: BUYER_ROLES.ECONOMIC_BUYER,
      publicTrigger: 'Hiring VP Supply Chain',
      stage: LEAD_STAGES.REPLIED,
      icpTags: ['usmca'],
    });
    // Excluded by ITAR
    repos.leads.upsert({
      id: 'L-ITAR',
      campaignId: campaign.id,
      oceanId: broad.id,
      companyName: 'Defense Co',
      companySizeEmployees: 300,
      region: 'US',
      language: LANGUAGES.EN,
      buyerRole: BUYER_ROLES.CHAMPION,
      itarEarRestricted: true,
      icpTags: ['usmca'],
    });
    // Excluded by size (< 50)
    repos.leads.upsert({
      id: 'L-SMALL',
      campaignId: campaign.id,
      oceanId: broad.id,
      companyName: 'Tiny Job Shop',
      companySizeEmployees: 12,
      region: 'US',
      language: LANGUAGES.EN,
      buyerRole: BUYER_ROLES.ECONOMIC_BUYER,
      icpTags: ['usmca'],
    });
    // Excluded by region (EU)
    repos.leads.upsert({
      id: 'L-EU',
      campaignId: campaign.id,
      oceanId: broad.id,
      companyName: 'Munich CNC',
      companySizeEmployees: 150,
      region: 'EU',
      language: LANGUAGES.EN,
      buyerRole: BUYER_ROLES.CHAMPION,
      stage: LEAD_STAGES.OPTED_OUT,
      icpTags: ['cbam'],
    });
    // Excluded by tag at WEDGE_COHORT
    repos.leads.upsert({
      id: 'L-NO-TAG',
      campaignId: campaign.id,
      oceanId: broad.id,
      companyName: 'Domestic Only Co',
      companySizeEmployees: 200,
      region: 'US',
      language: LANGUAGES.EN,
      buyerRole: BUYER_ROLES.CHAMPION,
      stage: LEAD_STAGES.BOUNCED,
      icpTags: ['domestic_only'],
    });

    const step1 = narrowOcean(db, {
      campaignId: campaign.id,
      parentOceanId: broad.id,
      name: 'US/MX Mid-Market Non-ITAR',
      level: OCEAN_LEVELS.SUB_SEGMENT,
      narrowingRationale: 'Focus on 50-500 emp US/MX non-ITAR companies',
      filter: {
        regions: ['US', 'MX'],
        minEmployees: 50,
        maxEmployees: 500,
        excludeItarEar: true,
        excludePhi: true,
      },
    });
    assert.equal(step1.movedLeadCount, 3); // L-1, L-2, L-NO-TAG
    assert.equal(step1.skippedLeadCount, 3); // L-ITAR, L-SMALL, L-EU
    assert.equal(step1.ocean.estimatedAccounts, 3);

    const step2 = narrowOcean(db, {
      campaignId: campaign.id,
      parentOceanId: step1.ocean.id,
      name: 'USMCA Multi-Broker Wedge',
      level: OCEAN_LEVELS.WEDGE_COHORT,
      narrowingRationale: 'Require usmca tag and decision-maker roles',
      filter: {
        requiredTags: ['usmca'],
        excludedTags: ['domestic_only'],
        buyerRoles: [BUYER_ROLES.CHAMPION, BUYER_ROLES.ECONOMIC_BUYER],
      },
    });
    assert.equal(step2.movedLeadCount, 2); // L-1, L-2
    assert.equal(step2.skippedLeadCount, 1); // L-NO-TAG

    const step3 = narrowOcean(db, {
      campaignId: campaign.id,
      parentOceanId: step2.ocean.id,
      name: 'Mexico ES Sniper Batch',
      level: OCEAN_LEVELS.SNIPER_BATCH,
      narrowingRationale: 'Spanish nearshoring corridor batch',
      filter: {
        language: LANGUAGES.ES,
      },
    });
    assert.equal(step3.movedLeadCount, 1); // L-1
    assert.equal(step3.skippedLeadCount, 1); // L-2
    assert.equal(step3.ocean.status, OCEAN_STATUSES.ACTIVE_SNIPER);

    // Verify hierarchy tree
    const tree = listOceanHierarchy(db, campaign.id);
    assert.equal(tree.length, 1);
    assert.equal(tree[0]!.totalLeadCount, 6);
    assert.equal(tree[0]!.directLeadCount, 3);
    assert.equal(tree[0]!.children[0]!.children[0]!.children[0]!.ocean.id, step3.ocean.id);

    // Log interviews across child & partner & contaminated
    seedValidPrimaryInterview(repos, {
      campaignId: campaign.id,
      oceanId: step3.ocean.id,
      leadId: l1.id,
      region: 'MX',
      language: LANGUAGES.ES,
      buyerRole: BUYER_ROLES.CHAMPION,
      painScore: 5,
      commitmentLevel: 4,
      statusQuoAnnualCostUsd: 160_000,
    });
    seedValidPrimaryInterview(repos, {
      campaignId: campaign.id,
      oceanId: step2.ocean.id,
      leadId: l2.id,
      region: 'US',
      language: LANGUAGES.EN,
      buyerRole: BUYER_ROLES.ECONOMIC_BUYER,
      painScore: 4,
      commitmentLevel: 3,
      statusQuoAnnualCostUsd: 100_000,
    });
    // Partner interview in broad ocean (must NOT inflate primary metrics)
    repos.interviews.create({
      campaignId: campaign.id,
      oceanId: broad.id,
      language: LANGUAGES.EN,
      region: 'US',
      channel: DISCOVERY_CHANNELS.COLD_EMAIL,
      buyerRole: BUYER_ROLES.CHANNEL_PARTNER,
      signalVerdict: SIGNAL_VERDICTS.VALID_SIGNAL,
      painScore: 5,
      commitmentLevel: 5,
      statusQuoAnnualCostUsd: 900_000,
    });
    // Contaminated interview (must be excluded)
    repos.interviews.create({
      campaignId: campaign.id,
      oceanId: step3.ocean.id,
      language: LANGUAGES.ES,
      region: 'MX',
      channel: DISCOVERY_CHANNELS.COLD_EMAIL,
      buyerRole: BUYER_ROLES.CHAMPION,
      signalVerdict: SIGNAL_VERDICTS.CONTAMINATED,
      painScore: 5,
      commitmentLevel: 5,
      statusQuoAnnualCostUsd: 999_000,
    });

    const broadMetrics = getOceanFunnelMetrics(db, campaign.id, broad.id);
    assert.equal(broadMetrics.sourced, 6);
    assert.equal(broadMetrics.contacted, 4); // L-1, L-2, L-EU(OPTED_OUT), L-NO-TAG(BOUNCED)
    assert.equal(broadMetrics.replied, 2); // L-1, L-2
    assert.equal(broadMetrics.optedOut, 1);
    assert.equal(broadMetrics.bounced, 1);
    assert.equal(broadMetrics.primaryInterviewsValid, 2);
    assert.equal(broadMetrics.partnerInterviewsValid, 1);
    assert.equal(broadMetrics.excludedInterviews, 1);
    assert.equal(broadMetrics.medianStatusQuoUsd, 130_000);
    assert.equal(broadMetrics.level3PlusCount, 2);
    assert.equal(broadMetrics.level45Count, 1);

    const sniperMetrics = getOceanFunnelMetrics(db, campaign.id, step3.ocean.id);
    assert.equal(sniperMetrics.sourced, 1);
    assert.equal(sniperMetrics.primaryInterviewsValid, 1);
    assert.equal(sniperMetrics.excludedInterviews, 1);
    assert.equal(sniperMetrics.medianStatusQuoUsd, 160_000);

    // Audit log check
    const audits = repos.audit.list({ entityType: 'ocean', entityId: step3.ocean.id });
    assert.equal(audits[0]?.eventType, 'OCEAN_NARROWED');

    db.close();
  });
});

describe('M3 Scorecard: denominator isolation, end-user hold, §9 overrides, and falsification kills', () => {
  it('enforces strict denominator isolation against CHANNEL_PARTNER, CONTAMINATED, WARM_FAVOR, and OUT_OF_ICP', () => {
    const db = openDatabase(':memory:');
    const repos = createRepositories(db);

    const campaign = repos.campaigns.upsert({
      id: 'CAMP-ISO',
      name: 'Isolation Test',
      mode: CAMPAIGN_MODES.MODE_B,
      targetAcvMinUsd: 30_000,
    });

    // 15 Primary ICP VALID_SIGNAL with low pain (< 25% Pain >= 3) -> FALSIFY_KILL
    for (let i = 0; i < 15; i += 1) {
      seedValidPrimaryInterview(repos, {
        campaignId: campaign.id,
        region: i < 8 ? 'US' : 'EU',
        painScore: i < 2 ? 3 : 1,
        commitmentLevel: i < 2 ? 3 : 0,
        statusQuoAnnualCostUsd: 20_000,
      });
    }

    // 5 CHANNEL_PARTNER + 3 excluded interviews with Pain=5, Level=5
    for (let i = 0; i < 5; i += 1) {
      repos.interviews.create({
        campaignId: campaign.id,
        language: LANGUAGES.EN,
        region: 'US',
        channel: DISCOVERY_CHANNELS.COLD_EMAIL,
        buyerRole: BUYER_ROLES.CHANNEL_PARTNER,
        signalVerdict: SIGNAL_VERDICTS.VALID_SIGNAL,
        painScore: 5,
        commitmentLevel: 5,
        statusQuoAnnualCostUsd: 500_000,
      });
    }
    for (const verdict of [
      SIGNAL_VERDICTS.CONTAMINATED,
      SIGNAL_VERDICTS.WARM_FAVOR,
      SIGNAL_VERDICTS.OUT_OF_ICP,
    ]) {
      repos.interviews.create({
        campaignId: campaign.id,
        language: LANGUAGES.EN,
        region: 'US',
        channel: DISCOVERY_CHANNELS.COLD_EMAIL,
        buyerRole: BUYER_ROLES.ECONOMIC_BUYER,
        signalVerdict: verdict,
        painScore: 5,
        commitmentLevel: 5,
        statusQuoAnnualCostUsd: 500_000,
      });
    }

    const res = evaluateCampaignScorecard(db, campaign.id);
    assert.equal(res.checkpoint, CHECKPOINT_STAGES.CHECKPOINT_2);
    assert.equal(res.metrics.primaryInterviewsValid, 15);
    assert.equal(res.partnerCohort.validInterviews, 5);
    assert.equal(res.excludedCounts.contaminated, 1);
    assert.equal(res.excludedCounts.warmFavor, 1);
    assert.equal(res.excludedCounts.outOfIcp, 1);
    assert.equal(res.excludedCounts.totalExcluded, 3);
    assert.equal(res.verdict, SCORECARD_VERDICTS.FALSIFY_KILL);

    db.close();
  });

  it('triggers HOLD_END_USER_ONLY when Pain >= 4 exists only among END_USER with 0 ECONOMIC_BUYER', () => {
    const db = openDatabase(':memory:');
    const repos = createRepositories(db);

    const campaign = repos.campaigns.upsert({
      id: 'CAMP-HOLD',
      name: 'End-User Only Hold Test',
      mode: CAMPAIGN_MODES.MODE_B,
      targetAcvMinUsd: 30_000,
    });

    for (let i = 0; i < 15; i += 1) {
      seedValidPrimaryInterview(repos, {
        campaignId: campaign.id,
        region: i < 8 ? 'US' : 'EU',
        buyerRole: BUYER_ROLES.END_USER,
        painScore: 5,
        commitmentLevel: i < 6 ? 3 : 2,
        statusQuoAnnualCostUsd: 120_000,
      });
    }

    repos.experiments.upsert({
      id: 'EXP-HOLD-1',
      campaignId: campaign.id,
      experimentType: EXPERIMENT_TYPES.SHADOW_AUDIT,
      mutualNdaSigned: true,
      itarEarCleared: true,
      phiCleared: true,
      zeroPublicLlmVerified: true,
      projectedGrossMarginPct: 75,
      successMetricPassed: true,
      status: EXPERIMENT_STATUSES.COMPLETED,
    });

    const holdRes = evaluateCampaignScorecard(db, campaign.id);
    assert.equal(holdRes.endUserOnlyHold, true);
    assert.equal(holdRes.verdict, SCORECARD_VERDICTS.HOLD_END_USER_ONLY);

    // Adding an ECONOMIC_BUYER interview clears endUserOnlyHold
    seedValidPrimaryInterview(repos, {
      campaignId: campaign.id,
      region: 'EU',
      buyerRole: BUYER_ROLES.ECONOMIC_BUYER,
      painScore: 4,
      commitmentLevel: 4,
      statusQuoAnnualCostUsd: 150_000,
    });
    seedValidPrimaryInterview(repos, {
      campaignId: campaign.id,
      region: 'US',
      buyerRole: BUYER_ROLES.ECONOMIC_BUYER,
      painScore: 4,
      commitmentLevel: 4,
      statusQuoAnnualCostUsd: 150_000,
    });

    const clearedRes = evaluateCampaignScorecard(db, campaign.id);
    assert.equal(clearedRes.endUserOnlyHold, false);
    assert.equal(clearedRes.verdict, SCORECARD_VERDICTS.GO_PROMOTE);

    db.close();
  });

  it('enforces CAMP-002 (66.7% Pain>=4) and CAMP-004 (n=20, 10 US/MX + 10 EU, 40% Level 3) §9 overrides', () => {
    const db = openDatabase(':memory:');
    const repos = createRepositories(db);

    // CAMP-002 override test: 60% passes base Scorecard, but FAILS CAMP-002's 66.7% floor
    repos.campaigns.upsert({
      id: 'CAMP-002',
      name: 'SAP ECC Equivalence',
      mode: CAMPAIGN_MODES.MODE_B,
      targetAcvMinUsd: 220_000,
      scorecardOverrides: {
        targetN: 15,
        pain4MinPct: 66.7,
        level3MinPct: 30,
        level45MinCount: 2,
        minStatusQuoMedianUsd: 660_000,
        requiredRegionCounts: { 'EU/LATAM': 8, 'US/UK': 7 },
        expMinPassCount: 1,
        expMinGrossMarginPct: 70,
        requiresZeroPublicLlm: true,
        requiresNdaForLevel3: true,
      },
    });

    // 9/15 = 60% Pain >= 4, 6/15 = 40% Pain = 3
    for (let i = 0; i < 15; i += 1) {
      seedValidPrimaryInterview(repos, {
        campaignId: 'CAMP-002',
        region: i < 8 ? 'EU' : 'US',
        buyerRole: i < 3 ? BUYER_ROLES.ECONOMIC_BUYER : BUYER_ROLES.CHAMPION,
        painScore: i < 9 ? 4 : 3,
        commitmentLevel: i < 2 ? 4 : i < 6 ? 3 : 1,
        statusQuoAnnualCostUsd: 700_000,
      });
    }
    repos.experiments.upsert({
      id: 'EXP-C2-1',
      campaignId: 'CAMP-002',
      experimentType: EXPERIMENT_TYPES.SHADOW_AUDIT,
      mutualNdaSigned: true,
      zeroPublicLlmVerified: true,
      projectedGrossMarginPct: 74,
      successMetricPassed: true,
      status: EXPERIMENT_STATUSES.COMPLETED,
    });

    const camp2Fail = evaluateCampaignScorecard(db, 'CAMP-002');
    assert.equal(camp2Fail.verdict, SCORECARD_VERDICTS.ITERATE_WEDGE);
    assert.ok(camp2Fail.reasons.some((r) => r.includes('66.7%')));

    // Add 3 more Pain>=4 interviews -> 12/18 = 66.7%
    for (let i = 0; i < 3; i += 1) {
      seedValidPrimaryInterview(repos, {
        campaignId: 'CAMP-002',
        region: 'EU',
        buyerRole: BUYER_ROLES.ECONOMIC_BUYER,
        painScore: 5,
        commitmentLevel: 4,
        statusQuoAnnualCostUsd: 750_000,
      });
    }
    const camp2Pass = evaluateCampaignScorecard(db, 'CAMP-002');
    assert.equal(camp2Pass.verdict, SCORECARD_VERDICTS.GO_PROMOTE);

    // CAMP-004 override test: targetN = 20, 10 US/MX + 10 EU, 40% Level 3, 3 Level 4-5, $90k floor
    repos.campaigns.upsert({
      id: 'CAMP-004',
      name: 'Industrial Quality & Quoting',
      mode: CAMPAIGN_MODES.MODE_B,
      targetAcvMinUsd: 30_000,
      targetPrimaryN: 20,
      scorecardOverrides: {
        targetN: 20,
        pain4MinPct: 60,
        level3MinPct: 40,
        level45MinCount: 3,
        minStatusQuoMedianUsd: 90_000,
        requiredRegionCounts: { 'US/MX': 10, EU: 10 },
        expMinPassCount: 5,
        expMinGrossMarginPct: 70,
        excludeItarEarFromExperiments: true,
      },
    });

    // At n = 15, CAMP-004 is still Checkpoint 1 (requires targetN = 20 for Checkpoint 2!)
    for (let i = 0; i < 15; i += 1) {
      seedValidPrimaryInterview(repos, {
        campaignId: 'CAMP-004',
        region: i < 10 ? 'US' : 'EU',
        buyerRole: i < 4 ? BUYER_ROLES.ECONOMIC_BUYER : BUYER_ROLES.CHAMPION,
        painScore: 4,
        commitmentLevel: i < 8 ? 3 : 2,
        statusQuoAnnualCostUsd: 110_000,
      });
    }
    const camp4At15 = evaluateCampaignScorecard(db, 'CAMP-004');
    assert.equal(camp4At15.checkpoint, CHECKPOINT_STAGES.CHECKPOINT_1);
    assert.equal(camp4At15.verdict, SCORECARD_VERDICTS.INSUFFICIENT_SAMPLE);

    // Add 5 more US interviews -> n = 20, but 15 US/MX + 5 EU (fails EU >= 10)
    for (let i = 0; i < 5; i += 1) {
      seedValidPrimaryInterview(repos, {
        campaignId: 'CAMP-004',
        region: 'MX',
        buyerRole: BUYER_ROLES.ECONOMIC_BUYER,
        painScore: 4,
        commitmentLevel: i < 3 ? 4 : 3,
        statusQuoAnnualCostUsd: 120_000,
      });
    }
    for (let i = 0; i < 5; i += 1) {
      repos.experiments.upsert({
        id: `EXP-C4-${i}`,
        campaignId: 'CAMP-004',
        experimentType: EXPERIMENT_TYPES.CONCIERGE_MANUAL,
        mutualNdaSigned: true,
        itarEarCleared: true,
        zeroPublicLlmVerified: true,
        projectedGrossMarginPct: 74,
        successMetricPassed: true,
        status: EXPERIMENT_STATUSES.COMPLETED,
      });
    }
    const camp4BadRegion = evaluateCampaignScorecard(db, 'CAMP-004');
    assert.equal(camp4BadRegion.checkpoint, CHECKPOINT_STAGES.CHECKPOINT_2);
    assert.equal(camp4BadRegion.verdict, SCORECARD_VERDICTS.ITERATE_WEDGE);
    assert.ok(camp4BadRegion.reasons.some((r) => r.includes('Region bucket "EU"')));

    // Add 5 EU interviews -> 15 US/MX + 10 EU -> both >= 10!
    for (let i = 0; i < 5; i += 1) {
      seedValidPrimaryInterview(repos, {
        campaignId: 'CAMP-004',
        region: 'EU',
        buyerRole: BUYER_ROLES.CHAMPION,
        painScore: 4,
        commitmentLevel: 3,
        statusQuoAnnualCostUsd: 120_000,
      });
    }
    const camp4Pass = evaluateCampaignScorecard(db, 'CAMP-004');
    assert.equal(camp4Pass.verdict, SCORECARD_VERDICTS.GO_PROMOTE);

    db.close();
  });

  it('fires all 4 FALSIFY_KILL triggers at Checkpoint 2 and tracks overduePurgeCount per campaign', () => {
    const db = openDatabase(':memory:');
    const repos = createRepositories(db);

    const setupCamp = (id: string) =>
      repos.campaigns.upsert({
        id,
        name: id,
        mode: CAMPAIGN_MODES.MODE_B,
        targetAcvMinUsd: 30_000,
      });

    // Trigger 1: < 25% Pain >= 3
    setupCamp('KILL-PAIN');
    for (let i = 0; i < 15; i += 1) {
      seedValidPrimaryInterview(repos, {
        campaignId: 'KILL-PAIN',
        painScore: i < 3 ? 4 : 1, // 20%
        commitmentLevel: i < 5 ? 3 : 0,
      });
    }
    assert.equal(evaluateCampaignScorecard(db, 'KILL-PAIN').verdict, SCORECARD_VERDICTS.FALSIFY_KILL);

    // Trigger 2: 0 PRIMARY_ICP reach Commitment Level >= 3 (even if partner has Level 3)
    setupCamp('KILL-LEVEL3');
    for (let i = 0; i < 15; i += 1) {
      seedValidPrimaryInterview(repos, {
        campaignId: 'KILL-LEVEL3',
        painScore: 4,
        commitmentLevel: 2,
      });
    }
    repos.interviews.create({
      campaignId: 'KILL-LEVEL3',
      language: LANGUAGES.EN,
      region: 'US',
      channel: DISCOVERY_CHANNELS.COLD_EMAIL,
      buyerRole: BUYER_ROLES.CHANNEL_PARTNER,
      signalVerdict: SIGNAL_VERDICTS.VALID_SIGNAL,
      painScore: 5,
      commitmentLevel: 4,
    });
    assert.equal(
      evaluateCampaignScorecard(db, 'KILL-LEVEL3').verdict,
      SCORECARD_VERDICTS.FALSIFY_KILL,
    );

    // Trigger 3: >= 70% report incumbentSufficient === true
    setupCamp('KILL-INCUMBENT');
    for (let i = 0; i < 15; i += 1) {
      seedValidPrimaryInterview(repos, {
        campaignId: 'KILL-INCUMBENT',
        painScore: 4,
        commitmentLevel: 3,
        incumbentSufficient: i < 11, // 73.3%
      });
    }
    assert.equal(
      evaluateCampaignScorecard(db, 'KILL-INCUMBENT').verdict,
      SCORECARD_VERDICTS.FALSIFY_KILL,
    );

    // Trigger 4: EXP-XXX < 60% gross margin (>40% permanent human labor) + overduePurgeCount isolation
    setupCamp('KILL-MARGIN');
    for (let i = 0; i < 15; i += 1) {
      seedValidPrimaryInterview(repos, {
        campaignId: 'KILL-MARGIN',
        painScore: 4,
        commitmentLevel: 3,
      });
    }
    repos.experiments.upsert({
      id: 'EXP-LOW-MARGIN',
      campaignId: 'KILL-MARGIN',
      experimentType: EXPERIMENT_TYPES.CONCIERGE_MANUAL,
      projectedGrossMarginPct: 52,
      successMetricPassed: false,
      retentionPurgeDueAt: '2026-12-01T00:00:00.000Z',
      status: EXPERIMENT_STATUSES.COMPLETED,
    });
    // Overdue experiment on a DIFFERENT campaign must NOT leak into KILL-MARGIN's count
    repos.experiments.upsert({
      id: 'EXP-OTHER-OVERDUE',
      campaignId: 'KILL-PAIN',
      experimentType: EXPERIMENT_TYPES.SHADOW_AUDIT,
      projectedGrossMarginPct: 75,
      successMetricPassed: true,
      retentionPurgeDueAt: '2026-12-01T00:00:00.000Z',
      status: EXPERIMENT_STATUSES.COMPLETED,
    });

    const killMarginRes = evaluateCampaignScorecard(db, 'KILL-MARGIN', {
      asOfDate: new Date('2026-12-09T00:00:00.000Z'),
    });
    assert.equal(killMarginRes.verdict, SCORECARD_VERDICTS.FALSIFY_KILL);
    assert.equal(killMarginRes.experimentsSummary.overduePurgeCount, 1);

    // Trigger 4b: High gross margin (>= 60%) but EXP-XXX fails blocking §9 legal/technical metric
    setupCamp('KILL-SEC9-GATE');
    for (let i = 0; i < 15; i += 1) {
      seedValidPrimaryInterview(repos, {
        campaignId: 'KILL-SEC9-GATE',
        region: i < 8 ? 'US' : 'EU',
        buyerRole: i === 0 ? BUYER_ROLES.ECONOMIC_BUYER : BUYER_ROLES.CHAMPION,
        painScore: 4,
        commitmentLevel: 3,
      });
    }
    repos.experiments.upsert({
      id: 'EXP-SEC9-FAIL',
      campaignId: 'KILL-SEC9-GATE',
      experimentType: EXPERIMENT_TYPES.SHADOW_AUDIT,
      mutualNdaSigned: true,
      itarEarCleared: true,
      zeroPublicLlmVerified: true,
      projectedGrossMarginPct: 78,
      successMetricPassed: false,
      status: EXPERIMENT_STATUSES.COMPLETED,
    });
    assert.equal(
      evaluateCampaignScorecard(db, 'KILL-SEC9-GATE').verdict,
      SCORECARD_VERDICTS.FALSIFY_KILL,
    );

    // Protocol compliance hold: EXP-XXX passes metric & margin, but lacks required NDA/ZDR/ITAR flags -> blocks GO_PROMOTE as ITERATE_WEDGE
    repos.campaigns.upsert({
      id: 'BLOCK-PROTOCOL-GATE',
      name: 'Protocol Gate',
      mode: CAMPAIGN_MODES.MODE_B,
      targetAcvMinUsd: 30_000,
      scorecardOverrides: {
        requiresZeroPublicLlm: true,
        requiresNdaForLevel3: true,
        excludeItarEarFromExperiments: true,
      },
    });
    for (let i = 0; i < 15; i += 1) {
      seedValidPrimaryInterview(repos, {
        campaignId: 'BLOCK-PROTOCOL-GATE',
        region: i < 8 ? 'US' : 'EU',
        buyerRole: i < 2 ? BUYER_ROLES.ECONOMIC_BUYER : BUYER_ROLES.CHAMPION,
        painScore: 4,
        commitmentLevel: i < 3 ? 4 : 3,
        statusQuoAnnualCostUsd: 120_000,
      });
    }
    repos.experiments.upsert({
      id: 'EXP-NO-PROTOCOL',
      campaignId: 'BLOCK-PROTOCOL-GATE',
      experimentType: EXPERIMENT_TYPES.SHADOW_AUDIT,
      mutualNdaSigned: false,
      itarEarCleared: false,
      zeroPublicLlmVerified: false,
      projectedGrossMarginPct: 78,
      successMetricPassed: true,
      status: EXPERIMENT_STATUSES.COMPLETED,
    });
    const protocolRes = evaluateCampaignScorecard(db, 'BLOCK-PROTOCOL-GATE');
    assert.equal(protocolRes.verdict, SCORECARD_VERDICTS.ITERATE_WEDGE);
    assert.ok(protocolRes.reasons.some((r) => r.includes('zeroPublicLlmVerified')));
    assert.ok(protocolRes.reasons.some((r) => r.includes('mutualNdaSigned')));
    assert.ok(protocolRes.reasons.some((r) => r.includes('itarEarCleared')));

    db.close();
  });

  it('evaluates MODE_A checkpoint and MODE_B Checkpoint 3 (n >= 30, >= 5 ECONOMIC_BUYER)', () => {
    const db = openDatabase(':memory:');
    const repos = createRepositories(db);

    repos.campaigns.upsert({
      id: 'CAMP-MODE-A',
      name: 'Mode A Sprint',
      mode: CAMPAIGN_MODES.MODE_A,
    });
    for (let i = 0; i < 10; i += 1) {
      seedValidPrimaryInterview(repos, {
        campaignId: 'CAMP-MODE-A',
        region: i < 5 ? 'US' : 'MX',
        buyerRole: i === 0 ? BUYER_ROLES.ECONOMIC_BUYER : BUYER_ROLES.CHAMPION,
        painScore: i < 7 ? 3 : 2,
        commitmentLevel: i < 4 ? 2 : 1,
        statusQuoAnnualCostUsd: 65_000,
      });
    }
    const modeARes = evaluateCampaignScorecard(db, 'CAMP-MODE-A');
    assert.equal(modeARes.checkpoint, CHECKPOINT_STAGES.MODE_A_CHECKPOINT);
    assert.equal(modeARes.verdict, SCORECARD_VERDICTS.GO_PROMOTE);

    // Mode B Checkpoint 3: n = 30 with only 2 ECONOMIC_BUYER -> blocked until >= 5 ECONOMIC_BUYER
    repos.campaigns.upsert({
      id: 'CAMP-CP3',
      name: 'Checkpoint 3 Test',
      mode: CAMPAIGN_MODES.MODE_B,
      targetAcvMinUsd: 30_000,
    });
    for (let i = 0; i < 30; i += 1) {
      seedValidPrimaryInterview(repos, {
        campaignId: 'CAMP-CP3',
        region: i < 15 ? 'US' : 'EU',
        buyerRole: i < 2 ? BUYER_ROLES.ECONOMIC_BUYER : BUYER_ROLES.CHAMPION,
        painScore: 4,
        commitmentLevel: i < 12 ? 4 : 3,
        statusQuoAnnualCostUsd: 120_000,
      });
    }
    repos.experiments.upsert({
      id: 'EXP-CP3',
      campaignId: 'CAMP-CP3',
      experimentType: EXPERIMENT_TYPES.SHADOW_AUDIT,
      projectedGrossMarginPct: 75,
      successMetricPassed: true,
      status: EXPERIMENT_STATUSES.COMPLETED,
    });

    const cp3Blocked = evaluateCampaignScorecard(db, 'CAMP-CP3');
    assert.equal(cp3Blocked.checkpoint, CHECKPOINT_STAGES.CHECKPOINT_3);
    assert.equal(cp3Blocked.verdict, SCORECARD_VERDICTS.ITERATE_WEDGE);
    assert.ok(cp3Blocked.reasons.some((r) => r.includes('ECONOMIC_BUYER')));

    for (let i = 0; i < 3; i += 1) {
      seedValidPrimaryInterview(repos, {
        campaignId: 'CAMP-CP3',
        region: 'EU',
        buyerRole: BUYER_ROLES.ECONOMIC_BUYER,
        painScore: 4,
        commitmentLevel: 4,
        statusQuoAnnualCostUsd: 120_000,
      });
    }
    const cp3Pass = evaluateCampaignScorecard(db, 'CAMP-CP3');
    assert.equal(cp3Pass.checkpoint, CHECKPOINT_STAGES.CHECKPOINT_3);
    assert.equal(cp3Pass.verdict, SCORECARD_VERDICTS.GO_PROMOTE);

    db.close();
  });
});
