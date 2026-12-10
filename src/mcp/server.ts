import type { DatabaseSync } from 'node:sqlite';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  FREE_WEBMAIL_DOMAINS,
  evaluateOutboundPolicy,
} from '../compliance/policy-engine.ts';
import { processInboundEvent } from '../compliance/suppression.ts';
import {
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
  listCampaigns,
  listSuppressions,
  updateLeadStage,
  upsertLead,
} from '../db/repositories.ts';
import {
  getOceanFunnelMetrics,
  listOceanHierarchy,
  narrowOcean,
} from '../domain/ocean-funnel.ts';
import { evaluateCampaignScorecard } from '../domain/scorecard.ts';
import { renderSniperTouch } from '../sequences/template-engine.ts';
import {
  CustomSmtpTransport,
  type CustomSmtpTransportOptions,
} from '../transports/custom-smtp.ts';
import {
  GmailOAuth2Transport,
  type GmailOAuth2TransportOptions,
} from '../transports/gmail-oauth2.ts';
import {
  McpRelayTransport,
  type McpRelayTransportOptions,
} from '../transports/mcp-relay.ts';
import {
  DryRunTransport,
  type OutboundTransport,
  reserveAndDispatch,
} from '../transports/transport.ts';
import {
  LEAD_STAGES,
  SIGNAL_VERDICTS,
  TRANSPORT_PROVIDERS,
} from '../types/domain.ts';
import type { LeadStage, TransportProvider } from '../types/domain.ts';

export interface CrmMcpServerOptions {
  serverName?: string;
  serverVersion?: string;
  allowLiveTransport?: boolean;
  transportFactory?: (provider: TransportProvider) => OutboundTransport | null;
  gmailOptions?: GmailOAuth2TransportOptions;
  smtpOptions?: CustomSmtpTransportOptions;
  mcpRelayOptions?: McpRelayTransportOptions;
  now?: () => Date;
}

const PRE_INTERVIEW_STAGES: ReadonlySet<LeadStage> = new Set([
  LEAD_STAGES.SOURCED,
  LEAD_STAGES.QUEUED,
  LEAD_STAGES.TOUCH_1_SENT,
  LEAD_STAGES.TOUCH_2_SENT,
  LEAD_STAGES.TOUCH_3_SENT,
  LEAD_STAGES.TOUCH_4_SENT,
  LEAD_STAGES.REPLIED,
  LEAD_STAGES.INTERVIEW_SCHEDULED,
]);

function jsonContent(payload: unknown, isError = false) {
  return {
    ...(isError ? { isError: true } : {}),
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(payload, null, 2),
      },
    ],
  };
}

