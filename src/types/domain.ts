// Core domain contracts for Customer Discovery CRM.
// Follows Node 26 native TypeScript conventions: no `enum`, no `namespace`, explicit `type` imports/exports.

export const CAMPAIGN_MODES = {
  MODE_A: 'MODE_A',
  MODE_B: 'MODE_B',
} as const;
export type CampaignMode = (typeof CAMPAIGN_MODES)[keyof typeof CAMPAIGN_MODES];

export const CAMPAIGN_STATUSES = {
  DRAFT: 'DRAFT',
  READY_TO_LAUNCH: 'READY_TO_LAUNCH',
  RUNNING: 'RUNNING',
  PAUSED: 'PAUSED',
  COMPLETED: 'COMPLETED',
  KILLED: 'KILLED',
} as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[keyof typeof CAMPAIGN_STATUSES];

export const OCEAN_LEVELS = {
  BROAD_OCEAN: 'BROAD_OCEAN',
  SUB_SEGMENT: 'SUB_SEGMENT',
  WEDGE_COHORT: 'WEDGE_COHORT',
  SNIPER_BATCH: 'SNIPER_BATCH',
} as const;
export type OceanLevel = (typeof OCEAN_LEVELS)[keyof typeof OCEAN_LEVELS];

export const OCEAN_STATUSES = {
  EXPLORING: 'EXPLORING',
  ACTIVE_SNIPER: 'ACTIVE_SNIPER',
  NARROWED_OUT: 'NARROWED_OUT',
  PIVOTED: 'PIVOTED',
  KILLED: 'KILLED',
  VALIDATED: 'VALIDATED',
} as const;
export type OceanStatus = (typeof OCEAN_STATUSES)[keyof typeof OCEAN_STATUSES];

export const LANGUAGES = {
  ES: 'ES',
  EN: 'EN',
} as const;
export type Language = (typeof LANGUAGES)[keyof typeof LANGUAGES];

export const BUYER_ROLES = {
  END_USER: 'END_USER',
  CHAMPION: 'CHAMPION',
  ECONOMIC_BUYER: 'ECONOMIC_BUYER',
  CHANNEL_PARTNER: 'CHANNEL_PARTNER',
} as const;
export type BuyerRole = (typeof BUYER_ROLES)[keyof typeof BUYER_ROLES];

export const COHORT_TYPES = {
  PRIMARY_ICP: 'PRIMARY_ICP',
  CHANNEL_PARTNER: 'CHANNEL_PARTNER',
} as const;
export type CohortType = (typeof COHORT_TYPES)[keyof typeof COHORT_TYPES];

export function deriveCohortType(buyerRole: BuyerRole): CohortType {
  return buyerRole === BUYER_ROLES.CHANNEL_PARTNER
    ? COHORT_TYPES.CHANNEL_PARTNER
    : COHORT_TYPES.PRIMARY_ICP;
}

export const DISCOVERY_CHANNELS = {
  COLD_EMAIL: 'COLD_EMAIL',
  LINKEDIN: 'LINKEDIN',
  SALES_SAFARI_DM: 'SALES_SAFARI_DM',
  REFERRAL: 'REFERRAL',
} as const;
export type DiscoveryChannel = (typeof DISCOVERY_CHANNELS)[keyof typeof DISCOVERY_CHANNELS];

export const LEAD_STAGES = {
  SOURCED: 'SOURCED',
  QUEUED: 'QUEUED',
  TOUCH_1_SENT: 'TOUCH_1_SENT',
  TOUCH_2_SENT: 'TOUCH_2_SENT',
  TOUCH_3_SENT: 'TOUCH_3_SENT',
  TOUCH_4_SENT: 'TOUCH_4_SENT',
  REPLIED: 'REPLIED',
  INTERVIEW_SCHEDULED: 'INTERVIEW_SCHEDULED',
  INTERVIEWED: 'INTERVIEWED',
  LEVEL_3_SAMPLE: 'LEVEL_3_SAMPLE',
  LEVEL_4_5_COMMITTED: 'LEVEL_4_5_COMMITTED',
  OPTED_OUT: 'OPTED_OUT',
  BOUNCED: 'BOUNCED',
  DISQUALIFIED: 'DISQUALIFIED',
} as const;
export type LeadStage = (typeof LEAD_STAGES)[keyof typeof LEAD_STAGES];

