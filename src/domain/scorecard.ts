import type { DatabaseSync } from 'node:sqlite';
import {
  getCampaignById,
  listExperiments,
  listInterviews,
  listOverdueRetentionExperiments,
} from '../db/repositories.ts';
import {
  BUYER_ROLES,
  CAMPAIGN_MODES,
  CHECKPOINT_STAGES,
  EXPERIMENT_STATUSES,
  SCORECARD_VERDICTS,
  SIGNAL_VERDICTS,
} from '../types/domain.ts';
import type {
  CheckpointStage,
  Experiment,
  Interview,
  ScorecardEvaluationOptions,
  ScorecardEvaluationResult,
  ScorecardExcludedCounts,
  ScorecardExperimentsSummary,
  ScorecardOverrides,
  ScorecardPartnerCohortSummary,
  ScorecardVerdict,
} from '../types/domain.ts';
import { computeMedian, getOceanFunnelMetrics } from './ocean-funnel.ts';

function normalizePct(val: number | undefined): number | undefined {
  if (val === undefined) return undefined;
  if (val > 0 && val <= 1) {
    return val * 100;
  }
  return val;
}

function round4(val: number): number {
  return Number(val.toFixed(4));
}

const REGION_ALIASES: Record<string, string[]> = {
  US: ['US', 'USA', 'UNITED STATES', 'NORTH AMERICA', 'NA'],
  MX: ['MX', 'MEXICO', 'MÉXICO', 'NEARSHORING'],
  LATAM: ['LATAM', 'MX', 'MEXICO', 'MÉXICO', 'BR', 'BRAZIL', 'CO', 'COLOMBIA', 'CL', 'CHILE', 'AR', 'ARGENTINA', 'PE', 'PERU'],
  UK: ['UK', 'GB', 'UNITED KINGDOM'],
  EU: [
    'EU',
    'UE',
    'EUROPE',
    'DE',
    'GERMANY',
    'DACH',
    'ES',
    'SPAIN',
    'ESPAÑA',
    'FR',
    'FRANCE',
    'IT',
    'ITALY',
    'NL',
    'NETHERLANDS',
    'PL',
    'POLAND',
    'CH',
    'SWITZERLAND',
    'AT',
    'AUSTRIA',
    'BE',
    'BELGIUM',
    'SE',
    'SWEDEN',
  ],
};

function expandBucketRegions(bucketKey: string, allBucketKeys: string[]): Set<string> {
  const upperKey = bucketKey.trim().toUpperCase();
  const hasExplicitUkBucket = allBucketKeys.some((k) =>
    k
      .toUpperCase()
      .split('/')
      .map((s) => s.trim())
      .includes('UK'),
  );
  const tokens = new Set<string>([upperKey]);
  const parts = upperKey
    .split('/')
    .map((p) => p.trim())
    .filter(Boolean);

  for (const part of parts) {
    tokens.add(part);
    const aliases = REGION_ALIASES[part];
    if (aliases) {
      for (const alias of aliases) {
        tokens.add(alias);
      }
    }
    if (part === 'EU' && !hasExplicitUkBucket) {
      for (const ukAlias of REGION_ALIASES.UK!) {
        tokens.add(ukAlias);
      }
    }
  }
  return tokens;
}

function countInterviewsInRegionBucket(
  interviews: Interview[],
  bucketKey: string,
  allBucketKeys: string[],
): number {
  const allowed = expandBucketRegions(bucketKey, allBucketKeys);
  return interviews.filter((i) => allowed.has(i.region.trim().toUpperCase())).length;
}

