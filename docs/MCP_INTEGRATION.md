# MCP Integration Guide (`stdio` Server)

Customer Discovery CRM includes an official Model Context Protocol (MCP) server built with `@modelcontextprotocol/sdk` (`McpServer` + `StdioServerTransport`), allowing AI coding assistants and research agents (Claude Desktop, Cursor, Gemini CLI, etc.) to manage discovery funnels, render sniper touches, log interviews, and evaluate checkpoints safely.

**Safety Guarantee:** `crm_dispatch_touch` defaults to `dryRun: true` and always executes the full fail-closed `evaluateOutboundPolicy` engine before touching any transport.

---

## 1. Starting the MCP Server

```bash
# Default DB path (./data/crm.db)
npm run mcp

# Custom DB path and transport mode
CRM_DB_PATH=/path/to/my-discovery.db CRM_TRANSPORT=DRY_RUN node src/cli.ts mcp
```

---

## 2. Client Configuration Examples

### Claude Desktop / Cursor (`mcpServers` JSON)

```json
{
  "mcpServers": {
    "customer-discovery-crm": {
      "command": "node",
      "args": ["/absolute/path/to/customer-discovery-crm/src/cli.ts", "mcp"],
      "env": {
        "CRM_DB_PATH": "/absolute/path/to/customer-discovery-crm/data/crm.db",
        "CRM_TRANSPORT": "DRY_RUN"
      }
    }
  }
}
```

### Gemini CLI (`.gemini/settings.json`)

```json
{
  "mcpServers": {
    "customer-discovery-crm": {
      "command": "node",
      "args": ["/absolute/path/to/customer-discovery-crm/src/cli.ts", "mcp"],
      "env": {
        "CRM_DB_PATH": "/absolute/path/to/customer-discovery-crm/data/crm.db",
        "CRM_TRANSPORT": "DRY_RUN"
      }
    }
  }
}
```

---

## 3. Registered MCP Tools

| Tool Name | Purpose | Key Safety Guard |
| :--- | :--- | :--- |
| `crm_list_campaigns` | List campaigns with mode, status, wedge, and targets | Read-only |
| `crm_get_ocean_funnel` | Inspect ocean hierarchy and conversion metrics per cohort | Read-only |
| `crm_narrow_ocean` | Create a narrowed child ocean (`SUB_SEGMENT`, `WEDGE_COHORT`, `SNIPER_BATCH`) and filter leads | Persists `narrowing_rationale` & audit log |
| `crm_upsert_lead` | Add or update a lead with `buyer_role`, `public_trigger`, `language`, `itar_ear_restricted` | Auto-derives `cohort_type` |
| `crm_render_sniper_touch` | Render a sequence touch and run `evaluateOutboundPolicy` preview | Zero send side effects |
| `crm_dispatch_touch` | Atomically reserve and dispatch a touch (`BEGIN IMMEDIATE`) | Defaults `dryRun: true`; fail-closed policy gate |
| `crm_record_inbound_reply` | Classify ES/EN reply and auto-suppress `OPT_OUT` / `HARD_BOUNCE` | Cancels pending touches immediately |
| `crm_log_interview` | Record interview scores (`pain_score`, `commitment_level`, `signal_verdict`, quotes) | Validates `0..5` bounds |
| `crm_evaluate_checkpoint` | Evaluate `Mode A` or `Mode B` Checkpoints 1–3 + campaign `§9` overrides | Enforces `CHANNEL_PARTNER` exclusion & `END_USER` hold |

---

## 4. Registered MCP Resources

| Resource URI | Description |
| :--- | :--- |
| `crm://campaigns` | JSON snapshot of all campaigns and their override rules |
| `crm://suppression-list` | Current normalized email/domain suppression list |
| `crm://compliance/tos-policy` | Summary of active ToS, warm-up, DNS, and anti-slop guardrails |

---

## 5. External MCP Mail Relay (`McpRelayTransport`)

When `provider_type = 'MCP_EXTERNAL'` is configured on a mailbox, Customer Discovery CRM validates every policy rule locally first, then delegates only policy-cleared payloads to your authorized external MCP mail relay callback — keeping provider OAuth/SMTP credentials isolated outside the CRM database.
