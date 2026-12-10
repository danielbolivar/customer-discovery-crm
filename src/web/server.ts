import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import {
  computeWarmupDailyCap,
  evaluateOutboundPolicy,
} from '../compliance/policy-engine.ts';
import { processInboundEvent } from '../compliance/suppression.ts';
import {
  addSuppression,
  appendAuditLog,
  countSentTouchesSince,
  createInterview,
  findActiveTouch,
  findPriorSentTouch,
  getCampaignById,
  getLeadById,
  getSenderDomainById,
  getSenderMailboxById,
  getSequenceTemplateById,
  isEmailOrDomainSuppressed,
  listAuditLogs,
  listCampaigns,
  listExperiments,
  listInterviews,
  listLeads,
  listOceans,
  listOutboundTouches,
  listOverdueRetentionExperiments,
  listSenderDomains,
  listSenderMailboxes,
  listSequenceTemplates,
  listSuppressions,
  upsertExperiment,
  upsertLead,
  upsertSenderDomain,
  upsertSenderMailbox,
} from '../db/repositories.ts';
import {
  getOceanFunnelMetrics,
  listOceanHierarchy,
  narrowOcean,
} from '../domain/ocean-funnel.ts';
import { evaluateCampaignScorecard } from '../domain/scorecard.ts';
import { renderSniperTouch } from '../sequences/template-engine.ts';
import { CustomSmtpTransport, type CustomSmtpTransportOptions } from '../transports/custom-smtp.ts';
import { GmailOAuth2Transport, type GmailOAuth2TransportOptions } from '../transports/gmail-oauth2.ts';
import { McpRelayTransport, type McpRelayTransportOptions } from '../transports/mcp-relay.ts';
import {
  DryRunTransport,
  type OutboundTransport,
  reserveAndDispatch,
} from '../transports/transport.ts';
import {
  BUYER_ROLES,
  COHORT_TYPES,
  DISCOVERY_CHANNELS,
  DOMAIN_STATUSES,
  EXPERIMENT_STATUSES,
  EXPERIMENT_TYPES,
  LANGUAGES,
  LEAD_STAGES,
  MAILBOX_STATUSES,
  OCEAN_LEVELS,
  OCEAN_STATUSES,
  SIGNAL_VERDICTS,
  SUPPRESSION_REASONS,
  TRANSPORT_PROVIDERS,
} from '../types/domain.ts';
import type {
  BuyerRole,
  CohortType,
  Experiment,
  Language,
  LeadStage,
  TransportProvider,
} from '../types/domain.ts';
import { renderDashboardHtml } from './ui.ts';

export interface CrmWebServerOptions {
  host?: string;
  port?: number;
  allowedHosts?: string[];
  allowLiveTransport?: boolean;
  transportFactory?: (provider: TransportProvider) => OutboundTransport | null;
  gmailOptions?: GmailOAuth2TransportOptions;
  smtpOptions?: CustomSmtpTransportOptions;
  mcpRelayOptions?: McpRelayTransportOptions;
  now?: () => Date;
}

export interface DiagnosticsReport {
  ok: boolean;
  timestamp: string;
  transportMode: string;
  counts: {
    campaigns: number;
    leads: number;
    domains: number;
    mailboxes: number;
    suppressions: number;
    experiments: number;
    overduePurgeCount: number;
  };
  overdueRetentionExperiments: Experiment[];
  domainsSummary: Array<{
    id: string;
    domain: string;
    status: string;
    dnsReady: boolean;
    isPrimaryCorporateDomain: boolean;
    isFreeWebmail: boolean;
    warmupStageDay: number;
  }>;
  mailboxesSummary: Array<{
    id: string;
    emailAddress: string;
    providerType: string;
    status: string;
    effectiveDailyCap: number;
  }>;
  recentAuditLogs: ReturnType<typeof listAuditLogs>;
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const MAX_BODY_BYTES = 1_048_576;

function extractHostnameFromHostHeader(hostHeader: string): string {
  const trimmed = hostHeader.trim().toLowerCase();
  if (trimmed.startsWith('[')) {
    const endBracket = trimmed.indexOf(']');
    if (endBracket === -1) return '';
    return trimmed.slice(1, endBracket);
  }
  const colonIdx = trimmed.indexOf(':');
  return colonIdx >= 0 ? trimmed.slice(0, colonIdx) : trimmed;
}

function parseAllowedHostsList(raw?: string | string[]): string[] {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : raw.split(',');
  const result: string[] = [];
  for (const item of items) {
    const clean = item.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0] ?? '';
    const hostname = extractHostnameFromHostHeader(clean);
    if (hostname && hostname !== '*') {
      result.push(hostname);
    }
  }
  return result;
}

function getAllowedLocalHosts(configuredHost: string, extraHosts?: string[]): Set<string> {
  const hosts = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);
  const normalized = configuredHost.trim().toLowerCase();
  if (normalized && normalized !== '0.0.0.0' && normalized !== '::') {
    hosts.add(normalized);
  }
  for (const extra of parseAllowedHostsList(extraHosts ?? process.env.CRM_WEB_ALLOWED_HOSTS)) {
    hosts.add(extra);
  }
  return hosts;
}

