import net from 'node:net';
import tls from 'node:tls';
import { hasHeaderInjection, validateEmailAddress } from '../compliance/policy-engine.ts';
import { TOUCH_STATUSES, TRANSPORT_PROVIDERS } from '../types/domain.ts';
import type { TransportDispatchRequest, TransportDispatchResult } from '../types/domain.ts';
import { buildRfc2822Message } from './gmail-oauth2.ts';
import type { OutboundTransport } from './transport.ts';

export function applyDotStuffing(message: string): string {
  const normalized = message.replace(/\r?\n/g, '\r\n');
  return normalized
    .split('\r\n')
    .map((line) => (line.startsWith('.') ? `.${line}` : line))
    .join('\r\n');
}

export interface SmtpSocketLike {
  write(data: string): boolean;
  on(event: 'data', listener: (chunk: Buffer | string) => void): unknown;
  on(event: 'error', listener: (err: Error) => void): unknown;
  on(event: 'close', listener: () => void): unknown;
  removeListener(event: 'data', listener: (chunk: Buffer | string) => void): unknown;
  removeListener(event: 'error', listener: (err: Error) => void): unknown;
  removeListener(event: 'close', listener: () => void): unknown;
  end(): unknown;
  destroy(error?: Error): unknown;
}

export type SmtpSocketFactory = (opts: {
  host: string;
  port: number;
  secure: boolean;
  rejectUnauthorized: boolean;
}) => Promise<SmtpSocketLike> | SmtpSocketLike;

export type SmtpStartTlsUpgrader = (
  socket: SmtpSocketLike,
  opts: { host: string; rejectUnauthorized: boolean },
) => Promise<SmtpSocketLike>;

export interface CustomSmtpTransportOptions {
  host?: string;
  port?: number;
  secure?: boolean;
  username?: string;
  password?: string;
  ehloDomain?: string;
  rejectUnauthorized?: boolean;
  allowInsecureAuth?: boolean;
  timeoutMs?: number;
  socketFactory?: SmtpSocketFactory;
  startTlsUpgrader?: SmtpStartTlsUpgrader;
}

interface SmtpResponse {
  code: number;
  lines: string[];
  raw: string;
}

class SmtpLineReader {
  private buffer = '';
  private currentSocket: SmtpSocketLike;
  private readonly onDataBind: (chunk: Buffer | string) => void;
  private readonly onErrorBind: (err: Error) => void;
  private readonly onCloseBind: () => void;
  private pendingResolve: ((res: SmtpResponse) => void) | null = null;
  private pendingReject: ((err: Error) => void) | null = null;
  private completedLines: string[] = [];

  constructor(socket: SmtpSocketLike) {
    this.currentSocket = socket;
    this.onDataBind = (chunk) => this.handleData(chunk);
    this.onErrorBind = (err) => this.handleError(err);
    this.onCloseBind = () => this.handleClose();
    this.attach(socket);
  }

  private attach(socket: SmtpSocketLike): void {
    socket.on('data', this.onDataBind);
    socket.on('error', this.onErrorBind);
    socket.on('close', this.onCloseBind);
  }

  public replaceSocket(nextSocket: SmtpSocketLike): void {
    this.currentSocket.removeListener('data', this.onDataBind);
    this.currentSocket.removeListener('error', this.onErrorBind);
    this.currentSocket.removeListener('close', this.onCloseBind);
    this.buffer = '';
    this.completedLines = [];
    this.currentSocket = nextSocket;
    this.attach(nextSocket);
  }

  private handleData(chunk: Buffer | string): void {
    this.buffer += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
    let idx = this.buffer.indexOf('\n');
    while (idx !== -1) {
      const line = this.buffer.slice(0, idx).replace(/\r$/, '');
      this.buffer = this.buffer.slice(idx + 1);
      if (line.length > 0) {
        this.completedLines.push(line);
      }
      idx = this.buffer.indexOf('\n');
    }
    this.tryFlushResponse();
  }

