import { evaluateOutboundPolicy } from '../compliance/policy-engine.ts';
import { TRANSPORT_PROVIDERS } from '../types/domain.ts';
import type {
  Campaign,
  Lead,
  OutboundTouch,
  PolicyEvaluationResult,
  SenderDomain,
  SenderMailbox,
  SequenceTemplate,
  TransportProvider,
} from '../types/domain.ts';

export type GeminiGuardrailErrorCode =
  | 'AI_DRAFTING_DISABLED'
  | 'ITAR_EAR_ABSOLUTE_BLOCK'
  | 'GEMINI_DPA_ZDR_REQUIRED'
  | 'PHI_BAA_REQUIRED'
  | 'GEMINI_API_KEY_MISSING'
  | 'GEMINI_API_ERROR';

export class GeminiGuardrailError extends Error {
  public readonly code: GeminiGuardrailErrorCode;

  constructor(code: GeminiGuardrailErrorCode, message: string) {
    super(message);
    this.name = 'GeminiGuardrailError';
    this.code = code;
  }
}

export interface GeminiAdapterConfig {
  allowAiDrafting?: boolean;
  apiKey?: string;
  dpaZdrConfirmed?: boolean;
  allowPhiToAi?: boolean;
  baaConfirmed?: boolean;
  model?: string;
  apiBaseUrl?: string;
  fetchFn?: typeof fetch;
}

export interface GeminiDraftRequest {
  lead: Lead;
  campaign?: Campaign | null;
  domain: SenderDomain;
  mailbox: SenderMailbox;
  template: SequenceTemplate;
  instructions?: string;
  isConfidentialOrNda?: boolean;
  rawNdaText?: string;
  itarEarContext?: boolean;
  isSuppressed?: boolean;
  hourlySentCount?: number;
  dailyMailboxSentCount?: number;
  dailyDomainSentCount?: number;
  priorTouch?: Pick<OutboundTouch, 'touchNumber' | 'status' | 'sentAt'> | null;
  hasActiveTouchForNumber?: boolean;
  transportMode?: TransportProvider;
  now?: Date;
}

export interface GeminiDraftResult {
  ok: boolean;
  model: string;
  subject: string;
  body: string;
  scrubbedPrompt: string;
  policyResult: PolicyEvaluationResult;
}

export function scrubPiiForAi(text: string, lead: Lead): string {
  let scrubbed = text;

  const exactLiterals = [
    lead.contactEmail,
    lead.contactName,
    lead.contactFirstName,
    lead.linkedinUrl,
  ].filter((v): v is string => typeof v === 'string' && v.trim().length > 0);

  // Replace longest first to avoid partial overlap leaks
  exactLiterals.sort((a, b) => b.length - a.length);
  for (const literal of exactLiterals) {
    const escaped = literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    scrubbed = scrubbed.replace(new RegExp(escaped, 'gi'), '[REDACTED_PII]');
  }

  scrubbed = scrubbed.replace(
    /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
    '[REDACTED_EMAIL]',
  );
  scrubbed = scrubbed.replace(
    /https?:\/\/(?:[a-z0-9-]+\.)?linkedin\.com\/\S+/gi,
    '[REDACTED_LINKEDIN]',
  );

  return scrubbed;
}

function buildScrubbedPrompt(request: GeminiDraftRequest): string {
  const { lead, template, mailbox, domain } = request;
  const rawContext = [
    `Draft a concise, non-spammy B2B customer discovery email (Touch ${template.touchNumber}, Language: ${template.language}, Max words: ${template.maxWords}).`,
    `Company: ${lead.companyName}`,
    `Region: ${lead.region}`,
    `Buyer Role: ${lead.buyerRole}`,
    `Verified Public Trigger: ${lead.publicTrigger}`,
    lead.minedJargon ? `Domain Jargon: ${lead.minedJargon}` : '',
    `Sender Identity Line: ${mailbox.senderIdentityLine || mailbox.displayName}`,
    `Physical Address (must include verbatim): ${domain.physicalAddress}`,
    `Must include a clear ${template.language} opt-out instruction (e.g. reply "no thanks" / responde "no").`,
    template.touchNumber === 1 && !template.allowExternalLinks
      ? 'Touch 1 rule: NO external URLs and NO calendar links.'
      : '',
    request.instructions ? `Extra Instructions: ${request.instructions}` : '',
    'Return JSON only: {"subject":"...","body":"..."}',
  ]
    .filter(Boolean)
    .join('\n');

  return scrubPiiForAi(rawContext, lead);
}

function parseGeminiDraftPayload(rawText: string): { subject: string; body: string } {
  const trimmed = rawText.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  try {
    const parsed = JSON.parse(candidate) as Record<string, unknown>;
    if (typeof parsed.subject === 'string' && typeof parsed.body === 'string') {
      return { subject: parsed.subject.trim(), body: parsed.body.trim() };
    }
  } catch {
    // Fallback to Subject: / Body parsing
  }

  const subjectLineMatch = candidate.match(/^Subject:\s*(.+)$/im);
  if (subjectLineMatch) {
    const subject = subjectLineMatch[1].trim();
    const body = candidate.replace(/^Subject:\s*.+$/im, '').trim();
    return { subject, body };
  }

  return {
    subject: 'Quick discovery question',
    body: candidate,
  };
}

