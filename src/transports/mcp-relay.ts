import { hasHeaderInjection, validateEmailAddress } from '../compliance/policy-engine.ts';
import { TOUCH_STATUSES, TRANSPORT_PROVIDERS } from '../types/domain.ts';
import type { TransportDispatchRequest, TransportDispatchResult } from '../types/domain.ts';
import type { OutboundTransport } from './transport.ts';

export interface McpRelayPayload {
  touchId: string;
  campaignId: string;
  leadId: string;
  fromEmail: string;
  fromName: string;
  toEmail: string;
  toName: string | null;
  subject: string;
  body: string;
  inReplyTo: string | null;
  threadId: string | null;
  references: string | null;
  listUnsubscribeEmail: string;
  sentAtIso: string;
}

export interface McpRelayResponse {
  ok: boolean;
  providerMessageId?: string | null;
  threadId?: string | null;
  errorCode?: string;
  errorMessage?: string;
  rateLimited?: boolean;
  hardBounce?: boolean;
  metadata?: Record<string, unknown>;
}

export type McpRelayClient = (payload: McpRelayPayload) => Promise<McpRelayResponse>;

export interface McpRelayTransportOptions {
  relayClient?: McpRelayClient;
}

export class McpRelayTransport implements OutboundTransport {
  public readonly provider = TRANSPORT_PROVIDERS.MCP_EXTERNAL;
  private readonly relayClient?: McpRelayClient;

  constructor(options: McpRelayTransportOptions = {}) {
    this.relayClient = options.relayClient;
  }

  async send(request: TransportDispatchRequest): Promise<TransportDispatchResult> {
    if (!this.relayClient) {
      return {
        ok: false,
        provider: this.provider,
        providerMessageId: null,
        threadId: request.threadId,
        status: TOUCH_STATUSES.FAILED,
        errorCode: 'MCP_RELAY_NOT_CONFIGURED',
        errorMessage: 'External MCP relay client callback is not configured.',
      };
    }

    if (
      hasHeaderInjection(request.toEmail) ||
      hasHeaderInjection(request.toName) ||
      hasHeaderInjection(request.mailbox.emailAddress) ||
      hasHeaderInjection(request.subject) ||
      request.body.includes('\0')
    ) {
      return {
        ok: false,
        provider: this.provider,
        providerMessageId: null,
        threadId: request.threadId,
        status: TOUCH_STATUSES.FAILED,
        errorCode: 'CRLF_INJECTION_BLOCKED',
        errorMessage: 'CR/LF/NUL injection blocked before invoking external MCP relay.',
      };
    }

    if (!validateEmailAddress(request.toEmail) || !validateEmailAddress(request.mailbox.emailAddress)) {
      return {
        ok: false,
        provider: this.provider,
        providerMessageId: null,
        threadId: request.threadId,
        status: TOUCH_STATUSES.FAILED,
        errorCode: 'INVALID_EMAIL_ADDRESS',
        errorMessage: 'Invalid sender or recipient address for MCP relay.',
      };
    }

    const payload: McpRelayPayload = {
      touchId: request.touchId,
      campaignId: request.campaignId,
      leadId: request.leadId,
      fromEmail: request.mailbox.emailAddress,
      fromName: request.mailbox.displayName,
      toEmail: request.toEmail,
      toName: request.toName,
      subject: request.subject,
      body: request.body,
      inReplyTo: request.inReplyTo,
      threadId: request.threadId,
      references: request.references,
      listUnsubscribeEmail: request.listUnsubscribeEmail,
      sentAtIso: request.now.toISOString(),
    };

    const res = await this.relayClient(payload);
    if (!res.ok) {
      return {
        ok: false,
        provider: this.provider,
        providerMessageId: res.providerMessageId ?? null,
        threadId: res.threadId ?? request.threadId,
        status: res.hardBounce ? TOUCH_STATUSES.BOUNCED : TOUCH_STATUSES.FAILED,
        hardBounce: res.hardBounce,
        rateLimited: res.rateLimited,
        errorCode: res.errorCode ?? 'MCP_RELAY_ERROR',
        errorMessage: res.errorMessage ?? 'External MCP relay failed.',
        rawMetadata: res.metadata,
      };
    }

    return {
      ok: true,
      provider: this.provider,
      providerMessageId: res.providerMessageId ?? null,
      threadId: res.threadId ?? request.threadId,
      status: TOUCH_STATUSES.SENT,
      rawMetadata: res.metadata,
    };
  }
}
