import type {
  BuyerRole,
  CampaignMode,
  DiscoveryChannel,
  ExperimentStatus,
  ExperimentType,
  Language,
  LeadStage,
  OceanLevel,
  ScorecardVerdict,
  SignalVerdict,
  SuppressionReason,
  TouchStatus,
} from './types'

export type NavSection =
  | 'leads'
  | 'overview'
  | 'sequences'
  | 'oceans'
  | 'interviews'
  | 'compliance'

export const I18N = {
  ES: {
    appName: 'Discovery CRM',
    appSubtitle: 'Validación Global-Day-0',
    navLabel: 'Navegación principal',
    mobileBarLabel: 'Navegación rápida',
    openMenu: 'Abrir menú',
    closeMenu: 'Cerrar menú',
    collapseSidebar: 'Contraer barra lateral',
    expandSidebar: 'Expandir barra lateral',
    themeLight: 'Modo claro',
    themeDark: 'Modo oscuro',
    switchToDark: 'Cambiar a modo oscuro',
    switchToLight: 'Cambiar a modo claro',
    languageLabel: 'Idioma de interfaz',
    moreLabel: 'Más',
    campaignSelector: 'Campaña activa',
    refresh: 'Actualizar',
    loading: 'Sincronizando datos…',
    noCampaign: 'No hay campañas cargadas en la base SQLite.',
    transportSafe: 'Dry Run · Cero envíos reales',
    transportShort: 'Dry Run activo',
    overdueAlert: (n: number) =>
      `${n} experimento(s) NDA vencido(s) de purga a 30 días`,
    nav: {
      leads: 'Inbox Leads',
      overview: 'Scorecard',
      sequences: 'Secuencias',
      oceans: 'Océanos',
      interviews: 'Entrevistas & NDA',
      compliance: 'Compliance',
    },
    navShort: {
      leads: 'Inbox',
      overview: 'Scorecard',
      sequences: 'Secuencias',
      oceans: 'Océanos',
      interviews: 'Entrevistas',
      compliance: 'Compliance',
    },
    workflow: {
      all: 'Todos',
      sourced: 'Sourced',
      touch14: 'Touch 1–4',
      replied: 'Replied',
      interviews: 'Entrevistas',
      nda: 'Nivel-3 NDA',
    },
    overview: {
      title: 'Scorecard & Checkpoint',
      subtitle:
        'Señal empírica Mom Test, separación de cohortes y puertas de decisión Go, Hold o Kill.',
      kpiValidN: 'Entrevistas válidas (Primary ICP)',
      kpiPain4: 'Dolor severo (4–5 / 5)',
      kpiStatusQuo: 'Mediana Status Quo ($/año)',
      kpiLevel3: 'Compromisos Nivel 3–5',
      kpiLevel45: 'Nivel 4–5 (Carta / Pago)',
      kpiRegions: 'Regiones cubiertas',
      verdictLabel: 'Veredicto actual',
      checkpointLabel: 'Checkpoint',
      modeLabel: 'Modo',
      acvTarget: 'ACV objetivo',
      endUserHold:
        'Hold activo: señal concentrada solo en End-Users sin evidencia de Champion ni Economic Buyer.',
      reasonsTitle: 'Diagnóstico del motor de reglas',
      prohibitionsTitle: 'Guardrails Red-Team (Wave 3)',
      partnerTitle: 'Cohorte Canal / Partner (Aislada del denominador primario)',
      excludedTitle: 'Entrevistas excluidas por contaminación',
      contaminated: 'Contaminadas',
      warmFavor: 'Favor cercano',
      outOfIcp: 'Fuera de ICP',
      experimentsSummary: 'Experimentos Nivel-3 NDA',
      funnelSnapshot: 'Pulso del embudo',
      sourced: 'Sourced',
      contacted: 'Contactados',
      replied: 'Respondieron',
      optedOut: 'Opt-out',
      bounced: 'Rebotes',
      noProhibitions: 'Sin restricciones adicionales registradas.',
    },
    oceans: {
      title: 'Embudo de Acotación de Océanos',
      subtitle:
        'Reduce progresivamente de Broad Ocean a Sub-Segment, Wedge Cohort y Sniper Batch con trazabilidad.',
      narrowBtn: 'Acotar océano',
      empty: 'Esta campaña aún no tiene océanos definidos.',
      accountsEst: 'Cuentas est.',
      leadsAssigned: 'Prospectos',
      rationale: 'Criterio de acotación',
      regions: 'Regiones',
      languages: 'Idiomas',
      dialogTitle: 'Acotar océano en nueva cohorte',
      dialogDesc:
        'Mueve automáticamente prospectos coincidentes del océano padre al nuevo segmento.',
      parentOcean: 'Océano padre',
      newName: 'Nombre del nuevo segmento',
      level: 'Nivel del embudo',
      rationaleLabel: 'Justificación basada en señal',
      regionsCsv: 'Regiones (CSV, ej. US, DE, MX)',
      tagsCsv: 'Tags ICP requeridos (CSV)',
      minEmp: 'Empleados mín.',
      maxEmp: 'Empleados máx.',
      excludeItar: 'Excluir cuentas con restricción ITAR/EAR',
      excludePhi: 'Excluir cuentas con PHI / HIPAA',
      submit: 'Crear cohorte y reasignar',
      cancel: 'Cancelar',
    },
    leads: {
      title: 'Inbox Leads',
      subtitle:
        'Prospectos Sniper con trigger público verificado, rol económico y guardas de compliance.',
      addBtn: 'Nuevo prospecto',
      searchPlaceholder: 'Buscar empresa, contacto o trigger…',
      filterStage: 'Etapa',
      filterRole: 'Rol comprador',
      filterLang: 'Idioma',
      all: 'Todos',
      empty: 'No hay prospectos que coincidan con el filtro.',
      selectPrompt: 'Selecciona un prospecto para ver su contexto y acciones.',
      backToList: 'Volver a la lista',
      tabContext: 'Contexto',
      tabTouch1: 'Touch 1',
      tabMomTest: 'Mom Test',
      triggerLabel: 'Trigger público verificado',
      jargonLabel: 'Jerga del cliente',
      notesLabel: 'Notas de investigación',
      painMetric: 'Dolor',
      statusQuoMetric: 'Status Quo',
      commitMetric: 'Compromiso',
      noInterviewYet: 'Sin entrevistas registradas para este prospecto.',
      noTouchPreview: 'Sin plantilla o buzón disponible para previsualizar.',
      dispatchTouch1: 'Despachar Touch 1',
      openInSequences: 'Abrir en Secuencias',
      quickCompose: 'Redactar Touch',
      quickInterview: 'Registrar entrevista',
      itarRestricted: 'ITAR/EAR restringido',
      phiRestricted: 'Contiene PHI',
      dialogTitle: 'Registrar prospecto Sniper',
      dialogDesc:
        'Todo contacto cold-email requiere trigger público verificable y clasificación de buyer role.',
      companyName: 'Empresa',
      contactName: 'Nombre completo',
      contactTitle: 'Cargo / Título',
      contactEmail: 'Correo corporativo',
      region: 'Región (ej. US, UK, DE, MX)',
      language: 'Idioma',
      buyerRole: 'Rol del comprador',
      ocean: 'Océano / Cohorte',
      channel: 'Canal',
      employees: 'Empleados aprox.',
      publicTrigger: 'Trigger público verificado (obligatorio para Touch 1)',
      minedJargon: 'Jerga / término real del cliente',
      itarLabel: 'Cuenta sujeta a ITAR/EAR (excluir de auditorías con muestras)',
      phiLabel: 'Contiene PHI / datos clínicos',
      submit: 'Guardar prospecto',
    },
    sequences: {
      title: 'Secuencias Sniper & Motor Fail-Closed',
      subtitle:
        'Previsualiza y valida las 21 reglas de compliance y anti-slop antes de despachar en Dry Run.',
      composerTitle: 'Compositor & Inspector de Policy',
      selectLead: 'Prospecto',
      selectMailbox: 'Buzón emisor',
      selectTemplate: 'Plantilla (Touch 1–5)',
      renderBtn: 'Previsualizar & Validar',
      dispatchBtn: 'Despachar en Dry Run',
      policyPass: 'Policy aprobado — Listo para Dry Run',
      policyFail: 'Bloqueado por Policy Engine',
      wordCount: 'Palabras',
      effectiveCap: 'Tope diario warmup',
      subject: 'Asunto',
      body: 'Cuerpo renderizado',
      historyTitle: 'Historial de Touches',
      historyEmpty: 'Aún no se han despachado touches para esta campaña.',
      inboundTitle: 'Simulador de Respuesta Entrante / Opt-Out',
      inboundDesc:
        'Prueba la auto-supresión inmediata ("stop", "baja", "no me contacten") o clasificación de booking.',
      fromEmail: 'Email remitente',
      inboundSubject: 'Asunto entrante',
      inboundBody: 'Texto de respuesta',
      inboundBtn: 'Procesar respuesta',
    },
    interviews: {
      title: 'Entrevistas Mom Test & Experimentos NDA',
      subtitle:
        'Califica dolor real (0–5), escalera de compromiso (0–5), costo Status Quo y retención a 30 días.',
      logInterviewBtn: 'Registrar entrevista',
      logExperimentBtn: 'Nuevo experimento Nivel-3',
      interviewsTab: 'Entrevistas',
      experimentsTab: 'Experimentos Nivel-3 NDA',
      emptyInterviews: 'Sin entrevistas registradas en esta campaña.',
      emptyExperiments: 'Sin experimentos Nivel-3 registrados en esta campaña.',
      pain: 'Dolor',
      commitment: 'Compromiso',
      statusQuo: 'Status Quo',
      hoursWeek: 'Horas/sem',
      quotes: 'Citas textuales',
      ndaSigned: 'NDA mutuo',
      itarCleared: 'ITAR/EAR OK',
      phiCleared: 'PHI OK',
      zdrVerified: 'Zero Public LLM',
      margin: 'Margen proyectado',
      purgeDue: 'Purga 30d límite',
      purged: 'Purgado',
      overdue: 'Vencido',
      markPurged: 'Marcar purgado',
    },
    compliance: {
      title: 'Compliance, Dominios & Supresión',
      subtitle:
        'Aislamiento de dominio primario, verificación DNS (SPF/DKIM/DMARC), warmup y lista Do-Not-Contact.',
      addDomainBtn: 'Agregar dominio',
      addMailboxBtn: 'Agregar buzón',
      addSuppressionBtn: 'Suprimir email',
      domainsTitle: 'Dominios emisores',
      mailboxesTitle: 'Buzones configurados',
      suppressionTitle: 'Lista de supresión global',
      auditTitle: 'Auditoría reciente',
      dnsReady: 'DNS verificado',
      dnsPending: 'DNS incompleto',
      primaryBlocked: 'Dominio primario (bloqueado)',
      secondarySafe: 'Secundario aislado',
      warmupDay: 'Día warmup',
      dailyCap: 'Tope diario efectivo',
      emptySuppressions: 'Lista de supresión vacía.',
    },
  },
  EN: {
    appName: 'Discovery CRM',
    appSubtitle: 'Global-Day-0 Validation',
    navLabel: 'Primary navigation',
    mobileBarLabel: 'Quick navigation',
    openMenu: 'Open menu',
    closeMenu: 'Close menu',
    collapseSidebar: 'Collapse sidebar',
    expandSidebar: 'Expand sidebar',
    themeLight: 'Light mode',
    themeDark: 'Dark mode',
    switchToDark: 'Switch to dark mode',
    switchToLight: 'Switch to light mode',
    languageLabel: 'Interface language',
    moreLabel: 'More',
    campaignSelector: 'Active campaign',
    refresh: 'Refresh',
    loading: 'Syncing data…',
    noCampaign: 'No campaigns loaded in the SQLite database.',
    transportSafe: 'Dry Run · Zero live emails',
    transportShort: 'Dry Run active',
    overdueAlert: (n: number) =>
      `${n} NDA experiment(s) overdue for 30-day purge`,
    nav: {
      leads: 'Inbox Leads',
      overview: 'Scorecard',
      sequences: 'Sequences',
      oceans: 'Oceans',
      interviews: 'Interviews & NDA',
      compliance: 'Compliance',
    },
    navShort: {
      leads: 'Inbox',
      overview: 'Scorecard',
      sequences: 'Sequences',
      oceans: 'Oceans',
      interviews: 'Interviews',
      compliance: 'Compliance',
    },
    workflow: {
      all: 'All',
      sourced: 'Sourced',
      touch14: 'Touch 1–4',
      replied: 'Replied',
      interviews: 'Interviews',
      nda: 'Level-3 NDA',
    },
    overview: {
      title: 'Scorecard & Checkpoint',
      subtitle:
        'Mom Test empirical signal, strict cohort isolation, and Go, Hold, or Kill decision gates.',
      kpiValidN: 'Valid Interviews (Primary ICP)',
      kpiPain4: 'Severe Pain (4–5 / 5)',
      kpiStatusQuo: 'Median Status Quo ($/yr)',
      kpiLevel3: 'Level 3–5 Commits',
      kpiLevel45: 'Level 4–5 (LOI / Paid)',
      kpiRegions: 'Regions Covered',
      verdictLabel: 'Current verdict',
      checkpointLabel: 'Checkpoint',
      modeLabel: 'Mode',
      acvTarget: 'Target ACV',
      endUserHold:
        'Hold active: signal is concentrated in End-Users only with zero Champion or Economic Buyer evidence.',
      reasonsTitle: 'Rule Engine Diagnostics',
      prohibitionsTitle: 'Red-Team Guardrails (Wave 3)',
      partnerTitle: 'Channel Partner Cohort (Isolated from Primary Denominator)',
      excludedTitle: 'Excluded / Contaminated Interviews',
      contaminated: 'Contaminated',
      warmFavor: 'Warm favor',
      outOfIcp: 'Out of ICP',
      experimentsSummary: 'Level-3 NDA Experiments',
      funnelSnapshot: 'Funnel Pulse',
      sourced: 'Sourced',
      contacted: 'Contacted',
      replied: 'Replied',
      optedOut: 'Opted out',
      bounced: 'Bounced',
      noProhibitions: 'No extra restrictions recorded.',
    },
    oceans: {
      title: 'Ocean Narrowing Funnel',
      subtitle:
        'Progressively narrow from Broad Ocean to Sub-Segment, Wedge Cohort, and Sniper Batch with full audit trail.',
      narrowBtn: 'Narrow ocean',
      empty: 'No oceans defined for this campaign yet.',
      accountsEst: 'Est. accounts',
      leadsAssigned: 'Leads',
      rationale: 'Narrowing rationale',
      regions: 'Regions',
      languages: 'Languages',
      dialogTitle: 'Narrow ocean into new cohort',
      dialogDesc:
        'Automatically reassigns matching leads from the parent ocean into the new narrowed cohort.',
      parentOcean: 'Parent ocean',
      newName: 'New segment name',
      level: 'Funnel level',
      rationaleLabel: 'Signal-backed rationale',
      regionsCsv: 'Regions (CSV, e.g. US, DE, MX)',
      tagsCsv: 'Required ICP tags (CSV)',
      minEmp: 'Min employees',
      maxEmp: 'Max employees',
      excludeItar: 'Exclude ITAR/EAR restricted accounts',
      excludePhi: 'Exclude PHI / HIPAA accounts',
      submit: 'Create cohort & reassign',
      cancel: 'Cancel',
    },
    leads: {
      title: 'Inbox Leads',
      subtitle:
        'Sniper prospects with verified public triggers, buyer role classification, and compliance guards.',
      addBtn: 'Add lead',
      searchPlaceholder: 'Search company, contact, or trigger…',
      filterStage: 'Stage',
      filterRole: 'Buyer role',
      filterLang: 'Language',
      all: 'All',
      empty: 'No leads match the current filter.',
      selectPrompt: 'Select a lead to inspect context and actions.',
      backToList: 'Back to list',
      tabContext: 'Context',
      tabTouch1: 'Touch 1',
      tabMomTest: 'Mom Test',
      triggerLabel: 'Verified public trigger',
      jargonLabel: 'Customer jargon',
      notesLabel: 'Research notes',
      painMetric: 'Pain',
      statusQuoMetric: 'Status Quo',
      commitMetric: 'Commitment',
      noInterviewYet: 'No interviews recorded for this lead yet.',
      noTouchPreview: 'No matching template or mailbox available for preview.',
      dispatchTouch1: 'Dispatch Touch 1',
      openInSequences: 'Open in Sequences',
      quickCompose: 'Compose Touch',
      quickInterview: 'Log Interview',
      itarRestricted: 'ITAR/EAR restricted',
      phiRestricted: 'Contains PHI',
      dialogTitle: 'Add Sniper Lead',
      dialogDesc:
        'Every cold-email lead requires a verified public trigger and explicit buyer role.',
      companyName: 'Company name',
      contactName: 'Contact full name',
      contactTitle: 'Job title',
      contactEmail: 'Work email',
      region: 'Region (e.g. US, UK, DE, MX)',
      language: 'Language',
      buyerRole: 'Buyer role',
      ocean: 'Ocean / Cohort',
      channel: 'Channel',
      employees: 'Approx. employees',
      publicTrigger: 'Verified public trigger (required for Touch 1)',
      minedJargon: 'Mined customer jargon',
      itarLabel: 'ITAR/EAR restricted account (exclude from NDA sample audits)',
      phiLabel: 'Contains PHI / clinical data',
      submit: 'Save lead',
    },
    sequences: {
      title: 'Sniper Sequences & Fail-Closed Policy Engine',
      subtitle:
        'Preview and inspect all 21 compliance and anti-slop checks before dispatching in Dry Run.',
      composerTitle: 'Touch Composer & Policy Inspector',
      selectLead: 'Lead',
      selectMailbox: 'Sender mailbox',
      selectTemplate: 'Template (Touch 1–5)',
      renderBtn: 'Render & Inspect Policy',
      dispatchBtn: 'Dispatch in Dry Run',
      policyPass: 'Policy passed — Ready for Dry Run',
      policyFail: 'Blocked by Policy Engine',
      wordCount: 'Words',
      effectiveCap: 'Warmup daily cap',
      subject: 'Subject',
      body: 'Rendered body',
      historyTitle: 'Touch History',
      historyEmpty: 'No outbound touches dispatched for this campaign yet.',
      inboundTitle: 'Inbound Reply & Opt-Out Simulator',
      inboundDesc:
        'Test instant auto-suppression ("stop", "unsubscribe", "baja") or positive booking classification.',
      fromEmail: 'From email',
      inboundSubject: 'Inbound subject',
      inboundBody: 'Reply body',
      inboundBtn: 'Process inbound',
    },
    interviews: {
      title: 'Mom Test Interviews & NDA Experiments',
      subtitle:
        'Score real pain (0–5), commitment ladder (0–5), status quo cost, and 30-day data purge SLA.',
      logInterviewBtn: 'Log interview',
      logExperimentBtn: 'New Level-3 experiment',
      interviewsTab: 'Interviews',
      experimentsTab: 'Level-3 NDA Experiments',
      emptyInterviews: 'No interviews recorded for this campaign yet.',
      emptyExperiments: 'No Level-3 experiments recorded for this campaign yet.',
      pain: 'Pain',
      commitment: 'Commitment',
      statusQuo: 'Status Quo',
      hoursWeek: 'Hrs/wk',
      quotes: 'Verbatim quotes',
      ndaSigned: 'Mutual NDA',
      itarCleared: 'ITAR/EAR Clear',
      phiCleared: 'PHI Clear',
      zdrVerified: 'Zero Public LLM',
      margin: 'Projected margin',
      purgeDue: '30d purge due',
      purged: 'Purged',
      overdue: 'Overdue',
      markPurged: 'Mark purged',
    },
    compliance: {
      title: 'Compliance, Domains & Suppression',
      subtitle:
        'Primary domain isolation, DNS verification (SPF/DKIM/DMARC), warmup caps, and global Do-Not-Contact.',
      addDomainBtn: 'Add domain',
      addMailboxBtn: 'Add mailbox',
      addSuppressionBtn: 'Suppress email',
      domainsTitle: 'Sender domains',
      mailboxesTitle: 'Configured mailboxes',
      suppressionTitle: 'Global suppression list',
      auditTitle: 'Recent audit trail',
      dnsReady: 'DNS verified',
      dnsPending: 'DNS incomplete',
      primaryBlocked: 'Primary domain (blocked)',
      secondarySafe: 'Isolated secondary',
      warmupDay: 'Warmup day',
      dailyCap: 'Effective daily cap',
      emptySuppressions: 'Suppression list is empty.',
    },
  },
} as const

