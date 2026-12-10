# Architecture — Customer Discovery CRM

## 1. Design Principles

1. **Zero Native Addon Friction:** Uses Node.js `>=24` built-in `node:sqlite` (`DatabaseSync`), `node:http`, `node:net`, `node:tls`, `node:crypto`, and `node:test`. No `node-gyp`, Python, or C++ compiler required.
2. **Fail-Closed Outbound Dispatch:** Policy evaluation, rate-limit counting, active-touch idempotency, and transport reservation execute inside an atomic SQLite `BEGIN IMMEDIATE` transaction before any external network call.
3. **Bilingual & Global from Day 0:** First-class `ES`/`EN` templates, region tracking, and multi-region scorecard validation.
4. **Strict Separation of Signal Cohorts:** `PRIMARY_ICP` (`END_USER`, `CHAMPION`, `ECONOMIC_BUYER`) and `CHANNEL_PARTNER` are isolated at the schema, template, and scorecard levels so partner feedback never contaminates ICP validation denominators.

---

## 2. Database Schema (`src/db/schema.ts`)

SQLite is opened in `WAL` mode with `PRAGMA foreign_keys = ON` and `PRAGMA busy_timeout = 5000`.

### Core Tables (12)

| Table | Purpose | Key Constraints / Indexes |
| :--- | :--- | :--- |
| `campaigns` | Discovery campaigns (`MODE_A` / `MODE_B`), wedge summary, red-team prohibitions, `scorecard_overrides_json` | PK `id` |
| `oceans` | Hierarchical market tree (`BROAD_OCEAN -> SUB_SEGMENT -> WEDGE_COHORT -> SNIPER_BATCH`) | Self-FK `parent_id`, FK `campaign_id` |
| `leads` | Accounts & contacts, `buyer_role`, derived `cohort_type`, `public_trigger`, `itar_ear_restricted`, `phi_present`, `stage` | FK `campaign_id`, `ocean_id`, `referred_by_lead_id` |
| `sender_domains` | Dedicated secondary outbound domains, DNS verification flags, warm-up day, physical address | `UNIQUE(domain)` |
| `sender_mailboxes` | Sending mailboxes bound to a domain, provider type, hourly/daily limits, jitter bounds | `UNIQUE(email_address)`, FK `domain_id` |
| `sequence_templates` | Sniper touch templates (`1..5`), day offsets, language (`ES`/`EN`), cohort target, trigger & link rules | `CHECK(touch_number BETWEEN 1 AND 5)` |
| `outbound_touches` | Rendered and dispatched touches with thread/message IDs and persisted `policy_check_json` | Partial unique index `idx_active_touch_unique` on `(lead_id, campaign_id, touch_number)` for `('SCHEDULED', 'SENT', 'DRY_RUN_SENT')` |
| `suppression_list` | Normalized email and domain opt-out / hard-bounce blocklist | `UNIQUE(email_normalized)` |
| `inbound_events` | Inbound replies/bounces with ES/EN classification and `auto_suppressed` audit flag | FK `lead_id`, `touch_id` |
| `interviews` | Logged customer discovery interviews (`pain_score`, `commitment_level`, `signal_verdict`, `incumbent_sufficient`, status quo cost) | `CHECK(pain_score BETWEEN 0 AND 5)` |
| `experiments` | Level-3 NDA/shadow-audit/concierge experiments, ITAR/PHI/ZDR clearances, gross margin, 30-day retention purge tracking | FK `campaign_id`, `lead_id` |
| `audit_log` | Immutable append-only log of policy blocks, dispatches, suppressions, ocean narrowings, and scorecard checks | `AUTOINCREMENT` PK |

---

## 3. Atomic Dispatch & Concurrency Flow

```text
renderSniperTouch()
  │
  ▼
withImmediateTransaction(db, () => {
  1. Load lead, campaign, domain, mailbox, template, priorTouch
  2. Check suppression_list & idx_active_touch_unique
  3. Count hourly & daily sends (DRY_RUN isolated from live warm-up quotas)
  4. evaluateOutboundPolicy(...)
     ├─ FAIL -> insert outbound_touches(status='BLOCKED_BY_POLICY') + audit_log -> return blocked
     └─ PASS -> insert outbound_touches(status='SCHEDULED') -> commit reservation
})
  │
  ▼
OutboundTransport.send(payload)   // DryRun | GmailOAuth2 | CustomSmtp | McpRelay
  │
  ▼
withImmediateTransaction(db, () => {
  Update touch status ('DRY_RUN_SENT' | 'SENT' | 'BOUNCED' | 'FAILED')
  Advance lead.stage (or auto-suppress on hard bounce / trip RATE_LIMITED on 429)
  Append audit_log
})
```

---

## 4. Ocean Narrowing & Scorecard Pipeline

- **Ocean Narrowing (`src/domain/ocean-funnel.ts`):** Creates a child `Ocean` node from a parent ocean, filters leads by region, language, employee count, `buyer_role`, ICP tags, and ITAR/EAR/PHI exclusions, moves matching leads to the child node, and logs the narrowing rationale.
- **Scorecard Evaluator (`src/domain/scorecard.ts`):**
  - Counts ONLY `signal_verdict === 'VALID_SIGNAL'` and `buyer_role !== 'CHANNEL_PARTNER'` in the Primary ICP denominator (`n`).
  - Separates `CHANNEL_PARTNER` into `partnerCohort` and tracks `CONTAMINATED`, `WARM_FAVOR`, and `OUT_OF_ICP` in `excludedCounts`.
  - Evaluates `MODE_A_CHECKPOINT` (`n >= 10`) and `MODE_B` (`CHECKPOINT_1` `n = 10`, `CHECKPOINT_2` `n >= 15`, `CHECKPOINT_3` `n >= 30`), enforcing both the global scorecard floor and campaign-specific `scorecardOverrides` (`IDEA-XXX §9` rules).
  - Flags `HOLD_END_USER_ONLY` if high pain (`>= 4`) exists solely among `END_USER` interviews with zero `ECONOMIC_BUYER` interviews.

---

## 5. Module Layout

```text
src/
├── types/domain.ts               # Enums (as const), entity & policy interfaces
├── db/
│   ├── schema.ts                 # 12 SQLite tables & indexes
│   ├── client.ts                 # WAL connection & BEGIN IMMEDIATE helper
│   └── repositories.ts           # Typed CRUD & query helpers
├── compliance/
│   ├── policy-engine.ts          # Fail-closed outbound policy rules
│   └── suppression.ts            # ES/EN reply classifier & auto-suppression
├── sequences/
│   └── template-engine.ts        # Sniper variable interpolation & threading
├── transports/
│   ├── transport.ts              # OutboundTransport interface & DryRunTransport
│   ├── gmail-oauth2.ts           # Official Gmail REST API v1 transport
│   ├── custom-smtp.ts            # TLS/STARTTLS SMTP transport
│   └── mcp-relay.ts              # External MCP mail server relay
├── ai/
│   └── gemini-adapter.ts         # Opt-in, ZDR/ITAR/PHI-gated drafting helper
├── domain/
│   ├── ocean-funnel.ts           # Progressive ocean narrowing & funnel stats
│   └── scorecard.ts              # Checkpoint & §9 override evaluator
├── importers/
│   └── discovery-importer.ts     # Markdown campaign & JSON sample importer
├── mcp/server.ts                 # Official @modelcontextprotocol/sdk server
├── web/                          # Localhost 127.0.0.1 dashboard & CSRF-safe API
├── cli.ts                        # CLI entrypoint & dry-run-verify suite
└── index.ts                      # Library public barrel
```