function summarizeExperiments(
  db: DatabaseSync,
  campaignId: string,
  asOfDate: Date,
): { summary: ScorecardExperimentsSummary; finishedExperiments: Experiment[] } {
  const all = listExperiments(db, campaignId);
  const finishedExperiments = all.filter(
    (e) =>
      e.status === EXPERIMENT_STATUSES.COMPLETED ||
      e.status === EXPERIMENT_STATUSES.PURGED ||
      e.status === EXPERIMENT_STATUSES.FAILED,
  );
  const completedList = all.filter(
    (e) => e.status === EXPERIMENT_STATUSES.COMPLETED || e.status === EXPERIMENT_STATUSES.PURGED,
  );
  const passed = completedList.filter((e) => e.successMetricPassed).length;
  const failed = all.filter(
    (e) =>
      e.status === EXPERIMENT_STATUSES.FAILED ||
      ((e.status === EXPERIMENT_STATUSES.COMPLETED || e.status === EXPERIMENT_STATUSES.PURGED) &&
        !e.successMetricPassed),
  ).length;

  const margins = finishedExperiments
    .map((e) => e.projectedGrossMarginPct)
    .filter((m): m is number => m !== null && Number.isFinite(m));

  const overduePurgeCount = listOverdueRetentionExperiments(db, asOfDate.toISOString()).filter(
    (e) => e.campaignId === campaignId,
  ).length;

  return {
    summary: {
      total: all.length,
      completed: completedList.length,
      passed,
      failed,
      overduePurgeCount,
      minGrossMarginPct: margins.length > 0 ? Math.min(...margins) : null,
    },
    finishedExperiments,
  };
}