export const SIGNAL_VERDICTS = {
  VALID_SIGNAL: 'VALID_SIGNAL',
  CONTAMINATED: 'CONTAMINATED',
  WARM_FAVOR: 'WARM_FAVOR',
  OUT_OF_ICP: 'OUT_OF_ICP',
} as const;
export type SignalVerdict = (typeof SIGNAL_VERDICTS)[keyof typeof SIGNAL_VERDICTS];

export const EXPERIMENT_TYPES = {
  CONCIERGE_MANUAL: 'CONCIERGE_MANUAL',
  SHADOW_AUDIT: 'SHADOW_AUDIT',
  DESIGN_PARTNER_PROTOTYPE: 'DESIGN_PARTNER_PROTOTYPE',
  PRE_PRODUCT_INVOICE_TEST: 'PRE_PRODUCT_INVOICE_TEST',
} as const;
export type ExperimentType = (typeof EXPERIMENT_TYPES)[keyof typeof EXPERIMENT_TYPES];

export const EXPERIMENT_STATUSES = {
  PLANNED: 'PLANNED',
  ACTIVE: 'ACTIVE',
  COMPLETED: 'COMPLETED',
  PURGED: 'PURGED',
  FAILED: 'FAILED',
  KILLED: 'KILLED',
} as const;
export type ExperimentStatus = (typeof EXPERIMENT_STATUSES)[keyof typeof EXPERIMENT_STATUSES];

export const TRANSPORT_PROVIDERS = {
  DRY_RUN: 'DRY_RUN',
  GMAIL_OAUTH2_API: 'GMAIL_OAUTH2_API',
  CUSTOM_SMTP: 'CUSTOM_SMTP',
  MCP_EXTERNAL: 'MCP_EXTERNAL',
} as const;
export type TransportProvider = (typeof TRANSPORT_PROVIDERS)[keyof typeof TRANSPORT_PROVIDERS];

export const DOMAIN_STATUSES = {
  ACTIVE: 'ACTIVE',
  WARMING: 'WARMING',
  PAUSED: 'PAUSED',
  SUSPENDED: 'SUSPENDED',
} as const;
export type DomainStatus = (typeof DOMAIN_STATUSES)[keyof typeof DOMAIN_STATUSES];

export const MAILBOX_STATUSES = {
  ACTIVE: 'ACTIVE',
  WARMING: 'WARMING',
  RATE_LIMITED: 'RATE_LIMITED',
  PAUSED: 'PAUSED',
  SUSPENDED: 'SUSPENDED',
} as const;
export type MailboxStatus = (typeof MAILBOX_STATUSES)[keyof typeof MAILBOX_STATUSES];

export const TOUCH_STATUSES = {
  DRAFT: 'DRAFT',
  BLOCKED_BY_POLICY: 'BLOCKED_BY_POLICY',
  SCHEDULED: 'SCHEDULED',
  SENT: 'SENT',
  DRY_RUN_SENT: 'DRY_RUN_SENT',
  REPLIED: 'REPLIED',
  BOUNCED: 'BOUNCED',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
} as const;
export type TouchStatus = (typeof TOUCH_STATUSES)[keyof typeof TOUCH_STATUSES];

export const SUPPRESSION_REASONS = {
  OPT_OUT_REPLY: 'OPT_OUT_REPLY',
  UNSUBSCRIBE_LINK: 'UNSUBSCRIBE_LINK',
  HARD_BOUNCE: 'HARD_BOUNCE',
  SPAM_COMPLAINT: 'SPAM_COMPLAINT',
  ITAR_EAR_EXCLUDED: 'ITAR_EAR_EXCLUDED',
  MANUAL_DO_NOT_CONTACT: 'MANUAL_DO_NOT_CONTACT',
} as const;
export type SuppressionReason = (typeof SUPPRESSION_REASONS)[keyof typeof SUPPRESSION_REASONS];

export const INBOUND_CLASSIFICATIONS = {
  OPT_OUT: 'OPT_OUT',
  POSITIVE_BOOKING: 'POSITIVE_BOOKING',
  REFERRAL_POINTER: 'REFERRAL_POINTER',
  OBJECTION: 'OBJECTION',
  HARD_BOUNCE: 'HARD_BOUNCE',
  OUT_OF_OFFICE: 'OUT_OF_OFFICE',
  OTHER: 'OTHER',
} as const;
export type InboundClassification =
  (typeof INBOUND_CLASSIFICATIONS)[keyof typeof INBOUND_CLASSIFICATIONS];

