import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { evaluateOutboundPolicy } from '../compliance/policy-engine.ts';
import { withImmediateTransaction } from '../db/client.ts';
import {
  addSuppression,
  appendAuditLog,
  cancelPendingTouchesForLead,
  countSentTouchesSince,
  createOutboundTouch,
  findActiveTouch,
  findPriorSentTouch,
  getCampaignById,
  getLeadById,
  getSenderDomainById,
  getSenderMailboxById,
  getSequenceTemplateById,
  isEmailOrDomainSuppressed,
  updateLeadStage,
  updateOutboundTouch,
  updateSenderMailboxStatus,
} from '../db/repositories.ts';
import { renderSniperTouch } from '../sequences/template-engine.ts';
import {
  LEAD_STAGES,
  MAILBOX_STATUSES,
  SUPPRESSION_REASONS,
  TOUCH_STATUSES,
  TRANSPORT_PROVIDERS,
} from '../types/domain.ts';
import type {
  LeadStage,
  OutboundTouch,
  PolicyEvaluationResult,
  RenderedTouchResult,
  TransportDispatchRequest,
  TransportDispatchResult,
  TransportProvider,
} from '../types/domain.ts';

export interface OutboundTransport {
  readonly provider: TransportProvider;
  send(request: TransportDispatchRequest): Promise<TransportDispatchResult>;
}

export class DryRunTransport implements OutboundTransport {
  public readonly provider = TRANSPORT_PROVIDERS.DRY_RUN;

  async send(request: TransportDispatchRequest): Promise<TransportDispatchResult> {
    const msgHash = createHash('sha256')
      .update(`${request.touchId}:${request.campaignId}:${request.leadId}:${request.toEmail}`)
      .digest('hex')
      .slice(0, 16);

    const threadHash = createHash('sha256')
      .update(`${request.campaignId}:${request.leadId}`)
      .digest('hex')
      .slice(0, 12);

    const providerMessageId = `<dryrun-${msgHash}@${request.domain.domain}>`;
    const threadId = request.threadId ?? `dryrun-thr-${threadHash}`;

    return {
      ok: true,
      provider: this.provider,
      providerMessageId,
      threadId,
      status: TOUCH_STATUSES.DRY_RUN_SENT,
      rawMetadata: { dryRun: true },
    };
  }
}

export interface ReserveAndDispatchParams {
  leadId: string;
  campaignId?: string;
  mailboxId: string;
  templateId: string;
  transport: OutboundTransport;
  now?: Date;
  customVars?: Record<string, string | undefined>;
  allowPrimaryDomainOverride?: boolean;
  actor?: string;
  bounceCircuitBreakerThreshold?: number;
  listUnsubscribeEmail?: string;
}

export interface ReserveAndDispatchResult {
  ok: boolean;
  blockedByPolicy: boolean;
  policyResult: PolicyEvaluationResult;
  touch: OutboundTouch;
  rendered: RenderedTouchResult;
  dispatchResult: TransportDispatchResult | null;
}

const TOUCH_STAGE_MAP: Record<number, LeadStage> = {
  1: LEAD_STAGES.TOUCH_1_SENT,
  2: LEAD_STAGES.TOUCH_2_SENT,
  3: LEAD_STAGES.TOUCH_3_SENT,
  4: LEAD_STAGES.TOUCH_4_SENT,
};

const STAGE_PROGRESS_ORDER: ReadonlyMap<LeadStage, number> = new Map([
  [LEAD_STAGES.SOURCED, 0],
  [LEAD_STAGES.QUEUED, 1],
  [LEAD_STAGES.TOUCH_1_SENT, 2],
  [LEAD_STAGES.TOUCH_2_SENT, 3],
  [LEAD_STAGES.TOUCH_3_SENT, 4],
  [LEAD_STAGES.TOUCH_4_SENT, 5],
]);