function isLocalHostname(hostname: string, allowedHosts: Set<string>): boolean {
  const clean = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  return allowedHosts.has(clean) || allowedHosts.has(`[${clean}]`);
}

function validateCsrfAndHost(
  req: IncomingMessage,
  allowedHosts: Set<string>,
): { ok: true } | { ok: false; code: string; message: string } {
  const hostHeader = req.headers.host;
  if (!hostHeader || Array.isArray(hostHeader)) {
    return { ok: false, code: 'INVALID_HOST_HEADER', message: 'Missing Host header.' };
  }
  const hostname = extractHostnameFromHostHeader(hostHeader);
  if (!isLocalHostname(hostname, allowedHosts)) {
    return {
      ok: false,
      code: 'INVALID_HOST_HEADER',
      message: `Disallowed Host header "${hostname}". Localhost binding required.`,
    };
  }

  const method = (req.method ?? 'GET').toUpperCase();
  if (MUTATING_METHODS.has(method)) {
    const originHeader = req.headers.origin;
    if (typeof originHeader === 'string') {
      if (originHeader.trim().toLowerCase() === 'null') {
        return {
          ok: false,
          code: 'CSRF_ORIGIN_BLOCKED',
          message: 'Null Origin header rejected on mutating endpoint.',
        };
      }
      try {
        const originUrl = new URL(originHeader);
        if (!isLocalHostname(originUrl.hostname, allowedHosts)) {
          return {
            ok: false,
            code: 'CSRF_ORIGIN_BLOCKED',
            message: `Cross-origin request from "${originUrl.origin}" rejected.`,
          };
        }
      } catch {
        return {
          ok: false,
          code: 'CSRF_ORIGIN_BLOCKED',
          message: 'Malformed Origin header rejected.',
        };
      }
    } else if (typeof req.headers.referer === 'string') {
      try {
        const refUrl = new URL(req.headers.referer);
        if (!isLocalHostname(refUrl.hostname, allowedHosts)) {
          return {
            ok: false,
            code: 'CSRF_ORIGIN_BLOCKED',
            message: `Cross-origin Referer "${refUrl.origin}" rejected.`,
          };
        }
      } catch {
        return {
          ok: false,
          code: 'CSRF_ORIGIN_BLOCKED',
          message: 'Malformed Referer header rejected.',
        };
      }
    }
  }

  return { ok: true };
}

class HttpRequestError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

async function readJsonBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;

  for await (const chunk of req) {
    const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : (chunk as Buffer);
    totalBytes += buf.length;
    if (totalBytes > MAX_BODY_BYTES) {
      throw new HttpRequestError(400, 'BODY_TOO_LARGE', 'Request body exceeds 1MB limit.');
    }
    chunks.push(buf);
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) {
    return {};
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new HttpRequestError(400, 'INVALID_JSON', 'Request body must be valid JSON.');
  }
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown): void {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function sendHtml(res: ServerResponse, statusCode: number, html: string): void {
  res.writeHead(statusCode, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
  });
  res.end(html);
}

function resolveTransportForWeb(
  provider: TransportProvider,
  dryRun: boolean,
  options?: CrmWebServerOptions,
): OutboundTransport {
  if (dryRun) {
    return new DryRunTransport();
  }
  if (options?.transportFactory) {
    const custom = options.transportFactory(provider);
    if (custom) return custom;
  }
  if (options?.allowLiveTransport !== true) {
    throw new HttpRequestError(
      422,
      'LIVE_TRANSPORT_DISABLED',
      'Live transport is disabled. Pass dryRun=true or configure allowLiveTransport.',
    );
  }
  if (provider === TRANSPORT_PROVIDERS.GMAIL_OAUTH2_API) {
    const token = options.gmailOptions?.accessToken ?? process.env.GMAIL_OAUTH_ACCESS_TOKEN ?? '';
    if (!token.trim()) {
      throw new HttpRequestError(422, 'MISSING_CREDENTIALS', 'Gmail OAuth2 access token missing.');
    }
    return new GmailOAuth2Transport(options.gmailOptions);
  }
  if (provider === TRANSPORT_PROVIDERS.CUSTOM_SMTP) {
    const host = options.smtpOptions?.host ?? process.env.SMTP_HOST ?? '';
    if (!host.trim()) {
      throw new HttpRequestError(422, 'MISSING_CREDENTIALS', 'SMTP host is not configured.');
    }
    return new CustomSmtpTransport(options.smtpOptions);
  }
  if (provider === TRANSPORT_PROVIDERS.MCP_EXTERNAL) {
    if (!options.mcpRelayOptions?.relayClient) {
      throw new HttpRequestError(422, 'MISSING_CREDENTIALS', 'MCP relay client is not configured.');
    }
    return new McpRelayTransport(options.mcpRelayOptions);
  }
  throw new HttpRequestError(
    422,
    'LIVE_TRANSPORT_DISABLED',
    `Mailbox provider "${provider}" cannot dispatch live emails.`,
  );
}