export const CHECKPOINT_STAGES = {
  MODE_A_CHECKPOINT: 'MODE_A_CHECKPOINT',
  CHECKPOINT_1: 'CHECKPOINT_1',
  CHECKPOINT_2: 'CHECKPOINT_2',
  CHECKPOINT_3: 'CHECKPOINT_3',
} as const;
export type CheckpointStage = (typeof CHECKPOINT_STAGES)[keyof typeof CHECKPOINT_STAGES];

export const SCORECARD_VERDICTS = {
  INSUFFICIENT_SAMPLE: 'INSUFFICIENT_SAMPLE',
  GO_PROMOTE: 'GO_PROMOTE',
  HOLD_END_USER_ONLY: 'HOLD_END_USER_ONLY',
  ITERATE_WEDGE: 'ITERATE_WEDGE',
  FALSIFY_KILL: 'FALSIFY_KILL',
} as const;
export type ScorecardVerdict = (typeof SCORECARD_VERDICTS)[keyof typeof SCORECARD_VERDICTS];

export interface ScorecardOverrides {
  targetN?: number;
  pain3MinPct?: number;
  pain4MinPct?: number;
  level3MinPct?: number;
  level45MinCount?: number;
  minStatusQuoMedianUsd?: number;
  requiredRegionsMin?: number;
  requiredRegionCounts?: Record<string, number>;
  expMinPassCount?: number;
  expMinGrossMarginPct?: number;
  maxHumanLaborPct?: number;
  requiresZeroPublicLlm?: boolean;
  requiresNdaForLevel3?: boolean;
  excludeItarEarFromExperiments?: boolean;
  notes?: string;
}

