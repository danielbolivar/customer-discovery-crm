import { randomUUID } from 'node:crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import {
  COHORT_TYPES,
  DISCOVERY_CHANNELS,
  DOMAIN_STATUSES,
  EXPERIMENT_STATUSES,
  LANGUAGES,
  LEAD_STAGES,
  MAILBOX_STATUSES,
  OCEAN_STATUSES,
  TRANSPORT_PROVIDERS,
  deriveCohortType,
} from '../types/domain.ts';
import type {
  AuditLogEntry,
  BuyerRole,
  Campaign,
  CampaignMode,
  CampaignStatus,
  CohortType,
  DiscoveryChannel,
  DomainStatus,
  Experiment,
  ExperimentStatus,
  ExperimentType,
  InboundClassification,
  InboundEvent,
  Interview,
  Language,
  Lead,
  LeadStage,
  MailboxStatus,
  Ocean,
  OceanLevel,
  OceanStatus,
  OutboundTouch,
  PolicyEvaluationResult,
  ScorecardOverrides,
  SenderDomain,
  SenderMailbox,
  SequenceTemplate,
  SignalVerdict,
  SuppressionEntry,
  SuppressionReason,
  TouchStatus,
  TransportProvider,
} from '../types/domain.ts';

type SqlRow = Record<string, unknown>;

function nowIso(): string {
  return new Date().toISOString();
}

function boolFromInt(val: unknown): boolean {
  return Number(val) === 1;
}

function intFromBool(val: boolean | undefined, fallback = false): number {
  return (val ?? fallback) ? 1 : 0;
}

function asString(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val : fallback;
}

function asNullableString(val: unknown): string | null {
  return typeof val === 'string' ? val : null;
}

function asNumber(val: unknown, fallback = 0): number {
  return typeof val === 'number' ? val : fallback;
}

