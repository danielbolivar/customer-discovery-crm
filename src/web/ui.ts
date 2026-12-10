import type { Language } from '../types/domain.ts';

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderDashboardHtml(initialLang: Language = 'EN'): string {
  const safeInitialLang = initialLang === 'ES' ? 'ES' : 'EN';
  return `<!DOCTYPE html>
<html lang="${safeInitialLang.toLowerCase()}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Customer Discovery CRM — Sniper Outbound &amp; Ocean Funnel</title>
  <style>
    :root {
      --bg: #0f172a;
      --panel: #1e293b;
      --panel-alt: #162032;
      --border: #334155;
      --text: #f1f5f9;
      --muted: #94a3b8;
      --accent: #38bdf8;
      --accent-dark: #0284c7;
      --ok: #22c55e;
      --warn: #f59e0b;
      --danger: #ef4444;
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg);
      color: var(--text);
      line-height: 1.45;
    }
    header {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      padding: 14px 22px;
      background: var(--panel);
      border-bottom: 1px solid var(--border);
      position: sticky;
      top: 0;
      z-index: 20;
    }
    .brand { display: flex; flex-direction: column; gap: 2px; }
    .brand h1 { margin: 0; font-size: 18px; letter-spacing: 0.2px; }
    .brand small { color: var(--muted); font-size: 12px; }
    .toolbar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      font-size: 12px;
      font-weight: 600;
      border: 1px solid var(--border);
      background: var(--panel-alt);
    }
    .pill.ok { border-color: rgba(34, 197, 94, 0.5); color: #86efac; }
    .pill.warn { border-color: rgba(245, 158, 11, 0.5); color: #fcd34d; }
    .pill.danger { border-color: rgba(239, 68, 68, 0.5); color: #fca5a5; }
    .btn {
      background: var(--accent-dark);
      color: #fff;
      border: 1px solid transparent;
      border-radius: 6px;
      padding: 7px 12px;
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn:hover { filter: brightness(1.1); }
    .btn.secondary { background: var(--panel-alt); border-color: var(--border); color: var(--text); }
    .btn.danger { background: #991b1b; border-color: #ef4444; }
    main { max-width: 1380px; margin: 0 auto; padding: 18px 22px 48px; display: grid; gap: 18px; }
    .banner {
      padding: 12px 16px;
      border-radius: 8px;
      border: 1px solid rgba(239, 68, 68, 0.6);
      background: rgba(127, 29, 29, 0.35);
      color: #fecaca;
      display: none;
    }
    .banner.visible { display: block; }
    .grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: 16px; }
    .grid-4 { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; }
    .card {
      background: var(--panel);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .card h2 { margin: 0; font-size: 15px; color: var(--accent); }
    .card h3 { margin: 0; font-size: 14px; color: var(--text); }
    .stat-box {
      background: var(--panel-alt);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 10px 12px;
    }
    .stat-box .label { font-size: 11px; color: var(--muted); text-transform: uppercase; }
    .stat-box .value { font-size: 20px; font-weight: 700; margin-top: 2px; }
    table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
    th, td { text-align: left; padding: 7px 8px; border-bottom: 1px solid var(--border); vertical-align: top; }
    th { color: var(--muted); font-weight: 600; font-size: 11.5px; text-transform: uppercase; }
    .mono { font-family: var(--mono); font-size: 12px; }
    .form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 8px; }
    label { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--muted); }
    input, select, textarea {
      background: var(--bg);
      color: var(--text);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 6px 8px;
      font-size: 12.5px;
      font-family: inherit;
    }
    textarea { min-height: 76px; resize: vertical; }
    .tree-node {
      margin-left: 16px;
      padding: 8px 10px;
      border-left: 2px solid var(--border);
      margin-top: 6px;
      background: var(--panel-alt);
      border-radius: 0 6px 6px 0;
    }
    .tree-node.root { margin-left: 0; }
    .pre-box {
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 6px;
      padding: 10px;
      font-family: var(--mono);
      font-size: 12px;
      white-space: pre-wrap;
      word-break: break-word;
      max-height: 260px;
      overflow-y: auto;
    }
    .muted { color: var(--muted); font-size: 12px; }
    .row-actions { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
  </style>
</head>
<body>
  <header>
    <div class="brand">
      <h1 id="t-title">Customer Discovery CRM</h1>
      <small id="t-subtitle">Masivo pero Sniper • Acotamiento de Océanos • ToS &amp; MCP Compliant</small>
    </div>
    <div class="toolbar">
      <span id="transport-badge" class="pill ok">DRY_RUN</span>
      <select id="campaign-select" aria-label="Campaign"></select>
      <button id="lang-toggle" class="btn secondary" type="button">ES / EN</button>
      <button id="refresh-btn" class="btn" type="button">Refresh</button>
    </div>
  </header>

  <main>
    <div id="overdue-banner" class="banner"></div>

    <section class="grid-4" id="kpi-row"></section>

    <section class="grid-2">
      <div class="card">
        <h2 id="t-scorecard-heading">Scorecard &amp; Checkpoint Evaluation</h2>
        <div id="scorecard-box" class="muted">Loading...</div>
      </div>

      <div class="card">
        <h2 id="t-ocean-heading">Ocean Narrowing Funnel</h2>
        <div id="ocean-tree"></div>
        <form id="narrow-ocean-form">
          <h3 id="t-narrow-form-heading">Narrow Ocean Cohort</h3>
          <div class="form-grid">
            <label><span data-i18n="parentOcean">Parent Ocean</span><select name="parentOceanId" id="narrow-parent-select" required></select></label>
            <label><span data-i18n="cohortName">Cohort Name</span><input name="name" required placeholder="US/MX Wedge" /></label>
            <label><span data-i18n="level">Level</span>
              <select name="level">
                <option value="SUB_SEGMENT">SUB_SEGMENT</option>
                <option value="WEDGE_COHORT" selected>WEDGE_COHORT</option>
                <option value="SNIPER_BATCH">SNIPER_BATCH</option>
              </select>
            </label>
            <label><span data-i18n="region">Region</span><input name="region" placeholder="US or MX" /></label>
            <label><span data-i18n="language">Language</span>
              <select name="language">
                <option value="">Any</option>
                <option value="EN">EN</option>
                <option value="ES">ES</option>
              </select>
            </label>
            <label><span data-i18n="rationale">Rationale</span><input name="narrowingRationale" required placeholder="Verified hiring trigger" /></label>
          </div>
          <div class="row-actions" style="margin-top:8px;">
            <label style="flex-direction:row;align-items:center;gap:6px;">
              <input type="checkbox" name="excludeItarEar" checked /> <span data-i18n="excludeItar">Exclude ITAR/EAR</span>
            </label>
            <button class="btn" type="submit" data-i18n="narrowBtn">Narrow Ocean</button>
          </div>
        </form>
      </div>
    </section>

    <section class="card">
      <div class="row-actions" style="justify-content:space-between;">
        <h2 id="t-leads-heading">Leads &amp; Public Triggers</h2>
        <div class="row-actions">
          <select id="lead-filter-lang">
            <option value="">All Languages</option>
            <option value="EN">EN</option>
            <option value="ES">ES</option>
          </select>
          <select id="lead-filter-role">
            <option value="">All Roles</option>
            <option value="END_USER">END_USER</option>
            <option value="CHAMPION">CHAMPION</option>
            <option value="ECONOMIC_BUYER">ECONOMIC_BUYER</option>
            <option value="CHANNEL_PARTNER">CHANNEL_PARTNER</option>
          </select>
        </div>
      </div>
      <div style="overflow-x:auto;">
        <table>
          <thead>
            <tr>
              <th>Company</th>
              <th>Contact</th>
              <th>Role / Cohort</th>
              <th>Region / Lang</th>
              <th>Stage</th>
              <th>Public Trigger</th>
              <th>Flags</th>
            </tr>
          </thead>
          <tbody id="leads-tbody"></tbody>
        </table>
      </div>
      <form id="lead-form">
        <h3 data-i18n="addLead">Add / Update Lead</h3>
        <div class="form-grid">
          <label>Company<input name="companyName" required placeholder="Acme Industrial" /></label>
          <label>Contact Email<input name="contactEmail" placeholder="ops@acme.example" /></label>
          <label>First Name<input name="contactFirstName" placeholder="Sofia" /></label>
          <label>Region<input name="region" value="US" /></label>
          <label>Language<select name="language"><option value="EN">EN</option><option value="ES">ES</option></select></label>
          <label>Buyer Role
            <select name="buyerRole">
              <option value="CHAMPION">CHAMPION</option>
              <option value="ECONOMIC_BUYER">ECONOMIC_BUYER</option>
              <option value="END_USER">END_USER</option>
              <option value="CHANNEL_PARTNER">CHANNEL_PARTNER</option>
            </select>
          </label>
          <label>Public Trigger<input name="publicTrigger" required placeholder="Hiring NetSuite Compliance Lead" /></label>
          <label>Jargon<input name="minedJargon" placeholder="BOM reconciliation" /></label>
        </div>
        <div class="row-actions" style="margin-top:8px;">
          <button class="btn" type="submit" data-i18n="saveLeadBtn">Save Lead</button>
        </div>
      </form>
    </section>

    <section class="grid-2">
      <div class="card">
        <h2 id="t-sniper-heading">Sniper Touch Preview &amp; Dry-Run Dispatch</h2>
        <div class="form-grid">
          <label>Lead<select id="touch-lead-select"></select></label>
          <label>Mailbox<select id="touch-mailbox-select"></select></label>
          <label>Template<select id="touch-template-select"></select></label>
        </div>
        <div class="row-actions">
          <button id="render-touch-btn" class="btn secondary" type="button" data-i18n="previewBtn">Render &amp; Check Policy</button>
          <button id="dispatch-touch-btn" class="btn" type="button" data-i18n="dispatchBtn">Dispatch (DRY_RUN)</button>
        </div>
        <div id="touch-preview-box" class="pre-box muted">Select a lead, mailbox, and template to preview.</div>
      </div>

      <div class="card">
        <h2 id="t-domains-heading">Domains, Mailboxes &amp; Suppression</h2>
        <div id="domains-list" class="muted"></div>
        <div id="mailboxes-list" class="muted"></div>
        <h3>Suppression List</h3>
        <div style="overflow-x:auto; max-height:160px;">
          <table>
            <thead><tr><th>Email / Domain</th><th>Reason</th><th>Source</th></tr></thead>
            <tbody id="suppression-tbody"></tbody>
          </table>
        </div>
        <form id="inbound-form">
          <h3 data-i18n="inboundHeading">Simulate / Process Inbound Reply</h3>
          <div class="form-grid">
            <label>From Email<input name="fromEmail" required placeholder="prospect@company.example" /></label>
            <label>Subject<input name="subject" placeholder="Re: Question" /></label>
            <label>Body<input name="bodyText" required placeholder='no gracias / unsubscribe / Thursday works' /></label>
          </div>
          <div class="row-actions" style="margin-top:8px;">
            <button class="btn secondary" type="submit" data-i18n="processInboundBtn">Classify &amp; Process Inbound</button>
          </div>
        </form>
        <div id="inbound-result" class="muted"></div>
      </div>
    </section>

    <section class="grid-2">
      <div class="card">
        <h2 id="t-interviews-heading">Interviews &amp; Signal Evidence</h2>
        <form id="interview-form">
          <div class="form-grid">
            <label>Buyer Role
              <select name="buyerRole">
                <option value="CHAMPION">CHAMPION</option>
                <option value="ECONOMIC_BUYER">ECONOMIC_BUYER</option>
                <option value="END_USER">END_USER</option>
                <option value="CHANNEL_PARTNER">CHANNEL_PARTNER</option>
              </select>
            </label>
            <label>Signal Verdict
              <select name="signalVerdict">
                <option value="VALID_SIGNAL">VALID_SIGNAL</option>
                <option value="CONTAMINATED">CONTAMINATED</option>
                <option value="WARM_FAVOR">WARM_FAVOR</option>
                <option value="OUT_OF_ICP">OUT_OF_ICP</option>
              </select>
            </label>
            <label>Region<input name="region" value="US" /></label>
            <label>Language<select name="language"><option value="EN">EN</option><option value="ES">ES</option></select></label>
            <label>Pain (0-5)<input name="painScore" type="number" min="0" max="5" value="4" /></label>
            <label>Commitment (0-5)<input name="commitmentLevel" type="number" min="0" max="5" value="3" /></label>
            <label>Status Quo $/yr<input name="statusQuoAnnualCostUsd" type="number" min="0" value="120000" /></label>
          </div>
          <div class="row-actions" style="margin-top:8px;">
            <button class="btn" type="submit" data-i18n="logInterviewBtn">Log Interview</button>
          </div>
        </form>
        <div style="overflow-x:auto; max-height:180px;">
          <table>
            <thead><tr><th>Role</th><th>Verdict</th><th>Pain</th><th>Commit</th><th>Region</th><th>Cost/yr</th></tr></thead>
            <tbody id="interviews-tbody"></tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <h2 id="t-experiments-heading">Level-3 NDA Experiments &amp; Retention SLA</h2>
        <div style="overflow-x:auto; max-height:240px;">
          <table>
            <thead><tr><th>ID</th><th>Type</th><th>Status</th><th>Margin %</th><th>Purge Due</th><th>Purged</th></tr></thead>
            <tbody id="experiments-tbody"></tbody>
          </table>
        </div>
      </div>
    </section>
  </main>

  <script>
    const I18N = {
      EN: {
        title: 'Customer Discovery CRM',
        subtitle: 'Massive yet Sniper • Progressive Ocean Narrowing • ToS & MCP Compliant',
        scorecardHeading: 'Scorecard & Checkpoint Evaluation',
        oceanHeading: 'Ocean Narrowing Funnel',
        narrowFormHeading: 'Narrow Ocean Cohort',
        leadsHeading: 'Leads & Public Triggers',
        sniperHeading: 'Sniper Touch Preview & Dry-Run Dispatch',
        domainsHeading: 'Domains, Mailboxes & Suppression',
        interviewsHeading: 'Interviews & Signal Evidence',
        experimentsHeading: 'Level-3 NDA Experiments & Retention SLA',
        refresh: 'Refresh',
        overduePrefix: 'RETENTION SLA OVERDUE:',
      },
      ES: {
        title: 'Customer Discovery CRM',
        subtitle: 'Masivo pero Sniper • Acotamiento Progresivo de Océanos • Cumplimiento ToS & MCP',
        scorecardHeading: 'Scorecard y Evaluación de Checkpoints',
        oceanHeading: 'Embudo de Acotamiento de Océanos',
        narrowFormHeading: 'Acotar Cohorte de Océano',
        leadsHeading: 'Leads y Triggers Públicos',
        sniperHeading: 'Vista Previa Sniper y Despacho Dry-Run',
        domainsHeading: 'Dominios, Buzones y Lista de Supresión',
        interviewsHeading: 'Entrevistas y Evidencia de Señal',
        experimentsHeading: 'Experimentos Nivel 3 (NDA) y SLA de Purga',
        refresh: 'Actualizar',
        overduePrefix: 'SLA DE PURGA VENCIDO:',
      }
    };

    let currentLang = '${safeInitialLang}';
    let state = { campaigns: [], oceans: [], leads: [], domains: [], mailboxes: [], templates: [], suppressions: [], interviews: [], experiments: [], diagnostics: null };

    function escapeHtml(val) {
      return String(val ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function applyTranslations() {
      const t = I18N[currentLang] || I18N.EN;
      document.getElementById('t-title').textContent = t.title;
      document.getElementById('t-subtitle').textContent = t.subtitle;
      document.getElementById('t-scorecard-heading').textContent = t.scorecardHeading;
      document.getElementById('t-ocean-heading').textContent = t.oceanHeading;
      document.getElementById('t-narrow-form-heading').textContent = t.narrowFormHeading;
      document.getElementById('t-leads-heading').textContent = t.leadsHeading;
      document.getElementById('t-sniper-heading').textContent = t.sniperHeading;
      document.getElementById('t-domains-heading').textContent = t.domainsHeading;
      document.getElementById('t-interviews-heading').textContent = t.interviewsHeading;
      document.getElementById('t-experiments-heading').textContent = t.experimentsHeading;
      document.getElementById('refresh-btn').textContent = t.refresh;
      document.getElementById('lang-toggle').textContent = currentLang === 'ES' ? 'Idioma: ES (Cambiar a EN)' : 'Lang: EN (Switch to ES)';
    }

    async function api(path, opts) {
      const res = await fetch(path, opts);
      const data = await res.json();
      if (!res.ok && res.status !== 422) {
        throw new Error(data.message || data.error || ('HTTP ' + res.status));
      }
      return { status: res.status, data };
    }

    function renderOceanTree(nodes, isRoot = true) {
      if (!nodes || nodes.length === 0) return '<div class="muted">No oceans defined.</div>';
      return nodes.map(node => {
        const o = node.ocean;
        return '<div class="tree-node ' + (isRoot ? 'root' : '') + '">'
          + '<div><strong>' + escapeHtml(o.name) + '</strong> <span class="pill">' + escapeHtml(o.level) + '</span> '
          + '<span class="pill">' + escapeHtml(o.status) + '</span></div>'
          + '<div class="muted">Direct: ' + escapeHtml(node.directLeadCount) + ' • Total: ' + escapeHtml(node.totalLeadCount)
          + ' • Regions: ' + escapeHtml((o.regionScope || []).join(', ')) + '</div>'
          + (node.children && node.children.length ? renderOceanTree(node.children, false) : '')
          + '</div>';
      }).join('');
    }

    async function loadAll() {
      const [diagRes, campRes, domRes, mbxRes, supRes] = await Promise.all([
        api('/api/diagnostics'),
        api('/api/campaigns'),
        api('/api/domains'),
        api('/api/mailboxes'),
        api('/api/suppression'),
      ]);
      state.diagnostics = diagRes.data;
      state.campaigns = campRes.data.campaigns || [];
      state.domains = domRes.data.domains || [];
      state.mailboxes = mbxRes.data.mailboxes || [];
      state.suppressions = supRes.data.suppressions || [];

      const badge = document.getElementById('transport-badge');
      badge.textContent = 'TRANSPORT: ' + (state.diagnostics.transportMode || 'DRY_RUN');

      const overdueBanner = document.getElementById('overdue-banner');
      const overdue = state.diagnostics.overdueRetentionExperiments || [];
      if (overdue.length > 0) {
        const t = I18N[currentLang] || I18N.EN;
        overdueBanner.innerHTML = '<strong>' + escapeHtml(t.overduePrefix) + '</strong> '
          + overdue.map(e => escapeHtml(e.id + ' (' + e.campaignId + ', due ' + e.retentionPurgeDueAt + ')')).join('; ');
        overdueBanner.classList.add('visible');
      } else {
        overdueBanner.classList.remove('visible');
      }

      const sel = document.getElementById('campaign-select');
      const prevId = sel.value;
      sel.innerHTML = state.campaigns.map(c =>
        '<option value="' + escapeHtml(c.id) + '">' + escapeHtml(c.id + ' — ' + c.name) + '</option>'
      ).join('');
      if (prevId && state.campaigns.some(c => c.id === prevId)) {
        sel.value = prevId;
      }

      await loadCampaignDetails();
    }

    async function loadCampaignDetails() {
      const campaignId = document.getElementById('campaign-select').value;
      if (!campaignId) return;

      const [oceanRes, leadRes, scRes, intRes, expRes, tplRes] = await Promise.all([
        api('/api/oceans?campaignId=' + encodeURIComponent(campaignId)),
        api('/api/leads?campaignId=' + encodeURIComponent(campaignId)),
        api('/api/scorecard/' + encodeURIComponent(campaignId)),
        api('/api/interviews?campaignId=' + encodeURIComponent(campaignId)),
        api('/api/experiments?campaignId=' + encodeURIComponent(campaignId)),
        api('/api/templates?campaignId=' + encodeURIComponent(campaignId)),
      ]);

      state.oceans = oceanRes.data.oceans || [];
      state.leads = leadRes.data.leads || [];
      state.interviews = intRes.data.interviews || [];
      state.experiments = expRes.data.experiments || [];
      state.templates = tplRes.data.templates || [];

      const sc = scRes.data;
      const metrics = sc.metrics || {};

      document.getElementById('kpi-row').innerHTML = [
        { label: 'Sourced Leads', value: metrics.sourced ?? 0 },
        { label: 'Primary ICP Valid (n)', value: metrics.primaryInterviewsValid ?? 0 },
        { label: 'Partner Cohort', value: sc.partnerCohort ? sc.partnerCohort.validInterviews : 0 },
        { label: 'Overdue Purges', value: sc.experimentsSummary ? sc.experimentsSummary.overduePurgeCount : 0 },
      ].map(k => '<div class="stat-box"><div class="label">' + escapeHtml(k.label) + '</div><div class="value">' + escapeHtml(k.value) + '</div></div>').join('');

      const verdictClass = sc.verdict === 'GO_PROMOTE' ? 'ok' : (sc.verdict === 'FALSIFY_KILL' ? 'danger' : 'warn');
      document.getElementById('scorecard-box').innerHTML =
        '<div><span class="pill ' + verdictClass + '">' + escapeHtml(sc.verdict) + '</span> '
        + '<span class="pill">' + escapeHtml(sc.checkpoint) + '</span> '
        + (sc.endUserOnlyHold ? '<span class="pill danger">END_USER_ONLY_HOLD</span>' : '')
        + '</div>'
        + '<div class="muted" style="margin-top:8px;">Pain>=3: ' + escapeHtml(((metrics.pain3PlusRate || 0) * 100).toFixed(1)) + '% • '
        + 'Pain>=4: ' + escapeHtml(((metrics.pain4PlusRate || 0) * 100).toFixed(1)) + '% • '
        + 'Level>=3: ' + escapeHtml(metrics.level3PlusCount ?? 0) + ' • '
        + 'Excluded: ' + escapeHtml(sc.excludedCounts ? sc.excludedCounts.totalExcluded : 0) + '</div>'
        + '<ul>' + (sc.reasons || []).map(r => '<li>' + escapeHtml(r) + '</li>').join('') + '</ul>';

      document.getElementById('ocean-tree').innerHTML = renderOceanTree(oceanRes.data.hierarchy || []);
      document.getElementById('narrow-parent-select').innerHTML = state.oceans.map(o =>
        '<option value="' + escapeHtml(o.id) + '">' + escapeHtml(o.name + ' (' + o.level + ')') + '</option>'
      ).join('');

      renderLeadsTable();
      renderSelects();
      renderDomainsAndSuppression();
      renderInterviewsAndExperiments();
    }

    function renderLeadsTable() {
      const langFilter = document.getElementById('lead-filter-lang').value;
      const roleFilter = document.getElementById('lead-filter-role').value;
      const filtered = state.leads.filter(l =>
        (!langFilter || l.language === langFilter) &&
        (!roleFilter || l.buyerRole === roleFilter)
      );
      document.getElementById('leads-tbody').innerHTML = filtered.map(l =>
        '<tr>'
        + '<td><strong>' + escapeHtml(l.companyName) + '</strong><div class="muted mono">' + escapeHtml(l.contactEmail || 'no-email') + '</div></td>'
        + '<td>' + escapeHtml(l.contactName || l.contactFirstName || '-') + '<div class="muted">' + escapeHtml(l.contactTitle || '') + '</div></td>'
        + '<td>' + escapeHtml(l.buyerRole) + '<div class="muted">' + escapeHtml(l.cohortType) + '</div></td>'
        + '<td>' + escapeHtml(l.region + ' / ' + l.language) + '</td>'
        + '<td><span class="pill">' + escapeHtml(l.stage) + '</span></td>'
        + '<td>' + escapeHtml(l.publicTrigger) + '</td>'
        + '<td>' + (l.itarEarRestricted ? '<span class="pill danger">ITAR/EAR</span>' : '') + (l.phiPresent ? '<span class="pill warn">PHI</span>' : '') + '</td>'
        + '</tr>'
      ).join('');
    }

    function renderSelects() {
      document.getElementById('touch-lead-select').innerHTML = state.leads.map(l =>
        '<option value="' + escapeHtml(l.id) + '">' + escapeHtml(l.companyName + ' (' + (l.contactEmail || 'no-email') + ')') + '</option>'
      ).join('');
      document.getElementById('touch-mailbox-select').innerHTML = state.mailboxes.map(m =>
        '<option value="' + escapeHtml(m.id) + '">' + escapeHtml(m.emailAddress + ' [' + m.providerType + ']') + '</option>'
      ).join('');
      document.getElementById('touch-template-select').innerHTML = state.templates.map(t =>
        '<option value="' + escapeHtml(t.id) + '">' + escapeHtml('T' + t.touchNumber + ' ' + t.language + ' ' + t.cohortTarget + ' (' + t.id + ')') + '</option>'
      ).join('');
    }

    function renderDomainsAndSuppression() {
      document.getElementById('domains-list').innerHTML = state.domains.map(d =>
        '<div><strong>' + escapeHtml(d.domain) + '</strong> '
        + '<span class="pill ' + (d.spfVerified && d.dkimVerified && d.dmarcVerified ? 'ok' : 'warn') + '">SPF:' + escapeHtml(d.spfVerified) + ' DKIM:' + escapeHtml(d.dkimVerified) + ' DMARC:' + escapeHtml(d.dmarcVerified) + '</span> '
        + '<span class="muted">Warmup Day ' + escapeHtml(d.warmupStageDay) + '</span></div>'
      ).join('') || 'No domains configured.';

      document.getElementById('mailboxes-list').innerHTML = state.mailboxes.map(m =>
        '<div class="mono">' + escapeHtml(m.emailAddress + ' • ' + m.status + ' • cap ' + m.dailyLimit + '/d, ' + m.hourlyLimit + '/h') + '</div>'
      ).join('');

      document.getElementById('suppression-tbody').innerHTML = state.suppressions.map(s =>
        '<tr><td class="mono">' + escapeHtml(s.emailNormalized) + '</td><td>' + escapeHtml(s.reason) + '</td><td>' + escapeHtml(s.sourceText) + '</td></tr>'
      ).join('');
    }

    function renderInterviewsAndExperiments() {
      document.getElementById('interviews-tbody').innerHTML = state.interviews.map(i =>
        '<tr><td>' + escapeHtml(i.buyerRole) + '</td><td>' + escapeHtml(i.signalVerdict) + '</td><td>' + escapeHtml(i.painScore) + '</td><td>' + escapeHtml(i.commitmentLevel) + '</td><td>' + escapeHtml(i.region) + '</td><td>' + escapeHtml(i.statusQuoAnnualCostUsd ?? '-') + '</td></tr>'
      ).join('');
      document.getElementById('experiments-tbody').innerHTML = state.experiments.map(e =>
        '<tr><td class="mono">' + escapeHtml(e.id) + '</td><td>' + escapeHtml(e.experimentType) + '</td><td>' + escapeHtml(e.status) + '</td><td>' + escapeHtml(e.projectedGrossMarginPct ?? '-') + '</td><td class="mono">' + escapeHtml(e.retentionPurgeDueAt || '-') + '</td><td class="mono">' + escapeHtml(e.purgedAt || '-') + '</td></tr>'
      ).join('');
    }

    document.getElementById('lang-toggle').addEventListener('click', () => {
      currentLang = currentLang === 'ES' ? 'EN' : 'ES';
      applyTranslations();
      loadAll().catch(console.error);
    });
    document.getElementById('refresh-btn').addEventListener('click', () => loadAll().catch(console.error));
    document.getElementById('campaign-select').addEventListener('change', () => loadCampaignDetails().catch(console.error));
    document.getElementById('lead-filter-lang').addEventListener('change', renderLeadsTable);
    document.getElementById('lead-filter-role').addEventListener('change', renderLeadsTable);

    document.getElementById('narrow-ocean-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const campaignId = document.getElementById('campaign-select').value;
      const filter = { excludeItarEar: fd.get('excludeItarEar') === 'on' };
      if (fd.get('region')) filter.region = String(fd.get('region'));
      if (fd.get('language')) filter.language = String(fd.get('language'));
      await api('/api/oceans/narrow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          campaignId,
          parentOceanId: String(fd.get('parentOceanId')),
          name: String(fd.get('name')),
          level: String(fd.get('level')),
          narrowingRationale: String(fd.get('narrowingRationale')),
          filter,
        }),
      });
      e.target.reset();
      await loadCampaignDetails();
    });

    document.getElementById('lead-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const campaignId = document.getElementById('campaign-select').value;
      await api('/api/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          campaignId,
          companyName: String(fd.get('companyName')),
          contactEmail: fd.get('contactEmail') ? String(fd.get('contactEmail')) : null,
          contactFirstName: fd.get('contactFirstName') ? String(fd.get('contactFirstName')) : null,
          region: String(fd.get('region') || 'US'),
          language: String(fd.get('language') || 'EN'),
          buyerRole: String(fd.get('buyerRole')),
          publicTrigger: String(fd.get('publicTrigger')),
          minedJargon: fd.get('minedJargon') ? String(fd.get('minedJargon')) : null,
        }),
      });
      e.target.reset();
      await loadCampaignDetails();
    });

    async function handleTouchAction(dispatch) {
      const leadId = document.getElementById('touch-lead-select').value;
      const mailboxId = document.getElementById('touch-mailbox-select').value;
      const templateId = document.getElementById('touch-template-select').value;
      const endpoint = dispatch ? '/api/touches/dispatch' : '/api/touches/render';
      const { data } = await api(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ leadId, mailboxId, templateId, dryRun: true }),
      });
      document.getElementById('touch-preview-box').textContent = JSON.stringify(data, null, 2);
      if (dispatch) await loadCampaignDetails();
    }

    document.getElementById('render-touch-btn').addEventListener('click', () => handleTouchAction(false).catch(err => {
      document.getElementById('touch-preview-box').textContent = String(err);
    }));
    document.getElementById('dispatch-touch-btn').addEventListener('click', () => handleTouchAction(true).catch(err => {
      document.getElementById('touch-preview-box').textContent = String(err);
    }));

    document.getElementById('inbound-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const { data } = await api('/api/inbound', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fromEmail: String(fd.get('fromEmail')),
          subject: String(fd.get('subject') || ''),
          bodyText: String(fd.get('bodyText')),
        }),
      });
      document.getElementById('inbound-result').textContent =
        'Classified: ' + data.classification + ' • Auto-Suppressed: ' + data.autoSuppressed;
      e.target.reset();
      await loadAll();
    });

    document.getElementById('interview-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const campaignId = document.getElementById('campaign-select').value;
      await api('/api/interviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          campaignId,
          buyerRole: String(fd.get('buyerRole')),
          signalVerdict: String(fd.get('signalVerdict')),
          region: String(fd.get('region') || 'US'),
          language: String(fd.get('language') || 'EN'),
          channel: 'COLD_EMAIL',
          painScore: Number(fd.get('painScore')),
          commitmentLevel: Number(fd.get('commitmentLevel')),
          statusQuoAnnualCostUsd: fd.get('statusQuoAnnualCostUsd') ? Number(fd.get('statusQuoAnnualCostUsd')) : null,
        }),
      });
      await loadCampaignDetails();
    });

    applyTranslations();
    loadAll().catch(console.error);
  </script>
</body>
</html>`;
}