export function buildDiagnosticsReport(
  db: DatabaseSync,
  asOfDate: Date = new Date(),
): DiagnosticsReport {
  const asOfIso = asOfDate.toISOString();
  const campaigns = listCampaigns(db);
  const leads = listLeads(db);
  const domains = listSenderDomains(db);
  const mailboxes = listSenderMailboxes(db);
  const suppressions = listSuppressions(db);
  const experiments = listExperiments(db);
  const overdueRetentionExperiments = listOverdueRetentionExperiments(db, asOfIso);
  const domainById = new Map(domains.map((d) => [d.id, d]));

  return {
    ok: overdueRetentionExperiments.length === 0,
    timestamp: asOfIso,
    transportMode: process.env.CRM_TRANSPORT ?? TRANSPORT_PROVIDERS.DRY_RUN,
    counts: {
      campaigns: campaigns.length,
      leads: leads.length,
      domains: domains.length,
      mailboxes: mailboxes.length,
      suppressions: suppressions.length,
      experiments: experiments.length,
      overduePurgeCount: overdueRetentionExperiments.length,
    },
    overdueRetentionExperiments,
    domainsSummary: domains.map((d) => ({
      id: d.id,
      domain: d.domain,
      status: d.status,
      dnsReady: d.spfVerified && d.dkimVerified && d.dmarcVerified,
      isPrimaryCorporateDomain: d.isPrimaryCorporateDomain,
      isFreeWebmail: d.isFreeWebmail,
      warmupStageDay: d.warmupStageDay,
    })),
    mailboxesSummary: mailboxes.map((m) => {
      const dom = domainById.get(m.domainId);
      const effectiveDailyCap = dom
        ? computeWarmupDailyCap(m, dom, asOfDate)
        : m.dailyLimit;
      return {
        id: m.id,
        emailAddress: m.emailAddress,
        providerType: m.providerType,
        status: m.status,
        effectiveDailyCap,
      };
    }),
    recentAuditLogs: listAuditLogs(db, { limit: 20 }),
  };
}

const narrowOceanBodySchema = z.object({
  campaignId: z.string().min(1),
  parentOceanId: z.string().min(1),
  name: z.string().min(1),
  level: z.enum([
    OCEAN_LEVELS.SUB_SEGMENT,
    OCEAN_LEVELS.WEDGE_COHORT,
    OCEAN_LEVELS.SNIPER_BATCH,
  ]),
  narrowingRationale: z.string().min(1),
  filter: z
    .object({
      region: z.string().optional(),
      regions: z.array(z.string()).optional(),
      language: z.enum([LANGUAGES.ES, LANGUAGES.EN]).optional(),
      languages: z.array(z.enum([LANGUAGES.ES, LANGUAGES.EN])).optional(),
      minEmployees: z.number().int().nonnegative().optional(),
      maxEmployees: z.number().int().nonnegative().optional(),
      buyerRoles: z
        .array(
          z.enum([
            BUYER_ROLES.END_USER,
            BUYER_ROLES.CHAMPION,
            BUYER_ROLES.ECONOMIC_BUYER,
            BUYER_ROLES.CHANNEL_PARTNER,
          ]),
        )
        .optional(),
      requiredTags: z.array(z.string()).optional(),
      excludedTags: z.array(z.string()).optional(),
      excludeItarEar: z.boolean().optional(),
      excludePhi: z.boolean().optional(),
    })
    .default({}),
  targetAcvUsd: z.number().nullable().optional(),
  estimatedAccounts: z.number().int().nonnegative().nullable().optional(),
  status: z
    .enum([
      OCEAN_STATUSES.EXPLORING,
      OCEAN_STATUSES.ACTIVE_SNIPER,
      OCEAN_STATUSES.NARROWED_OUT,
      OCEAN_STATUSES.PIVOTED,
      OCEAN_STATUSES.KILLED,
      OCEAN_STATUSES.VALIDATED,
    ])
    .optional(),
});