  private tryFlushResponse(): void {
    if (!this.pendingResolve || this.completedLines.length === 0) return;

    const collected: string[] = [];
    for (let i = 0; i < this.completedLines.length; i += 1) {
      const line = this.completedLines[i];
      collected.push(line);
      if (/^\d{3}(?: |$)/.test(line)) {
        const code = Number.parseInt(line.slice(0, 3), 10);
        this.completedLines = this.completedLines.slice(i + 1);
        const resolve = this.pendingResolve;
        this.pendingResolve = null;
        this.pendingReject = null;
        resolve({
          code,
          lines: collected,
          raw: collected.join('\n'),
        });
        return;
      }
    }
  }

  private handleError(err: Error): void {
    if (this.pendingReject) {
      const reject = this.pendingReject;
      this.pendingResolve = null;
      this.pendingReject = null;
      reject(err);
    }
  }

  private handleClose(): void {
    if (this.pendingReject) {
      const reject = this.pendingReject;
      this.pendingResolve = null;
      this.pendingReject = null;
      reject(new Error('SMTP socket closed unexpectedly.'));
    }
  }

  public readResponse(timeoutMs: number): Promise<SmtpResponse> {
    return new Promise<SmtpResponse>((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.pendingResolve = null;
          this.pendingReject = null;
          reject(new Error(`SMTP response timeout after ${timeoutMs}ms`));
        }
      }, timeoutMs);

      this.pendingResolve = (res) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          this.pendingResolve = null;
          this.pendingReject = null;
          resolve(res);
        }
      };
      this.pendingReject = (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          this.pendingResolve = null;
          this.pendingReject = null;
          reject(err);
        }
      };

      this.tryFlushResponse();
    });
  }
}

function defaultSocketFactory(opts: {
  host: string;
  port: number;
  secure: boolean;
  rejectUnauthorized: boolean;
}): Promise<SmtpSocketLike> {
  return new Promise((resolve, reject) => {
    if (opts.secure) {
      const tlsSock = tls.connect(
        {
          host: opts.host,
          port: opts.port,
          servername: opts.host,
          rejectUnauthorized: opts.rejectUnauthorized,
        },
        () => resolve(tlsSock),
      );
      tlsSock.once('error', reject);
      return;
    }

    const netSock = net.createConnection({ host: opts.host, port: opts.port }, () =>
      resolve(netSock),
    );
    netSock.once('error', reject);
  });
}

function defaultStartTlsUpgrader(
  socket: SmtpSocketLike,
  opts: { host: string; rejectUnauthorized: boolean },
): Promise<SmtpSocketLike> {
  return new Promise((resolve, reject) => {
    if (!(socket instanceof net.Socket)) {
      reject(new Error('STARTTLS upgrade requires an underlying net.Socket.'));
      return;
    }
    const upgraded = tls.connect(
      {
        socket,
        servername: opts.host,
        rejectUnauthorized: opts.rejectUnauthorized,
      },
      () => resolve(upgraded),
    );
    upgraded.once('error', reject);
  });
}

function isHardBounceResponse(res: SmtpResponse): boolean {
  if (res.code === 550 || res.code === 551 || res.code === 553) {
    return /5\.1\.\d|user unknown|no such user|mailbox unavailable|recipient|does not exist/i.test(
      res.raw,
    );
  }
  return /^550\b/.test(res.raw) && /5\.1\./.test(res.raw);
}

function isRateLimitResponse(res: SmtpResponse): boolean {
  return res.code === 421 || res.code === 429 || /rate limit|too many|try again later/i.test(res.raw);
}

export class CustomSmtpTransport implements OutboundTransport {
  public readonly provider = TRANSPORT_PROVIDERS.CUSTOM_SMTP;
  private readonly host: string;
  private readonly port: number;
  private readonly secure: boolean;
  private readonly username: string;
  private readonly password: string;
  private readonly ehloDomain: string;
  private readonly rejectUnauthorized: boolean;
  private readonly allowInsecureAuth: boolean;
  private readonly timeoutMs: number;
  private readonly socketFactory: SmtpSocketFactory;
  private readonly startTlsUpgrader: SmtpStartTlsUpgrader;

