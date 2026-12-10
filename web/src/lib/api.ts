import type {
  BuyerRole,
  Campaign,
  DiagnosticsReport,
  DiscoveryChannel,
  DomainStatus,
  Experiment,
  ExperimentStatus,
  ExperimentType,
  HealthResponse,
  Interview,
  Language,
  Lead,
  LeadStage,
  MailboxStatus,
  Ocean,
  OceanFunnelMetrics,
  OceanHierarchyNode,
  OceanLevel,
  OutboundTouch,
  RenderTouchResponse,
  ScorecardEvaluationResult,
  SenderDomain,
  SenderMailbox,
  SequenceTemplate,
  SignalVerdict,
  SuppressionEntry,
  SuppressionReason,
  TransportProvider,
} from './types'

export class ApiError extends Error {
  status: number
  code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init?.headers ?? {}),
    },
  })

  const text = await res.text()
  let parsed: unknown = null
  try {
    parsed = text ? JSON.parse(text) : null
  } catch {
    parsed = null
  }

  if (!res.ok) {
    const errObj = parsed as { error?: string; message?: string } | null
    throw new ApiError(
      res.status,
      errObj?.error || `HTTP_${res.status}`,
      errObj?.message || text || `Request failed (${res.status})`,
    )
  }

  return parsed as T
}