function asNullableNumber(val: unknown): number | null {
  return typeof val === 'number' ? val : null;
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string' || raw.trim() === '') {
    return fallback;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function extractDomainFromEmail(email: string): string {
  const normalized = normalizeEmail(email);
  const atIdx = normalized.lastIndexOf('@');
  if (atIdx < 0) return '';
  return normalized.slice(atIdx + 1);
}

// ============================================================================
// Row Mappers
// ============================================================================

function mapCampaignRow(row: SqlRow): Campaign {
  return {
    id: asString(row.id),
    name: asString(row.name),
    mode: asString(row.mode) as CampaignMode,
    status: asString(row.status) as CampaignStatus,
    linkedIdeaId: asNullableString(row.linked_idea_id),
    linkedProblemId: asNullableString(row.linked_problem_id),
    linkedHypothesisId: asNullableString(row.linked_hypothesis_id),
    wedgeSummary: asString(row.wedge_summary),
    redTeamProhibitions: parseJson<string[]>(row.red_team_prohibitions_json, []),
    targetAcvMinUsd: asNullableNumber(row.target_acv_min_usd),
    targetAcvMaxUsd: asNullableNumber(row.target_acv_max_usd),
    targetPrimaryN: asNumber(row.target_primary_n, 15),
    targetPartnerN: asNumber(row.target_partner_n, 5),
    minRegions: asNumber(row.min_regions, 2),
    scorecardOverrides: parseJson<ScorecardOverrides | null>(row.scorecard_overrides_json, null),
    sourceMarkdownPath: asNullableString(row.source_markdown_path),
    createdAt: asString(row.created_at),
    updatedAt: asString(row.updated_at),
  };
}

function mapOceanRow(row: SqlRow): Ocean {
  return {
    id: asString(row.id),
    parentId: asNullableString(row.parent_id),
    campaignId: asString(row.campaign_id),
    name: asString(row.name),
    level: asString(row.level) as OceanLevel,
    status: asString(row.status) as OceanStatus,
    regionScope: parseJson<string[]>(row.region_scope_json, []),
    languages: parseJson<Language[]>(row.languages_json, []),
    icpCriteria: parseJson<Record<string, unknown>>(row.icp_criteria_json, {}),
    antiPatterns: parseJson<string[]>(row.anti_patterns_json, []),
    narrowingRationale: asString(row.narrowing_rationale),
    targetAcvUsd: asNullableNumber(row.target_acv_usd),
    estimatedAccounts: asNullableNumber(row.estimated_accounts),
    createdAt: asString(row.created_at),
    updatedAt: asString(row.updated_at),
  };
}

function mapLeadRow(row: SqlRow): Lead {
  return {
    id: asString(row.id),
    campaignId: asString(row.campaign_id),
    oceanId: asNullableString(row.ocean_id),
    companyName: asString(row.company_name),
    companyDomain: asNullableString(row.company_domain),
    companySizeEmployees: asNullableNumber(row.company_size_employees),
    companyRevenueBand: asNullableString(row.company_revenue_band),
    region: asString(row.region),
    language: asString(row.language, LANGUAGES.EN) as Language,
    contactName: asNullableString(row.contact_name),
    contactFirstName: asNullableString(row.contact_first_name),
    contactTitle: asString(row.contact_title),
    contactEmail: asNullableString(row.contact_email),
    linkedinUrl: asNullableString(row.linkedin_url),
    buyerRole: asString(row.buyer_role) as BuyerRole,
    cohortType: asString(row.cohort_type) as CohortType,
    channel: asString(row.channel) as DiscoveryChannel,
    publicTrigger: asString(row.public_trigger),
    triggerSourceUrl: asNullableString(row.trigger_source_url),
    triggerVerifiedAt: asNullableString(row.trigger_verified_at),
    minedJargon: asNullableString(row.mined_jargon),
    itarEarRestricted: boolFromInt(row.itar_ear_restricted),
    phiPresent: boolFromInt(row.phi_present),
    stage: asString(row.stage) as LeadStage,
    referredByLeadId: asNullableString(row.referred_by_lead_id),
    icpTags: parseJson<string[]>(row.icp_tags_json, []),
    notes: asString(row.notes),
    createdAt: asString(row.created_at),
    updatedAt: asString(row.updated_at),
  };
}

function mapSenderDomainRow(row: SqlRow): SenderDomain {
  return {
    id: asString(row.id),
    domain: asString(row.domain),
    isPrimaryCorporateDomain: boolFromInt(row.is_primary_corporate_domain),
    isFreeWebmail: boolFromInt(row.is_free_webmail),
    spfVerified: boolFromInt(row.spf_verified),
    dkimVerified: boolFromInt(row.dkim_verified),
    dmarcVerified: boolFromInt(row.dmarc_verified),
    dailyDomainLimit: asNumber(row.daily_domain_limit, 40),
    warmupStartedAt: asNullableString(row.warmup_started_at),
    warmupStageDay: asNumber(row.warmup_stage_day, 1),
    physicalAddress: asString(row.physical_address),
    status: asString(row.status) as DomainStatus,
    createdAt: asString(row.created_at),
    updatedAt: asString(row.updated_at),
  };
}

function mapSenderMailboxRow(row: SqlRow): SenderMailbox {
  return {
    id: asString(row.id),
    domainId: asString(row.domain_id),
    emailAddress: asString(row.email_address),
    displayName: asString(row.display_name),
    senderIdentityLine: asString(row.sender_identity_line),
    providerType: asString(row.provider_type) as TransportProvider,
    dailyLimit: asNumber(row.daily_limit, 25),
    hourlyLimit: asNumber(row.hourly_limit, 6),
    minJitterSeconds: asNumber(row.min_jitter_seconds, 90),
    maxJitterSeconds: asNumber(row.max_jitter_seconds, 240),
    warmupEnabled: boolFromInt(row.warmup_enabled),
    status: asString(row.status) as MailboxStatus,
    createdAt: asString(row.created_at),
    updatedAt: asString(row.updated_at),
  };
}

function mapSequenceTemplateRow(row: SqlRow): SequenceTemplate {
  return {
    id: asString(row.id),
    campaignId: asString(row.campaign_id),
    oceanId: asNullableString(row.ocean_id),
    touchNumber: asNumber(row.touch_number, 1),
    dayOffset: asNumber(row.day_offset, 0),
    channel: asString(row.channel) as DiscoveryChannel,
    language: asString(row.language) as Language,
    cohortTarget: asString(row.cohort_target) as CohortType,
    subjectTemplate: asString(row.subject_template),
    bodyTemplate: asString(row.body_template),
    requiresTrigger: boolFromInt(row.requires_trigger),
    allowExternalLinks: boolFromInt(row.allow_external_links),
    maxWords: asNumber(row.max_words, 180),
    createdAt: asString(row.created_at),
    updatedAt: asString(row.updated_at),
  };
}

function mapOutboundTouchRow(row: SqlRow): OutboundTouch {
  return {
    id: asString(row.id),
    leadId: asString(row.lead_id),
    campaignId: asString(row.campaign_id),
    mailboxId: asNullableString(row.mailbox_id),
    templateId: asNullableString(row.template_id),
    touchNumber: asNumber(row.touch_number, 1),
    channel: asString(row.channel) as DiscoveryChannel,
    language: asString(row.language) as Language,
    renderedSubject: asString(row.rendered_subject),
    renderedBody: asString(row.rendered_body),
    threadId: asNullableString(row.thread_id),
    providerMessageId: asNullableString(row.provider_message_id),
    inReplyTo: asNullableString(row.in_reply_to),
    transportMode: asString(row.transport_mode) as TransportProvider,
    status: asString(row.status) as TouchStatus,
    policyCheck: parseJson<PolicyEvaluationResult | null>(row.policy_check_json, null),
    scheduledFor: asNullableString(row.scheduled_for),
    sentAt: asNullableString(row.sent_at),
    createdAt: asString(row.created_at),
  };
}

function mapSuppressionRow(row: SqlRow): SuppressionEntry {
  return {
    id: asString(row.id),
    emailNormalized: asString(row.email_normalized),
    domainNormalized: asString(row.domain_normalized),
    reason: asString(row.reason) as SuppressionReason,
    sourceText: asString(row.source_text),
    leadId: asNullableString(row.lead_id),
    createdAt: asString(row.created_at),
  };
}

function mapInboundEventRow(row: SqlRow): InboundEvent {
  return {
    id: asString(row.id),
    leadId: asNullableString(row.lead_id),
    touchId: asNullableString(row.touch_id),
    fromEmail: asString(row.from_email),
    subject: asString(row.subject),
    bodySnippet: asString(row.body_snippet),
    classification: asString(row.classification) as InboundClassification,
    autoSuppressed: boolFromInt(row.auto_suppressed),
    receivedAt: asString(row.received_at),
  };
}

function mapInterviewRow(row: SqlRow): Interview {
  return {
    id: asString(row.id),
    campaignId: asString(row.campaign_id),
    oceanId: asNullableString(row.ocean_id),
    leadId: asNullableString(row.lead_id),
    interviewDate: asString(row.interview_date),
    language: asString(row.language) as Language,
    region: asString(row.region),
    channel: asString(row.channel) as DiscoveryChannel,
    buyerRole: asString(row.buyer_role) as BuyerRole,
    signalVerdict: asString(row.signal_verdict) as SignalVerdict,
    painScore: asNumber(row.pain_score, 0),
    commitmentLevel: asNumber(row.commitment_level, 0),
    statusQuoAnnualCostUsd: asNullableNumber(row.status_quo_annual_cost_usd),
    weeklyHoursBurned: asNullableNumber(row.weekly_hours_burned),
    incumbentSufficient: boolFromInt(row.incumbent_sufficient),
    recordingBotUsed: boolFromInt(row.recording_bot_used),
    pitchedBeforeBlindWindow: boolFromInt(row.pitched_before_blind_window),
    lastIncident90d: boolFromInt(row.last_incident_90d),
    verbatimQuotes: parseJson<string[]>(row.verbatim_quotes_json, []),
    shorthandNotes: asString(row.shorthand_notes),
    introsPromisedCount: asNumber(row.intros_promised_count, 0),
    createdAt: asString(row.created_at),
  };
}

function mapExperimentRow(row: SqlRow): Experiment {
  return {
    id: asString(row.id),
    campaignId: asString(row.campaign_id),
    leadId: asNullableString(row.lead_id),
    experimentType: asString(row.experiment_type) as ExperimentType,
    mutualNdaSigned: boolFromInt(row.mutual_nda_signed),
    itarEarCleared: boolFromInt(row.itar_ear_cleared),
    phiCleared: boolFromInt(row.phi_cleared),
    zeroPublicLlmVerified: boolFromInt(row.zero_public_llm_verified),
    retentionPurgeDueAt: asNullableString(row.retention_purge_due_at),
    purgedAt: asNullableString(row.purged_at),
    humanHoursSpent: asNullableNumber(row.human_hours_spent),
    projectedGrossMarginPct: asNullableNumber(row.projected_gross_margin_pct),
    successMetricPassed: boolFromInt(row.success_metric_passed),
    status: asString(row.status) as ExperimentStatus,
    summary: asString(row.summary),
    createdAt: asString(row.created_at),
    updatedAt: asString(row.updated_at),
  };
}

function mapAuditLogRow(row: SqlRow): AuditLogEntry {
  return {
    id: asNumber(row.id, 0),
    eventType: asString(row.event_type),
    actor: asString(row.actor),
    entityType: asString(row.entity_type),
    entityId: asString(row.entity_id),
    payload: parseJson<Record<string, unknown>>(row.payload_json, {}),
    createdAt: asString(row.created_at),
  };
}

// ============================================================================
// Input Types
// ============================================================================

export interface UpsertCampaignInput {
  id: string;
  name: string;
  mode: CampaignMode;
  status?: CampaignStatus;
  linkedIdeaId?: string | null;
  linkedProblemId?: string | null;
  linkedHypothesisId?: string | null;
  wedgeSummary?: string;
  redTeamProhibitions?: string[];
  targetAcvMinUsd?: number | null;
  targetAcvMaxUsd?: number | null;
  targetPrimaryN?: number;
  targetPartnerN?: number;
  minRegions?: number;
  scorecardOverrides?: ScorecardOverrides | null;
  sourceMarkdownPath?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface UpsertOceanInput {
  id?: string;
  parentId?: string | null;
  campaignId: string;
  name: string;
  level: OceanLevel;
  status?: OceanStatus;
  regionScope?: string[];
  languages?: Language[];
  icpCriteria?: Record<string, unknown>;
  antiPatterns?: string[];
  narrowingRationale?: string;
  targetAcvUsd?: number | null;
  estimatedAccounts?: number | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface UpsertLeadInput {
  id?: string;
  campaignId: string;
  oceanId?: string | null;
  companyName: string;
  companyDomain?: string | null;
  companySizeEmployees?: number | null;
  companyRevenueBand?: string | null;
  region?: string;
  language?: Language;
  contactName?: string | null;
  contactFirstName?: string | null;
  contactTitle?: string;
  contactEmail?: string | null;
  linkedinUrl?: string | null;
  buyerRole: BuyerRole;
  channel?: DiscoveryChannel;
  publicTrigger?: string;
  triggerSourceUrl?: string | null;
  triggerVerifiedAt?: string | null;
  minedJargon?: string | null;
  itarEarRestricted?: boolean;
  phiPresent?: boolean;
  stage?: LeadStage;
  referredByLeadId?: string | null;
  icpTags?: string[];
  notes?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface ListLeadsFilter {
  campaignId?: string;
  oceanId?: string;
  stage?: LeadStage;
  buyerRole?: BuyerRole;
  cohortType?: CohortType;
  language?: Language;
  region?: string;
  excludeItarEar?: boolean;
}

export interface UpsertSenderDomainInput {
  id?: string;
  domain: string;
  isPrimaryCorporateDomain?: boolean;
  isFreeWebmail?: boolean;
  spfVerified?: boolean;
  dkimVerified?: boolean;
  dmarcVerified?: boolean;
  dailyDomainLimit?: number;
  warmupStartedAt?: string | null;
  warmupStageDay?: number;
  physicalAddress?: string;
  status?: DomainStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface UpsertSenderMailboxInput {
  id?: string;
  domainId: string;
  emailAddress: string;
  displayName?: string;
  senderIdentityLine?: string;
  providerType?: TransportProvider;
  dailyLimit?: number;
  hourlyLimit?: number;
  minJitterSeconds?: number;
  maxJitterSeconds?: number;
  warmupEnabled?: boolean;
  status?: MailboxStatus;
  createdAt?: string;
  updatedAt?: string;
}

export interface UpsertSequenceTemplateInput {
  id?: string;
  campaignId: string;
  oceanId?: string | null;
  touchNumber: number;
  dayOffset?: number;
  channel: DiscoveryChannel;
  language: Language;
  cohortTarget?: CohortType;
  subjectTemplate?: string;
  bodyTemplate: string;
  requiresTrigger?: boolean;
  allowExternalLinks?: boolean;
  maxWords?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateOutboundTouchInput {
  id?: string;
  leadId: string;
  campaignId: string;
  mailboxId?: string | null;
  templateId?: string | null;
  touchNumber: number;
  channel: DiscoveryChannel;
  language: Language;
  renderedSubject?: string;
  renderedBody?: string;
  threadId?: string | null;
  providerMessageId?: string | null;
  inReplyTo?: string | null;
  transportMode: TransportProvider;
  status: TouchStatus;
  policyCheck?: PolicyEvaluationResult | null;
  scheduledFor?: string | null;
  sentAt?: string | null;
  createdAt?: string;
}

export interface UpdateOutboundTouchPatch {
  status?: TouchStatus;
  providerMessageId?: string | null;
  threadId?: string | null;
  inReplyTo?: string | null;
  policyCheck?: PolicyEvaluationResult | null;
  scheduledFor?: string | null;
  sentAt?: string | null;
}

export interface ListOutboundTouchesFilter {
  campaignId?: string;
  leadId?: string;
  mailboxId?: string;
  status?: TouchStatus;
  touchNumber?: number;
}

export interface AddSuppressionInput {
  id?: string;
  email: string;
  domain?: string;
  reason: SuppressionReason;
  sourceText?: string;
  leadId?: string | null;
  createdAt?: string;
}

export interface CreateInboundEventInput {
  id?: string;
  leadId?: string | null;
  touchId?: string | null;
  fromEmail: string;
  subject?: string;
  bodySnippet?: string;
  classification: InboundClassification;
  autoSuppressed?: boolean;
  receivedAt?: string;
}

export interface CreateInterviewInput {
  id?: string;
  campaignId: string;
  oceanId?: string | null;
  leadId?: string | null;
  interviewDate?: string;
  language: Language;
  region: string;
  channel: DiscoveryChannel;
  buyerRole: BuyerRole;
  signalVerdict: SignalVerdict;
  painScore: number;
  commitmentLevel: number;
  statusQuoAnnualCostUsd?: number | null;
  weeklyHoursBurned?: number | null;
  incumbentSufficient?: boolean;
  recordingBotUsed?: boolean;
  pitchedBeforeBlindWindow?: boolean;
  lastIncident90d?: boolean;
  verbatimQuotes?: string[];
  shorthandNotes?: string;
  introsPromisedCount?: number;
  createdAt?: string;
}

export interface UpsertExperimentInput {
  id?: string;
  campaignId: string;
  leadId?: string | null;
  experimentType: ExperimentType;
  mutualNdaSigned?: boolean;
  itarEarCleared?: boolean;
  phiCleared?: boolean;
  zeroPublicLlmVerified?: boolean;
  retentionPurgeDueAt?: string | null;
  purgedAt?: string | null;
  humanHoursSpent?: number | null;
  projectedGrossMarginPct?: number | null;
  successMetricPassed?: boolean;
  status?: ExperimentStatus;
  summary?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AppendAuditLogInput {
  eventType: string;
  actor: string;
  entityType: string;
  entityId: string;
  payload?: Record<string, unknown>;
  createdAt?: string;
}

// ============================================================================
// Repository Functions
// ============================================================================

export function upsertCampaign(db: DatabaseSync, input: UpsertCampaignInput): Campaign {
  const now = nowIso();
  const createdAt = input.createdAt ?? now;
  const updatedAt = input.updatedAt ?? now;

  db.prepare(
    `INSERT INTO campaigns (
      id, name, mode, status, linked_idea_id, linked_problem_id, linked_hypothesis_id,
      wedge_summary, red_team_prohibitions_json, target_acv_min_usd, target_acv_max_usd,
      target_primary_n, target_partner_n, min_regions, scorecard_overrides_json,
      source_markdown_path, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      mode = excluded.mode,
      status = excluded.status,
      linked_idea_id = excluded.linked_idea_id,
      linked_problem_id = excluded.linked_problem_id,
      linked_hypothesis_id = excluded.linked_hypothesis_id,
      wedge_summary = excluded.wedge_summary,
      red_team_prohibitions_json = excluded.red_team_prohibitions_json,
      target_acv_min_usd = excluded.target_acv_min_usd,
      target_acv_max_usd = excluded.target_acv_max_usd,
      target_primary_n = excluded.target_primary_n,
      target_partner_n = excluded.target_partner_n,
      min_regions = excluded.min_regions,
      scorecard_overrides_json = excluded.scorecard_overrides_json,
      source_markdown_path = excluded.source_markdown_path,
      updated_at = excluded.updated_at`,
  ).run(
    input.id,
    input.name,
    input.mode,
    input.status ?? 'DRAFT',
    input.linkedIdeaId ?? null,
    input.linkedProblemId ?? null,
    input.linkedHypothesisId ?? null,
    input.wedgeSummary ?? '',
    JSON.stringify(input.redTeamProhibitions ?? []),
    input.targetAcvMinUsd ?? null,
    input.targetAcvMaxUsd ?? null,
    input.targetPrimaryN ?? 15,
    input.targetPartnerN ?? 5,
    input.minRegions ?? 2,
    input.scorecardOverrides ? JSON.stringify(input.scorecardOverrides) : null,
    input.sourceMarkdownPath ?? null,
    createdAt,
    updatedAt,
  );

  const saved = getCampaignById(db, input.id);
  if (!saved) {
    throw new Error(`Failed to persist campaign ${input.id}`);
  }
  return saved;
}

export function getCampaignById(db: DatabaseSync, id: string): Campaign | null {
  const row = db.prepare('SELECT * FROM campaigns WHERE id = ?').get(id) as SqlRow | undefined;
  return row ? mapCampaignRow(row) : null;
}

export function listCampaigns(
  db: DatabaseSync,
  filter?: { status?: CampaignStatus; mode?: CampaignMode },
): Campaign[] {
  const conditions: string[] = [];
  const params: SQLInputValue[] = [];
  if (filter?.status) {
    conditions.push('status = ?');
    params.push(filter.status);
  }
  if (filter?.mode) {
    conditions.push('mode = ?');
    params.push(filter.mode);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM campaigns ${where} ORDER BY id ASC`)
    .all(...params) as SqlRow[];
  return rows.map(mapCampaignRow);
}

export function updateCampaignStatus(
  db: DatabaseSync,
  id: string,
  status: CampaignStatus,
): Campaign | null {
  db.prepare('UPDATE campaigns SET status = ?, updated_at = ? WHERE id = ?').run(
    status,
    nowIso(),
    id,
  );
  return getCampaignById(db, id);
}

export function upsertOcean(db: DatabaseSync, input: UpsertOceanInput): Ocean {
  const id = input.id ?? `OCN-${randomUUID().slice(0, 8)}`;
  const now = nowIso();
  const createdAt = input.createdAt ?? now;
  const updatedAt = input.updatedAt ?? now;

  db.prepare(
    `INSERT INTO oceans (
      id, parent_id, campaign_id, name, level, status, region_scope_json, languages_json,
      icp_criteria_json, anti_patterns_json, narrowing_rationale, target_acv_usd,
      estimated_accounts, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      parent_id = excluded.parent_id,
      campaign_id = excluded.campaign_id,
      name = excluded.name,
      level = excluded.level,
      status = excluded.status,
      region_scope_json = excluded.region_scope_json,
      languages_json = excluded.languages_json,
      icp_criteria_json = excluded.icp_criteria_json,
      anti_patterns_json = excluded.anti_patterns_json,
      narrowing_rationale = excluded.narrowing_rationale,
      target_acv_usd = excluded.target_acv_usd,
      estimated_accounts = excluded.estimated_accounts,
      updated_at = excluded.updated_at`,
  ).run(
    id,
    input.parentId ?? null,
    input.campaignId,
    input.name,
    input.level,
    input.status ?? OCEAN_STATUSES.EXPLORING,
    JSON.stringify(input.regionScope ?? []),
    JSON.stringify(input.languages ?? [LANGUAGES.EN]),
    JSON.stringify(input.icpCriteria ?? {}),
    JSON.stringify(input.antiPatterns ?? []),
    input.narrowingRationale ?? '',
    input.targetAcvUsd ?? null,
    input.estimatedAccounts ?? null,
    createdAt,
    updatedAt,
  );

  const saved = getOceanById(db, id);
  if (!saved) {
    throw new Error(`Failed to persist ocean ${id}`);
  }
  return saved;
}

export function getOceanById(db: DatabaseSync, id: string): Ocean | null {
  const row = db.prepare('SELECT * FROM oceans WHERE id = ?').get(id) as SqlRow | undefined;
  return row ? mapOceanRow(row) : null;
}

export function listOceans(db: DatabaseSync, campaignId?: string): Ocean[] {
  const rows = campaignId
    ? (db
        .prepare('SELECT * FROM oceans WHERE campaign_id = ? ORDER BY created_at ASC, id ASC')
        .all(campaignId) as SqlRow[])
    : (db.prepare('SELECT * FROM oceans ORDER BY campaign_id ASC, created_at ASC').all() as SqlRow[]);
  return rows.map(mapOceanRow);
}

export function updateOceanStatus(db: DatabaseSync, id: string, status: OceanStatus): Ocean | null {
  db.prepare('UPDATE oceans SET status = ?, updated_at = ? WHERE id = ?').run(status, nowIso(), id);
  return getOceanById(db, id);
}

export function upsertLead(db: DatabaseSync, input: UpsertLeadInput): Lead {
  const id = input.id ?? `LEAD-${randomUUID().slice(0, 8)}`;
  const now = nowIso();
  const createdAt = input.createdAt ?? now;
  const updatedAt = input.updatedAt ?? now;
  const cohortType = deriveCohortType(input.buyerRole);
  const firstName =
    input.contactFirstName ??
    (input.contactName ? input.contactName.trim().split(/\s+/)[0] ?? null : null);

  const stageUpdateExpr = input.stage !== undefined ? 'excluded.stage' : 'leads.stage';
  const referredByUpdateExpr =
    input.referredByLeadId !== undefined
      ? 'excluded.referred_by_lead_id'
      : 'leads.referred_by_lead_id';

  db.prepare(
    `INSERT INTO leads (
      id, campaign_id, ocean_id, company_name, company_domain, company_size_employees,
      company_revenue_band, region, language, contact_name, contact_first_name, contact_title,
      contact_email, linkedin_url, buyer_role, cohort_type, channel, public_trigger,
      trigger_source_url, trigger_verified_at, mined_jargon, itar_ear_restricted, phi_present,
      stage, referred_by_lead_id, icp_tags_json, notes, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      campaign_id = excluded.campaign_id,
      ocean_id = excluded.ocean_id,
      company_name = excluded.company_name,
      company_domain = excluded.company_domain,
      company_size_employees = excluded.company_size_employees,
      company_revenue_band = excluded.company_revenue_band,
      region = excluded.region,
      language = excluded.language,
      contact_name = excluded.contact_name,
      contact_first_name = excluded.contact_first_name,
      contact_title = excluded.contact_title,
      contact_email = excluded.contact_email,
      linkedin_url = excluded.linkedin_url,
      buyer_role = excluded.buyer_role,
      cohort_type = excluded.cohort_type,
      channel = excluded.channel,
      public_trigger = excluded.public_trigger,
      trigger_source_url = excluded.trigger_source_url,
      trigger_verified_at = excluded.trigger_verified_at,
      mined_jargon = excluded.mined_jargon,
      itar_ear_restricted = excluded.itar_ear_restricted,
      phi_present = excluded.phi_present,
      stage = ${stageUpdateExpr},
      referred_by_lead_id = ${referredByUpdateExpr},
      icp_tags_json = excluded.icp_tags_json,
      notes = excluded.notes,
      updated_at = excluded.updated_at`,
  ).run(
    id,
    input.campaignId,
    input.oceanId ?? null,
    input.companyName,
    input.companyDomain ?? null,
    input.companySizeEmployees ?? null,
    input.companyRevenueBand ?? null,
    input.region ?? 'US',
    input.language ?? LANGUAGES.EN,
    input.contactName ?? null,
    firstName,
    input.contactTitle ?? '',
    input.contactEmail ? normalizeEmail(input.contactEmail) : null,
    input.linkedinUrl ?? null,
    input.buyerRole,
    cohortType,
    input.channel ?? DISCOVERY_CHANNELS.COLD_EMAIL,
    input.publicTrigger ?? '',
    input.triggerSourceUrl ?? null,
    input.triggerVerifiedAt ?? null,
    input.minedJargon ?? null,
    intFromBool(input.itarEarRestricted, false),
    intFromBool(input.phiPresent, false),
    input.stage ?? LEAD_STAGES.SOURCED,
    input.referredByLeadId ?? null,
    JSON.stringify(input.icpTags ?? []),
    input.notes ?? '',
    createdAt,
    updatedAt,
  );

  const saved = getLeadById(db, id);
  if (!saved) {
    throw new Error(`Failed to persist lead ${id}`);
  }
  return saved;
}

export function getLeadById(db: DatabaseSync, id: string): Lead | null {
  const row = db.prepare('SELECT * FROM leads WHERE id = ?').get(id) as SqlRow | undefined;
  return row ? mapLeadRow(row) : null;
}

export function findLeadByEmail(
  db: DatabaseSync,
  email: string,
  campaignId?: string,
): Lead | null {
  const normalized = normalizeEmail(email);
  const row = campaignId
    ? (db
        .prepare('SELECT * FROM leads WHERE lower(contact_email) = ? AND campaign_id = ? LIMIT 1')
        .get(normalized, campaignId) as SqlRow | undefined)
    : (db
        .prepare('SELECT * FROM leads WHERE lower(contact_email) = ? ORDER BY updated_at DESC LIMIT 1')
        .get(normalized) as SqlRow | undefined);
  return row ? mapLeadRow(row) : null;
}

export function listLeads(db: DatabaseSync, filter?: ListLeadsFilter): Lead[] {
  const conditions: string[] = [];
  const params: SQLInputValue[] = [];
  if (filter?.campaignId) {
    conditions.push('campaign_id = ?');
    params.push(filter.campaignId);
  }
  if (filter?.oceanId) {
    conditions.push('ocean_id = ?');
    params.push(filter.oceanId);
  }
  if (filter?.stage) {
    conditions.push('stage = ?');
    params.push(filter.stage);
  }
  if (filter?.buyerRole) {
    conditions.push('buyer_role = ?');
    params.push(filter.buyerRole);
  }
  if (filter?.cohortType) {
    conditions.push('cohort_type = ?');
    params.push(filter.cohortType);
  }
  if (filter?.language) {
    conditions.push('language = ?');
    params.push(filter.language);
  }
  if (filter?.region) {
    conditions.push('region = ?');
    params.push(filter.region);
  }
  if (filter?.excludeItarEar) {
    conditions.push('itar_ear_restricted = 0');
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM leads ${where} ORDER BY created_at ASC, id ASC`)
    .all(...params) as SqlRow[];
  return rows.map(mapLeadRow);
}

export function updateLeadStage(db: DatabaseSync, id: string, stage: LeadStage): Lead | null {
  db.prepare('UPDATE leads SET stage = ?, updated_at = ? WHERE id = ?').run(stage, nowIso(), id);
  return getLeadById(db, id);
}

export function moveLeadsToOcean(db: DatabaseSync, leadIds: string[], oceanId: string): number {
  if (leadIds.length === 0) return 0;
  const now = nowIso();
  const stmt = db.prepare('UPDATE leads SET ocean_id = ?, updated_at = ? WHERE id = ?');
  let updated = 0;
  for (const leadId of leadIds) {
    const info = stmt.run(oceanId, now, leadId);
    updated += Number(info.changes);
  }
  return updated;
}

export function upsertSenderDomain(db: DatabaseSync, input: UpsertSenderDomainInput): SenderDomain {
  const id = input.id ?? `DOM-${randomUUID().slice(0, 8)}`;
  const now = nowIso();
  const domainNormalized = input.domain.trim().toLowerCase();

  const primaryCorpUpdateExpr =
    input.isPrimaryCorporateDomain !== undefined
      ? 'excluded.is_primary_corporate_domain'
      : 'sender_domains.is_primary_corporate_domain';
  const freeWebmailUpdateExpr =
    input.isFreeWebmail !== undefined
      ? 'excluded.is_free_webmail'
      : 'sender_domains.is_free_webmail';
  const spfUpdateExpr =
    input.spfVerified !== undefined ? 'excluded.spf_verified' : 'sender_domains.spf_verified';
  const dkimUpdateExpr =
    input.dkimVerified !== undefined ? 'excluded.dkim_verified' : 'sender_domains.dkim_verified';
  const dmarcUpdateExpr =
    input.dmarcVerified !== undefined ? 'excluded.dmarc_verified' : 'sender_domains.dmarc_verified';
  const dailyLimitUpdateExpr =
    input.dailyDomainLimit !== undefined
      ? 'excluded.daily_domain_limit'
      : 'sender_domains.daily_domain_limit';
  const warmupStartedUpdateExpr =
    input.warmupStartedAt !== undefined
      ? 'excluded.warmup_started_at'
      : 'sender_domains.warmup_started_at';
  const warmupStageUpdateExpr =
    input.warmupStageDay !== undefined
      ? 'excluded.warmup_stage_day'
      : 'sender_domains.warmup_stage_day';
  const physicalAddressUpdateExpr =
    input.physicalAddress !== undefined
      ? 'excluded.physical_address'
      : 'sender_domains.physical_address';
  const statusUpdateExpr =
    input.status !== undefined ? 'excluded.status' : 'sender_domains.status';

  db.prepare(
    `INSERT INTO sender_domains (
      id, domain, is_primary_corporate_domain, is_free_webmail, spf_verified,
      dkim_verified, dmarc_verified, daily_domain_limit, warmup_started_at,
      warmup_stage_day, physical_address, status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(domain) DO UPDATE SET
      is_primary_corporate_domain = ${primaryCorpUpdateExpr},
      is_free_webmail = ${freeWebmailUpdateExpr},
      spf_verified = ${spfUpdateExpr},
      dkim_verified = ${dkimUpdateExpr},
      dmarc_verified = ${dmarcUpdateExpr},
      daily_domain_limit = ${dailyLimitUpdateExpr},
      warmup_started_at = ${warmupStartedUpdateExpr},
      warmup_stage_day = ${warmupStageUpdateExpr},
      physical_address = ${physicalAddressUpdateExpr},
      status = ${statusUpdateExpr},
      updated_at = excluded.updated_at`,
  ).run(
    id,
    domainNormalized,
    intFromBool(input.isPrimaryCorporateDomain, false),
    intFromBool(input.isFreeWebmail, false),
    intFromBool(input.spfVerified, false),
    intFromBool(input.dkimVerified, false),
    intFromBool(input.dmarcVerified, false),
    input.dailyDomainLimit ?? 40,
    input.warmupStartedAt ?? null,
    input.warmupStageDay ?? 1,
    input.physicalAddress ?? '',
    input.status ?? DOMAIN_STATUSES.WARMING,
    input.createdAt ?? now,
    input.updatedAt ?? now,
  );

  const saved = getSenderDomainByName(db, domainNormalized);
  if (!saved) {
    throw new Error(`Failed to persist sender domain ${domainNormalized}`);
  }
  return saved;
}

export function getSenderDomainById(db: DatabaseSync, id: string): SenderDomain | null {
  const row = db.prepare('SELECT * FROM sender_domains WHERE id = ?').get(id) as SqlRow | undefined;
  return row ? mapSenderDomainRow(row) : null;
}

export function getSenderDomainByName(db: DatabaseSync, domain: string): SenderDomain | null {
  const row = db
    .prepare('SELECT * FROM sender_domains WHERE domain = ?')
    .get(domain.trim().toLowerCase()) as SqlRow | undefined;
  return row ? mapSenderDomainRow(row) : null;
}

export function listSenderDomains(db: DatabaseSync): SenderDomain[] {
  const rows = db.prepare('SELECT * FROM sender_domains ORDER BY domain ASC').all() as SqlRow[];
  return rows.map(mapSenderDomainRow);
}

export function updateSenderDomainVerification(
  db: DatabaseSync,
  id: string,
  flags: {
    spfVerified?: boolean;
    dkimVerified?: boolean;
    dmarcVerified?: boolean;
    status?: DomainStatus;
    warmupStageDay?: number;
  },
): SenderDomain | null {
  const existing = getSenderDomainById(db, id);
  if (!existing) return null;
  db.prepare(
    `UPDATE sender_domains
     SET spf_verified = ?, dkim_verified = ?, dmarc_verified = ?, status = ?, warmup_stage_day = ?, updated_at = ?
     WHERE id = ?`,
  ).run(
    intFromBool(flags.spfVerified, existing.spfVerified),
    intFromBool(flags.dkimVerified, existing.dkimVerified),
    intFromBool(flags.dmarcVerified, existing.dmarcVerified),
    flags.status ?? existing.status,
    flags.warmupStageDay ?? existing.warmupStageDay,
    nowIso(),
    id,
  );
  return getSenderDomainById(db, id);
}

export function upsertSenderMailbox(
  db: DatabaseSync,
  input: UpsertSenderMailboxInput,
): SenderMailbox {
  const id = input.id ?? `MBX-${randomUUID().slice(0, 8)}`;
  const now = nowIso();
  const emailNormalized = normalizeEmail(input.emailAddress);

  db.prepare(
    `INSERT INTO sender_mailboxes (
      id, domain_id, email_address, display_name, sender_identity_line, provider_type,
      daily_limit, hourly_limit, min_jitter_seconds, max_jitter_seconds, warmup_enabled,
      status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(email_address) DO UPDATE SET
      domain_id = excluded.domain_id,
      display_name = excluded.display_name,
      sender_identity_line = excluded.sender_identity_line,
      provider_type = excluded.provider_type,
      daily_limit = excluded.daily_limit,
      hourly_limit = excluded.hourly_limit,
      min_jitter_seconds = excluded.min_jitter_seconds,
      max_jitter_seconds = excluded.max_jitter_seconds,
      warmup_enabled = excluded.warmup_enabled,
      status = excluded.status,
      updated_at = excluded.updated_at`,
  ).run(
    id,
    input.domainId,
    emailNormalized,
    input.displayName ?? '',
    input.senderIdentityLine ?? '',
    input.providerType ?? TRANSPORT_PROVIDERS.DRY_RUN,
    input.dailyLimit ?? 25,
    input.hourlyLimit ?? 6,
    input.minJitterSeconds ?? 90,
    input.maxJitterSeconds ?? 240,
    intFromBool(input.warmupEnabled, true),
    input.status ?? MAILBOX_STATUSES.ACTIVE,
    input.createdAt ?? now,
    input.updatedAt ?? now,
  );

  const saved = getSenderMailboxByEmail(db, emailNormalized);
  if (!saved) {
    throw new Error(`Failed to persist sender mailbox ${emailNormalized}`);
  }
  return saved;
}

export function getSenderMailboxById(db: DatabaseSync, id: string): SenderMailbox | null {
  const row = db
    .prepare('SELECT * FROM sender_mailboxes WHERE id = ?')
    .get(id) as SqlRow | undefined;
  return row ? mapSenderMailboxRow(row) : null;
}

export function getSenderMailboxByEmail(db: DatabaseSync, email: string): SenderMailbox | null {
  const row = db
    .prepare('SELECT * FROM sender_mailboxes WHERE email_address = ?')
    .get(normalizeEmail(email)) as SqlRow | undefined;
  return row ? mapSenderMailboxRow(row) : null;
}

export function listSenderMailboxes(db: DatabaseSync, domainId?: string): SenderMailbox[] {
  const rows = domainId
    ? (db
        .prepare('SELECT * FROM sender_mailboxes WHERE domain_id = ? ORDER BY email_address ASC')
        .all(domainId) as SqlRow[])
    : (db
        .prepare('SELECT * FROM sender_mailboxes ORDER BY email_address ASC')
        .all() as SqlRow[]);
  return rows.map(mapSenderMailboxRow);
}

export function updateSenderMailboxStatus(
  db: DatabaseSync,
  id: string,
  status: MailboxStatus,
): SenderMailbox | null {
  db.prepare('UPDATE sender_mailboxes SET status = ?, updated_at = ? WHERE id = ?').run(
    status,
    nowIso(),
    id,
  );
  return getSenderMailboxById(db, id);
}

export function upsertSequenceTemplate(
  db: DatabaseSync,
  input: UpsertSequenceTemplateInput,
): SequenceTemplate {
  const id = input.id ?? `TPL-${randomUUID().slice(0, 8)}`;
  const now = nowIso();

  db.prepare(
    `INSERT INTO sequence_templates (
      id, campaign_id, ocean_id, touch_number, day_offset, channel, language, cohort_target,
      subject_template, body_template, requires_trigger, allow_external_links, max_words,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      campaign_id = excluded.campaign_id,
      ocean_id = excluded.ocean_id,
      touch_number = excluded.touch_number,
      day_offset = excluded.day_offset,
      channel = excluded.channel,
      language = excluded.language,
      cohort_target = excluded.cohort_target,
      subject_template = excluded.subject_template,
      body_template = excluded.body_template,
      requires_trigger = excluded.requires_trigger,
      allow_external_links = excluded.allow_external_links,
      max_words = excluded.max_words,
      updated_at = excluded.updated_at`,
  ).run(
    id,
    input.campaignId,
    input.oceanId ?? null,
    input.touchNumber,
    input.dayOffset ?? 0,
    input.channel,
    input.language,
    input.cohortTarget ?? COHORT_TYPES.PRIMARY_ICP,
    input.subjectTemplate ?? '',
    input.bodyTemplate,
    intFromBool(input.requiresTrigger, true),
    intFromBool(input.allowExternalLinks, false),
    input.maxWords ?? 180,
    input.createdAt ?? now,
    input.updatedAt ?? now,
  );

  const saved = getSequenceTemplateById(db, id);
  if (!saved) {
    throw new Error(`Failed to persist sequence template ${id}`);
  }
  return saved;
}

export function getSequenceTemplateById(db: DatabaseSync, id: string): SequenceTemplate | null {
  const row = db
    .prepare('SELECT * FROM sequence_templates WHERE id = ?')
    .get(id) as SqlRow | undefined;
  return row ? mapSequenceTemplateRow(row) : null;
}

export function findSequenceTemplate(
  db: DatabaseSync,
  params: {
    campaignId: string;
    touchNumber: number;
    language: Language;
    cohortTarget: CohortType;
    channel?: DiscoveryChannel;
    oceanId?: string | null;
  },
): SequenceTemplate | null {
  const channelClause = params.channel ? 'AND channel = ?' : '';
  const baseArgs: SQLInputValue[] = [
    params.campaignId,
    params.touchNumber,
    params.language,
    params.cohortTarget,
  ];
  if (params.channel) baseArgs.push(params.channel);

  if (params.oceanId) {
    const oceanRow = db
      .prepare(
        `SELECT * FROM sequence_templates
         WHERE campaign_id = ? AND touch_number = ? AND language = ? AND cohort_target = ?
         ${channelClause} AND ocean_id = ?
         LIMIT 1`,
      )
      .get(...baseArgs, params.oceanId) as SqlRow | undefined;
    if (oceanRow) return mapSequenceTemplateRow(oceanRow);
  }

  const campaignRow = db
    .prepare(
      `SELECT * FROM sequence_templates
       WHERE campaign_id = ? AND touch_number = ? AND language = ? AND cohort_target = ?
       ${channelClause} AND ocean_id IS NULL
       LIMIT 1`,
    )
    .get(...baseArgs) as SqlRow | undefined;
  if (campaignRow) return mapSequenceTemplateRow(campaignRow);

  const fallbackRow = db
    .prepare(
      `SELECT * FROM sequence_templates
       WHERE campaign_id = ? AND touch_number = ? AND language = ?
       ${channelClause}
       ORDER BY CASE WHEN cohort_target = ? THEN 0 ELSE 1 END ASC
       LIMIT 1`,
    )
    .get(
      params.campaignId,
      params.touchNumber,
      params.language,
      ...(params.channel ? [params.channel] : []),
      params.cohortTarget,
    ) as SqlRow | undefined;
  return fallbackRow ? mapSequenceTemplateRow(fallbackRow) : null;
}

export function listSequenceTemplates(db: DatabaseSync, campaignId: string): SequenceTemplate[] {
  const rows = db
    .prepare(
      'SELECT * FROM sequence_templates WHERE campaign_id = ? ORDER BY touch_number ASC, language ASC, cohort_target ASC',
    )
    .all(campaignId) as SqlRow[];
  return rows.map(mapSequenceTemplateRow);
}

export function createOutboundTouch(
  db: DatabaseSync,
  input: CreateOutboundTouchInput,
): OutboundTouch {
  const id = input.id ?? `TCH-${randomUUID().slice(0, 8)}`;
  const now = nowIso();

  db.prepare(
    `INSERT INTO outbound_touches (
      id, lead_id, campaign_id, mailbox_id, template_id, touch_number, channel, language,
      rendered_subject, rendered_body, thread_id, provider_message_id, in_reply_to,
      transport_mode, status, policy_check_json, scheduled_for, sent_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.leadId,
    input.campaignId,
    input.mailboxId ?? null,
    input.templateId ?? null,
    input.touchNumber,
    input.channel,
    input.language,
    input.renderedSubject ?? '',
    input.renderedBody ?? '',
    input.threadId ?? null,
    input.providerMessageId ?? null,
    input.inReplyTo ?? null,
    input.transportMode,
    input.status,
    input.policyCheck ? JSON.stringify(input.policyCheck) : null,
    input.scheduledFor ?? null,
    input.sentAt ?? null,
    input.createdAt ?? now,
  );

  const saved = getOutboundTouchById(db, id);
  if (!saved) {
    throw new Error(`Failed to persist outbound touch ${id}`);
  }
  return saved;
}

export function getOutboundTouchById(db: DatabaseSync, id: string): OutboundTouch | null {
  const row = db
    .prepare('SELECT * FROM outbound_touches WHERE id = ?')
    .get(id) as SqlRow | undefined;
  return row ? mapOutboundTouchRow(row) : null;
}

export function findActiveTouch(
  db: DatabaseSync,
  leadId: string,
  campaignId: string,
  touchNumber: number,
): OutboundTouch | null {
  const row = db
    .prepare(
      `SELECT * FROM outbound_touches
       WHERE lead_id = ? AND campaign_id = ? AND touch_number = ?
         AND status IN ('SCHEDULED', 'SENT', 'DRY_RUN_SENT')
       LIMIT 1`,
    )
    .get(leadId, campaignId, touchNumber) as SqlRow | undefined;
  return row ? mapOutboundTouchRow(row) : null;
}

export function findPriorSentTouch(
  db: DatabaseSync,
  leadId: string,
  campaignId: string,
  touchNumber: number,
  transportMode?: TransportProvider,
): OutboundTouch | null {
  const statuses =
    transportMode === TRANSPORT_PROVIDERS.DRY_RUN
      ? "('DRY_RUN_SENT', 'SENT')"
      : "('SENT')";
  const row = db
    .prepare(
      `SELECT * FROM outbound_touches
       WHERE lead_id = ? AND campaign_id = ? AND touch_number = ?
         AND status IN ${statuses}
       ORDER BY sent_at DESC
       LIMIT 1`,
    )
    .get(leadId, campaignId, touchNumber) as SqlRow | undefined;
  return row ? mapOutboundTouchRow(row) : null;
}

export function listOutboundTouches(
  db: DatabaseSync,
  filter?: ListOutboundTouchesFilter,
): OutboundTouch[] {
  const conditions: string[] = [];
  const params: SQLInputValue[] = [];
  if (filter?.campaignId) {
    conditions.push('campaign_id = ?');
    params.push(filter.campaignId);
  }
  if (filter?.leadId) {
    conditions.push('lead_id = ?');
    params.push(filter.leadId);
  }
  if (filter?.mailboxId) {
    conditions.push('mailbox_id = ?');
    params.push(filter.mailboxId);
  }
  if (filter?.status) {
    conditions.push('status = ?');
    params.push(filter.status);
  }
  if (filter?.touchNumber !== undefined) {
    conditions.push('touch_number = ?');
    params.push(filter.touchNumber);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM outbound_touches ${where} ORDER BY created_at ASC, id ASC`)
    .all(...params) as SqlRow[];
  return rows.map(mapOutboundTouchRow);
}

export function updateOutboundTouch(
  db: DatabaseSync,
  id: string,
  patch: UpdateOutboundTouchPatch,
): OutboundTouch | null {
  const existing = getOutboundTouchById(db, id);
  if (!existing) return null;

  db.prepare(
    `UPDATE outbound_touches
     SET status = ?, provider_message_id = ?, thread_id = ?, in_reply_to = ?,
         policy_check_json = ?, scheduled_for = ?, sent_at = ?
     WHERE id = ?`,
  ).run(
    patch.status ?? existing.status,
    patch.providerMessageId !== undefined ? patch.providerMessageId : existing.providerMessageId,
    patch.threadId !== undefined ? patch.threadId : existing.threadId,
    patch.inReplyTo !== undefined ? patch.inReplyTo : existing.inReplyTo,
    patch.policyCheck !== undefined
      ? patch.policyCheck
        ? JSON.stringify(patch.policyCheck)
        : null
      : existing.policyCheck
        ? JSON.stringify(existing.policyCheck)
        : null,
    patch.scheduledFor !== undefined ? patch.scheduledFor : existing.scheduledFor,
    patch.sentAt !== undefined ? patch.sentAt : existing.sentAt,
    id,
  );
  return getOutboundTouchById(db, id);
}

export function cancelPendingTouchesForLead(db: DatabaseSync, leadId: string): number {
  const info = db
    .prepare(
      `UPDATE outbound_touches
       SET status = 'CANCELLED'
       WHERE lead_id = ? AND status IN ('DRAFT', 'SCHEDULED')`,
    )
    .run(leadId);
  return Number(info.changes);
}

// Enforces Dry-Run quota isolation per SPEC.md §5.1.5:
// - Live transports count ONLY ('SENT') or live ('SCHEDULED' AND transport_mode != 'DRY_RUN').
//   DRY_RUN_SENT (and any crashed dry-run SCHEDULED row) never consumes live capacity.
// - DRY_RUN transport counts ('DRY_RUN_SENT', 'SENT', 'SCHEDULED') for deterministic rate-limit testing.
export function countSentTouchesSince(
  db: DatabaseSync,
  params: {
    mailboxId?: string;
    domainId?: string;
    transportMode: TransportProvider;
    sinceIso: string;
  },
): number {
  const isDryRun = params.transportMode === TRANSPORT_PROVIDERS.DRY_RUN;
  const unaliasedStatusClause = isDryRun
    ? "status IN ('DRY_RUN_SENT', 'SENT', 'SCHEDULED')"
    : "((status = 'SENT') OR (status = 'SCHEDULED' AND transport_mode != 'DRY_RUN'))";
  const aliasedStatusClause = isDryRun
    ? "t.status IN ('DRY_RUN_SENT', 'SENT', 'SCHEDULED')"
    : "((t.status = 'SENT') OR (t.status = 'SCHEDULED' AND t.transport_mode != 'DRY_RUN'))";

  if (params.mailboxId) {
    const row = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM outbound_touches
         WHERE mailbox_id = ?
           AND ${unaliasedStatusClause}
           AND COALESCE(sent_at, scheduled_for, created_at) >= ?`,
      )
      .get(params.mailboxId, params.sinceIso) as { cnt?: number } | undefined;
    return Number(row?.cnt ?? 0);
  }

  if (params.domainId) {
    const row = db
      .prepare(
        `SELECT COUNT(*) AS cnt FROM outbound_touches t
         INNER JOIN sender_mailboxes m ON t.mailbox_id = m.id
         WHERE m.domain_id = ?
           AND ${aliasedStatusClause}
           AND COALESCE(t.sent_at, t.scheduled_for, t.created_at) >= ?`,
      )
      .get(params.domainId, params.sinceIso) as { cnt?: number } | undefined;
    return Number(row?.cnt ?? 0);
  }

  const row = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM outbound_touches
       WHERE ${unaliasedStatusClause}
         AND COALESCE(sent_at, scheduled_for, created_at) >= ?`,
    )
    .get(params.sinceIso) as { cnt?: number } | undefined;
  return Number(row?.cnt ?? 0);
}

export function addSuppression(db: DatabaseSync, input: AddSuppressionInput): SuppressionEntry {
  const id = input.id ?? `SUP-${randomUUID().slice(0, 8)}`;
  const emailNormalized = normalizeEmail(input.email);
  const domainNormalized = (input.domain ?? extractDomainFromEmail(emailNormalized))
    .trim()
    .toLowerCase();
  const createdAt = input.createdAt ?? nowIso();

  db.prepare(
    `INSERT INTO suppression_list (
      id, email_normalized, domain_normalized, reason, source_text, lead_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(email_normalized) DO UPDATE SET
      reason = excluded.reason,
      source_text = excluded.source_text,
      lead_id = COALESCE(excluded.lead_id, suppression_list.lead_id)`,
  ).run(
    id,
    emailNormalized,
    domainNormalized,
    input.reason,
    input.sourceText ?? '',
    input.leadId ?? null,
    createdAt,
  );

  const row = db
    .prepare('SELECT * FROM suppression_list WHERE email_normalized = ?')
    .get(emailNormalized) as SqlRow | undefined;
  if (!row) {
    throw new Error(`Failed to persist suppression entry for ${emailNormalized}`);
  }
  return mapSuppressionRow(row);
}

export function isEmailOrDomainSuppressed(db: DatabaseSync, email: string): boolean {
  const emailNormalized = normalizeEmail(email);
  const domainNormalized = extractDomainFromEmail(emailNormalized);
  const row = db
    .prepare(
      `SELECT 1 AS hit FROM suppression_list
       WHERE email_normalized = ?
          OR (domain_normalized != '' AND domain_normalized = ? AND email_normalized = domain_normalized)
       LIMIT 1`,
    )
    .get(emailNormalized, domainNormalized) as SqlRow | undefined;
  if (row) return true;

  // Also treat domain-wide suppression entries prefixed with '@' or '*@domain' as domain blocks
  if (domainNormalized) {
    const domainWildcard = db
      .prepare(
        `SELECT 1 AS hit FROM suppression_list
         WHERE email_normalized IN (?, ?)
         LIMIT 1`,
      )
      .get(`@${domainNormalized}`, `*@${domainNormalized}`) as SqlRow | undefined;
    return Boolean(domainWildcard);
  }
  return false;
}

export function listSuppressions(db: DatabaseSync): SuppressionEntry[] {
  const rows = db
    .prepare('SELECT * FROM suppression_list ORDER BY created_at DESC, email_normalized ASC')
    .all() as SqlRow[];
  return rows.map(mapSuppressionRow);
}

export function createInboundEvent(
  db: DatabaseSync,
  input: CreateInboundEventInput,
): InboundEvent {
  const id = input.id ?? `INB-${randomUUID().slice(0, 8)}`;
  const receivedAt = input.receivedAt ?? nowIso();

  db.prepare(
    `INSERT INTO inbound_events (
      id, lead_id, touch_id, from_email, subject, body_snippet, classification,
      auto_suppressed, received_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.leadId ?? null,
    input.touchId ?? null,
    normalizeEmail(input.fromEmail),
    input.subject ?? '',
    input.bodySnippet ?? '',
    input.classification,
    intFromBool(input.autoSuppressed, false),
    receivedAt,
  );

  const row = db.prepare('SELECT * FROM inbound_events WHERE id = ?').get(id) as SqlRow | undefined;
  if (!row) {
    throw new Error(`Failed to persist inbound event ${id}`);
  }
  return mapInboundEventRow(row);
}

export function listInboundEvents(db: DatabaseSync, leadId?: string): InboundEvent[] {
  const rows = leadId
    ? (db
        .prepare('SELECT * FROM inbound_events WHERE lead_id = ? ORDER BY received_at DESC')
        .all(leadId) as SqlRow[])
    : (db
        .prepare('SELECT * FROM inbound_events ORDER BY received_at DESC')
        .all() as SqlRow[]);
  return rows.map(mapInboundEventRow);
}

export function createInterview(db: DatabaseSync, input: CreateInterviewInput): Interview {
  const id = input.id ?? `INT-${randomUUID().slice(0, 8)}`;
  const now = nowIso();

  db.prepare(
    `INSERT INTO interviews (
      id, campaign_id, ocean_id, lead_id, interview_date, language, region, channel,
      buyer_role, signal_verdict, pain_score, commitment_level, status_quo_annual_cost_usd,
      weekly_hours_burned, incumbent_sufficient, recording_bot_used, pitched_before_blind_window,
      last_incident_90d, verbatim_quotes_json, shorthand_notes, intros_promised_count, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.campaignId,
    input.oceanId ?? null,
    input.leadId ?? null,
    input.interviewDate ?? now,
    input.language,
    input.region,
    input.channel,
    input.buyerRole,
    input.signalVerdict,
    input.painScore,
    input.commitmentLevel,
    input.statusQuoAnnualCostUsd ?? null,
    input.weeklyHoursBurned ?? null,
    intFromBool(input.incumbentSufficient, false),
    intFromBool(input.recordingBotUsed, false),
    intFromBool(input.pitchedBeforeBlindWindow, false),
    intFromBool(input.lastIncident90d, false),
    JSON.stringify(input.verbatimQuotes ?? []),
    input.shorthandNotes ?? '',
    input.introsPromisedCount ?? 0,
    input.createdAt ?? now,
  );

  const saved = getInterviewById(db, id);
  if (!saved) {
    throw new Error(`Failed to persist interview ${id}`);
  }
  return saved;
}

export function getInterviewById(db: DatabaseSync, id: string): Interview | null {
  const row = db.prepare('SELECT * FROM interviews WHERE id = ?').get(id) as SqlRow | undefined;
  return row ? mapInterviewRow(row) : null;
}

export function listInterviews(
  db: DatabaseSync,
  filter?: { campaignId?: string; oceanId?: string; signalVerdict?: SignalVerdict },
): Interview[] {
  const conditions: string[] = [];
  const params: SQLInputValue[] = [];
  if (filter?.campaignId) {
    conditions.push('campaign_id = ?');
    params.push(filter.campaignId);
  }
  if (filter?.oceanId) {
    conditions.push('ocean_id = ?');
    params.push(filter.oceanId);
  }
  if (filter?.signalVerdict) {
    conditions.push('signal_verdict = ?');
    params.push(filter.signalVerdict);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(`SELECT * FROM interviews ${where} ORDER BY interview_date ASC, id ASC`)
    .all(...params) as SqlRow[];
  return rows.map(mapInterviewRow);
}

export function upsertExperiment(db: DatabaseSync, input: UpsertExperimentInput): Experiment {
  const id = input.id ?? `EXP-${randomUUID().slice(0, 8)}`;
  const now = nowIso();

  db.prepare(
    `INSERT INTO experiments (
      id, campaign_id, lead_id, experiment_type, mutual_nda_signed, itar_ear_cleared,
      phi_cleared, zero_public_llm_verified, retention_purge_due_at, purged_at,
      human_hours_spent, projected_gross_margin_pct, success_metric_passed, status,
      summary, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      campaign_id = excluded.campaign_id,
      lead_id = excluded.lead_id,
      experiment_type = excluded.experiment_type,
      mutual_nda_signed = excluded.mutual_nda_signed,
      itar_ear_cleared = excluded.itar_ear_cleared,
      phi_cleared = excluded.phi_cleared,
      zero_public_llm_verified = excluded.zero_public_llm_verified,
      retention_purge_due_at = excluded.retention_purge_due_at,
      purged_at = excluded.purged_at,
      human_hours_spent = excluded.human_hours_spent,
      projected_gross_margin_pct = excluded.projected_gross_margin_pct,
      success_metric_passed = excluded.success_metric_passed,
      status = excluded.status,
      summary = excluded.summary,
      updated_at = excluded.updated_at`,
  ).run(
    id,
    input.campaignId,
    input.leadId ?? null,
    input.experimentType,
    intFromBool(input.mutualNdaSigned, false),
    intFromBool(input.itarEarCleared, false),
    intFromBool(input.phiCleared, false),
    intFromBool(input.zeroPublicLlmVerified, false),
    input.retentionPurgeDueAt ?? null,
    input.purgedAt ?? null,
    input.humanHoursSpent ?? null,
    input.projectedGrossMarginPct ?? null,
    intFromBool(input.successMetricPassed, false),
    input.status ?? EXPERIMENT_STATUSES.PLANNED,
    input.summary ?? '',
    input.createdAt ?? now,
    input.updatedAt ?? now,
  );

  const saved = getExperimentById(db, id);
  if (!saved) {
    throw new Error(`Failed to persist experiment ${id}`);
  }
  return saved;
}

export function getExperimentById(db: DatabaseSync, id: string): Experiment | null {
  const row = db.prepare('SELECT * FROM experiments WHERE id = ?').get(id) as SqlRow | undefined;
  return row ? mapExperimentRow(row) : null;
}

export function listExperiments(db: DatabaseSync, campaignId?: string): Experiment[] {
  const rows = campaignId
    ? (db
        .prepare('SELECT * FROM experiments WHERE campaign_id = ? ORDER BY created_at ASC')
        .all(campaignId) as SqlRow[])
    : (db.prepare('SELECT * FROM experiments ORDER BY created_at ASC').all() as SqlRow[]);
  return rows.map(mapExperimentRow);
}

export function listOverdueRetentionExperiments(db: DatabaseSync, asOfIso: string): Experiment[] {
  const rows = db
    .prepare(
      `SELECT * FROM experiments
       WHERE purged_at IS NULL
         AND retention_purge_due_at IS NOT NULL
         AND retention_purge_due_at < ?
       ORDER BY retention_purge_due_at ASC`,
    )
    .all(asOfIso) as SqlRow[];
  return rows.map(mapExperimentRow);
}

export function appendAuditLog(db: DatabaseSync, input: AppendAuditLogInput): AuditLogEntry {
  const createdAt = input.createdAt ?? nowIso();
  const info = db
    .prepare(
      `INSERT INTO audit_log (event_type, actor, entity_type, entity_id, payload_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      input.eventType,
      input.actor,
      input.entityType,
      input.entityId,
      JSON.stringify(input.payload ?? {}),
      createdAt,
    );

  const row = db
    .prepare('SELECT * FROM audit_log WHERE id = ?')
    .get(Number(info.lastInsertRowid)) as SqlRow | undefined;
  if (!row) {
    throw new Error('Failed to persist audit log entry');
  }
  return mapAuditLogRow(row);
}

export function listAuditLogs(
  db: DatabaseSync,
  filter?: { entityType?: string; entityId?: string; limit?: number },
): AuditLogEntry[] {
  const conditions: string[] = [];
  const params: SQLInputValue[] = [];
  if (filter?.entityType) {
    conditions.push('entity_type = ?');
    params.push(filter.entityType);
  }
  if (filter?.entityId) {
    conditions.push('entity_id = ?');
    params.push(filter.entityId);
  }
  const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  const limitClause = filter?.limit ? `LIMIT ${Math.max(1, Math.floor(filter.limit))}` : 'LIMIT 200';
  const rows = db
    .prepare(`SELECT * FROM audit_log ${where} ORDER BY id DESC ${limitClause}`)
    .all(...params) as SqlRow[];
  return rows.map(mapAuditLogRow);
}

export interface CrmRepositories {
  campaigns: {
    upsert: (input: UpsertCampaignInput) => Campaign;
    getById: (id: string) => Campaign | null;
    list: (filter?: { status?: CampaignStatus; mode?: CampaignMode }) => Campaign[];
    updateStatus: (id: string, status: CampaignStatus) => Campaign | null;
  };
  oceans: {
    upsert: (input: UpsertOceanInput) => Ocean;
    getById: (id: string) => Ocean | null;
    list: (campaignId?: string) => Ocean[];
    updateStatus: (id: string, status: OceanStatus) => Ocean | null;
  };
  leads: {
    upsert: (input: UpsertLeadInput) => Lead;
    getById: (id: string) => Lead | null;
    findByEmail: (email: string, campaignId?: string) => Lead | null;
    list: (filter?: ListLeadsFilter) => Lead[];
    updateStage: (id: string, stage: LeadStage) => Lead | null;
    moveToOcean: (leadIds: string[], oceanId: string) => number;
  };
  domains: {
    upsert: (input: UpsertSenderDomainInput) => SenderDomain;
    getById: (id: string) => SenderDomain | null;
    getByName: (domain: string) => SenderDomain | null;
    list: () => SenderDomain[];
    updateVerification: (
      id: string,
      flags: {
        spfVerified?: boolean;
        dkimVerified?: boolean;
        dmarcVerified?: boolean;
        status?: DomainStatus;
        warmupStageDay?: number;
      },
    ) => SenderDomain | null;
  };
  mailboxes: {
    upsert: (input: UpsertSenderMailboxInput) => SenderMailbox;
    getById: (id: string) => SenderMailbox | null;
    getByEmail: (email: string) => SenderMailbox | null;
    list: (domainId?: string) => SenderMailbox[];
    updateStatus: (id: string, status: MailboxStatus) => SenderMailbox | null;
  };
  templates: {
    upsert: (input: UpsertSequenceTemplateInput) => SequenceTemplate;
    getById: (id: string) => SequenceTemplate | null;
    find: (params: {
      campaignId: string;
      touchNumber: number;
      language: Language;
      cohortTarget: CohortType;
      channel?: DiscoveryChannel;
      oceanId?: string | null;
    }) => SequenceTemplate | null;
    list: (campaignId: string) => SequenceTemplate[];
  };
  touches: {
    create: (input: CreateOutboundTouchInput) => OutboundTouch;
    getById: (id: string) => OutboundTouch | null;
    findActive: (leadId: string, campaignId: string, touchNumber: number) => OutboundTouch | null;
    findPriorSent: (
      leadId: string,
      campaignId: string,
      touchNumber: number,
      transportMode?: TransportProvider,
    ) => OutboundTouch | null;
    list: (filter?: ListOutboundTouchesFilter) => OutboundTouch[];
    update: (id: string, patch: UpdateOutboundTouchPatch) => OutboundTouch | null;
    cancelPendingForLead: (leadId: string) => number;
    countSentSince: (params: {
      mailboxId?: string;
      domainId?: string;
      transportMode: TransportProvider;
      sinceIso: string;
    }) => number;
  };
  suppressions: {
    add: (input: AddSuppressionInput) => SuppressionEntry;
    isSuppressed: (email: string) => boolean;
    list: () => SuppressionEntry[];
  };
  inbound: {
    create: (input: CreateInboundEventInput) => InboundEvent;
    list: (leadId?: string) => InboundEvent[];
  };
  interviews: {
    create: (input: CreateInterviewInput) => Interview;
    getById: (id: string) => Interview | null;
    list: (filter?: {
      campaignId?: string;
      oceanId?: string;
      signalVerdict?: SignalVerdict;
    }) => Interview[];
  };
  experiments: {
    upsert: (input: UpsertExperimentInput) => Experiment;
    getById: (id: string) => Experiment | null;
    list: (campaignId?: string) => Experiment[];
    listOverdueRetention: (asOfIso: string) => Experiment[];
  };
  audit: {
    append: (input: AppendAuditLogInput) => AuditLogEntry;
    list: (filter?: { entityType?: string; entityId?: string; limit?: number }) => AuditLogEntry[];
  };
}

export function createRepositories(db: DatabaseSync): CrmRepositories {
  return {
    campaigns: {
      upsert: (input) => upsertCampaign(db, input),
      getById: (id) => getCampaignById(db, id),
      list: (filter) => listCampaigns(db, filter),
      updateStatus: (id, status) => updateCampaignStatus(db, id, status),
    },
    oceans: {
      upsert: (input) => upsertOcean(db, input),
      getById: (id) => getOceanById(db, id),
      list: (campaignId) => listOceans(db, campaignId),
      updateStatus: (id, status) => updateOceanStatus(db, id, status),
    },
    leads: {
      upsert: (input) => upsertLead(db, input),
      getById: (id) => getLeadById(db, id),
      findByEmail: (email, campaignId) => findLeadByEmail(db, email, campaignId),
      list: (filter) => listLeads(db, filter),
      updateStage: (id, stage) => updateLeadStage(db, id, stage),
      moveToOcean: (leadIds, oceanId) => moveLeadsToOcean(db, leadIds, oceanId),
    },
    domains: {
      upsert: (input) => upsertSenderDomain(db, input),
      getById: (id) => getSenderDomainById(db, id),
      getByName: (domain) => getSenderDomainByName(db, domain),
      list: () => listSenderDomains(db),
      updateVerification: (id, flags) => updateSenderDomainVerification(db, id, flags),
    },
    mailboxes: {
      upsert: (input) => upsertSenderMailbox(db, input),
      getById: (id) => getSenderMailboxById(db, id),
      getByEmail: (email) => getSenderMailboxByEmail(db, email),
      list: (domainId) => listSenderMailboxes(db, domainId),
      updateStatus: (id, status) => updateSenderMailboxStatus(db, id, status),
    },
    templates: {
      upsert: (input) => upsertSequenceTemplate(db, input),
      getById: (id) => getSequenceTemplateById(db, id),
      find: (params) => findSequenceTemplate(db, params),
      list: (campaignId) => listSequenceTemplates(db, campaignId),
    },
    touches: {
      create: (input) => createOutboundTouch(db, input),
      getById: (id) => getOutboundTouchById(db, id),
      findActive: (leadId, campaignId, touchNumber) =>
        findActiveTouch(db, leadId, campaignId, touchNumber),
      findPriorSent: (leadId, campaignId, touchNumber, transportMode) =>
        findPriorSentTouch(db, leadId, campaignId, touchNumber, transportMode),
      list: (filter) => listOutboundTouches(db, filter),
      update: (id, patch) => updateOutboundTouch(db, id, patch),
      cancelPendingForLead: (leadId) => cancelPendingTouchesForLead(db, leadId),
      countSentSince: (params) => countSentTouchesSince(db, params),
    },
    suppressions: {
      add: (input) => addSuppression(db, input),
      isSuppressed: (email) => isEmailOrDomainSuppressed(db, email),
      list: () => listSuppressions(db),
    },
    inbound: {
      create: (input) => createInboundEvent(db, input),
      list: (leadId) => listInboundEvents(db, leadId),
    },
    interviews: {
      create: (input) => createInterview(db, input),
      getById: (id) => getInterviewById(db, id),
      list: (filter) => listInterviews(db, filter),
    },
    experiments: {
      upsert: (input) => upsertExperiment(db, input),
      getById: (id) => getExperimentById(db, id),
      list: (campaignId) => listExperiments(db, campaignId),
      listOverdueRetention: (asOfIso) => listOverdueRetentionExperiments(db, asOfIso),
    },
    audit: {
      append: (input) => appendAuditLog(db, input),
      list: (filter) => listAuditLogs(db, filter),
    },
  };
}
