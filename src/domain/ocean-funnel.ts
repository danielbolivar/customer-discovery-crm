import type { DatabaseSync } from 'node:sqlite';
import { withImmediateTransaction } from '../db/client.ts';
import {
  appendAuditLog,
  getCampaignById,
  getOceanById,
  listInterviews,
  listLeads,
  listOceans,
  listOutboundTouches,
  moveLeadsToOcean,
  upsertOcean,
} from '../db/repositories.ts';
import {
  BUYER_ROLES,
  LEAD_STAGES,
  OCEAN_LEVELS,
  OCEAN_STATUSES,
  SIGNAL_VERDICTS,
  TOUCH_STATUSES,
} from '../types/domain.ts';
import type {
  Language,
  Lead,
  LeadStage,
  NarrowOceanParams,
  Ocean,
  OceanFunnelMetrics,
  OceanLevel,
  OceanNarrowFilter,
} from '../types/domain.ts';

const OCEAN_LEVEL_RANK: Record<OceanLevel, number> = {
  [OCEAN_LEVELS.BROAD_OCEAN]: 0,
  [OCEAN_LEVELS.SUB_SEGMENT]: 1,
  [OCEAN_LEVELS.WEDGE_COHORT]: 2,
  [OCEAN_LEVELS.SNIPER_BATCH]: 3,
};

const CONTACTED_STAGES: ReadonlySet<LeadStage> = new Set([
  LEAD_STAGES.TOUCH_1_SENT,
  LEAD_STAGES.TOUCH_2_SENT,
  LEAD_STAGES.TOUCH_3_SENT,
  LEAD_STAGES.TOUCH_4_SENT,
  LEAD_STAGES.REPLIED,
  LEAD_STAGES.INTERVIEW_SCHEDULED,
  LEAD_STAGES.INTERVIEWED,
  LEAD_STAGES.LEVEL_3_SAMPLE,
  LEAD_STAGES.LEVEL_4_5_COMMITTED,
  LEAD_STAGES.OPTED_OUT,
  LEAD_STAGES.BOUNCED,
]);

const REPLIED_STAGES: ReadonlySet<LeadStage> = new Set([
  LEAD_STAGES.REPLIED,
  LEAD_STAGES.INTERVIEW_SCHEDULED,
  LEAD_STAGES.INTERVIEWED,
  LEAD_STAGES.LEVEL_3_SAMPLE,
  LEAD_STAGES.LEVEL_4_5_COMMITTED,
]);

export interface NarrowOceanResult {
  ocean: Ocean;
  movedLeadCount: number;
  skippedLeadCount: number;
}

export interface OceanHierarchyNode {
  ocean: Ocean;
  directLeadCount: number;
  totalLeadCount: number;
  children: OceanHierarchyNode[];
}

function expandRegionTokens(regions: string[]): Set<string> {
  const tokens = new Set<string>();
  for (const raw of regions) {
    const upper = raw.trim().toUpperCase();
    if (!upper) continue;
    tokens.add(upper);
    if (upper.includes('/')) {
      for (const part of upper.split('/')) {
        const trimmed = part.trim();
        if (trimmed) tokens.add(trimmed);
      }
    }
  }
  return tokens;
}

