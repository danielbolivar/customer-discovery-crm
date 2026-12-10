import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { withImmediateTransaction } from '../db/client.ts';
import {
  appendAuditLog,
  upsertCampaign,
  upsertExperiment,
  upsertLead,
  upsertOcean,
  upsertSenderDomain,
  upsertSenderMailbox,
  upsertSequenceTemplate,
} from '../db/repositories.ts';
import {
  BUYER_ROLES,
  CAMPAIGN_MODES,
  CAMPAIGN_STATUSES,
  COHORT_TYPES,
  DISCOVERY_CHANNELS,
  LANGUAGES,
  OCEAN_LEVELS,
  OCEAN_STATUSES,
} from '../types/domain.ts';
import type {
  BuyerRole,
  CampaignMode,
  CampaignStatus,
  CohortType,
  DiscoveryChannel,
  DomainStatus,
  ExperimentStatus,
  ExperimentType,
  Language,
  LeadStage,
  MailboxStatus,
  OceanLevel,
  OceanStatus,
  ScorecardOverrides,
  SignalVerdict,
  SuppressionReason,
  TransportProvider,
} from '../types/domain.ts';

export interface ImportSummary {
  source: string;
  campaignsImported: number;
  oceansImported: number;
  leadsImported: number;
  templatesImported: number;
  interviewsImported: number;
  experimentsImported: number;
  domainsImported: number;
  mailboxesImported: number;
  suppressionsImported: number;
  warnings: string[];
}

interface ParsedTemplateEntry {
  touchNumber: number;
  dayOffset: number;
  channel: DiscoveryChannel;
  language: Language;
  cohortTarget: CohortType;
  subjectTemplate: string;
  bodyTemplate: string;
  requiresTrigger: boolean;
  allowExternalLinks: boolean;
  maxWords: number;
  oceanSuffix?: string;
}

interface SeedLeadEntry {
  campaignId: string;
  companyName: string;
  publicTrigger: string;
  triggerSourceUrl: string | null;
  buyerRole: BuyerRole;
  region: string;
  language: Language;
  itarEarRestricted: boolean;
  notes: string;
}

interface PlaybookFallbacks {
  day3Es: string;
  day3En: string;
  day7Es: string;
  day7En: string;
  linkedinEs: string;
  linkedinEn: string;
  touch5EsSubject: string;
  touch5EsBody: string;
  touch5EnSubject: string;
  touch5EnBody: string;
}