  constructor(options: CustomSmtpTransportOptions = {}) {
    this.host = options.host ?? process.env.SMTP_HOST ?? '';
    this.port = options.port ?? Number.parseInt(process.env.SMTP_PORT ?? '587', 10);
    this.secure = options.secure ?? this.port === 465;
    this.username = options.username ?? process.env.SMTP_USER ?? '';
    this.password = options.password ?? process.env.SMTP_PASS ?? '';
    this.ehloDomain = options.ehloDomain ?? 'localhost';
    this.rejectUnauthorized = options.rejectUnauthorized ?? true;
    this.allowInsecureAuth = options.allowInsecureAuth ?? false;
    this.timeoutMs = options.timeoutMs ?? 15_000;
    this.socketFactory = options.socketFactory ?? defaultSocketFactory;
    this.startTlsUpgrader = options.startTlsUpgrader ?? defaultStartTlsUpgrader;
  }

  async send(request: TransportDispatchRequest): Promise<TransportDispatchResult> {
    if (!this.host.trim()) {
      return {
        ok: false,
        provider: this.provider,
        providerMessageId: null,
        threadId: request.threadId,
        status: TOUCH_STATUSES.FAILED,
        errorCode: 'MISSING_SMTP_HOST',
        errorMessage: 'SMTP host is not configured.',
      };
    }

    if (
      hasHeaderInjection(request.mailbox.emailAddress) ||
      hasHeaderInjection(request.toEmail) ||
      hasHeaderInjection(request.subject)
    ) {
      return {
        ok: false,
        provider: this.provider,
        providerMessageId: null,
        threadId: request.threadId,
        status: TOUCH_STATUSES.FAILED,
        errorCode: 'CRLF_INJECTION_BLOCKED',
        errorMessage: 'CR/LF/NUL injection blocked in SMTP envelope or headers.',
      };
    }

    if (!validateEmailAddress(request.mailbox.emailAddress) || !validateEmailAddress(request.toEmail)) {
      return {
        ok: false,
        provider: this.provider,
        providerMessageId: null,
        threadId: request.threadId,
        status: TOUCH_STATUSES.FAILED,
        errorCode: 'INVALID_ENVELOPE_ADDRESS',
        errorMessage: 'Invalid MAIL FROM or RCPT TO address.',
      };
    }

    let rfc2822: string;
    try {
      rfc2822 = buildRfc2822Message(request);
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

    const messageIdMatch = rfc2822.match(/^Message-ID:\s*(.+)$/im);
    const providerMessageId = messageIdMatch ? messageIdMatch[1].trim() : null;
    const dotStuffedPayload = applyDotStuffing(rfc2822);

    let socket: SmtpSocketLike | null = null;
    try {
      socket = await this.socketFactory({
        host: this.host,
        port: this.port,
        secure: this.secure,
        rejectUnauthorized: this.rejectUnauthorized,
      });

      const reader = new SmtpLineReader(socket);
      const sendCmd = async (cmd: string): Promise<SmtpResponse> => {
        socket!.write(`${cmd}\r\n`);
        return reader.readResponse(this.timeoutMs);
      };

      const greeting = await reader.readResponse(this.timeoutMs);
      if (greeting.code !== 220) {
        throw new Error(`Unexpected SMTP greeting ${greeting.code}: ${greeting.raw}`);
      }

      let ehlo = await sendCmd(`EHLO ${this.ehloDomain}`);
      if (ehlo.code !== 250) {
        throw new Error(`EHLO rejected (${ehlo.code}): ${ehlo.raw}`);
      }

      let tlsActive = this.secure;
      if (!this.secure && ehlo.lines.some((l) => /STARTTLS/i.test(l))) {
        const startTlsRes = await sendCmd('STARTTLS');
        if (startTlsRes.code !== 220) {
          throw new Error(`STARTTLS failed (${startTlsRes.code}): ${startTlsRes.raw}`);
        }
        socket = await this.startTlsUpgrader(socket, {
          host: this.host,
          rejectUnauthorized: this.rejectUnauthorized,
        });
        tlsActive = true;
        reader.replaceSocket(socket);
        ehlo = await sendCmd(`EHLO ${this.ehloDomain}`);
        if (ehlo.code !== 250) {
          throw new Error(`Post-STARTTLS EHLO rejected (${ehlo.code})`);
        }
      }

      if (this.username && this.password) {
        if (!tlsActive && !this.allowInsecureAuth) {
          return {
            ok: false,
            provider: this.provider,
            providerMessageId: null,
            threadId: request.threadId,
            status: TOUCH_STATUSES.FAILED,
            errorCode: 'SMTP_TLS_REQUIRED_FOR_AUTH',
            errorMessage:
              'Refusing to transmit SMTP AUTH PLAIN credentials over cleartext connection without TLS/STARTTLS.',
          };
        }
        const token = Buffer.from(`\0${this.username}\0${this.password}`, 'utf8').toString('base64');
        const authRes = await sendCmd(`AUTH PLAIN ${token}`);
        if (authRes.code !== 235) {
          return {
            ok: false,
            provider: this.provider,
            providerMessageId: null,
            threadId: request.threadId,
            status: TOUCH_STATUSES.FAILED,
            errorCode: `SMTP_${authRes.code}_AUTH_FAILED`,
            errorMessage: `SMTP authentication failed (${authRes.code}).`,
          };
        }
      }

      const mailFromRes = await sendCmd(`MAIL FROM:<${request.mailbox.emailAddress.trim()}>`);
      if (mailFromRes.code !== 250) {
        return {
          ok: false,
          provider: this.provider,
          providerMessageId: null,
          threadId: request.threadId,
          status: TOUCH_STATUSES.FAILED,
          rateLimited: isRateLimitResponse(mailFromRes),
          errorCode: `SMTP_${mailFromRes.code}`,
          errorMessage: `MAIL FROM rejected: ${mailFromRes.raw}`,
        };
      }

      const rcptRes = await sendCmd(`RCPT TO:<${request.toEmail.trim()}>`);
      if (rcptRes.code !== 250 && rcptRes.code !== 251) {
        const hardBounce = isHardBounceResponse(rcptRes);
        const rateLimited = isRateLimitResponse(rcptRes);
        return {
          ok: false,
          provider: this.provider,
          providerMessageId: null,
          threadId: request.threadId,
          status: hardBounce ? TOUCH_STATUSES.BOUNCED : TOUCH_STATUSES.FAILED,
          hardBounce,
          rateLimited,
          errorCode: `SMTP_${rcptRes.code}`,
          errorMessage: `RCPT TO rejected: ${rcptRes.raw}`,
        };
      }

      const dataRes = await sendCmd('DATA');
      if (dataRes.code !== 354) {
        return {
          ok: false,
          provider: this.provider,
          providerMessageId: null,
          threadId: request.threadId,
          status: TOUCH_STATUSES.FAILED,
          rateLimited: isRateLimitResponse(dataRes),
          errorCode: `SMTP_${dataRes.code}`,
          errorMessage: `DATA command rejected: ${dataRes.raw}`,
        };
      }

      socket.write(`${dotStuffedPayload}\r\n.\r\n`);
      const sendRes = await reader.readResponse(this.timeoutMs);
      if (sendRes.code !== 250) {
        const hardBounce = isHardBounceResponse(sendRes);
        const rateLimited = isRateLimitResponse(sendRes);
        return {
          ok: false,
          provider: this.provider,
          providerMessageId: null,
          threadId: request.threadId,
          status: hardBounce ? TOUCH_STATUSES.BOUNCED : TOUCH_STATUSES.FAILED,
          hardBounce,
          rateLimited,
          errorCode: `SMTP_${sendRes.code}`,
          errorMessage: `SMTP DATA transmission failed: ${sendRes.raw}`,
        };
      }

      try {
        await sendCmd('QUIT');
      } catch {
        // Ignore QUIT close race after 250 OK
      }

      return {
        ok: true,
        provider: this.provider,
        providerMessageId,
        threadId: request.threadId ?? providerMessageId,
        status: TOUCH_STATUSES.SENT,
        rawMetadata: { smtpHost: this.host, smtpPort: this.port, code: sendRes.code },
      };
    } catch (error) {
      return {
        ok: false,
        provider: this.provider,
        providerMessageId: null,
        threadId: request.threadId,
        status: TOUCH_STATUSES.FAILED,
        errorCode: 'SMTP_CONNECTION_ERROR',
        errorMessage: error instanceof Error ? error.message : String(error),
      };
    } finally {
      if (socket) {
        try {
          socket.end();
        } catch {
          socket.destroy();
        }
      }
    }
  }
}
