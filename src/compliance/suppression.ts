import type { DatabaseSync } from 'node:sqlite';
import { withImmediateTransaction } from '../db/client.ts';
import {
  appendAuditLog,
  addSuppression,
  cancelPendingTouchesForLead,
  createInboundEvent,
  findLeadByEmail,
  getLeadById,
  getOutboundTouchById,
  updateLeadStage,
  updateOutboundTouch,
} from '../db/repositories.ts';
import {
  INBOUND_CLASSIFICATIONS,
  LEAD_STAGES,
  SUPPRESSION_REASONS,
  TOUCH_STATUSES,
} from '../types/domain.ts';
import type {
  InboundClassification,
  InboundEvent,
  Lead,
  LeadStage,
  SuppressionEntry,
} from '../types/domain.ts';

const HARD_BOUNCE_REGEX =
  /(?:550\s*5\.1\.\d|5\.1\.1\b|user unknown|recipient address rejected|mailbox unavailable|does not exist|delivery status notification|undeliverable|address not found|no such user|invalid recipient)/i;

const OPT_OUT_REGEX =
  /\b(opt[- ]?out|unsubscribe|stop contacting|stop emailing|remove me|do not contact|no[,\s]+(?:thanks|thank you|gracias)|(?:dar(?:me|se|te)?|solicitar)\s+de\s+baja|de\s+baja|baja\s+inmediata|ret[ií]rame|no me escribas|no me vuelvas a escribir|no volver a escribir|deja de escribir|qu[ií]tame|no m[aá]s correos)\b/i;

const OUT_OF_OFFICE_REGEX =
  /\b(out of office|auto[- ]?reply|automatic reply|fuera de la oficina|en vacaciones|on vacation|away from my desk|ausente hasta)\b/i;