export type CopyDict = (typeof I18N)[Language]

export function formatUsd(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return '—'
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount)
}

export function formatPct(rate: number | null | undefined): string {
  if (rate === null || rate === undefined || Number.isNaN(rate)) return '—'
  return `${Math.round(rate * 100)}%`
}

export function formatRole(role: BuyerRole): string {
  switch (role) {
    case 'ECONOMIC_BUYER':
      return 'Economic Buyer'
    case 'CHAMPION':
      return 'Champion'
    case 'CHANNEL_PARTNER':
      return 'Channel Partner'
    default:
      return 'End User'
  }
}

export function formatStage(stage: LeadStage, lang: Language = 'ES'): string {
  const es: Record<LeadStage, string> = {
    SOURCED: 'Sourced',
    QUEUED: 'En cola',
    TOUCH_1_SENT: 'Touch 1 enviado',
    TOUCH_2_SENT: 'Touch 2 enviado',
    TOUCH_3_SENT: 'Touch 3 enviado',
    TOUCH_4_SENT: 'Touch 4 enviado',
    REPLIED: 'Respondió',
    INTERVIEW_SCHEDULED: 'Entrevista agendada',
    INTERVIEWED: 'Entrevistado',
    LEVEL_3_SAMPLE: 'Muestra Nivel-3',
    LEVEL_4_5_COMMITTED: 'Compromiso Nivel 4–5',
    OPTED_OUT: 'Opt-out',
    BOUNCED: 'Rebotado',
    DISQUALIFIED: 'Descalificado',
  }
  const en: Record<LeadStage, string> = {
    SOURCED: 'Sourced',
    QUEUED: 'Queued',
    TOUCH_1_SENT: 'Touch 1 sent',
    TOUCH_2_SENT: 'Touch 2 sent',
    TOUCH_3_SENT: 'Touch 3 sent',
    TOUCH_4_SENT: 'Touch 4 sent',
    REPLIED: 'Replied',
    INTERVIEW_SCHEDULED: 'Interview scheduled',
    INTERVIEWED: 'Interviewed',
    LEVEL_3_SAMPLE: 'Level-3 sample',
    LEVEL_4_5_COMMITTED: 'Level 4–5 committed',
    OPTED_OUT: 'Opted out',
    BOUNCED: 'Bounced',
    DISQUALIFIED: 'Disqualified',
  }
  return (lang === 'ES' ? es : en)[stage] ?? stage
}

