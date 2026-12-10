# Customer Discovery CRM

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js >=24](https://img.shields.io/badge/Node.js-%3E%3D24.0.0-339933.svg)](https://nodejs.org/)
[![MCP Ready](https://img.shields.io/badge/MCP-stdio%20%2B%20InMemory-purple.svg)](docs/MCP_INTEGRATION.md)
[![Default Mode: DRY_RUN](https://img.shields.io/badge/Default%20Transport-DRY__RUN-orange.svg)](docs/TOS_COMPLIANCE.md)

An open-source, MIT-licensed **Customer Discovery CRM** built for founder-led discovery: **"massive yet sniper" outbound** from your own custom domain, **progressive ocean narrowing** (*acotamiento de océanos*), **evidence-based interview scorecarding**, and **strict Terms of Service compliance** for Google Workspace/Gmail, Gemini, SMTP relays, and MCP.

Zero native C++ dependencies. Zero cloud lock-in. Runs locally on **Node.js `>=24`** with built-in **`node:sqlite`** (WAL mode).

> **Español:** ¿Prefieres una guía práctica paso a paso en español? Consulta [`docs/GUIDE.es.md`](docs/GUIDE.es.md).

---

## Why This Exists

Early-stage founders doing customer discovery usually break in one of two ways:
1. **Spray-and-pray "AI slop"** from consumer Gmail accounts or their main corporate domain — burning sender reputation, violating Google/CAN-SPAM/GDPR rules, and learning nothing.
2. **Undisciplined interview notes** — mixing `END_USER` complaints with `ECONOMIC_BUYER` budget authority, counting warm favors as signal, or failing to narrow a broad market into a winnable wedge.

**Customer Discovery CRM** enforces discipline at both layers:
- **Sniper Outbound Engine:** Public-trigger personalization (`requires_trigger`), anti-AI-slop & unrendered-placeholder rejection, Touch-1 no-links hygiene, automatic reply stop, ES/EN opt-out auto-suppression, warm-up ramps, and atomic SQLite reservation (`BEGIN IMMEDIATE`).
- **Ocean Narrowing (*Acotamiento de Océanos*):** Hierarchical market tree (`BROAD_OCEAN -> SUB_SEGMENT -> WEDGE_COHORT -> SNIPER_BATCH`) with cohort conversion metrics.
- **Evidence Scorecard & Checkpoints:** Strict Primary ICP vs. `CHANNEL_PARTNER` separation, `End-User-Only` hold guard, `Mode A` (`n>=10`) and `Mode B` (`Checkpoint 1 n=10`, `Checkpoint 2 n>=15`, `Checkpoint 3 n>=30`) verdict evaluation, Level-3 NDA experiment tracking, and campaign-specific override rules.
- **Official MCP Server + Localhost Web UI + CLI:** Operate via Claude/Cursor/Gemini CLI (`stdio` MCP), a bilingual (`ES`/`EN`) localhost dashboard (`127.0.0.1`), or scripted CLI commands.

---

## Quickstart (Zero Credentials Required)

Requirements: **Node.js >= 24.0.0** (verified on `v26.14.0`).

```bash
git clone https://github.com/danielbolivar/customer-discovery-crm.git
cd customer-discovery-crm
npm install
cp .env.example .env
```

Run the full typecheck, test suite, and deterministic dry-run verification (no credentials, no network calls, no real emails sent):

```bash
npm run typecheck
npm run build
npm test
npm run verify:dry-run
```

Start the CLI or localhost dashboard (`127.0.0.1:4310`):

```bash
# Initialize DB & load the bundled standalone sample campaign
node src/cli.ts init
node src/cli.ts import-sample

# Start the localhost REST API (127.0.0.1:4310)
npm run web

# Start the modern TanStack Start + ui-sdk mobile-first Web UI (127.0.0.1:4312 -> proxies /api to 4310)
pnpm --dir web install
npm run web:build
npm run web:start

# Or start the official MCP server over stdio
npm run mcp
```

If you maintain structured Markdown discovery campaigns (`CAMP-000`..`CAMP-004` style), you can import an entire directory directly:

```bash
node src/cli.ts import-discovery --dir /path/to/discovery
```

---

## Architecture Overview

```text
+-------------------------------------------------------------------+
|  Interfaces: CLI (src/cli.ts) | MCP Server (stdio) | Web UI (ES/EN)|
+-------------------------------------------------------------------+
|  Domain & Importers:                                               |
|  - Ocean Funnel Narrowing (src/domain/ocean-funnel.ts)             |
|  - Scorecard & Checkpoints (src/domain/scorecard.ts)               |
|  - Discovery & Sample Importers (src/importers/)                   |
+-------------------------------------------------------------------+
|  Compliance, Sequences & Transports (Fail-Closed):                 |
|  - Outbound Policy Engine (src/compliance/policy-engine.ts)        |
|  - ES/EN Opt-Out Classifier & Suppression (src/compliance/)        |
|  - Sniper Template Engine (src/sequences/template-engine.ts)       |
|  - DryRun | GmailOAuth2 (REST) | CustomSmtp | McpRelay           |
|  - Opt-in GeminiAdapter (ZDR + ITAR/EAR/PHI gated)                 |
+-------------------------------------------------------------------+
|  Storage: Built-in node:sqlite (WAL + FK + BEGIN IMMEDIATE)        |
+-------------------------------------------------------------------+
```

For full details, see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## Custom Domain & Terms of Service Safeguards

**`CRM_TRANSPORT=DRY_RUN` is the default.** Switching to live sending enforces hard-coded policy gates before any touch leaves the system:

- **Dedicated Secondary Domain Required:** Blocks free consumer webmail (`gmail.com`, `yahoo.com`, `outlook.com`, `icloud.com`, etc.) and isolates your primary corporate domain unless explicitly overridden.
- **DNS Auth Verification:** Blocks sending unless `SPF`, `DKIM`, and `DMARC` are verified on the sender domain.
- **Warm-up Ramp & Rate Caps:** Enforces Day 1–7 (`5/day`), Day 8–14 (`10/day`), Day 15–21 (`20/day`), and Day 22+ mailbox/domain limits, hourly caps, and randomized cadence jitter. `DRY_RUN_SENT` never consumes live warm-up capacity.
- **Official APIs Only:** `GmailOAuth2Transport` uses the official Gmail REST API v1 with minimal `gmail.send` scope (never headless browser scraping or consumer password automation). `CustomSmtpTransport` uses strict TLS (`rejectUnauthorized: true`) and CRLF header-injection defense.
- **ES/EN Auto-Suppression & Auto-Stop:** Replies matching ES/EN opt-out phrases or hard bounces immediately update `suppression_list`, cancel scheduled follow-ups, and halt all future outreach. Engaged prospects automatically stop receiving cold follow-up bumps.
- **Opt-In AI Guardrails:** `GeminiAdapter` is disabled by default (`ALLOW_AI_DRAFTING=false`), blocks all ITAR/EAR or unapproved PHI records, requires paid-tier Zero Data Retention attestation (`GEMINI_DPA_ZDR_CONFIRMED=true`), scrubs PII before API calls, and runs every draft through `evaluateOutboundPolicy`.

Read the full compliance specification in [`docs/TOS_COMPLIANCE.md`](docs/TOS_COMPLIANCE.md).

---

## Bilingual Workflow (`ES` + `EN`)

Every campaign, ocean cohort, lead, sequence template, opt-out classifier, and web dashboard view supports both **Spanish (`ES`)** and **English (`EN`)** natively:
- Sequence templates match lead `language` (`ES` or `EN`) and `cohort_type` (`PRIMARY_ICP` vs. `CHANNEL_PARTNER`).
- Inbound reply classification detects opt-outs, hard bounces, referrals, and meeting confirmations in both English and Spanish.
- The localhost dashboard toggles live between `ES` and `EN`.

---

## Documentation

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — Data model, SQLite concurrency model, and module boundaries
- [`docs/TOS_COMPLIANCE.md`](docs/TOS_COMPLIANCE.md) — Google/Gmail/Gemini ToS, CAN-SPAM, GDPR B2B, and ITAR/EAR/PHI controls
- [`docs/MCP_INTEGRATION.md`](docs/MCP_INTEGRATION.md) — MCP client setup (`stdio`), tool schemas, and resource URIs
- [`docs/GUIDE.es.md`](docs/GUIDE.es.md) — Guía práctica completa en español para founders

---

## Contributing & License

Contributions are welcome! Please run `npm run typecheck && npm run build && npm test && npm run verify:dry-run` before opening a pull request.

Licensed under the [MIT License](LICENSE).