const upsertLeadBodySchema = z.object({
  id: z.string().min(1).optional(),
  campaignId: z.string().min(1),
  oceanId: z.string().min(1).nullable().optional(),
  companyName: z.string().min(1),
  companyDomain: z.string().nullable().optional(),
  companySizeEmployees: z.number().int().nonnegative().nullable().optional(),
  companyRevenueBand: z.string().nullable().optional(),
  region: z.string().optional(),
  language: z.enum([LANGUAGES.ES, LANGUAGES.EN]).optional(),
  contactName: z.string().nullable().optional(),
  contactFirstName: z.string().nullable().optional(),
  contactTitle: z.string().optional(),
  contactEmail: z.string().nullable().optional(),
  linkedinUrl: z.string().nullable().optional(),
  buyerRole: z.enum([
    BUYER_ROLES.END_USER,
    BUYER_ROLES.CHAMPION,
    BUYER_ROLES.ECONOMIC_BUYER,
    BUYER_ROLES.CHANNEL_PARTNER,
  ]),
  channel: z
    .enum([
      DISCOVERY_CHANNELS.COLD_EMAIL,
      DISCOVERY_CHANNELS.LINKEDIN,
      DISCOVERY_CHANNELS.SALES_SAFARI_DM,
      DISCOVERY_CHANNELS.REFERRAL,
    ])
    .optional(),
  publicTrigger: z.string().optional(),
  triggerSourceUrl: z.string().nullable().optional(),
  triggerVerifiedAt: z.string().nullable().optional(),
  minedJargon: z.string().nullable().optional(),
  itarEarRestricted: z.boolean().optional(),
  phiPresent: z.boolean().optional(),
  stage: z
    .enum([
      LEAD_STAGES.SOURCED,
      LEAD_STAGES.QUEUED,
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
      LEAD_STAGES.DISQUALIFIED,
    ])
    .optional(),
  referredByLeadId: z.string().nullable().optional(),
  icpTags: z.array(z.string()).optional(),
  notes: z.string().optional(),
});

const upsertDomainBodySchema = z.object({
  id: z.string().min(1).optional(),
  domain: z.string().min(1),
  isPrimaryCorporateDomain: z.boolean().optional(),
  isFreeWebmail: z.boolean().optional(),
  spfVerified: z.boolean().optional(),
  dkimVerified: z.boolean().optional(),
  dmarcVerified: z.boolean().optional(),
  dailyDomainLimit: z.number().int().positive().optional(),
  warmupStartedAt: z.string().nullable().optional(),
  warmupStageDay: z.number().int().positive().optional(),
  physicalAddress: z.string().optional(),
  status: z
    .enum([
      DOMAIN_STATUSES.ACTIVE,
      DOMAIN_STATUSES.WARMING,
      DOMAIN_STATUSES.PAUSED,
      DOMAIN_STATUSES.SUSPENDED,
    ])
    .optional(),
});

const upsertMailboxBodySchema = z.object({
  id: z.string().min(1).optional(),
  domainId: z.string().min(1),
  emailAddress: z.string().min(3),
  displayName: z.string().optional(),
  senderIdentityLine: z.string().optional(),
  providerType: z
    .enum([
      TRANSPORT_PROVIDERS.DRY_RUN,
      TRANSPORT_PROVIDERS.GMAIL_OAUTH2_API,
      TRANSPORT_PROVIDERS.CUSTOM_SMTP,
      TRANSPORT_PROVIDERS.MCP_EXTERNAL,
    ])
    .optional(),
  dailyLimit: z.number().int().positive().optional(),
  hourlyLimit: z.number().int().positive().optional(),
  minJitterSeconds: z.number().int().nonnegative().optional(),
  maxJitterSeconds: z.number().int().nonnegative().optional(),
  warmupEnabled: z.boolean().optional(),
  status: z
    .enum([
      MAILBOX_STATUSES.ACTIVE,
      MAILBOX_STATUSES.WARMING,
      MAILBOX_STATUSES.RATE_LIMITED,
      MAILBOX_STATUSES.PAUSED,
      MAILBOX_STATUSES.SUSPENDED,
    ])
    .optional(),
});

const addSuppressionBodySchema = z.object({
  email: z.string().min(1),
  domain: z.string().optional(),
  reason: z
    .enum([
      SUPPRESSION_REASONS.OPT_OUT_REPLY,
      SUPPRESSION_REASONS.UNSUBSCRIBE_LINK,
      SUPPRESSION_REASONS.HARD_BOUNCE,
      SUPPRESSION_REASONS.SPAM_COMPLAINT,
      SUPPRESSION_REASONS.ITAR_EAR_EXCLUDED,
      SUPPRESSION_REASONS.MANUAL_DO_NOT_CONTACT,
    ])
    .default(SUPPRESSION_REASONS.MANUAL_DO_NOT_CONTACT),
  sourceText: z.string().optional(),
  leadId: z.string().nullable().optional(),
});

const touchActionBodySchema = z.object({
  leadId: z.string().min(1),
  mailboxId: z.string().min(1),
  templateId: z.string().min(1),
  campaignId: z.string().min(1).optional(),
  dryRun: z.boolean().optional().default(true),
  allowPrimaryDomainOverride: z.boolean().optional(),
  customVars: z.record(z.string(), z.string()).optional(),
  nowIso: z.string().optional(),
});

const inboundBodySchema = z.object({
  fromEmail: z.string().min(1),
  subject: z.string().optional(),
  bodyText: z.string(),
  leadId: z.string().nullable().optional(),
  touchId: z.string().nullable().optional(),
  campaignId: z.string().optional(),
  receivedAt: z.string().optional(),
});