export function formatVerdict(
  verdict: ScorecardVerdict,
  lang: Language = 'ES',
): string {
  const es: Record<ScorecardVerdict, string> = {
    GO_PROMOTE: 'Go · Promover',
    HOLD_END_USER_ONLY: 'Hold · Solo End-User',
    ITERATE_WEDGE: 'Iterar wedge',
    FALSIFY_KILL: 'Falsificar · Kill',
    INSUFFICIENT_SAMPLE: 'Muestra insuficiente',
  }
  const en: Record<ScorecardVerdict, string> = {
    GO_PROMOTE: 'Go · Promote',
    HOLD_END_USER_ONLY: 'Hold · End-User only',
    ITERATE_WEDGE: 'Iterate wedge',
    FALSIFY_KILL: 'Falsify · Kill',
    INSUFFICIENT_SAMPLE: 'Insufficient sample',
  }
  return (lang === 'ES' ? es : en)[verdict] ?? verdict
}

export function formatMode(mode: CampaignMode, lang: Language = 'ES'): string {
  if (mode === 'MODE_B') {
    return lang === 'ES' ? 'Modo B · Hipótesis' : 'Mode B · Hypothesis'
  }
  return lang === 'ES' ? 'Modo A · Exploración' : 'Mode A · Explore'
}