export function matchesOceanFilter(lead: Lead, filter: OceanNarrowFilter): boolean {
  const rawRegions = [
    ...(filter.regions ?? []),
    ...(filter.region !== undefined ? [filter.region] : []),
  ];
  if (rawRegions.length > 0) {
    const allowedRegions = expandRegionTokens(rawRegions);
    const leadRegion = lead.region.trim().toUpperCase();
    if (!allowedRegions.has(leadRegion)) {
      return false;
    }
  }

  const allowedLanguages: Language[] = [
    ...(filter.languages ?? []),
    ...(filter.language !== undefined ? [filter.language] : []),
  ];
  if (allowedLanguages.length > 0 && !allowedLanguages.includes(lead.language)) {
    return false;
  }

  if (filter.minEmployees !== undefined) {
    if (lead.companySizeEmployees === null || lead.companySizeEmployees < filter.minEmployees) {
      return false;
    }
  }

  if (filter.maxEmployees !== undefined) {
    if (lead.companySizeEmployees === null || lead.companySizeEmployees > filter.maxEmployees) {
      return false;
    }
  }

  if (filter.buyerRoles && filter.buyerRoles.length > 0) {
    if (!filter.buyerRoles.includes(lead.buyerRole)) {
      return false;
    }
  }

  const leadTags = new Set(lead.icpTags.map((tag) => tag.trim().toLowerCase()).filter(Boolean));

  if (filter.requiredTags && filter.requiredTags.length > 0) {
    for (const reqTag of filter.requiredTags) {
      const normalized = reqTag.trim().toLowerCase();
      if (normalized && !leadTags.has(normalized)) {
        return false;
      }
    }
  }

  if (filter.excludedTags && filter.excludedTags.length > 0) {
    for (const exTag of filter.excludedTags) {
      const normalized = exTag.trim().toLowerCase();
      if (normalized && leadTags.has(normalized)) {
        return false;
      }
    }
  }

  if (filter.excludeItarEar && lead.itarEarRestricted) {
    return false;
  }

  if (filter.excludePhi && lead.phiPresent) {
    return false;
  }

  return true;
}

export function narrowOcean(db: DatabaseSync, params: NarrowOceanParams): NarrowOceanResult {
  return withImmediateTransaction(db, () => {
    const campaign = getCampaignById(db, params.campaignId);
    if (!campaign) {
      throw new Error(`Campaign not found: ${params.campaignId}`);
    }

    const parentOcean = getOceanById(db, params.parentOceanId);
    if (!parentOcean) {
      throw new Error(`Parent ocean not found: ${params.parentOceanId}`);
    }
    if (parentOcean.campaignId !== params.campaignId) {
      throw new Error(
        `Parent ocean ${params.parentOceanId} belongs to campaign ${parentOcean.campaignId}, expected ${params.campaignId}`,
      );
    }

    if (
      params.level === OCEAN_LEVELS.BROAD_OCEAN ||
      OCEAN_LEVEL_RANK[params.level] < OCEAN_LEVEL_RANK[parentOcean.level]
    ) {
      throw new Error(
        `Invalid ocean narrowing transition: ${parentOcean.level} -> ${params.level}`,
      );
    }

    const parentLeads = listLeads(db, {
      campaignId: params.campaignId,
      oceanId: parentOcean.id,
    });

    const matchedLeads = parentLeads.filter((lead) => matchesOceanFilter(lead, params.filter));
    const movedLeadCount = matchedLeads.length;
    const skippedLeadCount = parentLeads.length - movedLeadCount;

    const filterRegions = [
      ...(params.filter.regions ?? []),
      ...(params.filter.region !== undefined ? [params.filter.region] : []),
    ]
      .map((r) => r.trim())
      .filter(Boolean);

    const filterLanguages: Language[] = Array.from(
      new Set([
        ...(params.filter.languages ?? []),
        ...(params.filter.language !== undefined ? [params.filter.language] : []),
      ]),
    );

    const antiPatterns = Array.from(
      new Set([
        ...parentOcean.antiPatterns,
        ...(params.filter.excludedTags ?? []).map((t) => `excluded_tag:${t}`),
        ...(params.filter.excludeItarEar ? ['ITAR_EAR_RESTRICTED'] : []),
        ...(params.filter.excludePhi ? ['PHI_PRESENT'] : []),
      ]),
    );

    const defaultStatus =
      params.level === OCEAN_LEVELS.SNIPER_BATCH
        ? OCEAN_STATUSES.ACTIVE_SNIPER
        : OCEAN_STATUSES.EXPLORING;

    const childOcean = upsertOcean(db, {
      parentId: parentOcean.id,
      campaignId: params.campaignId,
      name: params.name,
      level: params.level,
      status: params.status ?? defaultStatus,
      regionScope: filterRegions.length > 0 ? filterRegions : parentOcean.regionScope,
      languages: filterLanguages.length > 0 ? filterLanguages : parentOcean.languages,
      icpCriteria: {
        ...parentOcean.icpCriteria,
        narrowFilter: params.filter,
      },
      antiPatterns,
      narrowingRationale: params.narrowingRationale,
      targetAcvUsd: params.targetAcvUsd !== undefined ? params.targetAcvUsd : parentOcean.targetAcvUsd,
      estimatedAccounts: params.estimatedAccounts ?? movedLeadCount,
    });

    if (matchedLeads.length > 0) {
      moveLeadsToOcean(
        db,
        matchedLeads.map((lead) => lead.id),
        childOcean.id,
      );
    }

    appendAuditLog(db, {
      eventType: 'OCEAN_NARROWED',
      actor: 'ocean-funnel',
      entityType: 'ocean',
      entityId: childOcean.id,
      payload: {
        campaignId: params.campaignId,
        parentOceanId: parentOcean.id,
        level: params.level,
        movedLeadCount,
        skippedLeadCount,
        narrowingRationale: params.narrowingRationale,
        filter: params.filter,
      },
    });

    return {
      ocean: childOcean,
      movedLeadCount,
      skippedLeadCount,
    };
  });
}

