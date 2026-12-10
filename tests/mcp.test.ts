import assert from 'node:assert/strict';
import { dirname, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { openDatabase } from '../src/db/client.ts';
import { createRepositories } from '../src/db/repositories.ts';
import { importSamplePack } from '../src/importers/discovery-importer.ts';
import { createCrmMcpServer } from '../src/mcp/server.ts';
import {
  BUYER_ROLES,
  COHORT_TYPES,
  DISCOVERY_CHANNELS,
  DOMAIN_STATUSES,
  INBOUND_CLASSIFICATIONS,
  LANGUAGES,
  LEAD_STAGES,
  OCEAN_LEVELS,
  SIGNAL_VERDICTS,
  TOUCH_STATUSES,
} from '../src/types/domain.ts';

function getSamplePackPath(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), '../samples/campaigns/sample-pack.json');
}

function parseToolText<T>(result: Record<string, unknown>): T {
  const blocks = (result.content ?? []) as Array<{ type: string; text: string }>;
  assert.ok(blocks.length >= 1, 'Expected at least 1 text block');
  return JSON.parse(blocks[0]!.text) as T;
}

function parseResourceText<T>(result: { contents: Array<{ text?: string }> }): T {
  assert.ok(result.contents.length >= 1, 'Expected at least 1 resource content item');
  const text = result.contents[0]!.text;
  assert.equal(typeof text, 'string', 'Expected text resource content');
  return JSON.parse(text!) as T;
}