export function formatOceanLevel(level: OceanLevel): string {
  switch (level) {
    case 'SNIPER_BATCH':
      return 'Sniper Batch'
    case 'WEDGE_COHORT':
      return 'Wedge Cohort'
    case 'SUB_SEGMENT':
      return 'Sub-Segment'
    default:
      return 'Broad Ocean'
  }
}

export function formatSignal(
  verdict: SignalVerdict,
  lang: Language = 'ES',
): string {
  const es: Record<SignalVerdict, string> = {
    VALID_SIGNAL: 'Señal válida',
    CONTAMINATED: 'Contaminada',
    WARM_FAVOR: 'Favor cercano',
    OUT_OF_ICP: 'Fuera de ICP',
  }
  const en: Record<SignalVerdict, string> = {
    VALID_SIGNAL: 'Valid signal',
    CONTAMINATED: 'Contaminated',
    WARM_FAVOR: 'Warm favor',
    OUT_OF_ICP: 'Out of ICP',
  }
  return (lang === 'ES' ? es : en)[verdict] ?? verdict
}

export function formatTouchStatus(
  status: TouchStatus,
  lang: Language = 'ES',
): string {
  const es: Record<TouchStatus, string> = {
    DRAFT: 'Borrador',
    BLOCKED_BY_POLICY: 'Bloqueado',
    SCHEDULED: 'Programado',
    SENT: 'Enviado',
    DRY_RUN_SENT: 'Dry Run enviado',
    REPLIED: 'Respondido',
    BOUNCED: 'Rebotado',
    FAILED: 'Fallido',
    CANCELLED: 'Cancelado',
  }
  const en: Record<TouchStatus, string> = {
    DRAFT: 'Draft',
    BLOCKED_BY_POLICY: 'Blocked',
    SCHEDULED: 'Scheduled',
    SENT: 'Sent',
    DRY_RUN_SENT: 'Dry Run sent',
    REPLIED: 'Replied',
    BOUNCED: 'Bounced',
    FAILED: 'Failed',
    CANCELLED: 'Cancelled',
  }
  return (lang === 'ES' ? es : en)[status] ?? status
}

