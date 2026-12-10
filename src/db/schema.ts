import type { DatabaseSync } from 'node:sqlite';

export const SCHEMA_VERSION = 1;

export const SCHEMA_TABLES = [
  'campaigns',
  'oceans',
  'leads',
  'sender_domains',
  'sender_mailboxes',
  'sequence_templates',
  'outbound_touches',
  'suppression_list',
  'inbound_events',
  'interviews',
  'experiments',
  'audit_log',
] as const;

export const SCHEMA_DDL = `
CREATE TABLE IF NOT EXISTS campaigns (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  mode TEXT NOT NULL,
  status TEXT NOT NULL,
  linked_idea_id TEXT NULL,
  linked_problem_id TEXT NULL,
  linked_hypothesis_id TEXT NULL,
  wedge_summary TEXT NOT NULL DEFAULT '',
  red_team_prohibitions_json TEXT NOT NULL DEFAULT '[]',
  target_acv_min_usd REAL NULL,
  target_acv_max_usd REAL NULL,
  target_primary_n INTEGER NOT NULL DEFAULT 15,
  target_partner_n INTEGER NOT NULL DEFAULT 5,
  min_regions INTEGER NOT NULL DEFAULT 2,
  scorecard_overrides_json TEXT NULL,
  source_markdown_path TEXT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS oceans (
  id TEXT PRIMARY KEY,
  parent_id TEXT NULL REFERENCES oceans(id) ON DELETE SET NULL,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  level TEXT NOT NULL,
  status TEXT NOT NULL,
  region_scope_json TEXT NOT NULL DEFAULT '[]',
  languages_json TEXT NOT NULL DEFAULT '[]',
  icp_criteria_json TEXT NOT NULL DEFAULT '{}',
  anti_patterns_json TEXT NOT NULL DEFAULT '[]',
  narrowing_rationale TEXT NOT NULL DEFAULT '',
  target_acv_usd REAL NULL,
  estimated_accounts INTEGER NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS leads (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  ocean_id TEXT NULL REFERENCES oceans(id) ON DELETE SET NULL,
  company_name TEXT NOT NULL,
  company_domain TEXT NULL,
  company_size_employees INTEGER NULL,
  company_revenue_band TEXT NULL,
  region TEXT NOT NULL DEFAULT '',
  language TEXT NOT NULL DEFAULT 'EN',
  contact_name TEXT NULL,
  contact_first_name TEXT NULL,
  contact_title TEXT NOT NULL DEFAULT '',
  contact_email TEXT NULL,
  linkedin_url TEXT NULL,
  buyer_role TEXT NOT NULL,
  cohort_type TEXT NOT NULL,
  channel TEXT NOT NULL,
  public_trigger TEXT NOT NULL DEFAULT '',
  trigger_source_url TEXT NULL,
  trigger_verified_at TEXT NULL,
  mined_jargon TEXT NULL,
  itar_ear_restricted INTEGER NOT NULL DEFAULT 0,
  phi_present INTEGER NOT NULL DEFAULT 0,
  stage TEXT NOT NULL DEFAULT 'SOURCED',
  referred_by_lead_id TEXT NULL REFERENCES leads(id) ON DELETE SET NULL,
  icp_tags_json TEXT NOT NULL DEFAULT '[]',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sender_domains (
  id TEXT PRIMARY KEY,
  domain TEXT NOT NULL UNIQUE,
  is_primary_corporate_domain INTEGER NOT NULL DEFAULT 0,
  is_free_webmail INTEGER NOT NULL DEFAULT 0,
  spf_verified INTEGER NOT NULL DEFAULT 0,
  dkim_verified INTEGER NOT NULL DEFAULT 0,
  dmarc_verified INTEGER NOT NULL DEFAULT 0,
  daily_domain_limit INTEGER NOT NULL DEFAULT 40,
  warmup_started_at TEXT NULL,
  warmup_stage_day INTEGER NOT NULL DEFAULT 1,
  physical_address TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'WARMING',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sender_mailboxes (
  id TEXT PRIMARY KEY,
  domain_id TEXT NOT NULL REFERENCES sender_domains(id) ON DELETE CASCADE,
  email_address TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL DEFAULT '',
  sender_identity_line TEXT NOT NULL DEFAULT '',
  provider_type TEXT NOT NULL DEFAULT 'DRY_RUN',
  daily_limit INTEGER NOT NULL DEFAULT 25,
  hourly_limit INTEGER NOT NULL DEFAULT 6,
  min_jitter_seconds INTEGER NOT NULL DEFAULT 90,
  max_jitter_seconds INTEGER NOT NULL DEFAULT 240,
  warmup_enabled INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sequence_templates (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  ocean_id TEXT NULL REFERENCES oceans(id) ON DELETE SET NULL,
  touch_number INTEGER NOT NULL CHECK (touch_number BETWEEN 1 AND 5),
  day_offset INTEGER NOT NULL DEFAULT 0,
  channel TEXT NOT NULL,
  language TEXT NOT NULL,
  cohort_target TEXT NOT NULL DEFAULT 'PRIMARY_ICP',
  subject_template TEXT NOT NULL DEFAULT '',
  body_template TEXT NOT NULL,
  requires_trigger INTEGER NOT NULL DEFAULT 1,
  allow_external_links INTEGER NOT NULL DEFAULT 0,
  max_words INTEGER NOT NULL DEFAULT 180,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS outbound_touches (
  id TEXT PRIMARY KEY,
  lead_id TEXT NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  mailbox_id TEXT NULL REFERENCES sender_mailboxes(id) ON DELETE SET NULL,
  template_id TEXT NULL REFERENCES sequence_templates(id) ON DELETE SET NULL,
  touch_number INTEGER NOT NULL CHECK (touch_number BETWEEN 1 AND 5),
  channel TEXT NOT NULL,
  language TEXT NOT NULL,
  rendered_subject TEXT NOT NULL DEFAULT '',
  rendered_body TEXT NOT NULL DEFAULT '',
  thread_id TEXT NULL,
  provider_message_id TEXT NULL,
  in_reply_to TEXT NULL,
  transport_mode TEXT NOT NULL,
  status TEXT NOT NULL,
  policy_check_json TEXT NULL,
  scheduled_for TEXT NULL,
  sent_at TEXT NULL,
  created_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_active_touch_unique
  ON outbound_touches(lead_id, campaign_id, touch_number)
  WHERE status IN ('SCHEDULED', 'SENT', 'DRY_RUN_SENT');

CREATE TABLE IF NOT EXISTS suppression_list (
  id TEXT PRIMARY KEY,
  email_normalized TEXT NOT NULL UNIQUE,
  domain_normalized TEXT NOT NULL,
  reason TEXT NOT NULL,
  source_text TEXT NOT NULL DEFAULT '',
  lead_id TEXT NULL REFERENCES leads(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS inbound_events (
  id TEXT PRIMARY KEY,
  lead_id TEXT NULL REFERENCES leads(id) ON DELETE SET NULL,
  touch_id TEXT NULL REFERENCES outbound_touches(id) ON DELETE SET NULL,
  from_email TEXT NOT NULL,
  subject TEXT NOT NULL DEFAULT '',
  body_snippet TEXT NOT NULL DEFAULT '',
  classification TEXT NOT NULL,
  auto_suppressed INTEGER NOT NULL DEFAULT 0,
  received_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS interviews (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  ocean_id TEXT NULL REFERENCES oceans(id) ON DELETE SET NULL,
  lead_id TEXT NULL REFERENCES leads(id) ON DELETE SET NULL,
  interview_date TEXT NOT NULL,
  language TEXT NOT NULL,
  region TEXT NOT NULL,
  channel TEXT NOT NULL,
  buyer_role TEXT NOT NULL,
  signal_verdict TEXT NOT NULL,
  pain_score INTEGER NOT NULL CHECK (pain_score BETWEEN 0 AND 5),
  commitment_level INTEGER NOT NULL CHECK (commitment_level BETWEEN 0 AND 5),
  status_quo_annual_cost_usd REAL NULL,
  weekly_hours_burned REAL NULL,
  incumbent_sufficient INTEGER NOT NULL DEFAULT 0,
  recording_bot_used INTEGER NOT NULL DEFAULT 0,
  pitched_before_blind_window INTEGER NOT NULL DEFAULT 0,
  last_incident_90d INTEGER NOT NULL DEFAULT 0,
  verbatim_quotes_json TEXT NOT NULL DEFAULT '[]',
  shorthand_notes TEXT NOT NULL DEFAULT '',
  intros_promised_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS experiments (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  lead_id TEXT NULL REFERENCES leads(id) ON DELETE SET NULL,
  experiment_type TEXT NOT NULL,
  mutual_nda_signed INTEGER NOT NULL DEFAULT 0,
  itar_ear_cleared INTEGER NOT NULL DEFAULT 0,
  phi_cleared INTEGER NOT NULL DEFAULT 0,
  zero_public_llm_verified INTEGER NOT NULL DEFAULT 0,
  retention_purge_due_at TEXT NULL,
  purged_at TEXT NULL,
  human_hours_spent REAL NULL,
  projected_gross_margin_pct REAL NULL,
  success_metric_passed INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'PLANNED',
  summary TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_type TEXT NOT NULL,
  actor TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  payload_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_oceans_campaign ON oceans(campaign_id, level);
CREATE INDEX IF NOT EXISTS idx_oceans_parent ON oceans(parent_id);
CREATE INDEX IF NOT EXISTS idx_leads_campaign_stage ON leads(campaign_id, stage);
CREATE INDEX IF NOT EXISTS idx_leads_ocean ON leads(ocean_id);
CREATE INDEX IF NOT EXISTS idx_leads_email ON leads(contact_email);
CREATE INDEX IF NOT EXISTS idx_mailboxes_domain ON sender_mailboxes(domain_id);
CREATE INDEX IF NOT EXISTS idx_templates_campaign ON sequence_templates(campaign_id, touch_number, language, cohort_target);
CREATE INDEX IF NOT EXISTS idx_touches_mailbox_sent ON outbound_touches(mailbox_id, status, sent_at);
CREATE INDEX IF NOT EXISTS idx_touches_lead_campaign ON outbound_touches(lead_id, campaign_id);
CREATE INDEX IF NOT EXISTS idx_suppression_domain ON suppression_list(domain_normalized);
CREATE INDEX IF NOT EXISTS idx_inbound_lead ON inbound_events(lead_id, received_at);
CREATE INDEX IF NOT EXISTS idx_interviews_campaign ON interviews(campaign_id, signal_verdict, buyer_role);
CREATE INDEX IF NOT EXISTS idx_experiments_campaign ON experiments(campaign_id, status, retention_purge_due_at);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON audit_log(entity_type, entity_id, created_at);
`;

export function initializeSchema(db: DatabaseSync): void {
  db.exec(SCHEMA_DDL);
}