export const crmApi = {
  getHealth: () => requestJson<HealthResponse>('/api/health'),
  getDiagnostics: () => requestJson<DiagnosticsReport>('/api/diagnostics'),
  getCampaigns: () =>
    requestJson<{ count: number; campaigns: Campaign[] }>('/api/campaigns'),

  getOceans: (campaignId: string) =>
    requestJson<{
      count: number
      oceans: Ocean[]
      hierarchy: OceanHierarchyNode[]
      metrics: OceanFunnelMetrics | null
    }>(`/api/oceans?campaignId=${encodeURIComponent(campaignId)}`),

  narrowOcean: (body: {
    campaignId: string
    parentOceanId: string
    name: string
    level: Exclude<OceanLevel, 'BROAD_OCEAN'>
    narrowingRationale: string
    filter: {
      regions?: string[]
      languages?: Language[]
      minEmployees?: number
      maxEmployees?: number
      buyerRoles?: BuyerRole[]
      requiredTags?: string[]
      excludeItarEar?: boolean
      excludePhi?: boolean
    }
    targetAcvUsd?: number | null
    estimatedAccounts?: number | null
  }) =>
    requestJson<{ ocean: Ocean; movedLeadCount: number }>('/api/oceans/narrow', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getLeads: (params: {
    campaignId?: string
    oceanId?: string
    stage?: LeadStage
    buyerRole?: BuyerRole
    language?: Language
  }) => {
    const qs = new URLSearchParams()
    if (params.campaignId) qs.set('campaignId', params.campaignId)
    if (params.oceanId) qs.set('oceanId', params.oceanId)
    if (params.stage) qs.set('stage', params.stage)
    if (params.buyerRole) qs.set('buyerRole', params.buyerRole)
    if (params.language) qs.set('language', params.language)
    return requestJson<{ count: number; leads: Lead[] }>(
      `/api/leads?${qs.toString()}`,
    )
  },

  upsertLead: (body: {
    id?: string
    campaignId: string
    oceanId?: string | null
    companyName: string
    companyDomain?: string | null
    companySizeEmployees?: number | null
    region?: string
    language?: Language
    contactName?: string | null
    contactTitle?: string
    contactEmail?: string | null
    buyerRole: BuyerRole
    channel?: DiscoveryChannel
    publicTrigger?: string
    minedJargon?: string | null
    itarEarRestricted?: boolean
    phiPresent?: boolean
    stage?: LeadStage
    icpTags?: string[]
    notes?: string
  }) =>
    requestJson<{ lead: Lead }>('/api/leads', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getTemplates: (campaignId: string) =>
    requestJson<{ count: number; templates: SequenceTemplate[] }>(
      `/api/templates?campaignId=${encodeURIComponent(campaignId)}`,
    ),

  getTouches: (campaignId: string) =>
    requestJson<{ count: number; touches: OutboundTouch[] }>(
      `/api/touches?campaignId=${encodeURIComponent(campaignId)}`,
    ),

  renderTouch: (body: {
    leadId: string
    mailboxId: string
    templateId: string
    campaignId?: string
    dryRun?: boolean
  }) =>
    requestJson<RenderTouchResponse>('/api/touches/render', {
      method: 'POST',
      body: JSON.stringify({ ...body, dryRun: true }),
    }),

  dispatchTouch: (body: {
    leadId: string
    mailboxId: string
    templateId: string
    campaignId?: string
    dryRun?: boolean
  }) =>
    requestJson<{
      ok: boolean
      touch?: OutboundTouch
      policyResult?: RenderTouchResponse['policyResult']
      error?: string
    }>('/api/touches/dispatch', {
      method: 'POST',
      body: JSON.stringify({ ...body, dryRun: true }),
    }),

  processInbound: (body: {
    fromEmail: string
    subject?: string
    bodyText: string
    leadId?: string | null
    campaignId?: string
  }) =>
    requestJson<{
      classification: string
      autoSuppressed: boolean
      leadStageUpdated?: string | null
    }>('/api/inbound', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getInterviews: (campaignId: string) =>
    requestJson<{ count: number; interviews: Interview[] }>(
      `/api/interviews?campaignId=${encodeURIComponent(campaignId)}`,
    ),

  createInterview: (body: {
    campaignId: string
    oceanId?: string | null
    leadId?: string | null
    language: Language
    region: string
    channel: DiscoveryChannel
    buyerRole: BuyerRole
    signalVerdict: SignalVerdict
    painScore: number
    commitmentLevel: number
    statusQuoAnnualCostUsd?: number | null
    weeklyHoursBurned?: number | null
    incumbentSufficient?: boolean
    recordingBotUsed?: boolean
    pitchedBeforeBlindWindow?: boolean
    lastIncident90d?: boolean
    verbatimQuotes?: string[]
    shorthandNotes?: string
    introsPromisedCount?: number
  }) =>
    requestJson<{ interview: Interview }>('/api/interviews', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getExperiments: (campaignId: string) =>
    requestJson<{
      count: number
      experiments: Experiment[]
      overdue: Experiment[]
    }>(`/api/experiments?campaignId=${encodeURIComponent(campaignId)}`),

  upsertExperiment: (body: {
    id?: string
    campaignId: string
    leadId?: string | null
    experimentType: ExperimentType
    mutualNdaSigned?: boolean
    itarEarCleared?: boolean
    phiCleared?: boolean
    zeroPublicLlmVerified?: boolean
    retentionPurgeDueAt?: string | null
    purgedAt?: string | null
    humanHoursSpent?: number | null
    projectedGrossMarginPct?: number | null
    successMetricPassed?: boolean
    status?: ExperimentStatus
    summary?: string
  }) =>
    requestJson<{ experiment: Experiment }>('/api/experiments', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getScorecard: (campaignId: string) =>
    requestJson<ScorecardEvaluationResult>(
      `/api/scorecard/${encodeURIComponent(campaignId)}`,
    ),

  getDomains: () =>
    requestJson<{ count: number; domains: SenderDomain[] }>('/api/domains'),

  upsertDomain: (body: {
    domain: string
    isPrimaryCorporateDomain?: boolean
    spfVerified?: boolean
    dkimVerified?: boolean
    dmarcVerified?: boolean
    dailyDomainLimit?: number
    warmupStageDay?: number
    physicalAddress?: string
    status?: DomainStatus
  }) =>
    requestJson<{ domain: SenderDomain }>('/api/domains', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getMailboxes: () =>
    requestJson<{ count: number; mailboxes: SenderMailbox[] }>('/api/mailboxes'),

  upsertMailbox: (body: {
    domainId: string
    emailAddress: string
    displayName?: string
    senderIdentityLine?: string
    providerType?: TransportProvider
    dailyLimit?: number
    hourlyLimit?: number
    warmupEnabled?: boolean
    status?: MailboxStatus
  }) =>
    requestJson<{ mailbox: SenderMailbox }>('/api/mailboxes', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  getSuppressions: () =>
    requestJson<{ count: number; suppressions: SuppressionEntry[] }>(
      '/api/suppression',
    ),

  addSuppression: (body: {
    email: string
    reason: SuppressionReason
    sourceText?: string
  }) =>
    requestJson<{ suppression: SuppressionEntry }>('/api/suppression', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
}