const interviewBodySchema = z.object({
  id: z.string().min(1).optional(),
  campaignId: z.string().min(1),
  oceanId: z.string().min(1).nullable().optional(),
  leadId: z.string().min(1).nullable().optional(),
  interviewDate: z.string().optional(),
  language: z.enum([LANGUAGES.ES, LANGUAGES.EN]),
  region: z.string().min(1),
  channel: z.enum([
    DISCOVERY_CHANNELS.COLD_EMAIL,
    DISCOVERY_CHANNELS.LINKEDIN,
    DISCOVERY_CHANNELS.SALES_SAFARI_DM,
    DISCOVERY_CHANNELS.REFERRAL,
  ]),
  buyerRole: z.enum([
    BUYER_ROLES.END_USER,
    BUYER_ROLES.CHAMPION,
    BUYER_ROLES.ECONOMIC_BUYER,
    BUYER_ROLES.CHANNEL_PARTNER,
  ]),
  signalVerdict: z.enum([
    SIGNAL_VERDICTS.VALID_SIGNAL,
    SIGNAL_VERDICTS.CONTAMINATED,
    SIGNAL_VERDICTS.WARM_FAVOR,
    SIGNAL_VERDICTS.OUT_OF_ICP,
  ]),
  painScore: z.number().int().min(0).max(5),
  commitmentLevel: z.number().int().min(0).max(5),
  statusQuoAnnualCostUsd: z.number().nonnegative().nullable().optional(),
  weeklyHoursBurned: z.number().nonnegative().nullable().optional(),
  incumbentSufficient: z.boolean().optional(),
  recordingBotUsed: z.boolean().optional(),
  pitchedBeforeBlindWindow: z.boolean().optional(),
  lastIncident90d: z.boolean().optional(),
  verbatimQuotes: z.array(z.string()).optional(),
  shorthandNotes: z.string().optional(),
  introsPromisedCount: z.number().int().nonnegative().optional(),
});

const experimentBodySchema = z.object({
  id: z.string().min(1).optional(),
  campaignId: z.string().min(1),
  leadId: z.string().min(1).nullable().optional(),
  experimentType: z.enum([
    EXPERIMENT_TYPES.CONCIERGE_MANUAL,
    EXPERIMENT_TYPES.SHADOW_AUDIT,
    EXPERIMENT_TYPES.DESIGN_PARTNER_PROTOTYPE,
    EXPERIMENT_TYPES.PRE_PRODUCT_INVOICE_TEST,
  ]),
  mutualNdaSigned: z.boolean().optional(),
  itarEarCleared: z.boolean().optional(),
  phiCleared: z.boolean().optional(),
  zeroPublicLlmVerified: z.boolean().optional(),
  retentionPurgeDueAt: z.string().nullable().optional(),
  purgedAt: z.string().nullable().optional(),
  humanHoursSpent: z.number().nonnegative().nullable().optional(),
  projectedGrossMarginPct: z.number().nullable().optional(),
  successMetricPassed: z.boolean().optional(),
  status: z
    .enum([
      EXPERIMENT_STATUSES.PLANNED,
      EXPERIMENT_STATUSES.ACTIVE,
      EXPERIMENT_STATUSES.COMPLETED,
      EXPERIMENT_STATUSES.PURGED,
      EXPERIMENT_STATUSES.FAILED,
      EXPERIMENT_STATUSES.KILLED,
    ])
    .optional(),
  summary: z.string().optional(),
});

function parseBody<T extends z.ZodTypeAny>(schema: T, rawBody: unknown): z.infer<T> {
  const parsed = schema.safeParse(rawBody);
  if (!parsed.success) {
    throw new HttpRequestError(
      400,
      'VALIDATION_ERROR',
      parsed.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '),
    );
  }
  return parsed.data;
}