function parseOptionalDate(iso?: string): Date {
  if (!iso) return new Date();
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Invalid ISO timestamp: ${iso}`);
  }
  return parsed;
}

function resolveLiveTransport(
  provider: TransportProvider,
  options?: CrmMcpServerOptions,
): OutboundTransport | null {
  if (options?.transportFactory) {
    const custom = options.transportFactory(provider);
    if (custom) return custom;
  }

  if (options?.allowLiveTransport !== true) {
    return null;
  }

  if (provider === TRANSPORT_PROVIDERS.GMAIL_OAUTH2_API) {
    const token = options.gmailOptions?.accessToken ?? process.env.GMAIL_OAUTH_ACCESS_TOKEN ?? '';
    if (!token.trim()) return null;
    return new GmailOAuth2Transport(options.gmailOptions);
  }

  if (provider === TRANSPORT_PROVIDERS.CUSTOM_SMTP) {
    const host = options.smtpOptions?.host ?? process.env.SMTP_HOST ?? '';
    if (!host.trim()) return null;
    return new CustomSmtpTransport(options.smtpOptions);
  }

  if (provider === TRANSPORT_PROVIDERS.MCP_EXTERNAL) {
    if (!options.mcpRelayOptions?.relayClient) return null;
    return new McpRelayTransport(options.mcpRelayOptions);
  }

  return null;
}

export function createCrmMcpServer(
  db: DatabaseSync,
  options?: CrmMcpServerOptions,
): McpServer {
  const server = new McpServer({
    name: options?.serverName ?? 'customer-discovery-crm',
    version: options?.serverVersion ?? '0.1.0',
  });

  const getNow = options?.now ?? (() => new Date());

  // 1. crm_list_campaigns
  server.registerTool(
    'crm_list_campaigns',
    {
      title: 'List Campaigns',
      description:
        'List customer discovery campaigns with optional status and mode filters, wedge summaries, and scorecard overrides.',
      inputSchema: {
        status: z
          .enum(['DRAFT', 'READY_TO_LAUNCH', 'RUNNING', 'PAUSED', 'COMPLETED', 'KILLED'])
          .optional(),
        mode: z.enum(['MODE_A', 'MODE_B']).optional(),
      },
    },
    async ({ status, mode }) => {
      const campaigns = listCampaigns(db, { status, mode });
      return jsonContent({
        count: campaigns.length,
        campaigns,
      });
    },
  );

  // 2. crm_get_ocean_funnel
  server.registerTool(
    'crm_get_ocean_funnel',
    {
      title: 'Get Ocean Funnel',
      description:
        'Inspect the hierarchical ocean narrowing tree (BROAD_OCEAN -> SUB_SEGMENT -> WEDGE_COHORT -> SNIPER_BATCH) and conversion metrics.',
      inputSchema: {
        campaignId: z.string().min(1),
        oceanId: z.string().min(1).optional(),
      },
    },
    async ({ campaignId, oceanId }) => {
      try {
        const campaign = getCampaignById(db, campaignId);
        if (!campaign) {
          return jsonContent({ error: 'CAMPAIGN_NOT_FOUND', message: `Campaign not found: ${campaignId}` }, true);
        }
        const hierarchy = listOceanHierarchy(db, campaignId);
        const metrics = getOceanFunnelMetrics(db, campaignId, oceanId);
        return jsonContent({
          campaign,
          hierarchy,
          metrics,
        });
      } catch (error) {
        return jsonContent(
          {
            error: 'OCEAN_FUNNEL_ERROR',
            message: error instanceof Error ? error.message : String(error),
          },
          true,
        );
      }
    },
  );

  // 3. crm_narrow_ocean
  server.registerTool(
    'crm_narrow_ocean',
    {
      title: 'Narrow Ocean',
      description:
        'Create a narrowed child ocean cohort (SUB_SEGMENT, WEDGE_COHORT, or SNIPER_BATCH), apply ICP/region/language/ITAR filters, and move matching leads.',
      inputSchema: {
        campaignId: z.string().min(1),
        parentOceanId: z.string().min(1),
        name: z.string().min(1),
        level: z.enum(['SUB_SEGMENT', 'WEDGE_COHORT', 'SNIPER_BATCH']),
        narrowingRationale: z.string().min(1),
        filter: z
          .object({
            region: z.string().optional(),
            regions: z.array(z.string()).optional(),
            language: z.enum(['ES', 'EN']).optional(),
            languages: z.array(z.enum(['ES', 'EN'])).optional(),
            minEmployees: z.number().int().nonnegative().optional(),
            maxEmployees: z.number().int().nonnegative().optional(),
            buyerRoles: z
              .array(z.enum(['END_USER', 'CHAMPION', 'ECONOMIC_BUYER', 'CHANNEL_PARTNER']))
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
          .enum(['EXPLORING', 'ACTIVE_SNIPER', 'NARROWED_OUT', 'PIVOTED', 'KILLED', 'VALIDATED'])
          .optional(),
      },
    },
    async (args) => {
      try {
        const result = narrowOcean(db, {
          campaignId: args.campaignId,
          parentOceanId: args.parentOceanId,
          name: args.name,
          level: args.level,
          narrowingRationale: args.narrowingRationale,
          filter: args.filter,
          targetAcvUsd: args.targetAcvUsd,
          estimatedAccounts: args.estimatedAccounts,
          status: args.status,
        });
        return jsonContent(result);
      } catch (error) {
        return jsonContent(
          {
            error: 'NARROW_OCEAN_ERROR',
            message: error instanceof Error ? error.message : String(error),
          },
          true,
        );
      }
    },
  );

  // 4. crm_upsert_lead
  server.registerTool(
    'crm_upsert_lead',
    {
      title: 'Upsert Lead',
      description:
        'Create or update a discovery lead with buyerRole (auto-derives cohortType), verifiable publicTrigger, language, and ITAR/EAR or PHI flags.',
      inputSchema: {
        id: z.string().min(1).optional(),
        campaignId: z.string().min(1),
        oceanId: z.string().min(1).nullable().optional(),
        companyName: z.string().min(1),
        companyDomain: z.string().nullable().optional(),
        companySizeEmployees: z.number().int().nonnegative().nullable().optional(),
        companyRevenueBand: z.string().nullable().optional(),
        region: z.string().optional(),
        language: z.enum(['ES', 'EN']).optional(),
        contactName: z.string().nullable().optional(),
        contactFirstName: z.string().nullable().optional(),
        contactTitle: z.string().optional(),
        contactEmail: z.string().nullable().optional(),
        linkedinUrl: z.string().nullable().optional(),
        buyerRole: z.enum(['END_USER', 'CHAMPION', 'ECONOMIC_BUYER', 'CHANNEL_PARTNER']),
        channel: z.enum(['COLD_EMAIL', 'LINKEDIN', 'SALES_SAFARI_DM', 'REFERRAL']).optional(),
        publicTrigger: z.string().optional(),
        triggerSourceUrl: z.string().nullable().optional(),
        triggerVerifiedAt: z.string().nullable().optional(),
        minedJargon: z.string().nullable().optional(),
        itarEarRestricted: z.boolean().optional(),
        phiPresent: z.boolean().optional(),
        stage: z
          .enum([
            'SOURCED',
            'QUEUED',
            'TOUCH_1_SENT',
            'TOUCH_2_SENT',
            'TOUCH_3_SENT',
            'TOUCH_4_SENT',
            'REPLIED',
            'INTERVIEW_SCHEDULED',
            'INTERVIEWED',
            'LEVEL_3_SAMPLE',
            'LEVEL_4_5_COMMITTED',
            'OPTED_OUT',
            'BOUNCED',
            'DISQUALIFIED',
          ])
          .optional(),
        referredByLeadId: z.string().nullable().optional(),
        icpTags: z.array(z.string()).optional(),
        notes: z.string().optional(),
      },
    },
    async (args) => {
      try {
        const campaign = getCampaignById(db, args.campaignId);
        if (!campaign) {
          return jsonContent(
            { error: 'CAMPAIGN_NOT_FOUND', message: `Campaign not found: ${args.campaignId}` },
            true,
          );
        }
        const lead = upsertLead(db, args);
        appendAuditLog(db, {
          eventType: 'MCP_LEAD_UPSERTED',
          actor: 'mcp-server',
          entityType: 'lead',
          entityId: lead.id,
          payload: {
            campaignId: lead.campaignId,
            oceanId: lead.oceanId,
            buyerRole: lead.buyerRole,
            cohortType: lead.cohortType,
          },
        });
        return jsonContent({ lead });
      } catch (error) {
        return jsonContent(
          {
            error: 'UPSERT_LEAD_ERROR',
            message: error instanceof Error ? error.message : String(error),
          },
          true,
        );
      }
    },
  );

  // 5. crm_render_sniper_touch
  server.registerTool(
    'crm_render_sniper_touch',
    {
      title: 'Render Sniper Touch (Preview)',
      description:
        'Render a personalized sniper touch and evaluate all fail-closed outbound compliance policies without creating or sending a touch.',
      inputSchema: {
        leadId: z.string().min(1),
        mailboxId: z.string().min(1),
        templateId: z.string().min(1),
        campaignId: z.string().min(1).optional(),
        transportMode: z
          .enum(['DRY_RUN', 'GMAIL_OAUTH2_API', 'CUSTOM_SMTP', 'MCP_EXTERNAL'])
          .optional(),
        allowPrimaryDomainOverride: z.boolean().optional(),
        customVars: z.record(z.string(), z.string()).optional(),
        nowIso: z.string().optional(),
      },
    },
    async (args) => {
      try {
        const now = args.nowIso ? parseOptionalDate(args.nowIso) : getNow();
        const lead = getLeadById(db, args.leadId);
        if (!lead) {
          return jsonContent({ error: 'LEAD_NOT_FOUND', message: `Lead not found: ${args.leadId}` }, true);
        }
        const mailbox = getSenderMailboxById(db, args.mailboxId);
        if (!mailbox) {
          return jsonContent(
            { error: 'MAILBOX_NOT_FOUND', message: `Mailbox not found: ${args.mailboxId}` },
            true,
          );
        }
        const domain = getSenderDomainById(db, mailbox.domainId);
        if (!domain) {
          return jsonContent(
            { error: 'DOMAIN_NOT_FOUND', message: `Domain not found: ${mailbox.domainId}` },
            true,
          );
        }
        const template = getSequenceTemplateById(db, args.templateId);
        if (!template) {
          return jsonContent(
            { error: 'TEMPLATE_NOT_FOUND', message: `Template not found: ${args.templateId}` },
            true,
          );
        }

        const campaignId = args.campaignId ?? lead.campaignId;
        const campaign = getCampaignById(db, campaignId);
        const transportMode = args.transportMode ?? TRANSPORT_PROVIDERS.DRY_RUN;

        const priorTouch =
          template.touchNumber >= 2 && template.touchNumber <= 4
            ? findPriorSentTouch(
                db,
                lead.id,
                campaignId,
                template.touchNumber - 1,
                transportMode,
              )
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
          customVars: args.customVars,
        });

        const isSuppressed = lead.contactEmail
          ? isEmailOrDomainSuppressed(db, lead.contactEmail)
          : false;
        const hasActiveTouchForNumber = Boolean(
          findActiveTouch(db, lead.id, campaignId, template.touchNumber),
        );

        const hourAgoIso = new Date(now.getTime() - 3_600_000).toISOString();
        const dayStartIso = new Date(
          Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0),
        ).toISOString();

        const hourlySentCount = countSentTouchesSince(db, {
          mailboxId: mailbox.id,
          transportMode,
          sinceIso: hourAgoIso,
        });
        const dailyMailboxSentCount = countSentTouchesSince(db, {
          mailboxId: mailbox.id,
          transportMode,
          sinceIso: dayStartIso,
        });
        const dailyDomainSentCount = countSentTouchesSince(db, {
          domainId: domain.id,
          transportMode,
          sinceIso: dayStartIso,
        });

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
          isSuppressed,
          hourlySentCount,
          dailyMailboxSentCount,
          dailyDomainSentCount,
          priorTouch,
          firstTouch,
          hasActiveTouchForNumber,
          allowPrimaryDomainOverride: args.allowPrimaryDomainOverride,
          now,
        });

        return jsonContent({
          previewOnly: true,
          transportMode,
          rendered,
          policyResult,
        });
      } catch (error) {
        return jsonContent(
          {
            error: 'RENDER_TOUCH_ERROR',
            message: error instanceof Error ? error.message : String(error),
          },
          true,
        );
      }
    },
  );

  // 6. crm_dispatch_touch (defaults to dryRun: true)
  server.registerTool(
    'crm_dispatch_touch',
    {
      title: 'Dispatch Sniper Touch',
      description:
        'Atomically evaluate outbound policy, reserve touch slot inside BEGIN IMMEDIATE, and dispatch. Defaults to dryRun=true (DryRunTransport).',
      inputSchema: {
        leadId: z.string().min(1),
        mailboxId: z.string().min(1),
        templateId: z.string().min(1),
        campaignId: z.string().min(1).optional(),
        dryRun: z.boolean().optional().default(true),
        allowPrimaryDomainOverride: z.boolean().optional(),
        customVars: z.record(z.string(), z.string()).optional(),
        nowIso: z.string().optional(),
      },
    },
    async (args) => {
      try {
        const now = args.nowIso ? parseOptionalDate(args.nowIso) : getNow();
        const useDryRun = args.dryRun !== false;
        const mailbox = getSenderMailboxById(db, args.mailboxId);
        if (!mailbox) {
          return jsonContent(
            { error: 'MAILBOX_NOT_FOUND', message: `Mailbox not found: ${args.mailboxId}` },
            true,
          );
        }

        let transport: OutboundTransport;
        if (useDryRun) {
          transport = new DryRunTransport();
        } else {
          if (mailbox.providerType === TRANSPORT_PROVIDERS.DRY_RUN) {
            return jsonContent(
              {
                ok: false,
                error: 'LIVE_TRANSPORT_NOT_CONFIGURED',
                message: `Mailbox ${mailbox.id} is configured for DRY_RUN only; cannot dispatch live send.`,
              },
              true,
            );
          }
          const resolved = resolveLiveTransport(mailbox.providerType, options);
          if (!resolved) {
            return jsonContent(
              {
                ok: false,
                error: 'LIVE_TRANSPORT_NOT_CONFIGURED',
                message: `Live transport ${mailbox.providerType} is not enabled or missing credentials.`,
              },
              true,
            );
          }
          transport = resolved;
        }

        const result = await reserveAndDispatch(db, {
          leadId: args.leadId,
          campaignId: args.campaignId,
          mailboxId: args.mailboxId,
          templateId: args.templateId,
          transport,
          now,
          customVars: args.customVars,
          allowPrimaryDomainOverride: args.allowPrimaryDomainOverride,
          actor: 'mcp-server',
        });

        return jsonContent(result, !result.ok);
      } catch (error) {
        return jsonContent(
          {
            ok: false,
            error: 'DISPATCH_TOUCH_ERROR',
            message: error instanceof Error ? error.message : String(error),
          },
          true,
        );
      }
    },
  );

  // 7. crm_record_inbound_reply
  server.registerTool(
    'crm_record_inbound_reply',
    {
      title: 'Record Inbound Reply',
      description:
        'Classify an ES/EN inbound email reply or bounce and automatically suppress OPT_OUT / HARD_BOUNCE leads while cancelling pending touches.',
      inputSchema: {
        fromEmail: z.string().min(1),
        bodyText: z.string(),
        subject: z.string().optional(),
        leadId: z.string().min(1).optional(),
        touchId: z.string().min(1).optional(),
        campaignId: z.string().min(1).optional(),
        receivedAt: z.string().optional(),
      },
    },
    async (args) => {
      try {
        const result = processInboundEvent(db, {
          fromEmail: args.fromEmail,
          bodyText: args.bodyText,
          subject: args.subject,
          leadId: args.leadId,
          touchId: args.touchId,
          campaignId: args.campaignId,
          receivedAt: args.receivedAt,
          actor: 'mcp-server',
        });
        return jsonContent(result);
      } catch (error) {
        return jsonContent(
          {
            error: 'INBOUND_PROCESSING_ERROR',
            message: error instanceof Error ? error.message : String(error),
          },
          true,
        );
      }
    },
  );

  // 8. crm_log_interview
  server.registerTool(
    'crm_log_interview',
    {
      title: 'Log Discovery Interview',
      description:
        'Record a customer discovery interview with painScore (0..5), commitmentLevel (0..5), signalVerdict, status quo annual cost, and verbatim quotes.',
      inputSchema: {
        campaignId: z.string().min(1),
        oceanId: z.string().min(1).nullable().optional(),
        leadId: z.string().min(1).nullable().optional(),
        interviewDate: z.string().optional(),
        language: z.enum(['ES', 'EN']),
        region: z.string().min(1),
        channel: z.enum(['COLD_EMAIL', 'LINKEDIN', 'SALES_SAFARI_DM', 'REFERRAL']),
        buyerRole: z.enum(['END_USER', 'CHAMPION', 'ECONOMIC_BUYER', 'CHANNEL_PARTNER']),
        signalVerdict: z.enum(['VALID_SIGNAL', 'CONTAMINATED', 'WARM_FAVOR', 'OUT_OF_ICP']),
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
      },
    },
    async (args) => {
      try {
        const campaign = getCampaignById(db, args.campaignId);
        if (!campaign) {
          return jsonContent(
            { error: 'CAMPAIGN_NOT_FOUND', message: `Campaign not found: ${args.campaignId}` },
            true,
          );
        }

        const interview = createInterview(db, args);

        let updatedLead = null;
        if (args.leadId) {
          const lead = getLeadById(db, args.leadId);
          if (
            lead &&
            args.signalVerdict === SIGNAL_VERDICTS.VALID_SIGNAL &&
            PRE_INTERVIEW_STAGES.has(lead.stage)
          ) {
            const nextStage =
              args.commitmentLevel >= 4
                ? LEAD_STAGES.LEVEL_4_5_COMMITTED
                : args.commitmentLevel === 3
                  ? LEAD_STAGES.LEVEL_3_SAMPLE
                  : LEAD_STAGES.INTERVIEWED;
            updatedLead = updateLeadStage(db, lead.id, nextStage);
          }
        }

        appendAuditLog(db, {
          eventType: 'INTERVIEW_LOGGED',
          actor: 'mcp-server',
          entityType: 'interview',
          entityId: interview.id,
          payload: {
            campaignId: interview.campaignId,
            leadId: interview.leadId,
            buyerRole: interview.buyerRole,
            signalVerdict: interview.signalVerdict,
            painScore: interview.painScore,
            commitmentLevel: interview.commitmentLevel,
          },
        });

        return jsonContent({
          interview,
          updatedLead,
        });
      } catch (error) {
        return jsonContent(
          {
            error: 'LOG_INTERVIEW_ERROR',
            message: error instanceof Error ? error.message : String(error),
          },
          true,
        );
      }
    },
  );

  // 9. crm_evaluate_checkpoint
  server.registerTool(
    'crm_evaluate_checkpoint',
    {
      title: 'Evaluate Campaign Scorecard Checkpoint',
      description:
        'Evaluate Mode A or Mode B Checkpoints 1-3 with strict Primary ICP vs CHANNEL_PARTNER isolation, End-User-Only hold, and IDEA-XXX §9 override rules.',
      inputSchema: {
        campaignId: z.string().min(1),
        asOfIso: z.string().optional(),
        includePartnerDetails: z.boolean().optional(),
      },
    },
    async ({ campaignId, asOfIso, includePartnerDetails }) => {
      try {
        const asOfDate = asOfIso ? parseOptionalDate(asOfIso) : getNow();
        const evaluation = evaluateCampaignScorecard(db, campaignId, {
          asOfDate,
          includePartnerDetails,
        });
        return jsonContent(evaluation);
      } catch (error) {
        return jsonContent(
          {
            error: 'EVALUATE_CHECKPOINT_ERROR',
            message: error instanceof Error ? error.message : String(error),
          },
          true,
        );
      }
    },
  );

  // Resource 1: crm://campaigns
  server.registerResource(
    'campaigns',
    'crm://campaigns',
    {
      title: 'Discovery Campaigns',
      description: 'JSON snapshot of all discovery campaigns and their §9 scorecard overrides.',
      mimeType: 'application/json',
    },
    async (uri) => {
      const campaigns = listCampaigns(db);
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify({ count: campaigns.length, campaigns }, null, 2),
          },
        ],
      };
    },
  );

  // Resource 2: crm://suppression-list
  server.registerResource(
    'suppression-list',
    'crm://suppression-list',
    {
      title: 'Global Suppression List',
      description: 'Normalized opt-out and hard-bounce email/domain suppression list.',
      mimeType: 'application/json',
    },
    async (uri) => {
      const suppressions = listSuppressions(db);
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify({ count: suppressions.length, suppressions }, null, 2),
          },
        ],
      };
    },
  );

  // Resource 3: crm://compliance/tos-policy
  server.registerResource(
    'tos-policy',
    'crm://compliance/tos-policy',
    {
      title: 'ToS & Compliance Policy Summary',
      description:
        'Active Terms of Service, domain isolation, DNS, warm-up ramp, Touch-1 hygiene, and AI ZDR/ITAR/PHI guardrails.',
      mimeType: 'application/json',
    },
    async (uri) => {
      const policy = {
        defaultTransport: TRANSPORT_PROVIDERS.DRY_RUN,
        dryRunQuotaIsolation: true,
        freeWebmailDomainsBlocked: Array.from(FREE_WEBMAIL_DOMAINS).sort(),
        primaryDomainIsolationDefault: true,
        requiredDnsRecords: ['SPF', 'DKIM', 'DMARC'],
        warmupDailyCaps: {
          days1To7: 5,
          days8To14: 10,
          days15To21: 20,
          day22Plus: 'min(mailbox.dailyLimit, domain.dailyDomainLimit)',
        },
        touch1Rules: {
          requiresPublicTrigger: true,
          externalLinksForbidden: true,
          calendarLinksForbidden: true,
          physicalAddressRequired: true,
          bilingualOptOutFooterRequired: true,
        },
        autoStopOnEngagedStages: [
          LEAD_STAGES.REPLIED,
          LEAD_STAGES.INTERVIEW_SCHEDULED,
          LEAD_STAGES.INTERVIEWED,
          LEAD_STAGES.LEVEL_3_SAMPLE,
          LEAD_STAGES.LEVEL_4_5_COMMITTED,
        ],
        aiGuardrails: {
          allowAiDraftingDefault: false,
          itarEarAbsoluteBlock: true,
          phiRequiresBaaAndOptIn: true,
          confidentialRequiresPaidTierZdrDpa: true,
          piiScrubbingBeforeApiCall: true,
          postGenerationPolicyGate: true,
        },
        level3ExperimentRetentionDays: 30,
      };
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(policy, null, 2),
          },
        ],
      };
    },
  );

  return server;
}

export async function startStdioMcpServer(
  db: DatabaseSync,
  options?: CrmMcpServerOptions,
): Promise<{ server: McpServer; transport: StdioServerTransport }> {
  const server = createCrmMcpServer(db, options);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  return { server, transport };
}
