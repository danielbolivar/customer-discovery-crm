# Terms of Service, Privacy & Deliverability Compliance

Customer Discovery CRM is engineered **fail-closed** so founders can run disciplined discovery outbound without violating Google/Gmail/Gemini Terms of Service, SMTP provider acceptable-use policies, CAN-SPAM, or GDPR B2B legitimate-interest standards.

---

## 1. Google Workspace & Gmail API Policy Controls

1. **No Browser Automation or Consumer Scraping:**
   - The CRM **never** automates `mail.google.com` via Playwright/Puppeteer or logs into consumer `@gmail.com` accounts via IMAP/SMTP password scraping.
   - Official Gmail dispatch (`GmailOAuth2Transport`) uses only `https://gmail.googleapis.com/gmail/v1/users/me/messages/send` with user-owned OAuth2 credentials and minimal scope (`https://www.googleapis.com/auth/gmail.send`, plus optional `gmail.readonly` if reading replies).
2. **Free Webmail & Primary Domain Blocking:**
   - `evaluateOutboundPolicy` rejects any sender domain flagged `is_free_webmail = true` or matching built-in consumer domains (`gmail.com`, `googlemail.com`, `yahoo.com`, `hotmail.com`, `outlook.com`, `live.com`, `icloud.com`, `proton.me`, `protonmail.com`, `aol.com`).
   - Primary corporate domains (`is_primary_corporate_domain = true`) are blocked by default (`PRIMARY_DOMAIN_ISOLATION`) to protect core corporate deliverability. Founders should configure a dedicated secondary domain (e.g., `outreach.example.com`).
3. **DNS Authentication Gate:**
   - Sending is blocked (`DNS_AUTH_INCOMPLETE`) unless `spf_verified`, `dkim_verified`, and `dmarc_verified` are verified on `sender_domains`.
4. **Warm-Up Ramps, Rate Limits & Backoff:**
   - Warm-up schedule (when `warmup_enabled = true`):
     - Days 1–7: max `5` emails/day
     - Days 8–14: max `10` emails/day
     - Days 15–21: max `20` emails/day
     - Day 22+: `mailbox.daily_limit` (default `25`)
   - Enforces per-mailbox hourly caps (`hourly_limit`, default `6`), per-domain daily caps (`daily_domain_limit`, default `40`), and randomized jitter (`90–240s`).
   - HTTP `429` or `403 rateLimitExceeded` immediately trips the mailbox status to `RATE_LIMITED` and halts the batch.
   - **Quota Isolation:** `DRY_RUN_SENT` records never consume live warm-up quotas.

---

## 2. Gemini API Terms & Confidentiality Guardrails (`src/ai/gemini-adapter.ts`)

1. **Disabled by Default:** `ALLOW_AI_DRAFTING=false` out of the box. All templates work deterministically without any LLM call.
2. **Free-Tier Exclusion for Confidential Data:** Under Google's Gemini API Terms, free-tier API usage may be logged/reviewed for product improvement. Any confidential or NDA context is blocked unless `GEMINI_DPA_ZDR_CONFIRMED=true` (attesting Paid Tier / Zero Data Retention DPA).
3. **Absolute ITAR/EAR & PHI Blocks:**
   - Leads marked `itar_ear_restricted = true` are **unconditionally blocked** from Gemini API calls.
   - Leads marked `phi_present = true` are blocked unless both `ALLOW_PHI_TO_AI=true` and `GEMINI_BAA_CONFIRMED=true` (BAA attested).
4. **PII Scrubbing & Post-Generation Gate:** Contact names, emails, LinkedIn URLs, and raw NDA text are scrubbed before sending prompts to `generativelanguage.googleapis.com`, and every AI-assisted draft must pass `evaluateOutboundPolicy` before persistence.

---

## 3. CAN-SPAM, GDPR B2B & Anti-Slop Enforcement

1. **Mandatory Physical Address & ES/EN Opt-Out Line:**
   - Every email must contain the sender's identity, `domain.physical_address`, and a clear ES or EN opt-out instruction (e.g., `Reply "no thanks"` / `Responde "no" y te retiro al instante`), plus RFC `List-Unsubscribe` headers on live transports.
2. **Instant Suppression & Auto-Stop:**
   - Any inbound reply classified as `OPT_OUT` (ES/EN phrases such as `"no"`, `"no thanks"`, `"unsubscribe"`, `"baja"`, `"no me escribas"`) or `HARD_BOUNCE` (`550 5.1.1`) writes to `suppression_list`, updates `lead.stage` to `OPTED_OUT` / `BOUNCED`, cancels all `DRAFT` / `SCHEDULED` touches for that lead, and appends an `audit_log` event.
   - Once a prospect moves to `REPLIED`, `INTERVIEW_SCHEDULED`, `INTERVIEWED`, `LEVEL_3_SAMPLE`, or `LEVEL_4_5_COMMITTED`, cold follow-ups (Touches 2–4) are automatically blocked (`LEAD_ALREADY_ENGAGED`).
3. **Anti-AI-Slop & Touch-1 Hygiene:**
   - Requires a verified `public_trigger` (`>= 8` characters) when `template.requires_trigger = true`.
   - Rejects unreplaced `{{...}}` tokens, instructional bracket placeholders (`[Nombre]`, `[Company]`, `[Trigger Real...]`), and banned generic spam phrases (`"hope this email finds you well"`, `"10x your roi"`, etc.).
   - Forbids external links and scheduling URLs (`http://`, `https://`, `calendly.com`, `cal.com`) on Touch 1 when `allow_external_links = false`.

---

## 4. Level-3 Experiment Retention & Secrets Hygiene

- Level-3 NDA experiments (`experiments`) track `mutual_nda_signed`, `itar_ear_cleared`, `phi_cleared`, `zero_public_llm_verified`, and a 30-day `retention_purge_due_at` deadline surfaced in `diagnostics`.
- `.env` and `*.db*` are gitignored; OAuth tokens, SMTP passwords, and API keys are never written to SQLite or `audit_log`.