export function createCrmWebRequestHandler(
  db: DatabaseSync,
  options?: CrmWebServerOptions,
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  const configuredHost = options?.host ?? process.env.CRM_WEB_HOST ?? '127.0.0.1';
  const allowedHosts = getAllowedLocalHosts(configuredHost, options?.allowedHosts);
  const getNow = options?.now ?? (() => new Date());

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    try {
      const guard = validateCsrfAndHost(req, allowedHosts);
      if (!guard.ok) {
        sendJson(res, 403, { error: guard.code, message: guard.message });
        return;
      }

      const method = (req.method ?? 'GET').toUpperCase();
      const url = new URL(req.url ?? '/', `http://${configuredHost}`);
      const pathname = url.pathname;

      if (method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
        const langParam = url.searchParams.get('lang')?.toUpperCase();
        const lang: Language = langParam === LANGUAGES.ES ? LANGUAGES.ES : LANGUAGES.EN;
        sendHtml(res, 200, renderDashboardHtml(lang));
        return;
      }

      if (method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, {
          ok: true,
          status: 'healthy',
          host: configuredHost,
          transportMode: process.env.CRM_TRANSPORT ?? TRANSPORT_PROVIDERS.DRY_RUN,
          timestamp: getNow().toISOString(),
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/diagnostics') {
        const asOfParam = url.searchParams.get('asOf');
        const asOf = asOfParam ? new Date(asOfParam) : getNow();
        if (Number.isNaN(asOf.getTime())) {
          throw new HttpRequestError(400, 'INVALID_DATE', `Invalid asOf timestamp: ${asOfParam}`);
        }
        sendJson(res, 200, buildDiagnosticsReport(db, asOf));
        return;
      }

      if (method === 'GET' && pathname === '/api/campaigns') {
        const campaigns = listCampaigns(db);
        sendJson(res, 200, { count: campaigns.length, campaigns });
        return;
      }

      if (method === 'GET' && pathname === '/api/oceans') {
        const campaignId = url.searchParams.get('campaignId') ?? undefined;
        const oceanId = url.searchParams.get('oceanId') ?? undefined;
        const oceans = listOceans(db, campaignId);
        const hierarchy = campaignId ? listOceanHierarchy(db, campaignId) : [];
        const metrics = campaignId ? getOceanFunnelMetrics(db, campaignId, oceanId) : null;
        sendJson(res, 200, { count: oceans.length, oceans, hierarchy, metrics });
        return;
      }

      if (method === 'POST' && pathname === '/api/oceans/narrow') {
        const body = parseBody(narrowOceanBodySchema, await readJsonBody(req));
        const result = narrowOcean(db, body);
        sendJson(res, 201, result);
        return;
      }

      if (method === 'GET' && pathname === '/api/leads') {
        const campaignId = url.searchParams.get('campaignId') ?? undefined;
        const oceanId = url.searchParams.get('oceanId') ?? undefined;
        const stage = (url.searchParams.get('stage') as LeadStage | null) ?? undefined;
        const buyerRole = (url.searchParams.get('buyerRole') as BuyerRole | null) ?? undefined;
        const cohortType = (url.searchParams.get('cohortType') as CohortType | null) ?? undefined;
        const language = (url.searchParams.get('language') as Language | null) ?? undefined;
        const region = url.searchParams.get('region') ?? undefined;
        const leads = listLeads(db, {
          campaignId,
          oceanId,
          stage,
          buyerRole,
          cohortType,
          language,
          region,
        });
        sendJson(res, 200, { count: leads.length, leads });
        return;
      }

      if (method === 'POST' && pathname === '/api/leads') {
        const body = parseBody(upsertLeadBodySchema, await readJsonBody(req));
        const campaign = getCampaignById(db, body.campaignId);
        if (!campaign) {
          throw new HttpRequestError(404, 'CAMPAIGN_NOT_FOUND', `Campaign not found: ${body.campaignId}`);
        }
        const lead = upsertLead(db, body);
        appendAuditLog(db, {
          eventType: 'WEB_LEAD_UPSERTED',
          actor: 'web-ui',
          entityType: 'lead',
          entityId: lead.id,
          payload: { campaignId: lead.campaignId, buyerRole: lead.buyerRole },
        });
        sendJson(res, 201, { lead });
        return;
      }

      if (method === 'GET' && pathname === '/api/domains') {
        const domains = listSenderDomains(db);
        sendJson(res, 200, { count: domains.length, domains });
        return;
      }

      if (method === 'POST' && pathname === '/api/domains') {
        const body = parseBody(upsertDomainBodySchema, await readJsonBody(req));
        const domain = upsertSenderDomain(db, body);
        sendJson(res, 201, { domain });
        return;
      }

      if (method === 'GET' && pathname === '/api/mailboxes') {
        const domainId = url.searchParams.get('domainId') ?? undefined;
        const mailboxes = listSenderMailboxes(db, domainId);
        sendJson(res, 200, { count: mailboxes.length, mailboxes });
        return;
      }

      if (method === 'POST' && pathname === '/api/mailboxes') {
        const body = parseBody(upsertMailboxBodySchema, await readJsonBody(req));
        const dom = getSenderDomainById(db, body.domainId);
        if (!dom) {
          throw new HttpRequestError(404, 'DOMAIN_NOT_FOUND', `Domain not found: ${body.domainId}`);
        }
        const mailbox = upsertSenderMailbox(db, body);
        sendJson(res, 201, { mailbox });
        return;
      }

      if (method === 'GET' && pathname === '/api/suppression') {
        const suppressions = listSuppressions(db);
        sendJson(res, 200, { count: suppressions.length, suppressions });
        return;
      }

      if (method === 'POST' && pathname === '/api/suppression') {
        const body = parseBody(addSuppressionBodySchema, await readJsonBody(req));
        const entry = addSuppression(db, body);
        appendAuditLog(db, {
          eventType: 'WEB_SUPPRESSION_ADDED',
          actor: 'web-ui',
          entityType: 'suppression',
          entityId: entry.id,
          payload: { email: entry.emailNormalized, reason: entry.reason },
        });
        sendJson(res, 201, { suppression: entry });
        return;
      }

      if (method === 'GET' && pathname === '/api/templates') {
        const campaignId = url.searchParams.get('campaignId');
        if (!campaignId) {
          throw new HttpRequestError(400, 'MISSING_CAMPAIGN_ID', 'Query parameter campaignId is required.');
        }
        const templates = listSequenceTemplates(db, campaignId);
        sendJson(res, 200, { count: templates.length, templates });
        return;
      }

      if (method === 'GET' && pathname === '/api/touches') {
        const campaignId = url.searchParams.get('campaignId') ?? undefined;
        const leadId = url.searchParams.get('leadId') ?? undefined;
        const touches = listOutboundTouches(db, { campaignId, leadId });
        sendJson(res, 200, { count: touches.length, touches });
        return;
      }

      if (method === 'POST' && pathname === '/api/touches/render') {
        const body = parseBody(touchActionBodySchema, await readJsonBody(req));
        const now = body.nowIso ? new Date(body.nowIso) : getNow();
        if (Number.isNaN(now.getTime())) {
          throw new HttpRequestError(400, 'INVALID_DATE', `Invalid nowIso: ${body.nowIso}`);
        }
        const lead = getLeadById(db, body.leadId);
        if (!lead) throw new HttpRequestError(404, 'LEAD_NOT_FOUND', `Lead not found: ${body.leadId}`);
        const mailbox = getSenderMailboxById(db, body.mailboxId);
        if (!mailbox) throw new HttpRequestError(404, 'MAILBOX_NOT_FOUND', `Mailbox not found: ${body.mailboxId}`);
        const domain = getSenderDomainById(db, mailbox.domainId);
        if (!domain) throw new HttpRequestError(404, 'DOMAIN_NOT_FOUND', `Domain not found: ${mailbox.domainId}`);
        const template = getSequenceTemplateById(db, body.templateId);
        if (!template) throw new HttpRequestError(404, 'TEMPLATE_NOT_FOUND', `Template not found: ${body.templateId}`);

        const campaignId = body.campaignId ?? lead.campaignId;
        const campaign = getCampaignById(db, campaignId);
        const transportMode =
          body.dryRun !== false ? TRANSPORT_PROVIDERS.DRY_RUN : mailbox.providerType;
        const priorTouch =
          template.touchNumber >= 2 && template.touchNumber <= 4
            ? findPriorSentTouch(db, lead.id, campaignId, template.touchNumber - 1, transportMode)
            : null;
        const firstTouch =
          template.touchNumber >= 2 && template.touchNumber <= 4
            ? template.touchNumber === 2
              ? priorTouch
              : findPriorSentTouch(db, lead.id, campaignId, 1, transportMode)
            : null;
        const threadingParent = priorTouch?.threadId
          ? priorTouch
          : (firstTouch ?? priorTouch);

        const rendered = renderSniperTouch({
          template,
          lead,
          mailbox,
          domain,
          parentTouch: threadingParent,
          now,
          customVars: body.customVars,
        });

        const hourAgoIso = new Date(now.getTime() - 3_600_000).toISOString();
        const dayStartIso = new Date(
          Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0),
        ).toISOString();

        const policyResult = evaluateOutboundPolicy({
          lead,
          campaign,
          domain,
          mailbox,
          template,
          renderedSubject: rendered.subject,
          renderedBody: rendered.body,
          touchNumber: template.touchNumber,
          transportMode,
          isSuppressed: lead.contactEmail ? isEmailOrDomainSuppressed(db, lead.contactEmail) : false,
          hourlySentCount: countSentTouchesSince(db, {
            mailboxId: mailbox.id,
            transportMode,
            sinceIso: hourAgoIso,
          }),
          dailyMailboxSentCount: countSentTouchesSince(db, {
            mailboxId: mailbox.id,
            transportMode,
            sinceIso: dayStartIso,
          }),
          dailyDomainSentCount: countSentTouchesSince(db, {
            domainId: domain.id,
            transportMode,
            sinceIso: dayStartIso,
          }),
          priorTouch,
          firstTouch,
          hasActiveTouchForNumber: Boolean(
            findActiveTouch(db, lead.id, campaignId, template.touchNumber),
          ),
          allowPrimaryDomainOverride: body.allowPrimaryDomainOverride,
          now,
        });

        sendJson(res, 200, { previewOnly: true, rendered, policyResult });
        return;
      }

      if (method === 'POST' && pathname === '/api/touches/dispatch') {
        const body = parseBody(touchActionBodySchema, await readJsonBody(req));
        const now = body.nowIso ? new Date(body.nowIso) : getNow();
        if (Number.isNaN(now.getTime())) {
          throw new HttpRequestError(400, 'INVALID_DATE', `Invalid nowIso: ${body.nowIso}`);
        }
        const mailbox = getSenderMailboxById(db, body.mailboxId);
        if (!mailbox) {
          throw new HttpRequestError(404, 'MAILBOX_NOT_FOUND', `Mailbox not found: ${body.mailboxId}`);
        }
        const transport = resolveTransportForWeb(
          mailbox.providerType,
          body.dryRun !== false,
          options,
        );
        const result = await reserveAndDispatch(db, {
          leadId: body.leadId,
          campaignId: body.campaignId,
          mailboxId: body.mailboxId,
          templateId: body.templateId,
          transport,
          now,
          customVars: body.customVars,
          allowPrimaryDomainOverride: body.allowPrimaryDomainOverride,
          actor: 'web-ui',
        });

        sendJson(res, result.ok ? 200 : 422, result);
        return;
      }

      if (method === 'POST' && pathname === '/api/inbound') {
        const body = parseBody(inboundBodySchema, await readJsonBody(req));
        const result = processInboundEvent(db, {
          fromEmail: body.fromEmail,
          subject: body.subject,
          bodyText: body.bodyText,
          leadId: body.leadId,
          touchId: body.touchId,
          campaignId: body.campaignId,
          receivedAt: body.receivedAt,
          actor: 'web-ui',
        });
        sendJson(res, 201, result);
        return;
      }

      if (method === 'GET' && pathname === '/api/interviews') {
        const campaignId = url.searchParams.get('campaignId') ?? undefined;
        const oceanId = url.searchParams.get('oceanId') ?? undefined;
        const interviews = listInterviews(db, { campaignId, oceanId });
        sendJson(res, 200, { count: interviews.length, interviews });
        return;
      }

      if (method === 'POST' && pathname === '/api/interviews') {
        const body = parseBody(interviewBodySchema, await readJsonBody(req));
        const campaign = getCampaignById(db, body.campaignId);
        if (!campaign) {
          throw new HttpRequestError(404, 'CAMPAIGN_NOT_FOUND', `Campaign not found: ${body.campaignId}`);
        }
        const interview = createInterview(db, body);
        sendJson(res, 201, { interview });
        return;
      }

      if (method === 'GET' && pathname === '/api/experiments') {
        const campaignId = url.searchParams.get('campaignId') ?? undefined;
        const experiments = listExperiments(db, campaignId);
        const overdue = listOverdueRetentionExperiments(db, getNow().toISOString()).filter(
          (e) => !campaignId || e.campaignId === campaignId,
        );
        sendJson(res, 200, { count: experiments.length, experiments, overdue });
        return;
      }

      if (method === 'POST' && pathname === '/api/experiments') {
        const body = parseBody(experimentBodySchema, await readJsonBody(req));
        const campaign = getCampaignById(db, body.campaignId);
        if (!campaign) {
          throw new HttpRequestError(404, 'CAMPAIGN_NOT_FOUND', `Campaign not found: ${body.campaignId}`);
        }
        const experiment = upsertExperiment(db, body);
        sendJson(res, 201, { experiment });
        return;
      }

      if (method === 'GET' && pathname.startsWith('/api/scorecard/')) {
        const rawCampaignId = pathname.slice('/api/scorecard/'.length);
        let campaignId: string;
        try {
          campaignId = decodeURIComponent(rawCampaignId);
        } catch {
          throw new HttpRequestError(
            400,
            'INVALID_URL_PARAM',
            'Malformed URL encoding in campaignId parameter.',
          );
        }
        if (!campaignId) {
          throw new HttpRequestError(400, 'MISSING_CAMPAIGN_ID', 'Campaign ID is required.');
        }
        const campaign = getCampaignById(db, campaignId);
        if (!campaign) {
          throw new HttpRequestError(404, 'CAMPAIGN_NOT_FOUND', `Campaign not found: ${campaignId}`);
        }
        const scorecard = evaluateCampaignScorecard(db, campaignId, {
          asOfDate: getNow(),
          includePartnerDetails: true,
        });
        sendJson(res, 200, scorecard);
        return;
      }

      sendJson(res, 404, { error: 'NOT_FOUND', message: `Route not found: ${method} ${pathname}` });
    } catch (error) {
      if (error instanceof HttpRequestError) {
        sendJson(res, error.statusCode, { error: error.code, message: error.message });
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      if (/UNIQUE constraint failed/i.test(message)) {
        sendJson(res, 409, { error: 'CONFLICT', message });
        return;
      }
      if (/not found/i.test(message)) {
        sendJson(res, 404, { error: 'NOT_FOUND', message });
        return;
      }
      if (/Invalid ocean narrowing transition/i.test(message)) {
        sendJson(res, 422, { error: 'INVALID_TRANSITION', message });
        return;
      }
      sendJson(res, 500, { error: 'INTERNAL_ERROR', message });
    }
  };
}

export async function startCrmWebServer(
  db: DatabaseSync,
  options?: CrmWebServerOptions,
): Promise<{ server: http.Server; host: string; port: number; url: string }> {
  const host = options?.host ?? process.env.CRM_WEB_HOST ?? '127.0.0.1';
  const port = options?.port ?? Number.parseInt(process.env.CRM_WEB_PORT ?? '4310', 10);
  const handler = createCrmWebRequestHandler(db, { ...options, host, port });

  const server = http.createServer((req, res) => {
    void handler(req, res);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  return {
    server,
    host,
    port: actualPort,
    url: `http://${host}:${actualPort}`,
  };
}
