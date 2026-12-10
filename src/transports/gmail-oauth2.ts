import { hasHeaderInjection, validateEmailAddress } from '../compliance/policy-engine.ts';
import { TOUCH_STATUSES, TRANSPORT_PROVIDERS } from '../types/domain.ts';
import type { TransportDispatchRequest, TransportDispatchResult } from '../types/domain.ts';
import type { OutboundTransport } from './transport.ts';

function encodeMimeHeaderValue(value: string): string {
  if (/^[\x20-\x7E]*$/.test(value)) {
    return value;
  }
  return `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
}

function formatAddressHeader(email: string, name?: string | null): string {
  const cleanEmail = email.trim();
  const cleanName = name?.trim() ?? '';
  if (!cleanName) {
    return cleanEmail;
  }
  if (/[<>@\r\n\0]/.test(cleanName)) {
    throw new Error('Header injection or forbidden address delimiter detected in display name.');
  }
  if (/^[\x20-\x7E]*$/.test(cleanName)) {
    if (/[,;:"\\()\[\]]/.test(cleanName)) {
      const escaped = cleanName.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
      return `"${escaped}" <${cleanEmail}>`;
    }
    return `${cleanName} <${cleanEmail}>`;
  }
  return `${encodeMimeHeaderValue(cleanName)} <${cleanEmail}>`;
}

export function buildRfc2822Message(request: TransportDispatchRequest): string {
  const fieldsToValidate = [
    request.toEmail,
    request.toName,
    request.mailbox.emailAddress,
    request.mailbox.displayName,
    request.subject,
    request.inReplyTo,
    request.references,
    request.threadId,
    request.listUnsubscribeEmail,
  ];

  for (const field of fieldsToValidate) {
    if (hasHeaderInjection(field)) {
      throw new Error('Header injection (CR/LF/NUL) detected in RFC 2822 message fields.');
    }
  }

  if (!validateEmailAddress(request.toEmail)) {
    throw new Error(`Invalid recipient email address: ${request.toEmail}`);
  }
  if (!validateEmailAddress(request.mailbox.emailAddress)) {
    throw new Error(`Invalid sender mailbox address: ${request.mailbox.emailAddress}`);
  }
  if (request.body.includes('\0')) {
    throw new Error('Null byte detected in email body.');
  }

  const domainPart = request.domain.domain.trim() || 'outreach.local';
  const messageId = `<${request.touchId}.${request.now.getTime()}@${domainPart}>`;

  const headers: string[] = [
    `From: ${formatAddressHeader(request.mailbox.emailAddress, request.mailbox.displayName)}`,
    `To: ${formatAddressHeader(request.toEmail, request.toName)}`,
    `Subject: ${encodeMimeHeaderValue(request.subject)}`,
    `Date: ${request.now.toUTCString()}`,
    `Message-ID: ${messageId}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
  ];

  if (request.inReplyTo) {
    headers.push(`In-Reply-To: ${request.inReplyTo.trim()}`);
  }
  if (request.references) {
    headers.push(`References: ${request.references.trim()}`);
  } else if (request.inReplyTo) {
    headers.push(`References: ${request.inReplyTo.trim()}`);
  }

  if (request.listUnsubscribeEmail && validateEmailAddress(request.listUnsubscribeEmail)) {
    headers.push(
      `List-Unsubscribe: <mailto:${request.listUnsubscribeEmail.trim()}?subject=unsubscribe>`,
    );
    headers.push('List-Unsubscribe-Post: List-Unsubscribe=One-Click');
  }

  const normalizedBody = request.body.replace(/\r?\n/g, '\r\n');
  return `${headers.join('\r\n')}\r\n\r\n${normalizedBody}`;
}

export interface GmailOAuth2TransportOptions {
  accessToken?: string;
  fetchFn?: typeof fetch;
  apiBaseUrl?: string;
}

export class GmailOAuth2Transport implements OutboundTransport {
  public readonly provider = TRANSPORT_PROVIDERS.GMAIL_OAUTH2_API;
  private readonly accessToken: string;
  private readonly fetchFn: typeof fetch;
  private readonly apiBaseUrl: string;

  constructor(options: GmailOAuth2TransportOptions = {}) {
    this.accessToken = options.accessToken ?? process.env.GMAIL_OAUTH_ACCESS_TOKEN ?? '';
    this.fetchFn = options.fetchFn ?? globalThis.fetch;
    this.apiBaseUrl = (options.apiBaseUrl ?? 'https://gmail.googleapis.com').replace(/\/+$/, '');
  }

  async send(request: TransportDispatchRequest): Promise<TransportDispatchResult> {
    if (!this.accessToken.trim()) {
      return {
        ok: false,
        provider: this.provider,
        providerMessageId: null,
        threadId: request.threadId,
        status: TOUCH_STATUSES.FAILED,
        errorCode: 'MISSING_OAUTH_TOKEN',
        errorMessage: 'Gmail OAuth2 access token is not configured.',
      };
    }

    let rawMime: string;
    try {
      rawMime = buildRfc2822Message(request);
    } catch (error) {
      return {
        ok: false,
        provider: this.provider,
        providerMessageId: null,
        threadId: request.threadId,
        status: TOUCH_STATUSES.FAILED,
        errorCode: 'INVALID_RFC2822_PAYLOAD',
        errorMessage: error instanceof Error ? error.message : String(error),
      };
    }

    const rawBase64Url = Buffer.from(rawMime, 'utf8').toString('base64url');
    const payload: Record<string, string> = { raw: rawBase64Url };
    if (request.threadId) {
      payload.threadId = request.threadId;
    }

    const endpoint = `${this.apiBaseUrl}/gmail/v1/users/me/messages/send`;
    const response = await this.fetchFn(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const bodyText = await response.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = bodyText ? (JSON.parse(bodyText) as Record<string, unknown>) : {};
    } catch {
      parsed = {};
    }

    if (
      response.status === 429 ||
      (response.status === 403 && /rateLimitExceeded|userRateLimitExceeded|quota/i.test(bodyText))
    ) {
      return {
        ok: false,
        provider: this.provider,
        providerMessageId: null,
        threadId: request.threadId,
        status: TOUCH_STATUSES.FAILED,
        rateLimited: true,
        errorCode: `HTTP_${response.status}_RATE_LIMITED`,
        errorMessage: `Gmail API rate limit hit (${response.status}).`,
        rawMetadata: { status: response.status },
      };
    }

    if (!response.ok) {
      return {
        ok: false,
        provider: this.provider,
        providerMessageId: null,
        threadId: request.threadId,
        status: TOUCH_STATUSES.FAILED,
        errorCode: `HTTP_${response.status}`,
        errorMessage: `Gmail API send failed with HTTP ${response.status}.`,
        rawMetadata: { status: response.status },
      };
    }

    const providerMessageId = typeof parsed.id === 'string' ? parsed.id : null;
    const threadId = typeof parsed.threadId === 'string' ? parsed.threadId : request.threadId;

    return {
      ok: true,
      provider: this.provider,
      providerMessageId,
      threadId,
      status: TOUCH_STATUSES.SENT,
      rawMetadata: { status: response.status },
    };
  }
}