describe('M4 MCP Server: 9 tools and 3 resources via InMemoryTransport', () => {
  it('registers all 9 tools and 3 resources and enforces dry-run + policy gates end-to-end', async () => {
    const db = openDatabase(':memory:');
    importSamplePack(db, getSamplePackPath());
    const repos = createRepositories(db);

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const server = createCrmMcpServer(db);
    const client = new Client({ name: 'mcp-test-client', version: '0.1.0' });

    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    try {
      // List tools & resources
      const toolsResult = await client.listTools();
      const toolNames = toolsResult.tools.map((t) => t.name).sort();
      assert.deepEqual(toolNames, [
        'crm_dispatch_touch',
        'crm_evaluate_checkpoint',
        'crm_get_ocean_funnel',
        'crm_list_campaigns',
        'crm_log_interview',
        'crm_narrow_ocean',
        'crm_record_inbound_reply',
        'crm_render_sniper_touch',
        'crm_upsert_lead',
      ]);

      const resourcesResult = await client.listResources();
      const resourceUris = resourcesResult.resources.map((r) => r.uri).sort();
      assert.deepEqual(resourceUris, [
        'crm://campaigns',
        'crm://compliance/tos-policy',
        'crm://suppression-list',
      ]);

      // 1. crm_list_campaigns
      const listRes = await client.callTool({
        name: 'crm_list_campaigns',
        arguments: { mode: 'MODE_B' },
      });
      const listData = parseToolText<{ count: number; campaigns: Array<{ id: string }> }>(listRes);
      assert.equal(listData.count, 1);
      assert.equal(listData.campaigns[0]!.id, 'SAMPLE-MODE-B');

      // 2. crm_get_ocean_funnel
      const funnelRes = await client.callTool({
        name: 'crm_get_ocean_funnel',
        arguments: { campaignId: 'SAMPLE-MODE-B' },
      });
      const funnelData = parseToolText<{
        hierarchy: unknown[];
        metrics: { sourced: number; primaryInterviewsValid: number; partnerInterviewsValid: number };
      }>(funnelRes);
      assert.ok(funnelData.hierarchy.length >= 1);
      assert.ok(funnelData.metrics.sourced >= 5);
      assert.equal(funnelData.metrics.primaryInterviewsValid, 2);
      assert.equal(funnelData.metrics.partnerInterviewsValid, 1);

      // 3. crm_narrow_ocean
      const narrowRes = await client.callTool({
        name: 'crm_narrow_ocean',
        arguments: {
          campaignId: 'SAMPLE-MODE-B',
          parentOceanId: 'OCN-SMP-SUB-NA',
          name: 'MCP Non-ITAR US/MX Wedge',
          level: OCEAN_LEVELS.WEDGE_COHORT,
          narrowingRationale: 'Filter out ITAR/EAR restricted leads from NA sub-segment',
          filter: { region: 'US', excludeItarEar: true },
        },
      });
      const narrowData = parseToolText<{
        ocean: { id: string; level: string };
        movedLeadCount: number;
      }>(narrowRes);
      assert.equal(narrowData.ocean.level, OCEAN_LEVELS.WEDGE_COHORT);
      // LEAD-SMP-4 is ITAR-restricted in OCN-SMP-SUB-NA, so it must NOT be moved
      const itarLead = repos.leads.getById('LEAD-SMP-4');
      assert.equal(itarLead?.oceanId, 'OCN-SMP-SUB-NA');

      // 4. crm_upsert_lead
      const upsertRes = await client.callTool({
        name: 'crm_upsert_lead',
        arguments: {
          id: 'LEAD-MCP-NEW',
          campaignId: 'SAMPLE-MODE-B',
          oceanId: narrowData.ocean.id,
          companyName: 'Baja Precision Stamping',
          companySizeEmployees: 150,
          region: 'MX',
          language: LANGUAGES.ES,
          contactName: 'Lucia Torres',
          contactTitle: 'Directora de Operaciones',
          contactEmail: 'lucia.torres@baja-stamping.example',
          buyerRole: BUYER_ROLES.ECONOMIC_BUYER,
          channel: DISCOVERY_CHANNELS.COLD_EMAIL,
          publicTrigger: 'Vacante de Jefe de Comercio Exterior y Anexo 24 en Tijuana',
          minedJargon: 'pedimentos y discrepancias de BOM',
          icpTags: ['immex', 'multi_plant'],
        },
      });
      const upsertData = parseToolText<{
        lead: { id: string; cohortType: string; contactFirstName: string | null };
      }>(upsertRes);
      assert.equal(upsertData.lead.id, 'LEAD-MCP-NEW');
      assert.equal(upsertData.lead.cohortType, COHORT_TYPES.PRIMARY_ICP);
      assert.equal(upsertData.lead.contactFirstName, 'Lucia');

      // 5. crm_render_sniper_touch (preview only — zero DB writes)
      const beforeTouchCount = repos.touches.list({ leadId: 'LEAD-MCP-NEW' }).length;
      const renderRes = await client.callTool({
        name: 'crm_render_sniper_touch',
        arguments: {
          leadId: 'LEAD-MCP-NEW',
          mailboxId: 'MBX-SAMPLE-1',
          templateId: 'TPL-SMP-B-T1-ES',
        },
      });
      const renderData = parseToolText<{
        previewOnly: boolean;
        rendered: { subject: string; body: string };
        policyResult: { allowed: boolean; violations: unknown[] };
      }>(renderRes);
      assert.equal(renderData.previewOnly, true);
      assert.equal(renderData.policyResult.allowed, true);
      assert.ok(renderData.rendered.body.includes('Vacante de Jefe de Comercio Exterior'));
      assert.equal(repos.touches.list({ leadId: 'LEAD-MCP-NEW' }).length, beforeTouchCount);

      // 6a. crm_dispatch_touch defaults to dryRun=true
      const dispatchRes = await client.callTool({
        name: 'crm_dispatch_touch',
        arguments: {
          leadId: 'LEAD-MCP-NEW',
          mailboxId: 'MBX-SAMPLE-1',
          templateId: 'TPL-SMP-B-T1-ES',
        },
      });
      assert.notEqual(dispatchRes.isError, true);
      const dispatchData = parseToolText<{
        ok: boolean;
        blockedByPolicy: boolean;
        touch: { id: string; status: string };
      }>(dispatchRes);
      assert.equal(dispatchData.ok, true);
      assert.equal(dispatchData.blockedByPolicy, false);
      assert.equal(dispatchData.touch.status, TOUCH_STATUSES.DRY_RUN_SENT);

      // 6b. crm_dispatch_touch fails closed on live mode when not configured
      const liveFailRes = await client.callTool({
        name: 'crm_dispatch_touch',
        arguments: {
          leadId: 'LEAD-SMP-1',
          mailboxId: 'MBX-SAMPLE-1',
          templateId: 'TPL-SMP-B-T1-EN',
          dryRun: false,
        },
      });
      assert.equal(liveFailRes.isError, true);

      // 6c. Policy rejection via crm_dispatch_touch (missing trigger)
      repos.leads.upsert({
        id: 'LEAD-MCP-NO-TRIGGER',
        campaignId: 'SAMPLE-MODE-B',
        companyName: 'No Trigger LLC',
        contactEmail: 'bob@notrigger.example',
        buyerRole: BUYER_ROLES.CHAMPION,
        publicTrigger: '',
      });
      const policyFailRes = await client.callTool({
        name: 'crm_dispatch_touch',
        arguments: {
          leadId: 'LEAD-MCP-NO-TRIGGER',
          mailboxId: 'MBX-SAMPLE-1',
          templateId: 'TPL-SMP-B-T1-EN',
        },
      });
      assert.equal(policyFailRes.isError, true);
      const policyFailData = parseToolText<{
        blockedByPolicy: boolean;
        policyResult: { violations: Array<{ code: string }> };
      }>(policyFailRes);
      assert.equal(policyFailData.blockedByPolicy, true);
      assert.ok(
        policyFailData.policyResult.violations.some((v) => v.code === 'MISSING_PUBLIC_TRIGGER'),
      );

      // 7. crm_record_inbound_reply (opt-out auto-suppression + cancel pending touch + block future send)
      repos.touches.create({
        leadId: 'LEAD-MCP-NEW',
        campaignId: 'SAMPLE-MODE-B',
        mailboxId: 'MBX-SAMPLE-1',
        templateId: 'TPL-SMP-B-T2-ES',
        touchNumber: 2,
        channel: DISCOVERY_CHANNELS.COLD_EMAIL,
        language: LANGUAGES.ES,
        transportMode: 'DRY_RUN',
        status: TOUCH_STATUSES.SCHEDULED,
      });

      const inboundRes = await client.callTool({
        name: 'crm_record_inbound_reply',
        arguments: {
          fromEmail: 'lucia.torres@baja-stamping.example',
          subject: 'Re: Duda técnica',
          bodyText: 'No gracias, darme de baja por favor.',
          leadId: 'LEAD-MCP-NEW',
          touchId: dispatchData.touch.id,
        },
      });
      const inboundData = parseToolText<{
        classification: string;
        autoSuppressed: boolean;
        cancelledTouchesCount: number;
        updatedLead: { stage: string };
      }>(inboundRes);
      assert.equal(inboundData.classification, INBOUND_CLASSIFICATIONS.OPT_OUT);
      assert.equal(inboundData.autoSuppressed, true);
      assert.equal(inboundData.cancelledTouchesCount, 1);
      assert.equal(inboundData.updatedLead.stage, LEAD_STAGES.OPTED_OUT);

      // Subsequent dispatch must fail closed with SUPPRESSED_RECIPIENT
      const postOptOutRes = await client.callTool({
        name: 'crm_dispatch_touch',
        arguments: {
          leadId: 'LEAD-MCP-NEW',
          mailboxId: 'MBX-SAMPLE-1',
          templateId: 'TPL-SMP-B-T2-ES',
        },
      });
      assert.equal(postOptOutRes.isError, true);
      const postOptOutData = parseToolText<{
        policyResult: { violations: Array<{ code: string }> };
      }>(postOptOutRes);
      assert.ok(
        postOptOutData.policyResult.violations.some((v) => v.code === 'SUPPRESSED_RECIPIENT'),
      );

      // 8. crm_log_interview
      const interviewRes = await client.callTool({
        name: 'crm_log_interview',
        arguments: {
          campaignId: 'SAMPLE-MODE-B',
          leadId: 'LEAD-SMP-2',
          language: LANGUAGES.ES,
          region: 'MX',
          channel: DISCOVERY_CHANNELS.COLD_EMAIL,
          buyerRole: BUYER_ROLES.ECONOMIC_BUYER,
          signalVerdict: SIGNAL_VERDICTS.VALID_SIGNAL,
          painScore: 5,
          commitmentLevel: 4,
          statusQuoAnnualCostUsd: 160000,
          verbatimQuotes: ['Cada cierre de mes perdemos 2 días conciliando Anexo 24.'],
        },
      });
      const interviewData = parseToolText<{
        interview: { id: string; painScore: number };
        updatedLead: { stage: string } | null;
      }>(interviewRes);
      assert.equal(interviewData.interview.painScore, 5);
      assert.equal(interviewData.updatedLead?.stage, LEAD_STAGES.LEVEL_4_5_COMMITTED);

      // 9. crm_evaluate_checkpoint
      const evalRes = await client.callTool({
        name: 'crm_evaluate_checkpoint',
        arguments: { campaignId: 'SAMPLE-MODE-B' },
      });
      const evalData = parseToolText<{
        checkpoint: string;
        verdict: string;
        metrics: { primaryInterviewsValid: number };
        partnerCohort: { validInterviews: number };
      }>(evalRes);
      assert.equal(evalData.metrics.primaryInterviewsValid, 3);
      assert.equal(evalData.partnerCohort.validInterviews, 1);

      // Read all 3 resources
      const campResource = await client.readResource({ uri: 'crm://campaigns' });
      const campResourceJson = parseResourceText<{ count: number }>(
        campResource as { contents: Array<{ text?: string }> },
      );
      assert.equal(campResourceJson.count, 2);

      const supResource = await client.readResource({ uri: 'crm://suppression-list' });
      const supResourceJson = parseResourceText<{
        suppressions: Array<{ emailNormalized: string }>;
      }>(supResource as { contents: Array<{ text?: string }> });
      assert.ok(
        supResourceJson.suppressions.some(
          (s) => s.emailNormalized === 'lucia.torres@baja-stamping.example',
        ),
      );

      const tosResource = await client.readResource({ uri: 'crm://compliance/tos-policy' });
      const tosJson = parseResourceText<{
        defaultTransport: string;
        freeWebmailDomainsBlocked: string[];
        aiGuardrails: { itarEarAbsoluteBlock: boolean };
      }>(tosResource as { contents: Array<{ text?: string }> });
      assert.equal(tosJson.defaultTransport, 'DRY_RUN');
      assert.ok(tosJson.freeWebmailDomainsBlocked.includes('gmail.com'));
      assert.equal(tosJson.aiGuardrails.itarEarAbsoluteBlock, true);
    } finally {
      await client.close();
      await server.close();
      db.close();
    }
  });

  it('supports Day 0 -> Day 3 -> Day 7 Touch 3 cadence and thread fallback via MCP render and dispatch', async () => {
    const db = openDatabase(':memory:');
    importSamplePack(db, getSamplePackPath());
    const repos = createRepositories(db);

    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const server = createCrmMcpServer(db);
    const client = new Client({ name: 'mcp-cadence-client', version: '0.1.0' });
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

    try {
      // Touch 1 at Day 0
      const t1Res = await client.callTool({
        name: 'crm_dispatch_touch',
        arguments: {
          leadId: 'LEAD-SMP-1',
          mailboxId: 'MBX-SAMPLE-1',
          templateId: 'TPL-SMP-B-T1-EN',
          nowIso: '2026-12-01T10:00:00.000Z',
        },
      });
      const t1Data = parseToolText<{
        ok: boolean;
        touch: { id: string; threadId: string | null };
      }>(t1Res);
      assert.equal(t1Data.ok, true);
      assert.ok(t1Data.touch.threadId);

      // Touch 2 at Day 3
      const t2Res = await client.callTool({
        name: 'crm_dispatch_touch',
        arguments: {
          leadId: 'LEAD-SMP-1',
          mailboxId: 'MBX-SAMPLE-1',
          templateId: 'TPL-SMP-B-T2-EN',
          nowIso: '2026-12-04T10:00:00.000Z',
        },
      });
      const t2Data = parseToolText<{ ok: boolean; touch: { id: string } }>(t2Res);
      assert.equal(t2Data.ok, true);

      // Simulate missing threadId on Touch 2 to verify Touch 1 fallback threading on Touch 3
      repos.touches.update(t2Data.touch.id, { threadId: null });

      // Render Touch 3 at Day 7 (7 days after Touch 1, 4 days after Touch 2)
      const t3RenderRes = await client.callTool({
        name: 'crm_render_sniper_touch',
        arguments: {
          leadId: 'LEAD-SMP-1',
          mailboxId: 'MBX-SAMPLE-1',
          templateId: 'TPL-SMP-B-T3-EN',
          nowIso: '2026-12-08T10:00:00.000Z',
        },
      });
      const t3RenderData = parseToolText<{
        rendered: { threadId: string | null; inReplyTo: string | null };
        policyResult: { allowed: boolean; violations: Array<{ code: string }> };
      }>(t3RenderRes);
      assert.equal(t3RenderData.policyResult.allowed, true);
      assert.equal(t3RenderData.rendered.threadId, t1Data.touch.threadId);
      assert.ok(t3RenderData.rendered.inReplyTo);

      // Dispatch Touch 3 at Day 7
      const t3DispatchRes = await client.callTool({
        name: 'crm_dispatch_touch',
        arguments: {
          leadId: 'LEAD-SMP-1',
          mailboxId: 'MBX-SAMPLE-1',
          templateId: 'TPL-SMP-B-T3-EN',
          nowIso: '2026-12-08T10:00:00.000Z',
        },
      });
      assert.notEqual(t3DispatchRes.isError, true);
      const t3DispatchData = parseToolText<{
        ok: boolean;
        touch: { status: string; threadId: string | null };
      }>(t3DispatchRes);
      assert.equal(t3DispatchData.ok, true);
      assert.equal(t3DispatchData.touch.status, TOUCH_STATUSES.DRY_RUN_SENT);
      assert.equal(t3DispatchData.touch.threadId, t1Data.touch.threadId);
    } finally {
      await client.close();
      await server.close();
      db.close();
    }
  });
});