export class GeminiAdapter {
  private readonly allowAiDrafting: boolean;
  private readonly apiKey: string;
  private readonly dpaZdrConfirmed: boolean;
  private readonly allowPhiToAi: boolean;
  private readonly baaConfirmed: boolean;
  private readonly model: string;
  private readonly apiBaseUrl: string;
  private readonly fetchFn: typeof fetch;

  constructor(config: GeminiAdapterConfig = {}) {
    this.allowAiDrafting =
      config.allowAiDrafting ?? process.env.ALLOW_AI_DRAFTING === 'true';
    this.apiKey = config.apiKey ?? process.env.GEMINI_API_KEY ?? '';
    this.dpaZdrConfirmed =
      config.dpaZdrConfirmed ?? process.env.GEMINI_DPA_ZDR_CONFIRMED === 'true';
    this.allowPhiToAi =
      config.allowPhiToAi ?? process.env.ALLOW_PHI_TO_AI === 'true';
    this.baaConfirmed =
      config.baaConfirmed ?? process.env.GEMINI_BAA_CONFIRMED === 'true';
    this.model = config.model ?? 'gemini-2.5-flash';
    this.apiBaseUrl = (
      config.apiBaseUrl ?? 'https://generativelanguage.googleapis.com'
    ).replace(/\/+$/, '');
    this.fetchFn = config.fetchFn ?? globalThis.fetch;
  }

  async draftTouch(request: GeminiDraftRequest): Promise<GeminiDraftResult> {
    if (!this.allowAiDrafting) {
      throw new GeminiGuardrailError(
        'AI_DRAFTING_DISABLED',
        'Gemini AI drafting is disabled by default. Set ALLOW_AI_DRAFTING=true to opt in.',
      );
    }

    if (request.lead.itarEarRestricted || request.itarEarContext) {
      throw new GeminiGuardrailError(
        'ITAR_EAR_ABSOLUTE_BLOCK',
        'ITAR/EAR restricted leads and contexts are unconditionally blocked from external AI APIs.',
      );
    }

    const hasConfidentialContext =
      Boolean(request.isConfidentialOrNda) ||
      Boolean(request.rawNdaText && request.rawNdaText.trim().length > 0);
    if (hasConfidentialContext && !this.dpaZdrConfirmed) {
      throw new GeminiGuardrailError(
        'GEMINI_DPA_ZDR_REQUIRED',
        'Confidential/NDA context requires GEMINI_DPA_ZDR_CONFIRMED=true (Paid Tier Zero Data Retention DPA).',
      );
    }

    if (request.lead.phiPresent && !(this.allowPhiToAi && this.baaConfirmed)) {
      throw new GeminiGuardrailError(
        'PHI_BAA_REQUIRED',
        'PHI-present leads require ALLOW_PHI_TO_AI=true and explicit BAA confirmation.',
      );
    }

    if (!this.apiKey.trim()) {
      throw new GeminiGuardrailError(
        'GEMINI_API_KEY_MISSING',
        'GEMINI_API_KEY is required when AI drafting is enabled.',
      );
    }

    // Raw NDA text is deliberately excluded and never sent to Gemini.
    const scrubbedPrompt = buildScrubbedPrompt(request);

    const endpoint = `${this.apiBaseUrl}/v1beta/models/${encodeURIComponent(this.model)}:generateContent`;
    const response = await this.fetchFn(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': this.apiKey,
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text: scrubbedPrompt }],
          },
        ],
        generationConfig: {
          temperature: 0.3,
        },
      }),
    });

    const responseText = await response.text();
    if (!response.ok) {
      throw new GeminiGuardrailError(
        'GEMINI_API_ERROR',
        `Gemini API request failed with HTTP ${response.status}.`,
      );
    }

    let generatedText = '';
    try {
      const data = JSON.parse(responseText) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      generatedText =
        data.candidates?.[0]?.content?.parts
          ?.map((p) => p.text ?? '')
          .join('')
          .trim() ?? '';
    } catch {
      generatedText = '';
    }

    if (!generatedText) {
      throw new GeminiGuardrailError(
        'GEMINI_API_ERROR',
        'Gemini API returned an empty candidate response.',
      );
    }

    const { subject, body } = parseGeminiDraftPayload(generatedText);

    const policyResult = evaluateOutboundPolicy({
      lead: request.lead,
      campaign: request.campaign,
      domain: request.domain,
      mailbox: request.mailbox,
      template: request.template,
      renderedSubject: subject,
      renderedBody: body,
      touchNumber: request.template.touchNumber,
      transportMode: request.transportMode ?? TRANSPORT_PROVIDERS.DRY_RUN,
      isSuppressed: request.isSuppressed ?? false,
      hourlySentCount: request.hourlySentCount ?? 0,
      dailyMailboxSentCount: request.dailyMailboxSentCount ?? 0,
      dailyDomainSentCount: request.dailyDomainSentCount ?? 0,
      priorTouch: request.priorTouch ?? null,
      hasActiveTouchForNumber: request.hasActiveTouchForNumber ?? false,
      now: request.now,
    });

    return {
      ok: policyResult.allowed,
      model: this.model,
      subject,
      body,
      scrubbedPrompt,
      policyResult,
    };
  }
}

export async function draftWithGeminiGuardrail(
  params: GeminiDraftRequest & { config?: GeminiAdapterConfig },
): Promise<GeminiDraftResult> {
  const { config, ...request } = params;
  const adapter = new GeminiAdapter(config);
  return adapter.draftTouch(request);
}