export async function reserveAndDispatch(
  db: DatabaseSync,
  params: ReserveAndDispatchParams,
): Promise<ReserveAndDispatchResult> {
  const now = params.now ?? new Date();
  const actor = params.actor ?? 'outbound-dispatcher';
  const bounceThreshold = params.bounceCircuitBreakerThreshold ?? 3;

  type ReservationAttempt =
    | {
        reserved: false;
        policyResult: PolicyEvaluationResult;
        touch: OutboundTouch;
        rendered: RenderedTouchResult;
      }
    | {
        reserved: true;
        policyResult: PolicyEvaluationResult;
        touch: OutboundTouch;
        rendered: RenderedTouchResult;
        dispatchRequest: TransportDispatchRequest;
        touchNumber: number;
      };

  const reservation: ReservationAttempt = withImmediateTransaction(db, () => {
    const lead = getLeadById(db, params.leadId);
    if (!lead) {
      throw new Error(`Lead not found: ${params.leadId}`);
    }

    const campaignId = params.campaignId ?? lead.campaignId;
    const campaign = getCampaignById(db, campaignId);
    const mailbox = getSenderMailboxById(db, params.mailboxId);
    if (!mailbox) {
      throw new Error(`SenderMailbox not found: ${params.mailboxId}`);
    }

    const domain = getSenderDomainById(db, mailbox.domainId);
    if (!domain) {
      throw new Error(`SenderDomain not found: ${mailbox.domainId}`);
    }

    const template = getSequenceTemplateById(db, params.templateId);
    if (!template) {
      throw new Error(`SequenceTemplate not found: ${params.templateId}`);
    }

    const priorTouch =
      template.touchNumber >= 2 && template.touchNumber <= 4
        ? findPriorSentTouch(
            db,
            lead.id,
            campaignId,
            template.touchNumber - 1,
            params.transport.provider,
          )
        : null;

    const firstTouch =
      template.touchNumber === 2
        ? priorTouch
        : template.touchNumber >= 3 && template.touchNumber <= 4
          ? findPriorSentTouch(db, lead.id, campaignId, 1, params.transport.provider)
          : null;

    const rootTouch = priorTouch?.threadId ? priorTouch : (firstTouch ?? priorTouch);

    const rendered = renderSniperTouch({
      template,
      lead,
      mailbox,
      domain,
      parentTouch: rootTouch ?? priorTouch,
      now,
      customVars: params.customVars,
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
      transportMode: params.transport.provider,
      sinceIso: hourAgoIso,
    });
    const dailyMailboxSentCount = countSentTouchesSince(db, {
      mailboxId: mailbox.id,
      transportMode: params.transport.provider,
      sinceIso: dayStartIso,
    });
    const dailyDomainSentCount = countSentTouchesSince(db, {
      domainId: domain.id,
      transportMode: params.transport.provider,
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
      transportMode: params.transport.provider,
      isSuppressed,
      hourlySentCount,
      dailyMailboxSentCount,
      dailyDomainSentCount,
      priorTouch,
      firstTouch,
      hasActiveTouchForNumber,
      allowPrimaryDomainOverride: params.allowPrimaryDomainOverride,
      now,
    });

    if (!policyResult.allowed) {
      const blockedTouch = createOutboundTouch(db, {
        leadId: lead.id,
        campaignId,
        mailboxId: mailbox.id,
        templateId: template.id,
        touchNumber: template.touchNumber,
        channel: template.channel,
        language: template.language,
        renderedSubject: rendered.subject,
        renderedBody: rendered.body,
        threadId: rendered.threadId,
        inReplyTo: rendered.inReplyTo,
        transportMode: params.transport.provider,
        status: TOUCH_STATUSES.BLOCKED_BY_POLICY,
        policyCheck: policyResult,
        scheduledFor: rendered.scheduledFor,
        createdAt: now.toISOString(),
      });

      appendAuditLog(db, {
        eventType: 'OUTBOUND_BLOCKED_BY_POLICY',
        actor,
        entityType: 'outbound_touch',
        entityId: blockedTouch.id,
        payload: {
          leadId: lead.id,
          campaignId,
          mailboxId: mailbox.id,
          touchNumber: template.touchNumber,
          transportMode: params.transport.provider,
          violations: policyResult.violations,
        },
        createdAt: now.toISOString(),
      });

      return {
        reserved: false,
        policyResult,
        touch: blockedTouch,
        rendered,
      };
    }

    const scheduledTouch = createOutboundTouch(db, {
      leadId: lead.id,
      campaignId,
      mailboxId: mailbox.id,
      templateId: template.id,
      touchNumber: template.touchNumber,
      channel: template.channel,
      language: template.language,
      renderedSubject: rendered.subject,
      renderedBody: rendered.body,
      threadId: rendered.threadId,
      inReplyTo: rendered.inReplyTo,
      transportMode: params.transport.provider,
      status: TOUCH_STATUSES.SCHEDULED,
      policyCheck: policyResult,
      scheduledFor: rendered.scheduledFor,
      createdAt: now.toISOString(),
    });

    const dispatchRequest: TransportDispatchRequest = {
      touchId: scheduledTouch.id,
      campaignId,
      leadId: lead.id,
      mailbox,
      domain,
      toEmail: lead.contactEmail ?? '',
      toName: lead.contactName ?? lead.contactFirstName,
      subject: rendered.subject,
      body: rendered.body,
      inReplyTo: rendered.inReplyTo,
      threadId: rendered.threadId,
      references: rendered.inReplyTo,
      listUnsubscribeEmail: params.listUnsubscribeEmail ?? mailbox.emailAddress,
      now,
    };

    return {
      reserved: true,
      policyResult,
      touch: scheduledTouch,
      rendered,
      dispatchRequest,
      touchNumber: template.touchNumber,
    };
  });

  if (!reservation.reserved) {
    return {
      ok: false,
      blockedByPolicy: true,
      policyResult: reservation.policyResult,
      touch: reservation.touch,
      rendered: reservation.rendered,
      dispatchResult: null,
    };
  }

  let dispatchResult: TransportDispatchResult;
  try {
    dispatchResult = await params.transport.send(reservation.dispatchRequest);
  } catch (error) {
    dispatchResult = {
      ok: false,
      provider: params.transport.provider,
      providerMessageId: null,
      threadId: reservation.dispatchRequest.threadId,
      status: TOUCH_STATUSES.FAILED,
      errorCode: 'TRANSPORT_EXCEPTION',
      errorMessage: error instanceof Error ? error.message : String(error),
    };
  }

  const finalTouch = withImmediateTransaction(db, () => {
    const req = reservation.dispatchRequest;

    if (dispatchResult.ok) {
      const sentStatus =
        dispatchResult.status === TOUCH_STATUSES.DRY_RUN_SENT
          ? TOUCH_STATUSES.DRY_RUN_SENT
          : TOUCH_STATUSES.SENT;

      const updated = updateOutboundTouch(db, req.touchId, {
        status: sentStatus,
        providerMessageId: dispatchResult.providerMessageId,
        threadId: dispatchResult.threadId,
        sentAt: now.toISOString(),
      });

      const currentLead = getLeadById(db, req.leadId);
      const targetStage = TOUCH_STAGE_MAP[reservation.touchNumber];
      if (currentLead && targetStage) {
        const currentOrder = STAGE_PROGRESS_ORDER.get(currentLead.stage);
        const targetOrder = STAGE_PROGRESS_ORDER.get(targetStage);
        if (currentOrder !== undefined && targetOrder !== undefined && targetOrder > currentOrder) {
          updateLeadStage(db, currentLead.id, targetStage);
        }
      }

      appendAuditLog(db, {
        eventType:
          sentStatus === TOUCH_STATUSES.DRY_RUN_SENT ? 'OUTBOUND_DRY_RUN_SENT' : 'OUTBOUND_SENT',
        actor,
        entityType: 'outbound_touch',
        entityId: req.touchId,
        payload: {
          leadId: req.leadId,
          campaignId: req.campaignId,
          mailboxId: req.mailbox.id,
          touchNumber: reservation.touchNumber,
          provider: params.transport.provider,
          providerMessageId: dispatchResult.providerMessageId,
          threadId: dispatchResult.threadId,
        },
        createdAt: now.toISOString(),
      });

      return updated ?? reservation.touch;
    }

    if (dispatchResult.hardBounce) {
      const updated = updateOutboundTouch(db, req.touchId, {
        status: TOUCH_STATUSES.BOUNCED,
      });

      if (req.toEmail) {
        addSuppression(db, {
          email: req.toEmail,
          reason: SUPPRESSION_REASONS.HARD_BOUNCE,
          sourceText: dispatchResult.errorMessage ?? 'Hard bounce detected on dispatch',
          leadId: req.leadId,
          createdAt: now.toISOString(),
        });
      }

      updateLeadStage(db, req.leadId, LEAD_STAGES.BOUNCED);
      cancelPendingTouchesForLead(db, req.leadId);

      const since24h = new Date(now.getTime() - 86_400_000).toISOString();
      const bounceRow = db
        .prepare(
          `SELECT COUNT(*) AS cnt FROM outbound_touches
           WHERE mailbox_id = ? AND status = 'BOUNCED' AND created_at >= ?`,
        )
        .get(req.mailbox.id, since24h) as { cnt?: number } | undefined;

      const recentBounces = Number(bounceRow?.cnt ?? 0);
      if (recentBounces >= bounceThreshold) {
        updateSenderMailboxStatus(db, req.mailbox.id, MAILBOX_STATUSES.PAUSED);
        appendAuditLog(db, {
          eventType: 'MAILBOX_CIRCUIT_BREAKER_PAUSED',
          actor,
          entityType: 'sender_mailbox',
          entityId: req.mailbox.id,
          payload: {
            reason: 'HARD_BOUNCE_SPIKE',
            recentBounces,
            threshold: bounceThreshold,
          },
          createdAt: now.toISOString(),
        });
      }

      appendAuditLog(db, {
        eventType: 'OUTBOUND_HARD_BOUNCE',
        actor,
        entityType: 'outbound_touch',
        entityId: req.touchId,
        payload: {
          leadId: req.leadId,
          mailboxId: req.mailbox.id,
          errorCode: dispatchResult.errorCode ?? 'HARD_BOUNCE',
        },
        createdAt: now.toISOString(),
      });

      return updated ?? reservation.touch;
    }

    const updated = updateOutboundTouch(db, req.touchId, {
      status: TOUCH_STATUSES.FAILED,
    });

    if (dispatchResult.rateLimited) {
      updateSenderMailboxStatus(db, req.mailbox.id, MAILBOX_STATUSES.RATE_LIMITED);
      appendAuditLog(db, {
        eventType: 'MAILBOX_RATE_LIMITED',
        actor,
        entityType: 'sender_mailbox',
        entityId: req.mailbox.id,
        payload: {
          provider: params.transport.provider,
          errorCode: dispatchResult.errorCode ?? 'RATE_LIMITED',
        },
        createdAt: now.toISOString(),
      });
    }

    appendAuditLog(db, {
      eventType: 'OUTBOUND_DISPATCH_FAILED',
      actor,
      entityType: 'outbound_touch',
      entityId: req.touchId,
      payload: {
        leadId: req.leadId,
        mailboxId: req.mailbox.id,
        errorCode: dispatchResult.errorCode ?? 'DISPATCH_FAILED',
        rateLimited: Boolean(dispatchResult.rateLimited),
      },
      createdAt: now.toISOString(),
    });

    return updated ?? reservation.touch;
  });

  return {
    ok: dispatchResult.ok,
    blockedByPolicy: false,
    policyResult: reservation.policyResult,
    touch: finalTouch,
    rendered: reservation.rendered,
    dispatchResult,
  };
}