export function evaluateCampaignScorecard(
  db: DatabaseSync,
  campaignId: string,
  options?: ScorecardEvaluationOptions,
): ScorecardEvaluationResult {
  const campaign = getCampaignById(db, campaignId);
  if (!campaign) {
    throw new Error(`Campaign not found: ${campaignId}`);
  }

  const asOfDate = options?.asOfDate ?? new Date();
  const overrides: ScorecardOverrides | null = campaign.scorecardOverrides;
  const metrics = getOceanFunnelMetrics(db, campaignId);
  const allInterviews = listInterviews(db, { campaignId });

  let contaminated = 0;
  let warmFavor = 0;
  let outOfIcp = 0;
  const primaryValid: Interview[] = [];
  const partnerValid: Interview[] = [];

  for (const interview of allInterviews) {
    if (interview.signalVerdict === SIGNAL_VERDICTS.CONTAMINATED) {
      contaminated += 1;
      continue;
    }
    if (interview.signalVerdict === SIGNAL_VERDICTS.WARM_FAVOR) {
      warmFavor += 1;
      continue;
    }
    if (interview.signalVerdict === SIGNAL_VERDICTS.OUT_OF_ICP) {
      outOfIcp += 1;
      continue;
    }
    if (interview.buyerRole === BUYER_ROLES.CHANNEL_PARTNER) {
      partnerValid.push(interview);
    } else {
      primaryValid.push(interview);
    }
  }

  const excludedCounts: ScorecardExcludedCounts = {
    contaminated,
    warmFavor,
    outOfIcp,
    totalExcluded: contaminated + warmFavor + outOfIcp,
  };

  const partnerPain3Count = partnerValid.filter((i) => i.painScore >= 3).length;
  const partnerLevel3Count = partnerValid.filter((i) => i.commitmentLevel >= 3).length;
  const partnerAvgCommitment =
    partnerValid.length > 0
      ? round4(
          partnerValid.reduce((sum, i) => sum + i.commitmentLevel, 0) / partnerValid.length,
        )
      : 0;

  const partnerCohort: ScorecardPartnerCohortSummary = {
    validInterviews: partnerValid.length,
    targetN: campaign.targetPartnerN,
    pain3PlusRate: partnerValid.length > 0 ? round4(partnerPain3Count / partnerValid.length) : 0,
    level3PlusCount: partnerLevel3Count,
    avgCommitment: partnerAvgCommitment,
  };

  const { summary: experimentsSummary, finishedExperiments } = summarizeExperiments(
    db,
    campaignId,
    asOfDate,
  );

  const highPainInterviews = primaryValid.filter((i) => i.painScore >= 4);
  const economicBuyerCount = primaryValid.filter(
    (i) => i.buyerRole === BUYER_ROLES.ECONOMIC_BUYER,
  ).length;
  const endUserOnlyHold =
    highPainInterviews.length > 0 &&
    highPainInterviews.every((i) => i.buyerRole === BUYER_ROLES.END_USER) &&
    economicBuyerCount === 0;

  const n = primaryValid.length;
  const pain3Pct = metrics.pain3PlusRate * 100;
  const pain4Pct = metrics.pain4PlusRate * 100;
  const level3Pct = n > 0 ? (metrics.level3PlusCount / n) * 100 : 0;
  const level2PlusCount = primaryValid.filter((i) => i.commitmentLevel >= 2).length;
  const level2PlusPct = n > 0 ? (level2PlusCount / n) * 100 : 0;
  const distinctRegions = Object.keys(metrics.regionsCovered).length;

  let checkpoint: CheckpointStage;
  let verdict: ScorecardVerdict;
  const reasons: string[] = [];

  if (campaign.mode === CAMPAIGN_MODES.MODE_A) {
    checkpoint = CHECKPOINT_STAGES.MODE_A_CHECKPOINT;
    const modeATargetN = overrides?.targetN ?? 10;

    if (n < modeATargetN) {
      verdict = SCORECARD_VERDICTS.INSUFFICIENT_SAMPLE;
      reasons.push(
        `Primary ICP valid sample n=${n} is below Mode A threshold (${modeATargetN}).`,
      );
    } else if (pain3Pct < 20 && level2PlusCount === 0) {
      verdict = SCORECARD_VERDICTS.FALSIFY_KILL;
      reasons.push(
        `Mode A cluster failed: Pain >= 3 is ${pain3Pct.toFixed(1)}% (< 20%) and 0/${n} reached Commitment Level >= 2.`,
      );
    } else if (endUserOnlyHold) {
      verdict = SCORECARD_VERDICTS.HOLD_END_USER_ONLY;
      reasons.push(
        'High pain (>= 4) exists only among END_USER interviews with 0 ECONOMIC_BUYER interviews.',
      );
    } else {
      const modeAGaps: string[] = [];
      const minPain3 = normalizePct(overrides?.pain3MinPct) ?? 60;
      if (pain3Pct < minPain3) {
        modeAGaps.push(`Pain >= 3 rate is ${pain3Pct.toFixed(1)}% (requires >= ${minPain3}%).`);
      }

      const pain3Interviews = primaryValid.filter((i) => i.painScore >= 3);
      const pain3Costs = pain3Interviews
        .map((i) => i.statusQuoAnnualCostUsd)
        .filter((c): c is number => c !== null && Number.isFinite(c));
      const pain3Hours = pain3Interviews
        .map((i) => i.weeklyHoursBurned)
        .filter((h): h is number => h !== null && Number.isFinite(h));
      const medianCost = computeMedian(pain3Costs) ?? metrics.medianStatusQuoUsd;
      const medianHours = computeMedian(pain3Hours);
      const minCostUsd = overrides?.minStatusQuoMedianUsd ?? 50000;
      const costOk =
        (medianCost !== null && medianCost >= minCostUsd) ||
        (medianHours !== null && medianHours >= 10);
      if (!costOk) {
        modeAGaps.push(
          `Quantified status quo cost/hours insufficient (median cost=$${medianCost ?? 0}, median hours=${medianHours ?? 0}/wk; requires >= $${minCostUsd}/yr or >= 10 h/wk).`,
        );
      }

      if (level2PlusPct < 30) {
        modeAGaps.push(
          `Commitment Level >= 2 rate is ${level2PlusPct.toFixed(1)}% (requires >= 30%).`,
        );
      }

      const minRegions = overrides?.requiredRegionsMin ?? campaign.minRegions ?? 2;
      if (distinctRegions < minRegions) {
        modeAGaps.push(
          `Regional diversity is ${distinctRegions} (requires >= ${minRegions} regions).`,
        );
      }

      if (modeAGaps.length === 0) {
        verdict = SCORECARD_VERDICTS.GO_PROMOTE;
        reasons.push(
          `Mode A promotion criteria met (n=${n}, Pain>=3=${pain3Pct.toFixed(1)}%, Level>=2=${level2PlusPct.toFixed(1)}%, regions=${distinctRegions}).`,
        );
      } else {
        verdict = SCORECARD_VERDICTS.ITERATE_WEDGE;
        reasons.push(...modeAGaps);
      }
    }
  } else {
    // MODE_B
    const cp2TargetN = overrides?.targetN ?? campaign.targetPrimaryN ?? 15;

    if (n < 10) {
      checkpoint = CHECKPOINT_STAGES.CHECKPOINT_1;
      verdict = SCORECARD_VERDICTS.INSUFFICIENT_SAMPLE;
      reasons.push(`Primary ICP valid sample n=${n} is below Checkpoint 1 minimum (10).`);
    } else if (n < cp2TargetN) {
      checkpoint = CHECKPOINT_STAGES.CHECKPOINT_1;
      if (pain3Pct < 20 && level2PlusCount === 0) {
        verdict = SCORECARD_VERDICTS.FALSIFY_KILL;
        reasons.push(
          `Checkpoint 1 STOP/KILL triggered: Pain >= 3 is ${pain3Pct.toFixed(1)}% (< 20%) and 0/${n} reached Commitment Level >= 2.`,
        );
      } else if (pain3Pct >= 50 && (level2PlusPct < 20 || pain4Pct < 20)) {
        verdict = SCORECARD_VERDICTS.ITERATE_WEDGE;
        reasons.push(
          `Checkpoint 1 wedge pivot signal: Pain >= 3 is ${pain3Pct.toFixed(1)}% (>= 50%), but wedge traction is weak (Pain>=4=${pain4Pct.toFixed(1)}%, Level>=2=${level2PlusPct.toFixed(1)}%).`,
        );
      } else if (pain3Pct >= 40 && level2PlusPct >= 20) {
        verdict = SCORECARD_VERDICTS.INSUFFICIENT_SAMPLE;
        reasons.push(
          `Checkpoint 1 passed (Pain>=3=${pain3Pct.toFixed(1)}%, Level>=2=${level2PlusPct.toFixed(1)}%); continue collecting Primary ICP interviews toward Checkpoint 2 (n=${n}/${cp2TargetN}).`,
        );
      } else {
        verdict = SCORECARD_VERDICTS.ITERATE_WEDGE;
        reasons.push(
          `Checkpoint 1 requires wedge/ICP adjustment before Checkpoint 2 (Pain>=3=${pain3Pct.toFixed(1)}%, Level>=2=${level2PlusPct.toFixed(1)}%).`,
        );
      }
    } else {
      checkpoint =
        n >= 30 ? CHECKPOINT_STAGES.CHECKPOINT_3 : CHECKPOINT_STAGES.CHECKPOINT_2;

      const incumbentSufficientRate =
        primaryValid.filter((i) => i.incumbentSufficient).length / n;
      const incumbentSufficientPct = incumbentSufficientRate * 100;

      // Check all 4 FALSIFY_KILL triggers first
      const killReasons: string[] = [];
      if (pain3Pct < 25) {
        killReasons.push(
          `FALSIFY_KILL trigger 1: Pain >= 3 rate is ${pain3Pct.toFixed(1)}% (< 25% floor).`,
        );
      }
      if (metrics.level3PlusCount === 0) {
        killReasons.push(
          `FALSIFY_KILL trigger 2: 0 Primary ICP interviews reached Commitment Level >= 3 (Partner count=${partnerCohort.level3PlusCount} is strictly excluded).`,
        );
      }
      if (incumbentSufficientPct >= 70) {
        killReasons.push(
          `FALSIFY_KILL trigger 3: ${incumbentSufficientPct.toFixed(1)}% (>= 70%) report incumbent/free tool is sufficient.`,
        );
      }

      const lowMarginExp = finishedExperiments.find(
        (e) => e.projectedGrossMarginPct !== null && e.projectedGrossMarginPct < 60,
      );
      if (lowMarginExp) {
        killReasons.push(
          `FALSIFY_KILL trigger 4: Experiment ${lowMarginExp.id} projected gross margin is ${lowMarginExp.projectedGrossMarginPct}% (< 60% / > 40% permanent human labor BPO trap).`,
        );
      } else if (
        finishedExperiments.length > 0 &&
        experimentsSummary.failed > 0 &&
        experimentsSummary.passed === 0
      ) {
        killReasons.push(
          `FALSIFY_KILL trigger 4: Completed EXP-XXX failed blocking §9 validation gate (0/${finishedExperiments.length} passed).`,
        );
      } else if (
        overrides?.expMinPassCount !== undefined &&
        finishedExperiments.length >= overrides.expMinPassCount &&
        experimentsSummary.passed < overrides.expMinPassCount &&
        experimentsSummary.failed > 0
      ) {
        killReasons.push(
          `FALSIFY_KILL trigger 4: Completed EXP-XXX passed ${experimentsSummary.passed}/${finishedExperiments.length}, failing blocking §9 threshold (${overrides.expMinPassCount}).`,
        );
      }

      if (killReasons.length > 0) {
        verdict = SCORECARD_VERDICTS.FALSIFY_KILL;
        reasons.push(...killReasons);
      } else if (endUserOnlyHold) {
        verdict = SCORECARD_VERDICTS.HOLD_END_USER_ONLY;
        reasons.push(
          'High pain (>= 4) reported solely by END_USER interviews with 0 ECONOMIC_BUYER interviews; GO_PROMOTE blocked.',
        );
      } else {
        const promoteGaps: string[] = [];

        const minPain4Pct = Math.max(60, normalizePct(overrides?.pain4MinPct) ?? 60);
        if (Number(pain4Pct.toFixed(1)) < minPain4Pct) {
          promoteGaps.push(
            `Pain >= 4 rate is ${pain4Pct.toFixed(1)}% (requires >= ${minPain4Pct}%).`,
          );
        }

        if (overrides?.pain3MinPct !== undefined) {
          const minPain3Pct = normalizePct(overrides.pain3MinPct)!;
          if (Number(pain3Pct.toFixed(1)) < minPain3Pct) {
            promoteGaps.push(
              `Pain >= 3 rate is ${pain3Pct.toFixed(1)}% (requires >= ${minPain3Pct}%).`,
            );
          }
        }

        const minLevel3Pct = Math.max(30, normalizePct(overrides?.level3MinPct) ?? 30);
        if (Number(level3Pct.toFixed(1)) < minLevel3Pct) {
          promoteGaps.push(
            `Commitment Level >= 3 rate is ${level3Pct.toFixed(1)}% (requires >= ${minLevel3Pct}%).`,
          );
        }

        const minLevel45 = Math.max(2, overrides?.level45MinCount ?? 2);
        if (metrics.level45Count < minLevel45) {
          promoteGaps.push(
            `Commitment Level 4-5 count is ${metrics.level45Count} (requires >= ${minLevel45}).`,
          );
        }

        const acvBasis = campaign.targetAcvMinUsd ?? campaign.targetAcvMaxUsd ?? null;
        const baseStatusQuoFloor = acvBasis !== null ? acvBasis * 3 : 0;
        const effectiveStatusQuoFloor = Math.max(
          baseStatusQuoFloor,
          overrides?.minStatusQuoMedianUsd ?? 0,
        );
        if (
          effectiveStatusQuoFloor > 0 &&
          (metrics.medianStatusQuoUsd === null ||
            metrics.medianStatusQuoUsd < effectiveStatusQuoFloor)
        ) {
          promoteGaps.push(
            `Median status quo annual cost is $${metrics.medianStatusQuoUsd ?? 0} (requires >= $${effectiveStatusQuoFloor}).`,
          );
        }

        const requiredExpPasses = Math.max(1, overrides?.expMinPassCount ?? 1);
        if (experimentsSummary.completed === 0) {
          promoteGaps.push(
            `Requires >= ${requiredExpPasses} completed passing EXP-XXX experiment (0 completed).`,
          );
        } else if (experimentsSummary.passed < requiredExpPasses) {
          promoteGaps.push(
            `EXP-XXX pass count is ${experimentsSummary.passed} (requires >= ${requiredExpPasses}).`,
          );
        }

        const minGrossMargin = Math.max(
          65,
          overrides?.expMinGrossMarginPct ??
            (overrides?.maxHumanLaborPct !== undefined && overrides.maxHumanLaborPct > 20
              ? 100 - overrides.maxHumanLaborPct
              : 65),
        );
        if (
          experimentsSummary.minGrossMarginPct === null ||
          experimentsSummary.minGrossMarginPct < minGrossMargin
        ) {
          promoteGaps.push(
            `EXP-XXX minimum gross margin is ${experimentsSummary.minGrossMarginPct ?? 'N/A'}% (requires >= ${minGrossMargin}%).`,
          );
        }

        const passedExps = finishedExperiments.filter((e) => e.successMetricPassed);
        if (overrides?.requiresZeroPublicLlm && passedExps.some((e) => !e.zeroPublicLlmVerified)) {
          promoteGaps.push('§9 security gate failed: zeroPublicLlmVerified must be true on EXP-XXX.');
        }
        if (overrides?.requiresNdaForLevel3 && passedExps.some((e) => !e.mutualNdaSigned)) {
          promoteGaps.push('§9 legal gate failed: mutualNdaSigned must be true on EXP-XXX.');
        }
        if (overrides?.excludeItarEarFromExperiments && passedExps.some((e) => !e.itarEarCleared)) {
          promoteGaps.push('§9 ITAR/EAR gate failed: itarEarCleared must be true on EXP-XXX.');
        }

        const minRegionsRequired = Math.max(
          checkpoint === CHECKPOINT_STAGES.CHECKPOINT_3 ? 2 : 1,
          overrides?.requiredRegionsMin ??
            (checkpoint === CHECKPOINT_STAGES.CHECKPOINT_3 ? campaign.minRegions : 1),
        );
        if (distinctRegions < minRegionsRequired) {
          promoteGaps.push(
            `Distinct regions covered is ${distinctRegions} (requires >= ${minRegionsRequired}).`,
          );
        }

        if (overrides?.requiredRegionCounts) {
          const allBucketKeys = Object.keys(overrides.requiredRegionCounts);
          for (const [bucketKey, minCount] of Object.entries(overrides.requiredRegionCounts)) {
            const actualCount = countInterviewsInRegionBucket(
              primaryValid,
              bucketKey,
              allBucketKeys,
            );
            if (actualCount < minCount) {
              promoteGaps.push(
                `Region bucket "${bucketKey}" has ${actualCount} Primary ICP interviews (requires >= ${minCount}).`,
              );
            }
          }
        }

        if (checkpoint === CHECKPOINT_STAGES.CHECKPOINT_3 && economicBuyerCount < 5) {
          promoteGaps.push(
            `Checkpoint 3 requires >= 5 direct ECONOMIC_BUYER interviews (found ${economicBuyerCount}).`,
          );
        }

        if (promoteGaps.length === 0) {
          verdict = SCORECARD_VERDICTS.GO_PROMOTE;
          reasons.push(
            `All ${checkpoint} base Scorecard and §9 criteria satisfied (n=${n}, Pain>=4=${pain4Pct.toFixed(1)}%, Level>=3=${level3Pct.toFixed(1)}%, EXP passed=${experimentsSummary.passed}).`,
          );
        } else {
          verdict = SCORECARD_VERDICTS.ITERATE_WEDGE;
          reasons.push(...promoteGaps);
        }
      }
    }
  }

  if (experimentsSummary.overduePurgeCount > 0) {
    reasons.push(
      `Retention warning: ${experimentsSummary.overduePurgeCount} experiment(s) have overdue 30-day data purge.`,
    );
  }

  return {
    campaignId,
    mode: campaign.mode,
    checkpoint,
    verdict,
    reasons,
    metrics,
    partnerCohort,
    excludedCounts,
    endUserOnlyHold,
    experimentsSummary,
    overridesApplied: overrides,
  };
}