const REFERRAL_POINTER_REGEX =
  /\b(cc['’]?ing|looping in|talk to|reach out to|speak with|escr[ií]bele a|habla con|lleva ese tema|se encarga de|right person is|person who handles)\b/i;

const POSITIVE_BOOKING_REGEX =
  /\b(calendar|calendly|monday|tuesday|wednesday|thursday|friday|lunes|martes|mi[eé]rcoles|jueves|viernes|15\s*min|20\s*min|30\s*min|zoom|google meet|teams|works for me|me funciona|agendemos|hablemos|let['’]?s chat|happy to chat|sure,?\s*let['’]?s)\b/i;

const OBJECTION_REGEX =
  /\b(not a priority|no budget|we already use|already have a solution|happy with our current|no es prioridad|ya tenemos|no tenemos presupuesto|maybe next quarter|pr[oó]ximo trimestre)\b/i;

const PRE_REPLY_STAGES: ReadonlySet<LeadStage> = new Set([
  LEAD_STAGES.SOURCED,
  LEAD_STAGES.QUEUED,
  LEAD_STAGES.TOUCH_1_SENT,
  LEAD_STAGES.TOUCH_2_SENT,
  LEAD_STAGES.TOUCH_3_SENT,
  LEAD_STAGES.TOUCH_4_SENT,
]);

export function classifyInboundReply(text: string, subject = ''): InboundClassification {
  const combined = `${subject}\n${text}`.trim();
  const normalizedBody = text.trim().toLowerCase().replace(/^[`"'\s]+|[`"'.!\s]+$/g, '');

  if (HARD_BOUNCE_REGEX.test(combined)) {
    return INBOUND_CLASSIFICATIONS.HARD_BOUNCE;
  }

  if (
    normalizedBody === 'no' ||
    normalizedBody === 'nope' ||
    normalizedBody === 'stop' ||
    OPT_OUT_REGEX.test(combined)
  ) {
    return INBOUND_CLASSIFICATIONS.OPT_OUT;
  }

  if (OUT_OF_OFFICE_REGEX.test(combined)) {
    return INBOUND_CLASSIFICATIONS.OUT_OF_OFFICE;
  }

  if (REFERRAL_POINTER_REGEX.test(combined)) {
    return INBOUND_CLASSIFICATIONS.REFERRAL_POINTER;
  }

  if (POSITIVE_BOOKING_REGEX.test(combined)) {
    return INBOUND_CLASSIFICATIONS.POSITIVE_BOOKING;
  }

  if (OBJECTION_REGEX.test(combined)) {
    return INBOUND_CLASSIFICATIONS.OBJECTION;
  }

  return INBOUND_CLASSIFICATIONS.OTHER;
}

export interface ProcessInboundEventParams {
  fromEmail: string;
  subject?: string;
  bodyText: string;
  leadId?: string | null;
  touchId?: string | null;
  campaignId?: string;
  receivedAt?: string;
  actor?: string;
}

export interface ProcessInboundEventResult {
  event: InboundEvent;
  classification: InboundClassification;
  autoSuppressed: boolean;
  suppressedEntry: SuppressionEntry | null;
  cancelledTouchesCount: number;
  updatedLead: Lead | null;
}

export function processInboundEvent(
  db: DatabaseSync,
  params: ProcessInboundEventParams,
): ProcessInboundEventResult {
  const actor = params.actor ?? 'inbound-processor';
  const subject = params.subject ?? '';
  const receivedAt = params.receivedAt ?? new Date().toISOString();

  return withImmediateTransaction(db, () => {
    const classification = classifyInboundReply(params.bodyText, subject);
    const autoSuppressed =
      classification === INBOUND_CLASSIFICATIONS.OPT_OUT ||
      classification === INBOUND_CLASSIFICATIONS.HARD_BOUNCE;

    let lead: Lead | null = null;
    if (params.leadId) {
      lead = getLeadById(db, params.leadId);
    }
    if (!lead && params.fromEmail.trim().length > 0) {
      lead = findLeadByEmail(db, params.fromEmail, params.campaignId);
    }

    const event = createInboundEvent(db, {
      leadId: lead?.id ?? null,
      touchId: params.touchId ?? null,
      fromEmail: params.fromEmail,
      subject,
      bodySnippet: params.bodyText.slice(0, 500),
      classification,
      autoSuppressed,
      receivedAt,
    });

    let suppressedEntry: SuppressionEntry | null = null;
    let cancelledTouchesCount = 0;
    let updatedLead: Lead | null = lead;

    if (autoSuppressed) {
      const reason =
        classification === INBOUND_CLASSIFICATIONS.HARD_BOUNCE
          ? SUPPRESSION_REASONS.HARD_BOUNCE
          : SUPPRESSION_REASONS.OPT_OUT_REPLY;

      suppressedEntry = addSuppression(db, {
        email: params.fromEmail,
        reason,
        sourceText: params.bodyText.slice(0, 500),
        leadId: lead?.id ?? null,
        createdAt: receivedAt,
      });

      if (lead) {
        const nextStage =
          classification === INBOUND_CLASSIFICATIONS.HARD_BOUNCE
            ? LEAD_STAGES.BOUNCED
            : LEAD_STAGES.OPTED_OUT;
        updatedLead = updateLeadStage(db, lead.id, nextStage);
        cancelledTouchesCount = cancelPendingTouchesForLead(db, lead.id);
      }

      if (params.touchId) {
        const existingTouch = getOutboundTouchById(db, params.touchId);
        if (existingTouch) {
          updateOutboundTouch(db, existingTouch.id, {
            status:
              classification === INBOUND_CLASSIFICATIONS.HARD_BOUNCE
                ? TOUCH_STATUSES.BOUNCED
                : TOUCH_STATUSES.REPLIED,
          });
        }
      }

      appendAuditLog(db, {
        eventType:
          classification === INBOUND_CLASSIFICATIONS.HARD_BOUNCE
            ? 'INBOUND_HARD_BOUNCE_SUPPRESSED'
            : 'INBOUND_OPT_OUT_SUPPRESSED',
        actor,
        entityType: lead ? 'lead' : 'suppression',
        entityId: lead?.id ?? suppressedEntry.id,
        payload: {
          inboundEventId: event.id,
          classification,
          suppressionId: suppressedEntry.id,
          cancelledTouchesCount,
        },
        createdAt: receivedAt,
      });
    } else {
      if (params.touchId && classification !== INBOUND_CLASSIFICATIONS.OUT_OF_OFFICE) {
        const existingTouch = getOutboundTouchById(db, params.touchId);
        if (
          existingTouch &&
          (existingTouch.status === TOUCH_STATUSES.SENT ||
            existingTouch.status === TOUCH_STATUSES.DRY_RUN_SENT)
        ) {
          updateOutboundTouch(db, existingTouch.id, {
            status: TOUCH_STATUSES.REPLIED,
          });
        }
      }

      if (
        lead &&
        classification !== INBOUND_CLASSIFICATIONS.OUT_OF_OFFICE &&
        PRE_REPLY_STAGES.has(lead.stage)
      ) {
        updatedLead = updateLeadStage(db, lead.id, LEAD_STAGES.REPLIED);
      }

      appendAuditLog(db, {
        eventType: 'INBOUND_REPLY_PROCESSED',
        actor,
        entityType: lead ? 'lead' : 'inbound_event',
        entityId: lead?.id ?? event.id,
        payload: {
          inboundEventId: event.id,
          classification,
          leadStageAfter: updatedLead?.stage ?? null,
        },
        createdAt: receivedAt,
      });
    }

    return {
      event,
      classification,
      autoSuppressed,
      suppressedEntry,
      cancelledTouchesCount,
      updatedLead,
    };
  });
}