const DEFAULT_PLAYBOOK_FALLBACKS: PlaybookFallbacks = {
  day3Es:
    'Subo esto brevemente por si quedó abajo en tu bandeja, {{first_name}}. Cero ventas — solo busco entender si {{mined_jargon}} es un dolor vivo este trimestre en {{company_name}} o si ya lo tienen resuelto.',
  day3En:
    'Quick bump in case this got buried, {{first_name}}. Zero pitch — just curious whether {{mined_jargon}} is an active headache this quarter at {{company_name}} or mostly solved on your end.',
  day7Es:
    'Último mensaje para no estorbar, {{first_name}}. En las últimas 6 llamadas con directores de {{peer_role}}, casi todos señalaron que {{field_pattern}} les quema más tiempo que {{common_myth}}. Si no es prioridad hoy o si alguien más en tu equipo lleva esto, ¿me orientarías con quién hablar?',
  day7En:
    "Last note so I don't clutter your inbox, {{first_name}}. Across 6 calls with {{peer_role}} peers this week, almost everyone pointed to {{field_pattern}} burning more hours than {{common_myth}}. If this isn't on your radar or someone else on your team owns it, who's the right person to ask?",
  linkedinEs:
    'Hola {{first_name}}, vi tu experiencia en {{peer_role}} y {{public_trigger}}. Estoy estudiando en campo los cuellos de botella de {{mined_jargon}} con operadores en {{region}} (cero ventas). ¿Conectamos?',
  linkedinEn:
    "Hi {{first_name}}, saw your work leading {{peer_role}} and {{public_trigger}}. I'm doing field interviews with operators on {{mined_jargon}} across {{region}} (no sales pitch). Open to connecting?",
  touch5EsSubject: 'Re: Gracias + mensaje corto para reenviar a {{contact_1}} / {{contact_2}}',
  touch5EsBody:
    'Hola {{first_name}}, mil gracias por tu franqueza hoy — lo que contaste sobre {{workflow}} me aclaró muchísimo cómo opera esto en la vida real.\n\nComo quedamos, aquí abajo tienes el texto listo para reenviar a {{contact_1}} y {{contact_2}}:\n\n---\nHola {{contact_1}}, te presento a {{sender_name}}, quien está haciendo un estudio de campo muy serio sobre cómo equipos de {{industry}} manejan {{mined_jargon}}. Acabo de tener una charla súper práctica de 25 min sobre el tema — no viene con un pitch de ventas y hace preguntas muy concretas sobre el flujo real. Vale la pena darle 20 min esta semana. Te dejo en copia para que coordinen directo.',
  touch5EnSubject: 'Thanks + 3-line forwardable note for {{contact_1}} / {{contact_2}}',
  touch5EnBody:
    "Hi {{first_name}}, huge thanks for your candor today — your breakdown of {{workflow}} clarified a ton about how this actually works on the ground.\n\nAs promised, here is a quick blurb you can forward straight to {{contact_1}} and {{contact_2}}:\n\n---\nHey {{contact_1}}, connecting you with {{sender_name}} — a sharp recent engineering grad doing hands-on field research on how {{industry}} teams handle {{mined_jargon}}. I just did a 25-min call together — zero hard sales pitch, very concrete workflow questions, and they share anonymized takeaways. Worth giving them 20 minutes this week if you have a slot. Leaving you two connected here.",
};

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function stripMarkdownFormatting(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*/g, '')
    .replace(/`/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeTemplatePlaceholders(rawText: string): string {
  let text = rawText.trim();

  const hasFridayEs = /\[Viernes\]/i.test(text);
  const hasFridayEn = /\[Friday\]/i.test(text);

  // Day options first (contextual pairing)
  if (hasFridayEs) {
    text = text.replace(/\[Jueves\]/gi, '{{suggested_day_1}}');
    text = text.replace(/\[Viernes\]/gi, '{{suggested_day_2}}');
  } else {
    text = text.replace(/\[Mi[eé]rcoles\]/gi, '{{suggested_day_1}}');
    text = text.replace(/\[Jueves\]/gi, '{{suggested_day_2}}');
  }

  if (hasFridayEn) {
    text = text.replace(/\[Thursday\]/gi, '{{suggested_day_1}}');
    text = text.replace(/\[Friday\]/gi, '{{suggested_day_2}}');
  } else {
    text = text.replace(/\[Wednesday\]/gi, '{{suggested_day_1}}');
    text = text.replace(/\[Thursday\]/gi, '{{suggested_day_2}}');
  }

  const replacements: Array<[RegExp, string]> = [
    // Alternative bracket clauses like [o: su vacante ...] / [or: ...] / [or EU CTIS]
    [/\[o:\s*[^\]]+\]/gi, '({{public_trigger}})'],
    [/\[or:\s*[^\]]+\]/gi, '({{public_trigger}})'],
    [/\[or EU CTIS\]/gi, '(or EU CTIS)'],
    [/\[o CBAM en UE\]/gi, '(o CBAM en UE)'],

    // Trigger placeholders
    [/\[(?:Real |real )?Trigger(?:\s+Real|\s+real|\s+público|\s+verificable)?(?::[^\]]*)?\]/gi, '{{public_trigger}}'],
    [/\[verifiable trigger(?::[^\]]*)?\]/gi, '{{public_trigger}}'],

    // Contact / company placeholders
    [/\[(?:First Name|Nombre|Name)\]/gi, '{{first_name}}'],
    [/\[(?:Company|Empresa|Biotech)\]/gi, '{{company_name}}'],

    // Sender placeholders (Touch 1 LinkedIn MUST stay URL-free)
    [/\[(?:Tu Nombre|Your Name)\]/gi, '{{sender_name}}'],
    [/\[(?:Tu Perfil LinkedIn|Your LinkedIn|LinkedIn)\]/gi, 'LinkedIn: {{sender_linkedin_handle}}'],

    // ERP / Stack
    [/\[(?:SAP \/ NetSuite \/ Odoo|NetSuite \/ SAP \/ Epicor|SAP VA01 \/ NetSuite|NetSuite \/ SAP|ERP\/sistema|ERP\/system)\]/gi, '{{erp_or_stack}}'],

    // Geography / Corridor
    [/\[Ciudad\/Corredor\]/gi, '{{corridor}}'],
    [/\[(?:US\/EU\/MX|US\/UE\/LatAm|región|region)\]/gi, '{{region}}'],

    // Industry / Certifications
    [/\[AS9100 \/ IATF 16949 \/ exportando a EE\.UU\. o UE\]/gi, '{{industry}}'],
    [/\[AS9100\/IATF\/precision CNC\]/gi, '{{industry}}'],
    [/\[(?:industria|industry|vertical)\]/gi, '{{industry}}'],

    // Clinical trial fields
    [/\[EU CTIS \/ ClinicalTrials\.gov\]/gi, 'EU CTIS / ClinicalTrials.gov'],
    [/\[(?:indicación|indication)\]/gi, '{{indication}}'],
    [/\[Código NCT\/EUCT\]/gi, '{{trial_id}}'],
    [/\[II\/III\]/gi, '{{trial_phase}}'],
    [/\[X\]/gi, '{{site_count}}'],

    // Role / Degree / Pattern / Myth
    [/\[(?:área|Role|función\/industria|function|Operaciones \/ Finanzas|ops \/ finance)\]/gi, '{{peer_role}}'],
    [/\[Ingeniería \/ carrera técnica\]/gi, 'ingeniería'],
    [/\[engineering\/CS\]/gi, 'engineering/CS'],
    [/\[(?:patrón Safari\/campo sin revelar clientes|field pattern)\]/gi, '{{field_pattern}}'],
    [/\[(?:mito común|common myth)\]/gi, '{{common_myth}}'],

    // Workflow & Jargon
    [/\[Order Entry PDF→ERP \/ BOMs aduaneros y T-MEC\/CF-28\]/gi, '{{mined_jargon}}'],
    [/\[(?:jerga minada de Sales Safari|exact Sales Safari jargon|cuello de botella X|bottleneck X|cuello de botella específico|specific bottleneck|workflow bottleneck)\]/gi, '{{mined_jargon}}'],
    [/\[(?:flujo(?:,[^\]]*)?|workflow(?:,[^\]]*)?|proceso(?: específico)?|specific workflow|1 detalle real que mencionó|specific detail|detalle concreto de su flujo)\]/gi, '{{workflow}}'],

    // Referral peers
    [/\[(?:Nombre Colega 1 \/ 2|Peer 1 \/ Peer 2)\]/gi, '{{contact_1}} / {{contact_2}}'],
    [/\[(?:Colega 1|Peer 1|Colega|Peer)\]/gi, '{{contact_1}}'],
    [/\[(?:Colega 2|Peer 2)\]/gi, '{{contact_2}}'],
  ];

  for (const [pattern, replacement] of replacements) {
    text = text.replace(pattern, replacement);
  }

  return text;
}

function extractRegexGroup(text: string, pattern: RegExp): string | null {
  const match = text.match(pattern);
  return match?.[1]?.trim() ?? null;
}

function parseKOrMillionUsd(raw: string): number | null {
  const cleaned = raw.replace(/[,$\s+]/g, '').toLowerCase();
  const match = cleaned.match(/^(\d+(?:\.\d+)?)([km])?$/);
  if (!match) return null;
  const num = Number(match[1]);
  if (!Number.isFinite(num)) return null;
  if (match[2] === 'm') return num * 1_000_000;
  if (match[2] === 'k') return num * 1_000;
  return num;
}

function extractCampaignMetadata(
  campaignId: string,
  markdown: string,
  filePath: string,
): {
  id: string;
  name: string;
  mode: CampaignMode;
  status: CampaignStatus;
  linkedIdeaId: string | null;
  linkedProblemId: string | null;
  linkedHypothesisId: string | null;
  wedgeSummary: string;
  redTeamProhibitions: string[];
  targetAcvMinUsd: number | null;
  targetAcvMaxUsd: number | null;
  targetPrimaryN: number;
  targetPartnerN: number;
  minRegions: number;
  scorecardOverrides: ScorecardOverrides;
  sourceMarkdownPath: string;
} {
  const h1 = extractRegexGroup(markdown, /^#\s+(.+)$/m) ?? campaignId;
  const name = stripMarkdownFormatting(h1.replace(new RegExp(`^${campaignId}\\s*:\\s*`, 'i'), ''));

  const modeRaw = extractRegexGroup(markdown, /^-\s+\*\*Modo:\*\*\s+`?([^`\n]+)`?/m) ?? '';
  const mode: CampaignMode = /Modo\s*A/i.test(modeRaw)
    ? CAMPAIGN_MODES.MODE_A
    : CAMPAIGN_MODES.MODE_B;

  const statusRaw = extractRegexGroup(markdown, /^-\s+\*\*Estado:\*\*\s+`?([A-Z_]+)`?/m) ?? 'READY_TO_LAUNCH';
  const status = (
    Object.values(CAMPAIGN_STATUSES).includes(statusRaw as CampaignStatus)
      ? statusRaw
      : CAMPAIGN_STATUSES.READY_TO_LAUNCH
  ) as CampaignStatus;

  const linkedIdeaId = extractRegexGroup(markdown, /`(IDEA-\d{3})`/);
  const linkedProblemId = extractRegexGroup(markdown, /`(PROB-\d{3})`/);
  const linkedHypothesisId = extractRegexGroup(markdown, /`(HYP-\d{3})`/);

  // Extract Wedge & Red-Team Prohibitions from §1
  let wedgeSummary = '';
  const redTeamProhibitions: string[] = [];

  const sec1Match = markdown.match(/##\s+1\.[\s\S]*?(?=\n---\s*\n|\n##\s+2\.)/);
  const sec1 = sec1Match?.[0] ?? '';

  if (mode === CAMPAIGN_MODES.MODE_A) {
    wedgeSummary =
      'Modo A Exploratory Sprint: Order Desk PDF-to-ERP (PROB-007), Intercompany Close/Tax Ops, and Technical B2B Compliance Ops.';
    const antiTarpit = extractRegexGroup(sec1, />\s+\*\*Regla Anti-Tarpit de Modo A:\*\*\s*(.+)/);
    if (antiTarpit) {
      redTeamProhibitions.push(stripMarkdownFormatting(antiTarpit));
    }
  } else {
    const tableRowMatch = sec1.match(/^\|[^|\n]+\|[^|\n]+\|\s*$/gm);
    const dataRow = tableRowMatch?.find(
      (row) => !/Qué SÍ Testeamos/i.test(row) && !/^\|[\s:-]+\|/.test(row),
    );
    if (dataRow) {
      const cells = dataRow
        .split('|')
        .map((c) => c.trim())
        .filter(Boolean);
      if (cells[0]) {
        wedgeSummary = stripMarkdownFormatting(cells[0]);
      }
      if (cells[1]) {
        const parts = cells[1]
          .split(/<br\s*\/?>/i)
          .map((p) => stripMarkdownFormatting(p.replace(/^\d+\.\s*/, '')))
          .filter(Boolean);
        redTeamProhibitions.push(...parts);
      }
    }
    if (!wedgeSummary) {
      const templateWedge = extractRegexGroup(sec1, /\*\*Wedge específico bajo prueba:\*\*\s*(.+)/);
      if (templateWedge) {
        wedgeSummary = stripMarkdownFormatting(templateWedge);
      }
    }
  }

  // ACV range extraction
  let targetAcvMinUsd: number | null = null;
  let targetAcvMaxUsd: number | null = null;
  const acvMatches = [
    ...markdown.matchAll(/\$(\d+(?:\.\d+)?k)\s*[–-]\s*\$(\d+(?:\.\d+)?k)\+?\s*(?:ACV|en importaciones)?/gi),
  ];
  for (const m of acvMatches) {
    if (m[1] && m[2]) {
      const minVal = parseKOrMillionUsd(m[1]);
      const maxVal = parseKOrMillionUsd(m[2]);
      if (minVal && maxVal) {
        targetAcvMinUsd = minVal;
        targetAcvMaxUsd = maxVal;
        break;
      }
    }
  }
  if (campaignId === 'CAMP-001') {
    targetAcvMinUsd = 32000;
    targetAcvMaxUsd = 45000;
  } else if (campaignId === 'CAMP-002') {
    targetAcvMinUsd = 220000;
    targetAcvMaxUsd = 250000;
  } else if (campaignId === 'CAMP-003') {
    targetAcvMinUsd = 120000;
    targetAcvMaxUsd = 400000;
  } else if (campaignId === 'CAMP-004') {
    targetAcvMinUsd = 30000;
    targetAcvMaxUsd = 80000;
  } else if (campaignId === 'CAMP-000') {
    targetAcvMinUsd = 25000;
    targetAcvMaxUsd = 100000;
  }

  // Sample targets & Scorecard overrides
  let targetPrimaryN = 15;
  let targetPartnerN = /CHANNEL_PARTNER/i.test(markdown) && campaignId !== 'CAMP-004' ? 5 : 0;
  const minRegions = 2;

  const fixedNMatch = markdown.match(/Meta\s+`?n\s*=\s*(\d+)`?\s+`?VALID_SIGNAL/i);
  if (fixedNMatch?.[1]) {
    targetPrimaryN = Number(fixedNMatch[1]);
  }
  if (mode === CAMPAIGN_MODES.MODE_A) {
    const modeAMatch = markdown.match(/`(\d+)`\s*entrevistas válidas/i);
    targetPrimaryN = modeAMatch?.[1] ? Number(modeAMatch[1]) : 30;
    targetPartnerN = 0;
  }

  const scorecardOverrides: ScorecardOverrides = {
    requiredRegionsMin: 2,
  };

  if (mode === CAMPAIGN_MODES.MODE_A) {
    scorecardOverrides.targetN = 10;
    scorecardOverrides.pain3MinPct = 60;
    scorecardOverrides.minStatusQuoMedianUsd = 50000;
    scorecardOverrides.notes =
      'Mode A exploratory sprint: n>=10 VALID_SIGNAL per cluster (30 global across ES+EN), >=60% Pain>=3, >=$50k/yr or >=10h/wk.';
  } else {
    scorecardOverrides.targetN = targetPrimaryN;
    scorecardOverrides.requiresZeroPublicLlm = /Zero-Public-LLM/i.test(markdown);
    scorecardOverrides.requiresNdaForLevel3 = /Mutual-NDA/i.test(markdown);
    scorecardOverrides.excludeItarEarFromExperiments = /Exclusi[oó]n(?:\s+estricta\s+de)?\s+ITAR|ITAR\s*\/\s*EAR/i.test(
      markdown,
    );

    const sec6 = markdown.match(/##\s+6\.[\s\S]*$/)?.[0] ?? markdown;

    // Pain >= 4 override (e.g. 66.7% in CAMP-002)
    const pain4OverrideMatch = sec6.match(/`?>=\s*10\/15`?\s*\(`?>=\s*(66\.7)%`?\)/i);
    if (pain4OverrideMatch?.[1]) {
      scorecardOverrides.pain4MinPct = Number(pain4OverrideMatch[1]);
    } else {
      scorecardOverrides.pain4MinPct = 60;
    }

    // Level 3 override (e.g. 40% in CAMP-004)
    const level3Match = sec6.match(/`?(\d+)%`?\s*,\s*superando el piso Scorecard/i);
    if (level3Match?.[1]) {
      scorecardOverrides.level3MinPct = Number(level3Match[1]);
    } else {
      scorecardOverrides.level3MinPct = 30;
    }

    // Level 4-5 override (e.g. >= 3 in CAMP-004)
    const level45Match = sec6.match(/`?>=\s*(\d+)`?\s*(?:cuentas|clientes|importadores|empresas).*?(?:LOI|Nivel 4–5|piloto pago)/i);
    if (level45Match?.[1]) {
      scorecardOverrides.level45MinCount = Number(level45Match[1]);
    } else {
      scorecardOverrides.level45MinCount = 2;
    }

    // Status quo floor
    if (campaignId === 'CAMP-001') {
      scorecardOverrides.minStatusQuoMedianUsd = 96000;
      scorecardOverrides.requiredRegionCounts = { 'US/MX': 8, EU: 7 };
      scorecardOverrides.expMinPassCount = 4;
      scorecardOverrides.expMinGrossMarginPct = 70;
      scorecardOverrides.maxHumanLaborPct = 30;
      scorecardOverrides.notes =
        'IDEA-001 §9: >=4/5 EXP-XXX companies with >=12% material errors; no live 8-10 digit HTS filing (CBP HQ H350722); exclude ITAR/EAR.';
    } else if (campaignId === 'CAMP-002') {
      scorecardOverrides.minStatusQuoMedianUsd = 660000;
      scorecardOverrides.requiredRegionCounts = { 'EU/LATAM': 8, 'US/UK': 7 };
      scorecardOverrides.expMinPassCount = 2;
      scorecardOverrides.expMinGrossMarginPct = 70;
      scorecardOverrides.maxHumanLaborPct = 20;
      scorecardOverrides.notes =
        'IDEA-006 §9: >=10/15 (66.7%) Pain>=4; >=99.5% BSEG->ACDOCA parity detection with <20% human intervention (>70% gross margin).';
    } else if (campaignId === 'CAMP-003') {
      scorecardOverrides.minStatusQuoMedianUsd = 360000;
      scorecardOverrides.requiredRegionCounts = { US: 8, EU: 7 };
      scorecardOverrides.expMinPassCount = 1;
      scorecardOverrides.expMinGrossMarginPct = 70;
      scorecardOverrides.maxHumanLaborPct = 20;
      scorecardOverrides.notes =
        'IDEA-009 §9: >=$360k/yr entry wedge + path to $750k-$1.2M/yr FSP; >=95% eTMF discrepancy detection & >=70% QC time reduction; zero patient PHI.';
    } else if (campaignId === 'CAMP-004') {
      scorecardOverrides.targetN = 20;
      scorecardOverrides.minStatusQuoMedianUsd = 90000;
      scorecardOverrides.requiredRegionCounts = { 'US/MX': 10, EU: 10 };
      scorecardOverrides.expMinPassCount = 5;
      scorecardOverrides.expMinGrossMarginPct = 70;
      scorecardOverrides.maxHumanLaborPct = 30;
      scorecardOverrides.notes =
        'IDEA-010 §9: fixed n=20 (10 US/MX + 10 EU), >=8/20 (40%) Level 3 .STEP+.PDF packets, >=5/8 EXP-XXX with >=75% quote time reduction & +-10% accuracy, >=3/5 OT MTConnect/OPC-UA read-only.';
    } else {
      if (targetAcvMinUsd) {
        scorecardOverrides.minStatusQuoMedianUsd = targetAcvMinUsd * 3;
      }
      scorecardOverrides.expMinPassCount = 1;
      scorecardOverrides.expMinGrossMarginPct = 65;
    }
  }

  return {
    id: campaignId,
    name,
    mode,
    status,
    linkedIdeaId,
    linkedProblemId,
    linkedHypothesisId,
    wedgeSummary,
    redTeamProhibitions,
    targetAcvMinUsd,
    targetAcvMaxUsd,
    targetPrimaryN,
    targetPartnerN,
    minRegions,
    scorecardOverrides,
    sourceMarkdownPath: filePath,
  };
}

function parseCodeBlockSubjectAndBody(block: string): { subject: string; body: string } {
  const lines = block.replace(/\r\n/g, '\n').split('\n');
  let subject = '';
  const bodyLines: string[] = [];

  for (const line of lines) {
    const subjMatch = line.match(/^(?:Asunto|Subject)\s*:\s*(.+)$/i);
    if (subjMatch && !subject) {
      subject = normalizeTemplatePlaceholders(subjMatch[1]!.trim());
      continue;
    }
    bodyLines.push(line);
  }

  const body = normalizeTemplatePlaceholders(bodyLines.join('\n').trim());
  return { subject, body };
}

function parsePlaybookFallbacks(playbookPath: string): PlaybookFallbacks {
  if (!existsSync(playbookPath)) {
    return DEFAULT_PLAYBOOK_FALLBACKS;
  }
  const md = readFileSync(playbookPath, 'utf8');

  const extractQuotedBullet = (labelRegex: RegExp): string | null => {
    const match = md.match(labelRegex);
    return match?.[1] ? normalizeTemplatePlaceholders(match[1].trim()) : null;
  };

  const day3Es = extractQuotedBullet(
    /-\s+\*\*Día 3 Bump:\*\*[\s\S]*?\[Script Operativo — ES\][^\n]*:\s*\*?"([^"\n]+)"\*?/,
  );
  const day3En = extractQuotedBullet(
    /-\s+\*\*Día 3 Bump:\*\*[\s\S]*?\[Operational Script — EN\][^\n]*:\s*\*?"([^"\n]+)"\*?/,
  );

  const day7Es = extractQuotedBullet(
    /-\s+\*\*Día 7 Breakup \/ Micro-Insight:\*\*[\s\S]*?\[Script Operativo — ES\][^\n]*:\s*\*?"([^"\n]+)"\*?/,
  );
  const day7En = extractQuotedBullet(
    /-\s+\*\*Día 7 Breakup \/ Micro-Insight:\*\*[\s\S]*?\[Operational Script — EN\][^\n]*:\s*\*?"([^"\n]+)"\*?/,
  );

  const linkedinEs = extractQuotedBullet(
    /-\s+\*\*LinkedIn Nota de Conexión[\s\S]*?\[Script Operativo — ES\][^\n]*:\s*\*?"([^"\n]+)"\*?/,
  );
  const linkedinEn = extractQuotedBullet(
    /-\s+\*\*LinkedIn Nota de Conexión[\s\S]*?\[Operational Script — EN\][^\n]*:\s*\*?"([^"\n]+)"\*?/,
  );

  return {
    day3Es: day3Es ?? DEFAULT_PLAYBOOK_FALLBACKS.day3Es,
    day3En: day3En ?? DEFAULT_PLAYBOOK_FALLBACKS.day3En,
    day7Es: day7Es ?? DEFAULT_PLAYBOOK_FALLBACKS.day7Es,
    day7En: day7En ?? DEFAULT_PLAYBOOK_FALLBACKS.day7En,
    linkedinEs: linkedinEs ?? DEFAULT_PLAYBOOK_FALLBACKS.linkedinEs,
    linkedinEn: linkedinEn ?? DEFAULT_PLAYBOOK_FALLBACKS.linkedinEn,
    touch5EsSubject: DEFAULT_PLAYBOOK_FALLBACKS.touch5EsSubject,
    touch5EsBody: DEFAULT_PLAYBOOK_FALLBACKS.touch5EsBody,
    touch5EnSubject: DEFAULT_PLAYBOOK_FALLBACKS.touch5EnSubject,
    touch5EnBody: DEFAULT_PLAYBOOK_FALLBACKS.touch5EnBody,
  };
}

function parseSprintPack(sprintPath: string): {
  seedLeads: SeedLeadEntry[];
  templatesByCampaign: Map<string, ParsedTemplateEntry[]>;
  touch5Template: ParsedTemplateEntry | null;
} {
  const seedLeads: SeedLeadEntry[] = [];
  const templatesByCampaign = new Map<string, ParsedTemplateEntry[]>();
  let touch5Template: ParsedTemplateEntry | null = null;

  if (!existsSync(sprintPath)) {
    return { seedLeads, templatesByCampaign, touch5Template };
  }

  const md = readFileSync(sprintPath, 'utf8');

  // Parse §2.1 Seed accounts table
  const sec21Match = md.match(/###\s+2\.1[\s\S]*?(?=\n###\s+2\.2|\n---)/);
  if (sec21Match) {
    const lines = sec21Match[0].split('\n');
    for (const line of lines) {
      if (!line.trim().startsWith('|')) continue;
      if (/^\|\s*Track\s*\|/i.test(line) || /^\|\s*[-:]+/.test(line)) continue;
      const cells = line
        .split('|')
        .slice(1, -1)
        .map((c) => c.trim());
      if (cells.length < 5) continue;

      const [trackCol, companyCol, triggerCol, roleCol, notesCol] = cells as [
        string,
        string,
        string,
        string,
        string,
      ];
      const campMatch = trackCol.match(/CAMP-\d{3}/);
      if (!campMatch) continue;
      const campaignId = campMatch[0];

      const isItarRestricted =
        /ALERTA ITAR\/EAR|NO\s+`?Nivel\s*3`?\s*ITAR|PROHIBIDO.*ITAR/i.test(
          `${trackCol} ${notesCol}`,
        );

      const companies = stripMarkdownFormatting(companyCol)
        .split('/')
        .map((c) => c.trim())
        .filter(Boolean);

      const links = [...triggerCol.matchAll(/\[([^\]]+)\]\(([^)]+)\)/g)].map((m) => ({
        title: m[1]!.trim(),
        url: m[2]!.trim(),
      }));

      let buyerRole: BuyerRole = BUYER_ROLES.CHAMPION;
      if (/END_USER/i.test(roleCol) && !/CHAMPION/i.test(roleCol)) {
        buyerRole = BUYER_ROLES.END_USER;
      } else if (/ECONOMIC_BUYER|^EB\b/i.test(roleCol) && !/CHAMPION/i.test(roleCol)) {
        buyerRole = BUYER_ROLES.ECONOMIC_BUYER;
      } else if (/CHANNEL_PARTNER/i.test(roleCol)) {
        buyerRole = BUYER_ROLES.CHANNEL_PARTNER;
      }

      const cleanNotes = stripMarkdownFormatting(notesCol);

      companies.forEach((companyName, idx) => {
        const link = links[idx] ?? links[0] ?? null;
        const triggerText = link
          ? `Hiring: ${link.title}`
          : stripMarkdownFormatting(triggerCol);
        const region = /Europa|Europe|UE\b/i.test(`${companyName} ${cleanNotes}`)
          ? 'EU'
          : 'US';

        seedLeads.push({
          campaignId,
          companyName,
          publicTrigger: triggerText,
          triggerSourceUrl: link?.url ?? null,
          buyerRole,
          region,
          language: LANGUAGES.EN,
          itarEarRestricted: isItarRestricted,
          notes: cleanNotes,
        });
      });
    }
  }

  // Parse §3.1 (CAMP-000) and §3.2 (CAMP-001) templates
  const parseTrackTemplates = (sectionText: string, campaignId: string): ParsedTemplateEntry[] => {
    const entries: ParsedTemplateEntry[] = [];
    const blocks = [...sectionText.matchAll(/####\s+([^\n]+)\n```text\n([\s\S]*?)```/g)];
    for (const block of blocks) {
      const heading = block[1]!;
      const bodyRaw = block[2]!;
      const language: Language = /Español/i.test(heading) ? LANGUAGES.ES : LANGUAGES.EN;
      const isEu = /\bEU\b|CBAM/i.test(heading);
      const parsed = parseCodeBlockSubjectAndBody(bodyRaw);
      entries.push({
        touchNumber: 1,
        dayOffset: 0,
        channel: DISCOVERY_CHANNELS.COLD_EMAIL,
        language,
        cohortTarget: COHORT_TYPES.PRIMARY_ICP,
        subjectTemplate: parsed.subject,
        bodyTemplate: parsed.body,
        requiresTrigger: true,
        allowExternalLinks: false,
        maxWords: 220,
        oceanSuffix: isEu ? 'SUB-2' : undefined,
      });
    }

    const followMatches = [
      ...sectionText.matchAll(
        /-\s+\*\*Día\s+(3|7)\s+\((ES|EN)[^)]*\):\*\*\s*`([^`]+)`/gi,
      ),
    ];
    for (const fm of followMatches) {
      const dayOffset = Number(fm[1]);
      const touchNumber = dayOffset === 3 ? 2 : 3;
      const language = fm[2]!.toUpperCase() === 'ES' ? LANGUAGES.ES : LANGUAGES.EN;
      const body = normalizeTemplatePlaceholders(fm[3]!);
      entries.push({
        touchNumber,
        dayOffset,
        channel: DISCOVERY_CHANNELS.COLD_EMAIL,
        language,
        cohortTarget: COHORT_TYPES.PRIMARY_ICP,
        subjectTemplate:
          language === LANGUAGES.ES ? 'Re: Consulta breve' : 'Re: Quick question',
        bodyTemplate: body,
        requiresTrigger: false,
        allowExternalLinks: false,
        maxWords: 120,
      });
    }

    return entries;
  };

  const track1Section = md.match(/###\s+3\.1[\s\S]*?(?=\n###\s+3\.2)/)?.[0];
  if (track1Section) {
    templatesByCampaign.set('CAMP-000', parseTrackTemplates(track1Section, 'CAMP-000'));
  }

  const track2Section = md.match(/###\s+3\.2[\s\S]*?(?=\n###\s+3\.3)/)?.[0];
  if (track2Section) {
    templatesByCampaign.set('CAMP-001', parseTrackTemplates(track2Section, 'CAMP-001'));
  }

  const sec33 = md.match(/###\s+3\.3[\s\S]*?```text\n([\s\S]*?)```/);
  if (sec33?.[1]) {
    const parsed = parseCodeBlockSubjectAndBody(
      sec33[1].replace(/^Asunto \/ Subject:\s*/m, 'Subject: '),
    );
    touch5Template = {
      touchNumber: 5,
      dayOffset: 1,
      channel: DISCOVERY_CHANNELS.COLD_EMAIL,
      language: LANGUAGES.ES,
      cohortTarget: COHORT_TYPES.PRIMARY_ICP,
      subjectTemplate: parsed.subject,
      bodyTemplate: parsed.body,
      requiresTrigger: false,
      allowExternalLinks: false,
      maxWords: 220,
    };
  }

  return { seedLeads, templatesByCampaign, touch5Template };
}

function parseCampaignSectionTemplates(
  campaignId: string,
  markdown: string,
  fallbacks: PlaybookFallbacks,
): ParsedTemplateEntry[] {
  const entries: ParsedTemplateEntry[] = [];
  const sec3 = markdown.match(/##\s+3\.[\s\S]*?(?=\n##\s+4\.)/)?.[0] ?? '';

  // Cold Email Touch 1 blocks (ES & EN)
  const codeBlocks = [...sec3.matchAll(/####\s+([^\n]+)\n```text\n([\s\S]*?)```/g)];
  for (const block of codeBlocks) {
    const heading = block[1]!;
    const raw = block[2]!;
    const language: Language = /\[Script Operativo — ES\]|ES\b/i.test(heading)
      ? LANGUAGES.ES
      : LANGUAGES.EN;
    const parsed = parseCodeBlockSubjectAndBody(raw);
    entries.push({
      touchNumber: 1,
      dayOffset: 0,
      channel: DISCOVERY_CHANNELS.COLD_EMAIL,
      language,
      cohortTarget: COHORT_TYPES.PRIMARY_ICP,
      subjectTemplate: parsed.subject,
      bodyTemplate: parsed.body,
      requiresTrigger: true,
      allowExternalLinks: false,
      maxWords: 220,
    });
  }

  // Fallback for generic template-based campaigns using blockquote scripts
  if (entries.length === 0) {
    const esSubj = extractRegexGroup(sec3, /###\s+Ángulo Outbound[\s\S]*?\*\*Asunto:\*\*\s*(.+)/);
    const esBody = extractRegexGroup(sec3, /###\s+Ángulo Outbound[\s\S]*?\*\*Cuerpo[^:]*:\*\*\s*\n\s*>\s*(.+)/);
    if (esSubj && esBody) {
      entries.push({
        touchNumber: 1,
        dayOffset: 0,
        channel: DISCOVERY_CHANNELS.COLD_EMAIL,
        language: LANGUAGES.ES,
        cohortTarget: COHORT_TYPES.PRIMARY_ICP,
        subjectTemplate: normalizeTemplatePlaceholders(stripMarkdownFormatting(esSubj)),
        bodyTemplate: normalizeTemplatePlaceholders(stripMarkdownFormatting(esBody)),
        requiresTrigger: true,
        allowExternalLinks: false,
        maxWords: 220,
      });
    }
    const enSubj = extractRegexGroup(sec3, /###\s+Outbound Angle[\s\S]*?\*\*Subject:\*\*\s*(.+)/);
    const enBody = extractRegexGroup(sec3, /###\s+Outbound Angle[\s\S]*?\*\*Body[^:]*:\*\*\s*\n\s*>\s*(.+)/);
    if (enSubj && enBody) {
      entries.push({
        touchNumber: 1,
        dayOffset: 0,
        channel: DISCOVERY_CHANNELS.COLD_EMAIL,
        language: LANGUAGES.EN,
        cohortTarget: COHORT_TYPES.PRIMARY_ICP,
        subjectTemplate: normalizeTemplatePlaceholders(stripMarkdownFormatting(enSubj)),
        bodyTemplate: normalizeTemplatePlaceholders(stripMarkdownFormatting(enBody)),
        requiresTrigger: true,
        allowExternalLinks: false,
        maxWords: 220,
      });
    }
  }

  // LinkedIn Touch 4 (Day 14 alternate channel)
  const liEsMatch =
    sec3.match(/\*\*Nota de conexión `\[Script Operativo — ES\]`:\*\*\s*\n\s*`([^`]+)`/i) ??
    sec3.match(/\*\*LinkedIn Conexión[^\n]*\(`ES`\):\*\*\s*`([^`]+)`/i);
  const liEnMatch =
    sec3.match(/\*\*Nota de conexión `\[Operational Script — EN\]`:\*\*\s*\n\s*`([^`]+)`/i) ??
    sec3.match(/\*\*LinkedIn Conexión[^\n]*\(`EN`\):\*\*\s*`([^`]+)`/i);

  entries.push({
    touchNumber: 4,
    dayOffset: 14,
    channel: DISCOVERY_CHANNELS.LINKEDIN,
    language: LANGUAGES.ES,
    cohortTarget: COHORT_TYPES.PRIMARY_ICP,
    subjectTemplate: '',
    bodyTemplate: liEsMatch?.[1]
      ? normalizeTemplatePlaceholders(liEsMatch[1])
      : fallbacks.linkedinEs,
    requiresTrigger: true,
    allowExternalLinks: false,
    maxWords: 80,
  });

  entries.push({
    touchNumber: 4,
    dayOffset: 14,
    channel: DISCOVERY_CHANNELS.LINKEDIN,
    language: LANGUAGES.EN,
    cohortTarget: COHORT_TYPES.PRIMARY_ICP,
    subjectTemplate: '',
    bodyTemplate: liEnMatch?.[1]
      ? normalizeTemplatePlaceholders(liEnMatch[1])
      : fallbacks.linkedinEn,
    requiresTrigger: true,
    allowExternalLinks: false,
    maxWords: 80,
  });

  // CHANNEL_PARTNER Cold Email (present on CAMP-001, CAMP-002, CAMP-003; absent on CAMP-000 & CAMP-004)
  const partnerMatch = sec3.match(
    /-\s+\*\*Cold Email `CHANNEL_PARTNER`[^\n]*`(ES|EN)`\):\*\*\s*\n\s*```text\n([\s\S]*?)```/i,
  );
  if (partnerMatch?.[1] && partnerMatch[2]) {
    const lang = partnerMatch[1].toUpperCase() === 'ES' ? LANGUAGES.ES : LANGUAGES.EN;
    const dedented = partnerMatch[2].replace(/^[ \t]{2}/gm, '');
    const parsed = parseCodeBlockSubjectAndBody(dedented);
    entries.push({
      touchNumber: 1,
      dayOffset: 0,
      channel: DISCOVERY_CHANNELS.COLD_EMAIL,
      language: lang,
      cohortTarget: COHORT_TYPES.CHANNEL_PARTNER,
      subjectTemplate: parsed.subject,
      bodyTemplate: parsed.body,
      requiresTrigger: false,
      allowExternalLinks: false,
      maxWords: 180,
    });
  }

  // Fallback Day 3 (Touch 2) & Day 7 (Touch 3) from Playbook §5.4 if campaign doesn't specify them
  if (campaignId !== 'CAMP-000' && campaignId !== 'CAMP-001') {
    entries.push(
      {
        touchNumber: 2,
        dayOffset: 3,
        channel: DISCOVERY_CHANNELS.COLD_EMAIL,
        language: LANGUAGES.ES,
        cohortTarget: COHORT_TYPES.PRIMARY_ICP,
        subjectTemplate: 'Re: Consulta breve',
        bodyTemplate: fallbacks.day3Es,
        requiresTrigger: false,
        allowExternalLinks: false,
        maxWords: 120,
      },
      {
        touchNumber: 2,
        dayOffset: 3,
        channel: DISCOVERY_CHANNELS.COLD_EMAIL,
        language: LANGUAGES.EN,
        cohortTarget: COHORT_TYPES.PRIMARY_ICP,
        subjectTemplate: 'Re: Quick question',
        bodyTemplate: fallbacks.day3En,
        requiresTrigger: false,
        allowExternalLinks: false,
        maxWords: 120,
      },
      {
        touchNumber: 3,
        dayOffset: 7,
        channel: DISCOVERY_CHANNELS.COLD_EMAIL,
        language: LANGUAGES.ES,
        cohortTarget: COHORT_TYPES.PRIMARY_ICP,
        subjectTemplate: 'Re: Consulta breve',
        bodyTemplate: fallbacks.day7Es,
        requiresTrigger: false,
        allowExternalLinks: false,
        maxWords: 140,
      },
      {
        touchNumber: 3,
        dayOffset: 7,
        channel: DISCOVERY_CHANNELS.COLD_EMAIL,
        language: LANGUAGES.EN,
        cohortTarget: COHORT_TYPES.PRIMARY_ICP,
        subjectTemplate: 'Re: Quick question',
        bodyTemplate: fallbacks.day7En,
        requiresTrigger: false,
        allowExternalLinks: false,
        maxWords: 140,
      },
    );
  }

  // Touch 5 Post-call "Ask for 2 Intros" (ES + EN)
  entries.push(
    {
      touchNumber: 5,
      dayOffset: 1,
      channel: DISCOVERY_CHANNELS.COLD_EMAIL,
      language: LANGUAGES.ES,
      cohortTarget: COHORT_TYPES.PRIMARY_ICP,
      subjectTemplate: fallbacks.touch5EsSubject,
      bodyTemplate: fallbacks.touch5EsBody,
      requiresTrigger: false,
      allowExternalLinks: false,
      maxWords: 220,
    },
    {
      touchNumber: 5,
      dayOffset: 1,
      channel: DISCOVERY_CHANNELS.COLD_EMAIL,
      language: LANGUAGES.EN,
      cohortTarget: COHORT_TYPES.PRIMARY_ICP,
      subjectTemplate: fallbacks.touch5EnSubject,
      bodyTemplate: fallbacks.touch5EnBody,
      requiresTrigger: false,
      allowExternalLinks: false,
      maxWords: 220,
    },
  );

  return entries;
}

function buildInitialOceansForCampaign(
  campaignId: string,
  markdown: string,
  wedgeSummary: string,
  targetAcvUsd: number | null,
): Array<{
  id: string;
  parentId: string | null;
  name: string;
  level: OceanLevel;
  status: OceanStatus;
  regionScope: string[];
  languages: Language[];
  narrowingRationale: string;
  estimatedAccounts: number | null;
}> {
  const broadId = `OCN-${campaignId}-BROAD`;
  const results: Array<{
    id: string;
    parentId: string | null;
    name: string;
    level: OceanLevel;
    status: OceanStatus;
    regionScope: string[];
    languages: Language[];
    narrowingRationale: string;
    estimatedAccounts: number | null;
  }> = [
    {
      id: broadId,
      parentId: null,
      name: `${campaignId} Broad Discovery Market`,
      level: OCEAN_LEVELS.BROAD_OCEAN,
      status: OCEAN_STATUSES.EXPLORING,
      regionScope: ['US', 'MX', 'EU', 'LATAM'],
      languages: [LANGUAGES.ES, LANGUAGES.EN],
      narrowingRationale: wedgeSummary || 'Initial broad discovery universe before narrowing.',
      estimatedAccounts: null,
    },
  ];

  if (campaignId === 'CAMP-000') {
    const clusterRows = [
      ...markdown.matchAll(/\|\s*\*\*(Clúster \d+:[^*]+)\*\*\s*(?:_\([^)]+\)_)?\s*\|/g),
    ];
    if (clusterRows.length > 0) {
      clusterRows.forEach((m, idx) => {
        results.push({
          id: `OCN-${campaignId}-SUB-${idx + 1}`,
          parentId: broadId,
          name: stripMarkdownFormatting(m[1]!),
          level: OCEAN_LEVELS.SUB_SEGMENT,
          status: OCEAN_STATUSES.EXPLORING,
          regionScope: ['US', 'MX', 'ES'],
          languages: [LANGUAGES.ES, LANGUAGES.EN],
          narrowingRationale: `Mode A exploratory cluster ${idx + 1} with high visible operational P&L spend.`,
          estimatedAccounts: null,
        });
      });
    }
  } else if (campaignId === 'CAMP-001') {
    results.push(
      {
        id: `OCN-${campaignId}-SUB-1`,
        parentId: broadId,
        name: 'US & Mexico USMCA / Anexo 24 Mid-Market IORs',
        level: OCEAN_LEVELS.SUB_SEGMENT,
        status: OCEAN_STATUSES.EXPLORING,
        regionScope: ['US', 'MX'],
        languages: [LANGUAGES.EN, LANGUAGES.ES],
        narrowingRationale: 'Cross-border BOM/origin/Drawback exposure under 19 U.S.C. § 1592 & T-MEC.',
        estimatedAccounts: null,
      },
      {
        id: `OCN-${campaignId}-SUB-2`,
        parentId: broadId,
        name: 'EU Importers (>50t CBAM / CN-Code BOM Tracking)',
        level: OCEAN_LEVELS.SUB_SEGMENT,
        status: OCEAN_STATUSES.EXPLORING,
        regionScope: ['EU', 'ES'],
        languages: [LANGUAGES.EN, LANGUAGES.ES],
        narrowingRationale: '2026 Authorized Declarant CBAM >50t BOM-to-CN compliance urgency.',
        estimatedAccounts: null,
      },
    );
  } else if (campaignId === 'CAMP-002') {
    results.push(
      {
        id: `OCN-${campaignId}-SUB-1`,
        parentId: broadId,
        name: 'EU & LatAm SAP ECC 6.0 Mid-Market (>500 Z Objects)',
        level: OCEAN_LEVELS.SUB_SEGMENT,
        status: OCEAN_STATUSES.EXPLORING,
        regionScope: ['EU', 'LATAM', 'ES'],
        languages: [LANGUAGES.EN, LANGUAGES.ES],
        narrowingRationale: 'SAP ECC 6.0 landscapes deprioritized by Big 4 needing SOX BSEG->ACDOCA parity.',
        estimatedAccounts: null,
      },
      {
        id: `OCN-${campaignId}-SUB-2`,
        parentId: broadId,
        name: 'US & UK SAP ECC 6.0 Enterprise Finance/IT',
        level: OCEAN_LEVELS.SUB_SEGMENT,
        status: OCEAN_STATUSES.EXPLORING,
        regionScope: ['US', 'UK'],
        languages: [LANGUAGES.EN],
        narrowingRationale: 'SOX financial parity + SAP Digital Access license optimization.',
        estimatedAccounts: null,
      },
    );
  } else if (campaignId === 'CAMP-003') {
    results.push(
      {
        id: `OCN-${campaignId}-SUB-1`,
        parentId: broadId,
        name: 'US Phase II/III Biotechs Outside IQVIA-Veeva Bundle',
        level: OCEAN_LEVELS.SUB_SEGMENT,
        status: OCEAN_STATUSES.EXPLORING,
        regionScope: ['US'],
        languages: [LANGUAGES.EN],
        narrowingRationale: '15-80 active sites on ClinicalTrials.gov needing fixed-price FSP SSU/eTMF QC.',
        estimatedAccounts: null,
      },
      {
        id: `OCN-${campaignId}-SUB-2`,
        parentId: broadId,
        name: 'EU/ES Multi-Country Phase II/III Sponsors (EU CTIS)',
        level: OCEAN_LEVELS.SUB_SEGMENT,
        status: OCEAN_STATUSES.EXPLORING,
        regionScope: ['EU', 'ES'],
        languages: [LANGUAGES.EN, LANGUAGES.ES],
        narrowingRationale: 'EU CTR/CTIS multi-country start-up and eTMF QC shadow-tracker replacement.',
        estimatedAccounts: null,
      },
    );
  } else if (campaignId === 'CAMP-004') {
    results.push(
      {
        id: `OCN-${campaignId}-SUB-1`,
        parentId: broadId,
        name: 'US & Mexico Tier-2/3 Precision CNC & Sheet Metal (AS9102/PPAP)',
        level: OCEAN_LEVELS.SUB_SEGMENT,
        status: OCEAN_STATUSES.EXPLORING,
        regionScope: ['US', 'MX'],
        languages: [LANGUAGES.EN, LANGUAGES.ES],
        narrowingRationale: 'Nearshoring multi-plant Tier-2/3 suppliers with AS9102 FAI / PPAP pain.',
        estimatedAccounts: null,
      },
      {
        id: `OCN-${campaignId}-SUB-2`,
        parentId: broadId,
        name: 'EU Mittelstand & Industrial Quality Suppliers (PPAP/CBAM)',
        level: OCEAN_LEVELS.SUB_SEGMENT,
        status: OCEAN_STATUSES.EXPLORING,
        regionScope: ['EU', 'ES'],
        languages: [LANGUAGES.EN, LANGUAGES.ES],
        narrowingRationale: 'European multi-plant precision manufacturing facing GD&T + PPAP + CBAM.',
        estimatedAccounts: null,
      },
    );
  } else {
    results.push({
      id: `OCN-${campaignId}-SUB-1`,
      parentId: broadId,
      name: `${campaignId} Primary Sub-Segment`,
      level: OCEAN_LEVELS.SUB_SEGMENT,
      status: OCEAN_STATUSES.EXPLORING,
      regionScope: ['US', 'EU'],
      languages: [LANGUAGES.EN, LANGUAGES.ES],
      narrowingRationale: 'Default sub-segment extracted from campaign markdown.',
      estimatedAccounts: null,
    });
  }

  return results.map((o) => ({
    ...o,
    // Keep targetAcvUsd aligned with campaign lower bound
    targetAcvUsd,
  }));
}

export function importDiscoveryDirectory(
  db: DatabaseSync,
  discoveryRootPath: string,
): ImportSummary {
  const root = resolve(discoveryRootPath);
  if (!existsSync(root)) {
    throw new Error(`Discovery directory does not exist: ${root}`);
  }

  const campaignsDir = join(root, 'campaigns');
  if (!existsSync(campaignsDir)) {
    throw new Error(`Missing campaigns directory inside discovery root: ${campaignsDir}`);
  }

  const campFiles = readdirSync(campaignsDir)
    .filter((file) => /^CAMP-\d{3}.*\.md$/i.test(file))
    .sort();

  const playbookPath = join(root, 'frameworks', 'COLD_OUTBOUND_AND_RECRUITING_PLAYBOOK.md');
  const sprintPath = join(campaignsDir, 'SPRINT-01-OUTBOUND-PACK.md');

  const fallbacks = parsePlaybookFallbacks(playbookPath);
  const sprintData = parseSprintPack(sprintPath);

  const summary: ImportSummary = {
    source: root,
    campaignsImported: 0,
    oceansImported: 0,
    leadsImported: 0,
    templatesImported: 0,
    interviewsImported: 0,
    experimentsImported: 0,
    domainsImported: 0,
    mailboxesImported: 0,
    suppressionsImported: 0,
    warnings: [],
  };

  if (!existsSync(playbookPath)) {
    summary.warnings.push(`Playbook not found at ${playbookPath}; used built-in fallback copy.`);
  }

  withImmediateTransaction(db, () => {
    const campaignOceanMap = new Map<string, string[]>();

    for (const fileName of campFiles) {
      const fullPath = join(campaignsDir, fileName);
      const md = readFileSync(fullPath, 'utf8');
      const idMatch = fileName.match(/^(CAMP-\d{3})/i);
      const campaignId = idMatch ? idMatch[1]!.toUpperCase() : slugify(fileName).toUpperCase();

      const meta = extractCampaignMetadata(campaignId, md, fullPath);
      upsertCampaign(db, meta);
      summary.campaignsImported += 1;

      const initialOceans = buildInitialOceansForCampaign(
        campaignId,
        md,
        meta.wedgeSummary,
        meta.targetAcvMinUsd,
      );
      const oceanIds: string[] = [];
      for (const oceanInput of initialOceans) {
        upsertOcean(db, {
          id: oceanInput.id,
          parentId: oceanInput.parentId,
          campaignId,
          name: oceanInput.name,
          level: oceanInput.level,
          status: oceanInput.status,
          regionScope: oceanInput.regionScope,
          languages: oceanInput.languages,
          narrowingRationale: oceanInput.narrowingRationale,
          targetAcvUsd: meta.targetAcvMinUsd,
          estimatedAccounts: oceanInput.estimatedAccounts,
        });
        oceanIds.push(oceanInput.id);
        summary.oceansImported += 1;
      }
      campaignOceanMap.set(campaignId, oceanIds);

      // Build templates for campaign (prefer SPRINT-01 for CAMP-000/001 Touch 1-3, plus CAMP-XXX LinkedIn & Partner, plus Playbook fallbacks)
      const parsedFromCamp = parseCampaignSectionTemplates(campaignId, md, fallbacks);
      const sprintTemplates = sprintData.templatesByCampaign.get(campaignId) ?? [];

      const mergedTemplates: ParsedTemplateEntry[] = [];
      const seenKeys = new Set<string>();

      const addTemplate = (tpl: ParsedTemplateEntry) => {
        const key = `${tpl.touchNumber}:${tpl.channel}:${tpl.language}:${tpl.cohortTarget}:${tpl.oceanSuffix ?? 'ALL'}`;
        if (seenKeys.has(key)) return;
        seenKeys.add(key);
        mergedTemplates.push(tpl);
      };

      for (const tpl of sprintTemplates) {
        addTemplate(tpl);
      }
      for (const tpl of parsedFromCamp) {
        addTemplate(tpl);
      }
      if (sprintData.touch5Template) {
        addTemplate(sprintData.touch5Template);
      }

      for (const tpl of mergedTemplates) {
        const oceanId = tpl.oceanSuffix ? `OCN-${campaignId}-${tpl.oceanSuffix}` : null;
        const tplId = `TPL-${campaignId}-T${tpl.touchNumber}-${tpl.channel}-${tpl.language}-${tpl.cohortTarget}${tpl.oceanSuffix ? `-${tpl.oceanSuffix}` : ''}`;
        upsertSequenceTemplate(db, {
          id: tplId,
          campaignId,
          oceanId,
          touchNumber: tpl.touchNumber,
          dayOffset: tpl.dayOffset,
          channel: tpl.channel,
          language: tpl.language,
          cohortTarget: tpl.cohortTarget,
          subjectTemplate: tpl.subjectTemplate,
          bodyTemplate: tpl.bodyTemplate,
          requiresTrigger: tpl.requiresTrigger,
          allowExternalLinks: tpl.allowExternalLinks,
          maxWords: tpl.maxWords,
        });
        summary.templatesImported += 1;
      }
    }

    // Import SPRINT-01 §2.1 seed leads
    for (const seed of sprintData.seedLeads) {
      const oceanIds = campaignOceanMap.get(seed.campaignId) ?? [];
      if (oceanIds.length === 0) {
        summary.warnings.push(
          `Skipped seed account ${seed.companyName}: campaign ${seed.campaignId} was not imported.`,
        );
        continue;
      }
      let targetOceanId = `OCN-${seed.campaignId}-SUB-1`;
      if (seed.campaignId === 'CAMP-001' && seed.region === 'EU') {
        targetOceanId = `OCN-${seed.campaignId}-SUB-2`;
      }
      if (!oceanIds.includes(targetOceanId)) {
        targetOceanId = oceanIds[0]!;
      }

      const leadId = `SEED-${seed.campaignId}-${slugify(seed.companyName)}`;
      upsertLead(db, {
        id: leadId,
        campaignId: seed.campaignId,
        oceanId: targetOceanId,
        companyName: seed.companyName,
        region: seed.region,
        language: seed.language,
        contactName: null,
        contactFirstName: null,
        contactEmail: null,
        buyerRole: seed.buyerRole,
        channel: DISCOVERY_CHANNELS.COLD_EMAIL,
        publicTrigger: seed.publicTrigger,
        triggerSourceUrl: seed.triggerSourceUrl,
        triggerVerifiedAt: '2026-12-08T00:00:00.000Z',
        itarEarRestricted: seed.itarEarRestricted,
        icpTags: seed.itarEarRestricted ? ['itar_ear_interview_only', 'seed_2026_12_08'] : ['seed_2026_12_08'],
        notes: seed.notes,
      });
      summary.leadsImported += 1;
    }

    appendAuditLog(db, {
      eventType: 'DISCOVERY_DIRECTORY_IMPORTED',
      actor: 'discovery-importer',
      entityType: 'workspace',
      entityId: root,
      payload: { ...summary },
    });
  });

  return summary;
}

interface SamplePackPayload {
  domains?: Array<{
    id?: string;
    domain: string;
    isPrimaryCorporateDomain?: boolean;
    isFreeWebmail?: boolean;
    spfVerified?: boolean;
    dkimVerified?: boolean;
    dmarcVerified?: boolean;
    dailyDomainLimit?: number;
    warmupStageDay?: number;
    physicalAddress?: string;
    status?: DomainStatus;
  }>;
  mailboxes?: Array<{
    id?: string;
    domainId?: string;
    domain?: string;
    emailAddress: string;
    displayName?: string;
    senderIdentityLine?: string;
    providerType?: TransportProvider;
    dailyLimit?: number;
    hourlyLimit?: number;
    minJitterSeconds?: number;
    maxJitterSeconds?: number;
    warmupEnabled?: boolean;
    status?: MailboxStatus;
  }>;
  campaigns?: Array<{
    id: string;
    name: string;
    mode: CampaignMode;
    status?: CampaignStatus;
    linkedIdeaId?: string | null;
    linkedProblemId?: string | null;
    linkedHypothesisId?: string | null;
    wedgeSummary?: string;
    redTeamProhibitions?: string[];
    targetAcvMinUsd?: number | null;
    targetAcvMaxUsd?: number | null;
    targetPrimaryN?: number;
    targetPartnerN?: number;
    minRegions?: number;
    scorecardOverrides?: ScorecardOverrides | null;
  }>;
  oceans?: Array<{
    id: string;
    parentId?: string | null;
    campaignId: string;
    name: string;
    level: OceanLevel;
    status?: OceanStatus;
    regionScope?: string[];
    languages?: Language[];
    icpCriteria?: Record<string, unknown>;
    antiPatterns?: string[];
    narrowingRationale?: string;
    targetAcvUsd?: number | null;
    estimatedAccounts?: number | null;
  }>;
  leads?: Array<{
    id: string;
    campaignId: string;
    oceanId?: string | null;
    companyName: string;
    companyDomain?: string | null;
    companySizeEmployees?: number | null;
    companyRevenueBand?: string | null;
    region?: string;
    language?: Language;
    contactName?: string | null;
    contactFirstName?: string | null;
    contactTitle?: string;
    contactEmail?: string | null;
    linkedinUrl?: string | null;
    buyerRole: BuyerRole;
    channel?: DiscoveryChannel;
    publicTrigger?: string;
    triggerSourceUrl?: string | null;
    minedJargon?: string | null;
    itarEarRestricted?: boolean;
    phiPresent?: boolean;
    stage?: LeadStage;
    icpTags?: string[];
    notes?: string;
  }>;
  templates?: Array<{
    id: string;
    campaignId: string;
    oceanId?: string | null;
    touchNumber: number;
    dayOffset?: number;
    channel: DiscoveryChannel;
    language: Language;
    cohortTarget?: CohortType;
    subjectTemplate?: string;
    bodyTemplate: string;
    requiresTrigger?: boolean;
    allowExternalLinks?: boolean;
    maxWords?: number;
  }>;
  interviews?: Array<{
    id?: string;
    campaignId: string;
    oceanId?: string | null;
    leadId?: string | null;
    interviewDate?: string;
    language: Language;
    region: string;
    channel: DiscoveryChannel;
    buyerRole: BuyerRole;
    signalVerdict: SignalVerdict;
    painScore: number;
    commitmentLevel: number;
    statusQuoAnnualCostUsd?: number | null;
    weeklyHoursBurned?: number | null;
    incumbentSufficient?: boolean;
    lastIncident90d?: boolean;
    verbatimQuotes?: string[];
    shorthandNotes?: string;
    introsPromisedCount?: number;
  }>;
  experiments?: Array<{
    id: string;
    campaignId: string;
    leadId?: string | null;
    experimentType: ExperimentType;
    mutualNdaSigned?: boolean;
    itarEarCleared?: boolean;
    phiCleared?: boolean;
    zeroPublicLlmVerified?: boolean;
    retentionPurgeDueAt?: string | null;
    purgedAt?: string | null;
    humanHoursSpent?: number | null;
    projectedGrossMarginPct?: number | null;
    successMetricPassed?: boolean;
    status?: ExperimentStatus;
    summary?: string;
  }>;
  suppressions?: Array<{
    email: string;
    domain?: string;
    reason: SuppressionReason;
    sourceText?: string;
  }>;
}

export function importSamplePack(db: DatabaseSync, samplePath: string): ImportSummary {
  const fullPath = resolve(samplePath);
  if (!existsSync(fullPath)) {
    throw new Error(`Sample pack file not found: ${fullPath}`);
  }

  const raw = readFileSync(fullPath, 'utf8');
  const payload = JSON.parse(raw) as SamplePackPayload;

  const summary: ImportSummary = {
    source: fullPath,
    campaignsImported: 0,
    oceansImported: 0,
    leadsImported: 0,
    templatesImported: 0,
    interviewsImported: 0,
    experimentsImported: 0,
    domainsImported: 0,
    mailboxesImported: 0,
    suppressionsImported: 0,
    warnings: [],
  };

  withImmediateTransaction(db, () => {
    const domainIdByName = new Map<string, string>();
    for (const dom of payload.domains ?? []) {
      const savedDom = upsertSenderDomain(db, dom);
      domainIdByName.set(savedDom.domain, savedDom.id);
      summary.domainsImported += 1;
    }

    for (const mbx of payload.mailboxes ?? []) {
      const resolvedDomainId =
        mbx.domainId ?? (mbx.domain ? domainIdByName.get(mbx.domain.trim().toLowerCase()) : undefined);
      if (!resolvedDomainId) {
        summary.warnings.push(`Mailbox ${mbx.emailAddress} skipped: missing domainId.`);
        continue;
      }
      upsertSenderMailbox(db, {
        ...mbx,
        domainId: resolvedDomainId,
      });
      summary.mailboxesImported += 1;
    }

    for (const camp of payload.campaigns ?? []) {
      upsertCampaign(db, {
        ...camp,
        sourceMarkdownPath: fullPath,
      });
      summary.campaignsImported += 1;
    }

    for (const ocean of payload.oceans ?? []) {
      upsertOcean(db, ocean);
      summary.oceansImported += 1;
    }

    for (const lead of payload.leads ?? []) {
      upsertLead(db, lead);
      summary.leadsImported += 1;
    }

    for (const tpl of payload.templates ?? []) {
      upsertSequenceTemplate(db, tpl);
      summary.templatesImported += 1;
    }

    for (const interview of payload.interviews ?? []) {
      const existing = interview.id
        ? db.prepare('SELECT 1 AS hit FROM interviews WHERE id = ?').get(interview.id)
        : undefined;
      if (existing) continue;
      const createInterviewStmt = db.prepare(
        `INSERT INTO interviews (
          id, campaign_id, ocean_id, lead_id, interview_date, language, region, channel,
          buyer_role, signal_verdict, pain_score, commitment_level, status_quo_annual_cost_usd,
          weekly_hours_burned, incumbent_sufficient, recording_bot_used, pitched_before_blind_window,
          last_incident_90d, verbatim_quotes_json, shorthand_notes, intros_promised_count, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      const now = new Date().toISOString();
      createInterviewStmt.run(
        interview.id ?? `INT-SMP-${summary.interviewsImported + 1}`,
        interview.campaignId,
        interview.oceanId ?? null,
        interview.leadId ?? null,
        interview.interviewDate ?? now,
        interview.language,
        interview.region,
        interview.channel,
        interview.buyerRole,
        interview.signalVerdict,
        interview.painScore,
        interview.commitmentLevel,
        interview.statusQuoAnnualCostUsd ?? null,
        interview.weeklyHoursBurned ?? null,
        interview.incumbentSufficient ? 1 : 0,
        0,
        0,
        interview.lastIncident90d ? 1 : 0,
        JSON.stringify(interview.verbatimQuotes ?? []),
        interview.shorthandNotes ?? '',
        interview.introsPromisedCount ?? 0,
        now,
      );
      summary.interviewsImported += 1;
    }

    for (const exp of payload.experiments ?? []) {
      upsertExperiment(db, exp);
      summary.experimentsImported += 1;
    }

    for (const sup of payload.suppressions ?? []) {
      db.prepare(
        `INSERT INTO suppression_list (id, email_normalized, domain_normalized, reason, source_text, lead_id, created_at)
         VALUES (?, ?, ?, ?, ?, NULL, ?)
         ON CONFLICT(email_normalized) DO NOTHING`,
      ).run(
        `SUP-${slugify(sup.email)}`,
        sup.email.trim().toLowerCase(),
        (sup.domain ?? sup.email.split('@')[1] ?? '').trim().toLowerCase(),
        sup.reason,
        sup.sourceText ?? '',
        new Date().toISOString(),
      );
      summary.suppressionsImported += 1;
    }

    appendAuditLog(db, {
      eventType: 'SAMPLE_PACK_IMPORTED',
      actor: 'discovery-importer',
      entityType: 'sample_pack',
      entityId: fullPath,
      payload: { ...summary },
    });
  });

  return summary;
}