function collectDescendantOceanIds(oceans: Ocean[], rootOceanId: string): Set<string> {
  const childrenByParent = new Map<string, string[]>();
  for (const ocean of oceans) {
    if (!ocean.parentId) continue;
    const list = childrenByParent.get(ocean.parentId) ?? [];
    list.push(ocean.id);
    childrenByParent.set(ocean.parentId, list);
  }

  const visited = new Set<string>();
  const queue = [rootOceanId];
  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current)) continue;
    visited.add(current);
    const children = childrenByParent.get(current) ?? [];
    for (const childId of children) {
      if (!visited.has(childId)) {
        queue.push(childId);
      }
    }
  }
  return visited;
}

export function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid]!;
  }
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function roundRate(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return Number((numerator / denominator).toFixed(4));
}

export function getOceanFunnelMetrics(
  db: DatabaseSync,
  campaignId: string,
  oceanId?: string,
): OceanFunnelMetrics {
  const campaign = getCampaignById(db, campaignId);
  if (!campaign) {
    throw new Error(`Campaign not found: ${campaignId}`);
  }

  const allCampaignOceans = listOceans(db, campaignId);
  let scopeOceanIds: Set<string> | null = null;

  if (oceanId !== undefined) {
    const targetOcean = allCampaignOceans.find((o) => o.id === oceanId);
    if (!targetOcean) {
      throw new Error(`Ocean ${oceanId} not found in campaign ${campaignId}`);
    }
    scopeOceanIds = collectDescendantOceanIds(allCampaignOceans, oceanId);
  }

  const allLeads = listLeads(db, { campaignId });
  const scopedLeads = scopeOceanIds
    ? allLeads.filter((lead) => lead.oceanId !== null && scopeOceanIds.has(lead.oceanId))
    : allLeads;
  const scopedLeadIds = new Set(scopedLeads.map((lead) => lead.id));

  const sentTouchLeadIds = new Set<string>();
  const allTouches = listOutboundTouches(db, { campaignId });
  for (const touch of allTouches) {
    if (
      (touch.status === TOUCH_STATUSES.SENT || touch.status === TOUCH_STATUSES.DRY_RUN_SENT) &&
      scopedLeadIds.has(touch.leadId)
    ) {
      sentTouchLeadIds.add(touch.leadId);
    }
  }

  let contacted = 0;
  let replied = 0;
  let optedOut = 0;
  let bounced = 0;

  for (const lead of scopedLeads) {
    if (CONTACTED_STAGES.has(lead.stage) || sentTouchLeadIds.has(lead.id)) {
      contacted += 1;
    }
    if (REPLIED_STAGES.has(lead.stage)) {
      replied += 1;
    }
    if (lead.stage === LEAD_STAGES.OPTED_OUT) {
      optedOut += 1;
    }
    if (lead.stage === LEAD_STAGES.BOUNCED) {
      bounced += 1;
    }
  }

  const allInterviews = listInterviews(db, { campaignId });
  const scopedInterviews = scopeOceanIds
    ? allInterviews.filter(
        (interview) =>
          (interview.oceanId !== null && scopeOceanIds.has(interview.oceanId)) ||
          (interview.oceanId === null &&
            interview.leadId !== null &&
            scopedLeadIds.has(interview.leadId)),
      )
    : allInterviews;

  let excludedInterviews = 0;
  let partnerInterviewsValid = 0;
  const primaryValidInterviews = [];

  for (const interview of scopedInterviews) {
    if (interview.signalVerdict !== SIGNAL_VERDICTS.VALID_SIGNAL) {
      excludedInterviews += 1;
      continue;
    }
    if (interview.buyerRole === BUYER_ROLES.CHANNEL_PARTNER) {
      partnerInterviewsValid += 1;
      continue;
    }
    primaryValidInterviews.push(interview);
  }

  const n = primaryValidInterviews.length;
  const pain3PlusCount = primaryValidInterviews.filter((i) => i.painScore >= 3).length;
  const pain4PlusCount = primaryValidInterviews.filter((i) => i.painScore >= 4).length;
  const level3PlusCount = primaryValidInterviews.filter((i) => i.commitmentLevel >= 3).length;
  const level45Count = primaryValidInterviews.filter((i) => i.commitmentLevel >= 4).length;

  const statusQuoCosts = primaryValidInterviews
    .map((i) => i.statusQuoAnnualCostUsd)
    .filter((cost): cost is number => cost !== null && Number.isFinite(cost));

  const regionsCovered: Record<string, number> = {};
  for (const interview of primaryValidInterviews) {
    const regionKey = interview.region.trim() || 'UNKNOWN';
    regionsCovered[regionKey] = (regionsCovered[regionKey] ?? 0) + 1;
  }

  return {
    campaignId,
    oceanId: oceanId ?? null,
    sourced: scopedLeads.length,
    contacted,
    replied,
    optedOut,
    bounced,
    primaryInterviewsValid: n,
    partnerInterviewsValid,
    excludedInterviews,
    pain3PlusRate: roundRate(pain3PlusCount, n),
    pain4PlusRate: roundRate(pain4PlusCount, n),
    medianStatusQuoUsd: computeMedian(statusQuoCosts),
    level3PlusCount,
    level45Count,
    regionsCovered,
  };
}