export function formatChannel(channel: DiscoveryChannel): string {
  switch (channel) {
    case 'COLD_EMAIL':
      return 'Cold Email'
    case 'LINKEDIN':
      return 'LinkedIn'
    case 'SALES_SAFARI_DM':
      return 'Sales Safari DM'
    default:
      return 'Referral'
  }
}

export function formatExperimentType(
  type: ExperimentType,
  lang: Language = 'ES',
): string {
  const es: Record<ExperimentType, string> = {
    CONCIERGE_MANUAL: 'Concierge manual',
    SHADOW_AUDIT: 'Auditoría shadow',
    DESIGN_PARTNER_PROTOTYPE: 'Prototipo Design Partner',
    PRE_PRODUCT_INVOICE_TEST: 'Prueba factura pre-producto',
  }
  const en: Record<ExperimentType, string> = {
    CONCIERGE_MANUAL: 'Manual concierge',
    SHADOW_AUDIT: 'Shadow audit',
    DESIGN_PARTNER_PROTOTYPE: 'Design Partner prototype',
    PRE_PRODUCT_INVOICE_TEST: 'Pre-product invoice test',
  }
  return (lang === 'ES' ? es : en)[type] ?? type
}

export function formatExperimentStatus(
  status: ExperimentStatus,
  lang: Language = 'ES',
): string {
  const es: Record<ExperimentStatus, string> = {
    PLANNED: 'Planeado',
    ACTIVE: 'Activo',
    COMPLETED: 'Completado',
    PURGED: 'Purgado',
    FAILED: 'Fallido',
    KILLED: 'Descartado',
  }
  const en: Record<ExperimentStatus, string> = {
    PLANNED: 'Planned',
    ACTIVE: 'Active',
    COMPLETED: 'Completed',
    PURGED: 'Purged',
    FAILED: 'Failed',
    KILLED: 'Killed',
  }
  return (lang === 'ES' ? es : en)[status] ?? status
}

