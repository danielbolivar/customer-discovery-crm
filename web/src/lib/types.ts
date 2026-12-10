export type Language = 'ES' | 'EN'
export type CampaignMode = 'MODE_A' | 'MODE_B'
export type CampaignStatus =
  | 'DRAFT'
  | 'READY_TO_LAUNCH'
  | 'RUNNING'
  | 'PAUSED'
  | 'COMPLETED'
  | 'KILLED'

export type OceanLevel =
  | 'BROAD_OCEAN'
  | 'SUB_SEGMENT'
  | 'WEDGE_COHORT'
  | 'SNIPER_BATCH'

export type OceanStatus =
  | 'EXPLORING'
  | 'ACTIVE_SNIPER'
  | 'NARROWED_OUT'
  | 'PIVOTED'
  | 'KILLED'
  | 'VALIDATED'

export type BuyerRole =
  | 'END_USER'
  | 'CHAMPION'
  | 'ECONOMIC_BUYER'
  | 'CHANNEL_PARTNER'

export type CohortType = 'PRIMARY_ICP' | 'CHANNEL_PARTNER'

export type DiscoveryChannel =
  | 'COLD_EMAIL'
  | 'LINKEDIN'
  | 'SALES_SAFARI_DM'
  | 'REFERRAL'

export type LeadStage =
  | 'SOURCED'
  | 'QUEUED'
  | 'TOUCH_1_SENT'
  | 'TOUCH_2_SENT'
  | 'TOUCH_3_SENT'
  | 'TOUCH_4_SENT'
  | 'REPLIED'
  | 'INTERVIEW_SCHEDULED'
  | 'INTERVIEWED'
  | 'LEVEL_3_SAMPLE'
  | 'LEVEL_4_5_COMMITTED'
  | 'OPTED_OUT'
  | 'BOUNCED'
  | 'DISQUALIFIED'

export type SignalVerdict =
  | 'VALID_SIGNAL'
  | 'CONTAMINATED'
  | 'WARM_FAVOR'
  | 'OUT_OF_ICP'

export type ExperimentType =
  | 'CONCIERGE_MANUAL'
  | 'SHADOW_AUDIT'
  | 'DESIGN_PARTNER_PROTOTYPE'
  | 'PRE_PRODUCT_INVOICE_TEST'

export type ExperimentStatus =
  | 'PLANNED'
  | 'ACTIVE'
  | 'COMPLETED'
  | 'PURGED'
  | 'FAILED'
  | 'KILLED'

export type TransportProvider =
  | 'DRY_RUN'
  | 'GMAIL_OAUTH2_API'
  | 'CUSTOM_SMTP'
  | 'MCP_EXTERNAL'

export type DomainStatus = 'ACTIVE' | 'WARMING' | 'PAUSED' | 'SUSPENDED'
export type MailboxStatus =
  | 'ACTIVE'
  | 'WARMING'
  | 'RATE_LIMITED'
  | 'PAUSED'
  | 'SUSPENDED'

export type TouchStatus =
  | 'DRAFT'
  | 'BLOCKED_BY_POLICY'
  | 'SCHEDULED'
  | 'SENT'
  | 'DRY_RUN_SENT'
  | 'REPLIED'
  | 'BOUNCED'
  | 'FAILED'
  | 'CANCELLED'

export type SuppressionReason =
  | 'OPT_OUT_REPLY'
  | 'UNSUBSCRIBE_LINK'
  | 'HARD_BOUNCE'
  | 'SPAM_COMPLAINT'
  | 'ITAR_EAR_EXCLUDED'
  | 'MANUAL_DO_NOT_CONTACT'

export type ScorecardVerdict =
  | 'INSUFFICIENT_SAMPLE'
  | 'GO_PROMOTE'
  | 'HOLD_END_USER_ONLY'
  | 'ITERATE_WEDGE'
  | 'FALSIFY_KILL'

export interface Campaign {
  id: string
  name: string
  mode: CampaignMode
  status: CampaignStatus
  linkedIdeaId: string | null
  linkedProblemId: string | null
  linkedHypothesisId: string | null
  wedgeSummary: string
  redTeamProhibitions: string[]
  targetAcvMinUsd: number | null
  targetAcvMaxUsd: number | null
  targetPrimaryN: number
  targetPartnerN: number
  minRegions: number
  sourceMarkdownPath: string | null
  createdAt: string
  updatedAt: string
}

export interface Ocean {
  id: string
  parentId: string | null
  campaignId: string
  name: string
  level: OceanLevel
  status: OceanStatus
  regionScope: string[]
  languages: Language[]
  icpCriteria: Record<string, unknown>
  antiPatterns: string[]
  narrowingRationale: string
  targetAcvUsd: number | null
  estimatedAccounts: number | null
  createdAt: string
  updatedAt: string
}

export interface OceanHierarchyNode {
  ocean: Ocean
  depth: number
  leadCount: number
  children: OceanHierarchyNode[]
}

export interface Lead {
  id: string
  campaignId: string
  oceanId: string | null
  companyName: string
  companyDomain: string | null
  companySizeEmployees: number | null
  companyRevenueBand: string | null
  region: string
  language: Language
  contactName: string | null
  contactFirstName: string | null
  contactTitle: string
  contactEmail: string | null
  linkedinUrl: string | null
  buyerRole: BuyerRole
  cohortType: CohortType
  channel: DiscoveryChannel
  publicTrigger: string
  triggerSourceUrl: string | null
  triggerVerifiedAt: string | null
  minedJargon: string | null
  itarEarRestricted: boolean
  phiPresent: boolean
  stage: LeadStage
  referredByLeadId: string | null
  icpTags: string[]
  notes: string
  createdAt: string
  updatedAt: string
}