export interface Campaign {
  id: string;
  name: string;
  mode: CampaignMode;
  status: CampaignStatus;
  linkedIdeaId: string | null;
  linkedProblemId: string | null;
  linkedHypothesisId: string | null;
  wedgeSummary: string;
  redTeamProhibitions: string[];
  targetAcvMinUsd: number | null;
  targetAcvMaxUsd: number | null;
  targetPrimaryN: number;
  targetPartnerN: number;
  minRegions: number;
  scorecardOverrides: ScorecardOverrides | null;
  sourceMarkdownPath: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Ocean {
  id: string;
  parentId: string | null;
  campaignId: string;
  name: string;
  level: OceanLevel;
  status: OceanStatus;
  regionScope: string[];
  languages: Language[];
  icpCriteria: Record<string, unknown>;
  antiPatterns: string[];
  narrowingRationale: string;
  targetAcvUsd: number | null;
  estimatedAccounts: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface Lead {
  id: string;
  campaignId: string;
  oceanId: string | null;
  companyName: string;
  companyDomain: string | null;
  companySizeEmployees: number | null;
  companyRevenueBand: string | null;
  region: string;
  language: Language;
  contactName: string | null;
  contactFirstName: string | null;
  contactTitle: string;
  contactEmail: string | null;
  linkedinUrl: string | null;
  buyerRole: BuyerRole;
  cohortType: CohortType;
  channel: DiscoveryChannel;
  publicTrigger: string;
  triggerSourceUrl: string | null;
  triggerVerifiedAt: string | null;
  minedJargon: string | null;
  itarEarRestricted: boolean;
  phiPresent: boolean;
  stage: LeadStage;
  referredByLeadId: string | null;
  icpTags: string[];
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface SenderDomain {
  id: string;
  domain: string;
  isPrimaryCorporateDomain: boolean;
  isFreeWebmail: boolean;
  spfVerified: boolean;
  dkimVerified: boolean;
  dmarcVerified: boolean;
  dailyDomainLimit: number;
  warmupStartedAt: string | null;
  warmupStageDay: number;
  physicalAddress: string;
  status: DomainStatus;
  createdAt: string;
  updatedAt: string;
}

export interface SenderMailbox {
  id: string;
  domainId: string;
  emailAddress: string;
  displayName: string;
  senderIdentityLine: string;
  providerType: TransportProvider;
  dailyLimit: number;
  hourlyLimit: number;
  minJitterSeconds: number;
  maxJitterSeconds: number;
  warmupEnabled: boolean;
  status: MailboxStatus;
  createdAt: string;
  updatedAt: string;
}

export interface SequenceTemplate {
  id: string;
  campaignId: string;
  oceanId: string | null;
  touchNumber: number;
  dayOffset: number;
  channel: DiscoveryChannel;
  language: Language;
  cohortTarget: CohortType;
  subjectTemplate: string;
  bodyTemplate: string;
  requiresTrigger: boolean;
  allowExternalLinks: boolean;
  maxWords: number;
  createdAt: string;
  updatedAt: string;
}

export interface PolicyViolation {
  code: PolicyViolationCode;
  message: string;
  field?: string;
}

export interface PolicyEvaluationResult {
  allowed: boolean;
  violations: PolicyViolation[];
  warnings: string[];
  effectiveDailyLimit: number;
  checks: Record<string, boolean>;
}

export interface OutboundTouch {
  id: string;
  leadId: string;
  campaignId: string;
  mailboxId: string | null;
  templateId: string | null;
  touchNumber: number;
  channel: DiscoveryChannel;
  language: Language;
  renderedSubject: string;
  renderedBody: string;
  threadId: string | null;
  providerMessageId: string | null;
  inReplyTo: string | null;
  transportMode: TransportProvider;
  status: TouchStatus;
  policyCheck: PolicyEvaluationResult | null;
  scheduledFor: string | null;
  sentAt: string | null;
  createdAt: string;
}

export interface SuppressionEntry {
  id: string;
  emailNormalized: string;
  domainNormalized: string;
  reason: SuppressionReason;
  sourceText: string;
  leadId: string | null;
  createdAt: string;
}

export interface InboundEvent {
  id: string;
  leadId: string | null;
  touchId: string | null;
  fromEmail: string;
  subject: string;
  bodySnippet: string;
  classification: InboundClassification;
  autoSuppressed: boolean;
  receivedAt: string;
}

export interface Interview {
  id: string;
  campaignId: string;
  oceanId: string | null;
  leadId: string | null;
  interviewDate: string;
  language: Language;
  region: string;
  channel: DiscoveryChannel;
  buyerRole: BuyerRole;
  signalVerdict: SignalVerdict;
  painScore: number;
  commitmentLevel: number;
  statusQuoAnnualCostUsd: number | null;
  weeklyHoursBurned: number | null;
  incumbentSufficient: boolean;
  recordingBotUsed: boolean;
  pitchedBeforeBlindWindow: boolean;
  lastIncident90d: boolean;
  verbatimQuotes: string[];
  shorthandNotes: string;
  introsPromisedCount: number;
  createdAt: string;
}

export interface Experiment {
  id: string;
  campaignId: string;
  leadId: string | null;
  experimentType: ExperimentType;
  mutualNdaSigned: boolean;
  itarEarCleared: boolean;
  phiCleared: boolean;
  zeroPublicLlmVerified: boolean;
  retentionPurgeDueAt: string | null;
  purgedAt: string | null;
  humanHoursSpent: number | null;
  projectedGrossMarginPct: number | null;
  successMetricPassed: boolean;
  status: ExperimentStatus;
  summary: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: number;
  eventType: string;
  actor: string;
  entityType: string;
  entityId: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export type PolicyViolationCode =
  | 'MISSING_CONTACT_EMAIL'
  | 'INVALID_EMAIL_OR_HEADER_INJECTION'
  | 'SUPPRESSED_RECIPIENT'
  | 'LEAD_OPTED_OUT_OR_BOUNCED'
  | 'LEAD_ALREADY_ENGAGED'
  | 'TOUCH_5_REQUIRES_INTERVIEW'
  | 'FREE_WEBMAIL_DOMAIN_BLOCKED'
  | 'PRIMARY_DOMAIN_ISOLATION'
  | 'MAILBOX_DOMAIN_MISMATCH'
  | 'MAILBOX_PAUSED_OR_RATE_LIMITED'
  | 'DNS_AUTH_INCOMPLETE'
  | 'HOURLY_RATE_LIMIT_EXCEEDED'
  | 'DAILY_MAILBOX_LIMIT_EXCEEDED'
  | 'DAILY_DOMAIN_LIMIT_EXCEEDED'
  | 'MISSING_PUBLIC_TRIGGER'
  | 'UNRENDERED_PLACEHOLDER'
  | 'AI_SLOP_DETECTED'
  | 'TOUCH_1_EXTERNAL_LINK_FORBIDDEN'
  | 'MISSING_IDENTITY_OR_OPTOUT'
  | 'SEQUENCE_ORDER_OR_CADENCE_VIOLATION'
  | 'ACTIVE_TOUCH_ALREADY_EXISTS';

export interface PolicyEvaluationInput {
  lead: Lead;
  campaign?: Campaign | null;
  domain: SenderDomain;
  mailbox: SenderMailbox;
  template: Pick<
    SequenceTemplate,
    'touchNumber' | 'dayOffset' | 'channel' | 'requiresTrigger' | 'allowExternalLinks' | 'maxWords'
  >;
  renderedSubject: string;
  renderedBody: string;
  touchNumber: number;
  transportMode: TransportProvider;
  isSuppressed: boolean;
  hourlySentCount: number;
  dailyMailboxSentCount: number;
  dailyDomainSentCount: number;
  priorTouch?: Pick<OutboundTouch, 'touchNumber' | 'status' | 'sentAt'> | null;
  firstTouch?: Pick<OutboundTouch, 'touchNumber' | 'status' | 'sentAt'> | null;
  hasActiveTouchForNumber?: boolean;
  allowPrimaryDomainOverride?: boolean;
  now?: Date;
}

export interface OceanNarrowFilter {
  region?: string;
  regions?: string[];
  language?: Language;
  languages?: Language[];
  minEmployees?: number;
  maxEmployees?: number;
  buyerRoles?: BuyerRole[];
  requiredTags?: string[];
  excludedTags?: string[];
  excludeItarEar?: boolean;
  excludePhi?: boolean;
}

export interface NarrowOceanParams {
  campaignId: string;
  parentOceanId: string;
  name: string;
  level: OceanLevel;
  narrowingRationale: string;
  filter: OceanNarrowFilter;
  targetAcvUsd?: number | null;
  estimatedAccounts?: number | null;
  status?: OceanStatus;
}

export interface OceanFunnelMetrics {
  campaignId: string;
  oceanId: string | null;
  sourced: number;
  contacted: number;
  replied: number;
  optedOut: number;
  bounced: number;
  primaryInterviewsValid: number;
  partnerInterviewsValid: number;
  excludedInterviews: number;
  pain3PlusRate: number;
  pain4PlusRate: number;
  medianStatusQuoUsd: number | null;
  level3PlusCount: number;
  level45Count: number;
  regionsCovered: Record<string, number>;
}

export interface ScorecardPartnerCohortSummary {
  validInterviews: number;
  targetN: number;
  pain3PlusRate: number;
  level3PlusCount: number;
  avgCommitment: number;
}

export interface ScorecardExcludedCounts {
  contaminated: number;
  warmFavor: number;
  outOfIcp: number;
  totalExcluded: number;
}

export interface ScorecardExperimentsSummary {
  total: number;
  completed: number;
  passed: number;
  failed: number;
  overduePurgeCount: number;
  minGrossMarginPct: number | null;
}

export interface ScorecardEvaluationOptions {
  asOfDate?: Date;
  includePartnerDetails?: boolean;
}

export interface ScorecardEvaluationResult {
  campaignId: string;
  mode: CampaignMode;
  checkpoint: CheckpointStage;
  verdict: ScorecardVerdict;
  reasons: string[];
  metrics: OceanFunnelMetrics;
  partnerCohort: ScorecardPartnerCohortSummary;
  excludedCounts: ScorecardExcludedCounts;
  endUserOnlyHold: boolean;
  experimentsSummary: ScorecardExperimentsSummary;
  overridesApplied: ScorecardOverrides | null;
}

export interface RenderedTouchResult {
  subject: string;
  body: string;
  threadId: string | null;
  inReplyTo: string | null;
  jitterSeconds: number;
  scheduledFor: string;
}

export interface TransportDispatchRequest {
  touchId: string;
  campaignId: string;
  leadId: string;
  mailbox: SenderMailbox;
  domain: SenderDomain;
  toEmail: string;
  toName: string | null;
  subject: string;
  body: string;
  inReplyTo: string | null;
  threadId: string | null;
  references: string | null;
  listUnsubscribeEmail: string;
  now: Date;
}

export interface TransportDispatchResult {
  ok: boolean;
  provider: TransportProvider;
  providerMessageId: string | null;
  threadId: string | null;
  status: TouchStatus;
  errorCode?: string;
  errorMessage?: string;
  hardBounce?: boolean;
  rateLimited?: boolean;
  rawMetadata?: Record<string, unknown>;
}