export function formatSuppressionReason(
  reason: SuppressionReason,
  lang: Language = 'ES',
): string {
  const es: Record<SuppressionReason, string> = {
    OPT_OUT_REPLY: 'Opt-out en respuesta',
    UNSUBSCRIBE_LINK: 'Enlace de baja',
    HARD_BOUNCE: 'Hard bounce',
    SPAM_COMPLAINT: 'Queja de spam',
    ITAR_EAR_EXCLUDED: 'Excluido ITAR/EAR',
    MANUAL_DO_NOT_CONTACT: 'No contactar (manual)',
  }
  const en: Record<SuppressionReason, string> = {
    OPT_OUT_REPLY: 'Opt-out reply',
    UNSUBSCRIBE_LINK: 'Unsubscribe link',
    HARD_BOUNCE: 'Hard bounce',
    SPAM_COMPLAINT: 'Spam complaint',
    ITAR_EAR_EXCLUDED: 'ITAR/EAR excluded',
    MANUAL_DO_NOT_CONTACT: 'Manual Do-Not-Contact',
  }
  return (lang === 'ES' ? es : en)[reason] ?? reason
}

export function humanizeCode(code: string): string {
  return code
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

export function formatCheckpoint(
  checkpoint: string,
  lang: Language = 'ES',
): string {
  const mapEs: Record<string, string> = {
    MODE_A_CHECKPOINT: 'Checkpoint Modo A',
    CHECKPOINT_1: 'Checkpoint 1',
    CHECKPOINT_2: 'Checkpoint 2',
    CHECKPOINT_3: 'Checkpoint 3',
  }
  const mapEn: Record<string, string> = {
    MODE_A_CHECKPOINT: 'Mode A Checkpoint',
    CHECKPOINT_1: 'Checkpoint 1',
    CHECKPOINT_2: 'Checkpoint 2',
    CHECKPOINT_3: 'Checkpoint 3',
  }
  return (lang === 'ES' ? mapEs : mapEn)[checkpoint] ?? humanizeCode(checkpoint)
}

export function cleanNoteText(text: string): string {
  return text
    .replace(/\$\\leftrightarrow\$/g, '↔')
    .replace(/\$\\rightarrow\$/g, '→')
    .replace(/\*(.*?)\*/g, '$1')
}