export interface SenderDomain {
  id: string
  domain: string
  isPrimaryCorporateDomain: boolean
  isFreeWebmail: boolean
  spfVerified: boolean
  dkimVerified: boolean
  dmarcVerified: boolean
  dailyDomainLimit: number
  warmupStartedAt: string | null
  warmupStageDay: number
  physicalAddress: string
  status: DomainStatus
  createdAt: string
  updatedAt: string
}

export interface SenderMailbox {
  id: string
  domainId: string
  emailAddress: string
  displayName: string
  senderIdentityLine: string
  providerType: TransportProvider
  dailyLimit: number
  hourlyLimit: number
  minJitterSeconds: number
  maxJitterSeconds: number
  warmupEnabled: boolean
  status: MailboxStatus
  createdAt: string
  updatedAt: string
}

export interface SequenceTemplate {
  id: string
  campaignId: string
  oceanId: string | null
  touchNumber: number
  dayOffset: number
  channel: DiscoveryChannel
  language: Language
  cohortTarget: CohortType
  subjectTemplate: string
  bodyTemplate: string
  requiresTrigger: boolean
  allowExternalLinks: boolean
  maxWords: number
  createdAt: string
  updatedAt: string
}

export interface PolicyViolation {
  code: string
  message: string
  field?: string
}

export interface PolicyEvaluationResult {
  allowed: boolean
  violations: PolicyViolation[]
  warnings: string[]
  effectiveDailyLimit: number
  checks: Record<string, boolean>
}

export interface OutboundTouch {
  id: string
  leadId: string
  campaignId: string
  mailboxId: string | null
  templateId: string | null
  touchNumber: number
  channel: DiscoveryChannel
  language: Language
  renderedSubject: string
  renderedBody: string
  threadId: string | null
  providerMessageId: string | null
  inReplyTo: string | null
  transportMode: TransportProvider
  status: TouchStatus
  policyCheck: PolicyEvaluationResult | null
  scheduledFor: string | null
  sentAt: string | null
  createdAt: string
}

export interface SuppressionEntry {
  id: string
  emailNormalized: string
  domainNormalized: string
  reason: SuppressionReason
  sourceText: string
  leadId: string | null
  createdAt: string
}

export interface Interview {
  id: string
  campaignId: string
  oceanId: string | null
  leadId: string | null
  interviewDate: string
  language: Language
  region: string
  channel: DiscoveryChannel
  buyerRole: BuyerRole
  signalVerdict: SignalVerdict
  painScore: number
  commitmentLevel: number
  statusQuoAnnualCostUsd: number | null
  weeklyHoursBurned: number | null
  incumbentSufficient: boolean
  recordingBotUsed: boolean
  pitchedBeforeBlindWindow: boolean
  lastIncident90d: boolean
  verbatimQuotes: string[]
  shorthandNotes: string
  introsPromisedCount: number
  createdAt: string
}

export interface Experiment {
  id: string
  campaignId: string
  leadId: string | null
  experimentType: ExperimentType
  mutualNdaSigned: boolean
  itarEarCleared: boolean
  phiCleared: boolean
  zeroPublicLlmVerified: boolean
  retentionPurgeDueAt: string | null
  purgedAt: string | null
  humanHoursSpent: number | null
  projectedGrossMarginPct: number | null
  successMetricPassed: boolean
  status: ExperimentStatus
  summary: string
  createdAt: string
  updatedAt: string
}

export interface OceanFunnelMetrics {
  campaignId: string
  oceanId: string | null
  sourced: number
  contacted: number
  replied: number
  optedOut: number
  bounced: number
  primaryInterviewsValid: number
  partnerInterviewsValid: number
  excludedInterviews: number
  pain3PlusRate: number
  pain4PlusRate: number
  medianStatusQuoUsd: number | null
  level3PlusCount: number
  level45Count: number
  regionsCovered: Record<string, number>
}

export interface ScorecardEvaluationResult {
  campaignId: string
  mode: CampaignMode
  checkpoint: string
  verdict: ScorecardVerdict
  reasons: string[]
  metrics: OceanFunnelMetrics
  partnerCohort: {
    validInterviews: number
    targetN: number
    pain3PlusRate: number
    level3PlusCount: number
    avgCommitment: number
  }
  excludedCounts: {
    contaminated: number
    warmFavor: number
    outOfIcp: number
    totalExcluded: number
  }
  endUserOnlyHold: boolean
  experimentsSummary: {
    total: number
    completed: number
    passed: number
    failed: number
    overduePurgeCount: number
    minGrossMarginPct: number | null
  }
}

export interface DiagnosticsReport {
  ok: boolean
  timestamp: string
  transportMode: string
  counts: {
    campaigns: number
    leads: number
    domains: number
    mailboxes: number
    suppressions: number
    experiments: number
    overduePurgeCount: number
  }
  overdueRetentionExperiments: Experiment[]
  domainsSummary: Array<{
    id: string
    domain: string
    status: string
    dnsReady: boolean
    isPrimaryCorporateDomain: boolean
    isFreeWebmail: boolean
    warmupStageDay: number
  }>
  mailboxesSummary: Array<{
    id: string
    emailAddress: string
    providerType: string
    status: string
    effectiveDailyCap: number
  }>
  recentAuditLogs: Array<{
    id: number
    eventType: string
    actor: string
    entityType: string
    entityId: string
    payload: Record<string, unknown>
    createdAt: string
  }>
}

export interface HealthResponse {
  ok: boolean
  status: string
  host: string
  transportMode: string
  timestamp: string
}

export interface RenderTouchResponse {
  previewOnly: boolean
  rendered: {
    subject: string
    body: string
    threadId: string | null
    inReplyTo: string | null
    jitterSeconds: number
    scheduledFor: string
  }
  policyResult: PolicyEvaluationResult
}