export function listOceanHierarchy(db: DatabaseSync, campaignId: string): OceanHierarchyNode[] {
  const oceans = listOceans(db, campaignId);
  const leads = listLeads(db, { campaignId });

  const directCounts = new Map<string, number>();
  for (const lead of leads) {
    if (!lead.oceanId) continue;
    directCounts.set(lead.oceanId, (directCounts.get(lead.oceanId) ?? 0) + 1);
  }

  const oceanIds = new Set(oceans.map((o) => o.id));
  const childrenByParent = new Map<string | null, Ocean[]>();

  for (const ocean of oceans) {
    const parentKey = ocean.parentId && oceanIds.has(ocean.parentId) ? ocean.parentId : null;
    const list = childrenByParent.get(parentKey) ?? [];
    list.push(ocean);
    childrenByParent.set(parentKey, list);
  }

  const buildNode = (ocean: Ocean, visited: Set<string>): OceanHierarchyNode => {
    visited.add(ocean.id);
    const childOceans = childrenByParent.get(ocean.id) ?? [];
    const children: OceanHierarchyNode[] = [];
    let childLeadSum = 0;

    for (const child of childOceans) {
      if (visited.has(child.id)) continue;
      const childNode = buildNode(child, visited);
      children.push(childNode);
      childLeadSum += childNode.totalLeadCount;
    }

    const directLeadCount = directCounts.get(ocean.id) ?? 0;
    return {
      ocean,
      directLeadCount,
      totalLeadCount: directLeadCount + childLeadSum,
      children,
    };
  };

  const roots = childrenByParent.get(null) ?? [];
  const visited = new Set<string>();
  return roots.map((root) => buildNode(root, visited));
}
