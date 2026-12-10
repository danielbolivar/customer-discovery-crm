#!/usr/bin/env node
import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { evaluateOutboundPolicy } from './compliance/policy-engine.ts';
import { processInboundEvent } from './compliance/suppression.ts';
import { openDatabase } from './db/client.ts';
import {
  countSentTouchesSince,
  findActiveTouch,
  findPriorSentTouch,
  getCampaignById,
  getLeadById,
  getSenderDomainById,
  getSenderDomainByName,
  getSenderMailboxById,
  getSequenceTemplateById,
  isEmailOrDomainSuppressed,
  listOceans,
  upsertLead,
  upsertSenderDomain,
  upsertSenderMailbox,
  upsertSequenceTemplate,
  updateSenderDomainVerification,
} from './db/repositories.ts';
import { getOceanFunnelMetrics, listOceanHierarchy, narrowOcean } from './domain/ocean-funnel.ts';
import { evaluateCampaignScorecard } from './domain/scorecard.ts';
import { importDiscoveryDirectory, importSamplePack } from './importers/discovery-importer.ts';
import { createCrmMcpServer, startStdioMcpServer } from './mcp/server.ts';
import { renderSniperTouch } from './sequences/template-engine.ts';
import { CustomSmtpTransport } from './transports/custom-smtp.ts';
import { GmailOAuth2Transport } from './transports/gmail-oauth2.ts';
import { DryRunTransport, type OutboundTransport, reserveAndDispatch } from './transports/transport.ts';
import {
  BUYER_ROLES,
  DISCOVERY_CHANNELS,
  DOMAIN_STATUSES,
  INBOUND_CLASSIFICATIONS,
  LANGUAGES,
  LEAD_STAGES,
  OCEAN_LEVELS,
  TRANSPORT_PROVIDERS,
} from './types/domain.ts';
import type {
  BuyerRole,
  DomainStatus,
  Language,
  OceanLevel,
  TransportProvider,
} from './types/domain.ts';
import { buildDiagnosticsReport, startCrmWebServer } from './web/server.ts';

export interface CliIo {
  stdout: (msg: string) => void;
  stderr: (msg: string) => void;
  env?: NodeJS.ProcessEnv;
}

const DEFAULT_IO: CliIo = {
  stdout: (msg: string) => process.stdout.write(`${msg}\n`),
  stderr: (msg: string) => process.stderr.write(`${msg}\n`),
};

function defaultSamplePackPath(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  return resolve(here, '../samples/campaigns/sample-pack.json');
}

interface ParsedArgs {
  positionals: string[];
  flags: Map<string, string | boolean | string[]>;
}

function parseCliArgs(argv: string[]): ParsedArgs {
  const positionals: string[] = [];
  const flags = new Map<string, string | boolean | string[]>();

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i]!;
    if (!token.startsWith('--')) {
      positionals.push(token);
      continue;
    }

    const eqIdx = token.indexOf('=');
    let key: string;
    let val: string | boolean;
    if (eqIdx >= 0) {
      key = token.slice(2, eqIdx);
      val = token.slice(eqIdx + 1);
    } else {
      key = token.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith('--')) {
        val = next;
        i += 1;
      } else {
        val = true;
      }
    }

    const existing = flags.get(key);
    if (existing === undefined) {
      flags.set(key, val);
    } else if (Array.isArray(existing)) {
      existing.push(String(val));
    } else {
      flags.set(key, [String(existing), String(val)]);
    }
  }

  return { positionals, flags };
}

function getFlagString(flags: ParsedArgs['flags'], key: string): string | undefined {
  const val = flags.get(key);
  if (val === undefined || val === true || val === false) return undefined;
  return Array.isArray(val) ? val[val.length - 1] : val;
}

function getFlagStrings(flags: ParsedArgs['flags'], key: string): string[] {
  const val = flags.get(key);
  if (val === undefined || typeof val === 'boolean') return [];
  return Array.isArray(val) ? val : [val];
}

function getFlagBool(flags: ParsedArgs['flags'], key: string): boolean {
  const val = flags.get(key);
  if (val === true) return true;
  if (typeof val === 'string') return val === 'true' || val === '1';
  return false;
}

function getFlagInt(flags: ParsedArgs['flags'], key: string): number | undefined {
  const str = getFlagString(flags, key);
  if (str === undefined) return undefined;
  const num = Number.parseInt(str, 10);
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid integer for --${key}: ${str}`);
  }
  return num;
}

function requireFlag(flags: ParsedArgs['flags'], key: string): string {
  const val = getFlagString(flags, key);
  if (!val) {
    throw new Error(`Missing required flag: --${key}`);
  }
  return val;
}

export interface DryRunVerifyReport {
  ok: boolean;
  steps: {
    sampleImport: {
      campaignsImported: number;
      oceansImported: number;
      leadsImported: number;
      templatesImported: number;
    };
    discoveryImport?: {
      campaignsImported: number;
      leadsImported: number;
    };
    oceanNarrowing: {
      subSegmentId: string;
      wedgeId: string;
      sniperId: string;
      movedToSniperCount: number;
      itarExcluded: boolean;
    };
    policyEngineChecks: {
      freeWebmailBlocked: boolean;
      primaryDomainBlocked: boolean;
      missingTriggerBlocked: boolean;
      aiSlopBlocked: boolean;
      dailyWarmupLimitBlocked: boolean;
    };
    dryRunAndSuppression: {
      touch1Status: string;
      esOptOutClassified: string;
      enOptOutClassified: string;
      suppressedLeadBlocked: boolean;
    };
    mcpInMemoryRoundtrip: {
      toolsCount: number;
      resourcesCount: number;
      listedCampaigns: number;
      narrowedOceanMoved: number;
      dispatchedDryRunOk: boolean;
      inboundAutoSuppressed: boolean;
      scorecardVerdict: string;
    };
  };
}

export async function runDryRunVerify(options?: {
  discoveryDir?: string;
  samplePath?: string;
}): Promise<DryRunVerifyReport> {
  const db = openDatabase(':memory:');
  try {
    // 1. Sample pack import
    const samplePath = options?.samplePath ?? defaultSamplePackPath();
    const sampleSummary = importSamplePack(db, samplePath);
    assert.ok(sampleSummary.campaignsImported >= 2, 'Expected >= 2 sample campaigns');
    assert.ok(sampleSummary.leadsImported >= 5, 'Expected >= 5 sample leads');
    assert.ok(sampleSummary.templatesImported >= 6, 'Expected >= 6 sample templates');

    let discoverySummary: { campaignsImported: number; leadsImported: number } | undefined;
    if (options?.discoveryDir) {
      const dsDb = openDatabase(':memory:');
      try {
        const ds = importDiscoveryDirectory(dsDb, options.discoveryDir);
        assert.ok(ds.campaignsImported >= 1, 'Expected >= 1 discovery campaign');
        discoverySummary = {
          campaignsImported: ds.campaignsImported,
          leadsImported: ds.leadsImported,
        };
      } finally {
        dsDb.close();
      }
    }

    // 2. Ocean Narrowing (BROAD_OCEAN -> SUB_SEGMENT -> WEDGE_COHORT -> SNIPER_BATCH)
    const verifyCampId = 'SAMPLE-MODE-B';
    const broad = listOceans(db, verifyCampId).find((o) => o.level === OCEAN_LEVELS.BROAD_OCEAN);
    assert.ok(broad, 'Broad ocean must exist in SAMPLE-MODE-B');

    upsertLead(db, {
      id: 'LEAD-VERIFY-EU-1',
      campaignId: verifyCampId,
      oceanId: broad.id,
      companyName: 'Stuttgart Mechatronik GmbH',
      companySizeEmployees: 190,
      region: 'EU',
      language: LANGUAGES.EN,
      contactName: 'Hannah Becker',
      contactEmail: 'hannah.becker@stuttgart-mechatronik.example',
      buyerRole: BUYER_ROLES.ECONOMIC_BUYER,
      publicTrigger: 'Hiring CBAM Compliance & Quality Systems Lead',
      minedJargon: 'CBAM BOM verification',
      itarEarRestricted: false,
      icpTags: ['cbam', 'multi_plant'],
    });
    upsertLead(db, {
      id: 'LEAD-VERIFY-EU-ITAR',
      campaignId: verifyCampId,
      oceanId: broad.id,
      companyName: 'EuroDefense Systems',
      companySizeEmployees: 280,
      region: 'EU',
      language: LANGUAGES.EN,
      contactName: 'Karl Richter',
      contactEmail: 'krichter@eurodefense.example',
      buyerRole: BUYER_ROLES.CHAMPION,
      publicTrigger: 'Hiring Export Control Specialist',
      itarEarRestricted: true,
      icpTags: ['cbam', 'multi_plant'],
    });

    const subSeg = narrowOcean(db, {
      campaignId: verifyCampId,
      parentOceanId: broad.id,
      name: 'EU Industrial Multi-Plant (Verify)',
      level: OCEAN_LEVELS.SUB_SEGMENT,
      narrowingRationale: 'Filter to EU non-ITAR mid-market industrial accounts',
      filter: { region: 'EU', excludeItarEar: true },
    });
    const wedge = narrowOcean(db, {
      campaignId: verifyCampId,
      parentOceanId: subSeg.ocean.id,
      name: 'EU CBAM & PPAP Wedge (Verify)',
      level: OCEAN_LEVELS.WEDGE_COHORT,
      narrowingRationale: 'Narrow to multi_plant tag & 100-400 employees',
      filter: { requiredTags: ['multi_plant'], minEmployees: 100, maxEmployees: 400 },
    });
    const sniper = narrowOcean(db, {
      campaignId: verifyCampId,
      parentOceanId: wedge.ocean.id,
      name: 'EU Economic Buyer Sniper Batch (Verify)',
      level: OCEAN_LEVELS.SNIPER_BATCH,
      narrowingRationale: 'Select ECONOMIC_BUYER cohort for Touch 1',
      filter: { buyerRoles: [BUYER_ROLES.ECONOMIC_BUYER] },
    });
    assert.ok(sniper.movedLeadCount >= 2, 'Expected LEAD-SMP-3 and LEAD-VERIFY-EU-1 in sniper batch');
    const itarLead = getLeadById(db, 'LEAD-VERIFY-EU-ITAR');
    assert.equal(itarLead?.oceanId, broad.id, 'ITAR lead must remain excluded from narrowed oceans');

    // 3. Policy-Engine Fail-Closed Checks
    const validDomain = getSenderDomainByName(db, 'outreach.founder-lab.example')!;
    const validMailbox = getSenderMailboxById(db, 'MBX-SAMPLE-1')!;
    const validLead = getLeadById(db, 'LEAD-SMP-1')!;
    const validTpl = getSequenceTemplateById(db, 'TPL-SMP-B-T1-EN')!;

    const freeWebmailDomain = upsertSenderDomain(db, {
      id: 'DOM-VERIFY-FREE',
      domain: 'gmail.com',
      isFreeWebmail: true,
      spfVerified: true,
      dkimVerified: true,
      dmarcVerified: true,
      physicalAddress: validDomain.physicalAddress,
      status: DOMAIN_STATUSES.ACTIVE,
    });
    const freeMailbox = upsertSenderMailbox(db, {
      id: 'MBX-VERIFY-FREE',
      domainId: freeWebmailDomain.id,
      emailAddress: 'founder@gmail.com',
      displayName: 'Founder',
      senderIdentityLine: 'Founder',
    });
    const freeEval = evaluateOutboundPolicy({
      lead: validLead,
      domain: freeWebmailDomain,
      mailbox: freeMailbox,
      template: validTpl,
      renderedSubject: 'Quick question',
      renderedBody: `Hi Elena, saw ${validLead.publicTrigger}.\n${validDomain.physicalAddress}\nReply "opt out".`,
      touchNumber: 1,
      transportMode: TRANSPORT_PROVIDERS.DRY_RUN,
      isSuppressed: false,
      hourlySentCount: 0,
      dailyMailboxSentCount: 0,
      dailyDomainSentCount: 0,
    });
    assert.equal(freeEval.allowed, false);
    assert.ok(freeEval.violations.some((v) => v.code === 'FREE_WEBMAIL_DOMAIN_BLOCKED'));

    const primaryDomain = upsertSenderDomain(db, {
      id: 'DOM-VERIFY-PRIMARY',
      domain: 'corp-primary.example',
      isPrimaryCorporateDomain: true,
      spfVerified: true,
      dkimVerified: true,
      dmarcVerified: true,
      physicalAddress: validDomain.physicalAddress,
      status: DOMAIN_STATUSES.ACTIVE,
    });
    const primaryMailbox = upsertSenderMailbox(db, {
      id: 'MBX-VERIFY-PRIMARY',
      domainId: primaryDomain.id,
      emailAddress: 'founder@corp-primary.example',
      displayName: 'Founder',
      senderIdentityLine: 'Founder',
    });
    const primaryEval = evaluateOutboundPolicy({
      lead: validLead,
      domain: primaryDomain,
      mailbox: primaryMailbox,
      template: validTpl,
      renderedSubject: 'Quick question',
      renderedBody: `Hi Elena, saw ${validLead.publicTrigger}.\n${validDomain.physicalAddress}\nReply "opt out".`,
      touchNumber: 1,
      transportMode: TRANSPORT_PROVIDERS.DRY_RUN,
      isSuppressed: false,
      hourlySentCount: 0,
      dailyMailboxSentCount: 0,
      dailyDomainSentCount: 0,
    });
    assert.equal(primaryEval.allowed, false);
    assert.ok(primaryEval.violations.some((v) => v.code === 'PRIMARY_DOMAIN_ISOLATION'));

    const noTriggerLead = upsertLead(db, {
      id: 'LEAD-VERIFY-NOTRIGGER',
      campaignId: verifyCampId,
      companyName: 'No Trigger Co',
      contactEmail: 'bob@notrigger.example',
      buyerRole: BUYER_ROLES.CHAMPION,
      publicTrigger: '',
    });
    const noTriggerEval = evaluateOutboundPolicy({
      lead: noTriggerLead,
      domain: validDomain,
      mailbox: validMailbox,
      template: validTpl,
      renderedSubject: 'Quick question',
      renderedBody: `Hi Bob.\n${validDomain.physicalAddress}\nReply "opt out".`,
      touchNumber: 1,
      transportMode: TRANSPORT_PROVIDERS.DRY_RUN,
      isSuppressed: false,
      hourlySentCount: 0,
      dailyMailboxSentCount: 0,
      dailyDomainSentCount: 0,
    });
    assert.equal(noTriggerEval.allowed, false);
    assert.ok(noTriggerEval.violations.some((v) => v.code === 'MISSING_PUBLIC_TRIGGER'));

    const slopEval = evaluateOutboundPolicy({
      lead: validLead,
      domain: validDomain,
      mailbox: validMailbox,
      template: validTpl,
      renderedSubject: 'Quick question',
      renderedBody: `Hope this email finds you well! Let us 10x your ROI.\n${validDomain.physicalAddress}\nReply "opt out".`,
      touchNumber: 1,
      transportMode: TRANSPORT_PROVIDERS.DRY_RUN,
      isSuppressed: false,
      hourlySentCount: 0,
      dailyMailboxSentCount: 0,
      dailyDomainSentCount: 0,
    });
    assert.equal(slopEval.allowed, false);
    assert.ok(slopEval.violations.some((v) => v.code === 'AI_SLOP_DETECTED'));

    const warmupDay1Domain = upsertSenderDomain(db, {
      id: 'DOM-VERIFY-WARM1',
      domain: 'warm1.founder-lab.example',
      spfVerified: true,
      dkimVerified: true,
      dmarcVerified: true,
      warmupStageDay: 1,
      physicalAddress: validDomain.physicalAddress,
      status: DOMAIN_STATUSES.ACTIVE,
    });
    const warmupDay1Mailbox = upsertSenderMailbox(db, {
      id: 'MBX-VERIFY-WARM1',
      domainId: warmupDay1Domain.id,
      emailAddress: 'alex@warm1.founder-lab.example',
      displayName: 'Alex Rivera',
      senderIdentityLine: 'Alex Rivera | @alexrivera',
      dailyLimit: 25,
      warmupEnabled: true,
      status: DOMAIN_STATUSES.ACTIVE,
    });
    const rateEval = evaluateOutboundPolicy({
      lead: validLead,
      domain: warmupDay1Domain,
      mailbox: warmupDay1Mailbox,
      template: validTpl,
      renderedSubject: 'Quick question',
      renderedBody: `Hi Elena, saw ${validLead.publicTrigger}.\n${validDomain.physicalAddress}\nReply "opt out".`,
      touchNumber: 1,
      transportMode: TRANSPORT_PROVIDERS.DRY_RUN,
      isSuppressed: false,
      hourlySentCount: 1,
      dailyMailboxSentCount: 5,
      dailyDomainSentCount: 5,
    });
    assert.equal(rateEval.allowed, false);
    assert.equal(rateEval.effectiveDailyLimit, 5);
    assert.ok(rateEval.violations.some((v) => v.code === 'DAILY_MAILBOX_LIMIT_EXCEEDED'));

    // 4. DryRunTransport dispatch + ES/EN Opt-out suppression
    const dryTransport = new DryRunTransport();
    const dispatch1 = await reserveAndDispatch(db, {
      leadId: 'LEAD-SMP-1',
      mailboxId: 'MBX-SAMPLE-1',
      templateId: 'TPL-SMP-B-T1-EN',
      transport: dryTransport,
      actor: 'dry-run-verify',
    });
    assert.equal(dispatch1.ok, true);
    assert.equal(dispatch1.touch.status, 'DRY_RUN_SENT');

    const inboundEn = processInboundEvent(db, {
      fromEmail: 'elena.vance@northstar-precision.example',
      subject: 'Re: Quick question',
      bodyText: 'Please unsubscribe me, no thanks.',
      leadId: 'LEAD-SMP-1',
      touchId: dispatch1.touch.id,
    });
    assert.equal(inboundEn.classification, INBOUND_CLASSIFICATIONS.OPT_OUT);
    assert.equal(inboundEn.autoSuppressed, true);
    assert.equal(inboundEn.updatedLead?.stage, LEAD_STAGES.OPTED_OUT);

    const inboundEs = processInboundEvent(db, {
      fromEmail: 'cmendoza@bajio-industrial.example',
      subject: 'Re: Duda técnica',
      bodyText: 'no gracias, darme de baja por favor',
      leadId: 'LEAD-SMP-2',
    });
    assert.equal(inboundEs.classification, INBOUND_CLASSIFICATIONS.OPT_OUT);
    assert.equal(inboundEs.autoSuppressed, true);
    assert.equal(inboundEs.updatedLead?.stage, LEAD_STAGES.OPTED_OUT);

    const blockedAfterOptOut = await reserveAndDispatch(db, {
      leadId: 'LEAD-SMP-2',
      mailboxId: 'MBX-SAMPLE-1',
      templateId: 'TPL-SMP-B-T1-ES',
      transport: dryTransport,
      actor: 'dry-run-verify',
    });
    assert.equal(blockedAfterOptOut.ok, false);
    assert.equal(blockedAfterOptOut.blockedByPolicy, true);
    assert.ok(
      blockedAfterOptOut.policyResult.violations.some((v) => v.code === 'SUPPRESSED_RECIPIENT'),
    );

    // 5. MCP Server via InMemoryTransport roundtrip
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const mcpServer = createCrmMcpServer(db);
    const mcpClient = new Client({ name: 'dry-run-verify-client', version: '0.1.0' });
    await Promise.all([mcpServer.connect(serverTransport), mcpClient.connect(clientTransport)]);

    const toolsList = await mcpClient.listTools();
    const resourcesList = await mcpClient.listResources();
    assert.equal(toolsList.tools.length, 9);
    assert.equal(resourcesList.resources.length, 3);

    const listCampRes = await mcpClient.callTool({ name: 'crm_list_campaigns', arguments: {} });
    const listCampData = JSON.parse(
      (listCampRes.content as Array<{ type: string; text: string }>)[0]!.text,
    ) as { count: number };
    assert.ok(listCampData.count >= 2);

    const mcpNarrowRes = await mcpClient.callTool({
      name: 'crm_narrow_ocean',
      arguments: {
        campaignId: verifyCampId,
        parentOceanId: broad.id,
        name: 'MCP Verified Batch',
        level: OCEAN_LEVELS.SNIPER_BATCH,
        narrowingRationale: 'MCP verification batch',
        filter: { buyerRoles: [BUYER_ROLES.CHANNEL_PARTNER] },
      },
    });
    const mcpNarrowData = JSON.parse(
      (mcpNarrowRes.content as Array<{ type: string; text: string }>)[0]!.text,
    ) as { movedLeadCount: number };

    const mcpDispatchRes = await mcpClient.callTool({
      name: 'crm_dispatch_touch',
      arguments: {
        leadId: 'LEAD-VERIFY-EU-1',
        mailboxId: 'MBX-SAMPLE-1',
        templateId: 'TPL-SMP-B-T1-EN',
      },
    });
    const mcpDispatchData = JSON.parse(
      (mcpDispatchRes.content as Array<{ type: string; text: string }>)[0]!.text,
    ) as { ok: boolean };
    assert.equal(mcpDispatchData.ok, true);

    const mcpInboundRes = await mcpClient.callTool({
      name: 'crm_record_inbound_reply',
      arguments: {
        fromEmail: 'hannah.becker@stuttgart-mechatronik.example',
        bodyText: 'No thanks, please remove me.',
        leadId: 'LEAD-VERIFY-EU-1',
      },
    });
    const mcpInboundData = JSON.parse(
      (mcpInboundRes.content as Array<{ type: string; text: string }>)[0]!.text,
    ) as { autoSuppressed: boolean };
    assert.equal(mcpInboundData.autoSuppressed, true);

    const mcpScorecardRes = await mcpClient.callTool({
      name: 'crm_evaluate_checkpoint',
      arguments: { campaignId: verifyCampId },
    });
    const mcpScorecardData = JSON.parse(
      (mcpScorecardRes.content as Array<{ type: string; text: string }>)[0]!.text,
    ) as { verdict: string };

    const tosRes = await mcpClient.readResource({ uri: 'crm://compliance/tos-policy' });
    assert.ok(tosRes.contents.length === 1);

    await mcpClient.close();
    await mcpServer.close();

    return {
      ok: true,
      steps: {
        sampleImport: {
          campaignsImported: sampleSummary.campaignsImported,
          oceansImported: sampleSummary.oceansImported,
          leadsImported: sampleSummary.leadsImported,
          templatesImported: sampleSummary.templatesImported,
        },
        ...(discoverySummary ? { discoveryImport: discoverySummary } : {}),
        oceanNarrowing: {
          subSegmentId: subSeg.ocean.id,
          wedgeId: wedge.ocean.id,
          sniperId: sniper.ocean.id,
          movedToSniperCount: sniper.movedLeadCount,
          itarExcluded: itarLead?.oceanId === broad.id,
        },
        policyEngineChecks: {
          freeWebmailBlocked: !freeEval.allowed,
          primaryDomainBlocked: !primaryEval.allowed,
          missingTriggerBlocked: !noTriggerEval.allowed,
          aiSlopBlocked: !slopEval.allowed,
          dailyWarmupLimitBlocked: !rateEval.allowed,
        },
        dryRunAndSuppression: {
          touch1Status: dispatch1.touch.status,
          esOptOutClassified: inboundEs.classification,
          enOptOutClassified: inboundEn.classification,
          suppressedLeadBlocked: blockedAfterOptOut.blockedByPolicy,
        },
        mcpInMemoryRoundtrip: {
          toolsCount: toolsList.tools.length,
          resourcesCount: resourcesList.resources.length,
          listedCampaigns: listCampData.count,
          narrowedOceanMoved: mcpNarrowData.movedLeadCount,
          dispatchedDryRunOk: mcpDispatchData.ok,
          inboundAutoSuppressed: mcpInboundData.autoSuppressed,
          scorecardVerdict: mcpScorecardData.verdict,
        },
      },
    };
  } finally {
    db.close();
  }
}

function resolveCliLiveTransport(provider: TransportProvider): OutboundTransport {
  if (provider === TRANSPORT_PROVIDERS.GMAIL_OAUTH2_API) {
    return new GmailOAuth2Transport();
  }
  if (provider === TRANSPORT_PROVIDERS.CUSTOM_SMTP) {
    return new CustomSmtpTransport();
  }
  throw new Error(`Unsupported or unconfigured live transport in CLI: ${provider}`);
}

export async function runCli(argv: string[], io: CliIo = DEFAULT_IO): Promise<number> {
  const { positionals, flags } = parseCliArgs(argv);
  const cmd = positionals[0];
  const sub = positionals[1];
  const env = io.env ?? process.env;
  const dbPath = getFlagString(flags, 'db') ?? env.CRM_DB_PATH ?? './data/crm.db';

  if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') {
    io.stdout(
      [
        'Customer Discovery CRM CLI',
        'Commands:',
        '  init',
        '  import-sample [--file <path>]',
        '  import-discovery --dir <path>',
        '  domain add --domain <d> --address <addr> [--primary] [--free]',
        '  domain verify --domain <d> [--spf] [--dkim] [--dmarc]',
        '  mailbox add --domain <d> --email <e> [--name <n>] [--provider <DRY_RUN|...>]',
        '  ocean list [--campaign <id>]',
        '  ocean narrow --campaign <id> --parent <oceanId> --name <name> --level <level>',
        '  ocean stats --campaign <id> [--ocean <id>]',
        '  campaign scorecard --campaign <id>',
        '  sequence render --lead <id> --mailbox <id> --template <id>',
        '  sequence dispatch --lead <id> --mailbox <id> --template <id> [--live]',
        '  inbound process --from <email> --body <text> [--subject <s>]',
        '  diagnostics [--as-of <iso>]',
        '  mcp',
        '  web [--host <127.0.0.1>] [--port <4310>]',
        '  dry-run-verify [--discovery-dir <path>]',
      ].join('\n'),
    );
    return 0;
  }

  try {
    if (cmd === 'dry-run-verify') {
      const report = await runDryRunVerify({
        discoveryDir: getFlagString(flags, 'discovery-dir'),
        samplePath: getFlagString(flags, 'sample'),
      });
      io.stdout(JSON.stringify(report, null, 2));
      return report.ok ? 0 : 1;
    }

    const db = openDatabase(dbPath);
    let keepOpen = false;
    try {
      if (cmd === 'init') {
        io.stdout(JSON.stringify({ ok: true, dbPath, message: 'Database initialized.' }, null, 2));
        return 0;
      }

      if (cmd === 'import-sample') {
        const filePath = getFlagString(flags, 'file') ?? defaultSamplePackPath();
        const summary = importSamplePack(db, filePath);
        io.stdout(JSON.stringify(summary, null, 2));
        return 0;
      }

      if (cmd === 'import-discovery') {
        const dir = requireFlag(flags, 'dir');
        const summary = importDiscoveryDirectory(db, dir);
        io.stdout(JSON.stringify(summary, null, 2));
        return 0;
      }

      if (cmd === 'domain' && sub === 'add') {
        const domainName = requireFlag(flags, 'domain');
        const physicalAddress = getFlagString(flags, 'address') ?? '';
        const domain = upsertSenderDomain(db, {
          domain: domainName,
          physicalAddress,
          isPrimaryCorporateDomain: getFlagBool(flags, 'primary'),
          isFreeWebmail: getFlagBool(flags, 'free'),
          dailyDomainLimit: getFlagInt(flags, 'daily-limit'),
          warmupStageDay: getFlagInt(flags, 'warmup-day'),
          status: getFlagString(flags, 'status') as DomainStatus | undefined,
        });
        io.stdout(JSON.stringify({ domain }, null, 2));
        return 0;
      }

      if (cmd === 'domain' && sub === 'verify') {
        const domainName = requireFlag(flags, 'domain');
        const existing = getSenderDomainByName(db, domainName);
        if (!existing) {
          throw new Error(`Sender domain not found: ${domainName}`);
        }
        const spf = flags.has('spf') ? getFlagBool(flags, 'spf') : existing.spfVerified;
        const dkim = flags.has('dkim') ? getFlagBool(flags, 'dkim') : existing.dkimVerified;
        const dmarc = flags.has('dmarc') ? getFlagBool(flags, 'dmarc') : existing.dmarcVerified;
        const status =
          (getFlagString(flags, 'status') as DomainStatus | undefined) ??
          (spf && dkim && dmarc ? DOMAIN_STATUSES.ACTIVE : existing.status);

        const updated = updateSenderDomainVerification(db, existing.id, {
          spfVerified: spf,
          dkimVerified: dkim,
          dmarcVerified: dmarc,
          status,
        });
        io.stdout(JSON.stringify({ domain: updated }, null, 2));
        return 0;
      }

      if (cmd === 'mailbox' && sub === 'add') {
        const domainName = requireFlag(flags, 'domain');
        const emailAddress = requireFlag(flags, 'email');
        const domain = getSenderDomainByName(db, domainName);
        if (!domain) {
          throw new Error(`Sender domain not found: ${domainName}`);
        }
        const mailbox = upsertSenderMailbox(db, {
          domainId: domain.id,
          emailAddress,
          displayName: getFlagString(flags, 'name') ?? '',
          senderIdentityLine: getFlagString(flags, 'identity') ?? '',
          providerType:
            (getFlagString(flags, 'provider') as TransportProvider | undefined) ??
            TRANSPORT_PROVIDERS.DRY_RUN,
          dailyLimit: getFlagInt(flags, 'daily-limit'),
          hourlyLimit: getFlagInt(flags, 'hourly-limit'),
          warmupEnabled: !getFlagBool(flags, 'no-warmup'),
        });
        io.stdout(JSON.stringify({ mailbox }, null, 2));
        return 0;
      }

      if (cmd === 'ocean' && sub === 'list') {
        const campaignId = getFlagString(flags, 'campaign');
        const oceans = listOceans(db, campaignId);
        const hierarchy = campaignId ? listOceanHierarchy(db, campaignId) : undefined;
        io.stdout(JSON.stringify({ count: oceans.length, oceans, hierarchy }, null, 2));
        return 0;
      }

      if (cmd === 'ocean' && sub === 'narrow') {
        const campaignId = requireFlag(flags, 'campaign');
        const parentOceanId = requireFlag(flags, 'parent');
        const name = requireFlag(flags, 'name');
        const level = requireFlag(flags, 'level') as OceanLevel;
        const narrowingRationale = getFlagString(flags, 'rationale') ?? `CLI narrow to ${name}`;

        const regions = getFlagStrings(flags, 'region');
        const langs = getFlagStrings(flags, 'lang') as Language[];
        const roles = getFlagStrings(flags, 'role') as BuyerRole[];
        const requiredTags = getFlagStrings(flags, 'tag');
        const excludedTags = getFlagStrings(flags, 'exclude-tag');

        const result = narrowOcean(db, {
          campaignId,
          parentOceanId,
          name,
          level,
          narrowingRationale,
          filter: {
            ...(regions.length > 0 ? { regions } : {}),
            ...(langs.length > 0 ? { languages: langs } : {}),
            minEmployees: getFlagInt(flags, 'min-emp'),
            maxEmployees: getFlagInt(flags, 'max-emp'),
            ...(roles.length > 0 ? { buyerRoles: roles } : {}),
            ...(requiredTags.length > 0 ? { requiredTags } : {}),
            ...(excludedTags.length > 0 ? { excludedTags } : {}),
            excludeItarEar: getFlagBool(flags, 'exclude-itar'),
            excludePhi: getFlagBool(flags, 'exclude-phi'),
          },
        });
        io.stdout(JSON.stringify(result, null, 2));
        return 0;
      }

      if (cmd === 'ocean' && sub === 'stats') {
        const campaignId = requireFlag(flags, 'campaign');
        const oceanId = getFlagString(flags, 'ocean');
        const metrics = getOceanFunnelMetrics(db, campaignId, oceanId);
        io.stdout(JSON.stringify(metrics, null, 2));
        return 0;
      }

      if (cmd === 'campaign' && sub === 'scorecard') {
        const campaignId = requireFlag(flags, 'campaign');
        const asOfStr = getFlagString(flags, 'as-of');
        const asOfDate = asOfStr ? new Date(asOfStr) : new Date();
        const scorecard = evaluateCampaignScorecard(db, campaignId, {
          asOfDate,
          includePartnerDetails: true,
        });
        io.stdout(JSON.stringify(scorecard, null, 2));
        return 0;
      }

      if (cmd === 'sequence' && sub === 'render') {
        const leadId = requireFlag(flags, 'lead');
        const mailboxId = requireFlag(flags, 'mailbox');
        const templateId = requireFlag(flags, 'template');
        const providerFlag = getFlagString(flags, 'provider');
        const nowStr = getFlagString(flags, 'now');
        const now = nowStr ? new Date(nowStr) : new Date();
        if (Number.isNaN(now.getTime())) {
          throw new Error(`Invalid timestamp for --now: ${nowStr}`);
        }
        const lead = getLeadById(db, leadId);
        if (!lead) throw new Error(`Lead not found: ${leadId}`);
        const mailbox = getSenderMailboxById(db, mailboxId);
        if (!mailbox) throw new Error(`Mailbox not found: ${mailboxId}`);
        const domain = getSenderDomainById(db, mailbox.domainId);
        if (!domain) throw new Error(`Domain not found: ${mailbox.domainId}`);
        const template = getSequenceTemplateById(db, templateId);
        if (!template) throw new Error(`Template not found: ${templateId}`);

        const validProviders = new Set<string>(Object.values(TRANSPORT_PROVIDERS));
        if (providerFlag && !validProviders.has(providerFlag)) {
          throw new Error(`Invalid --provider value: ${providerFlag}`);
        }
        const transportMode: TransportProvider =
          (providerFlag as TransportProvider | undefined) ?? mailbox.providerType;

        const campaign = getCampaignById(db, lead.campaignId);
        const priorTouch =
          template.touchNumber >= 2 && template.touchNumber <= 4
            ? findPriorSentTouch(
                db,
                lead.id,
                lead.campaignId,
                template.touchNumber - 1,
                transportMode,
              )
            : null;
        const firstTouch =
          template.touchNumber >= 2 && template.touchNumber <= 4
            ? template.touchNumber === 2
              ? priorTouch
              : findPriorSentTouch(db, lead.id, lead.campaignId, 1, transportMode)
            : null;
        const threadingParent = priorTouch?.threadId
          ? priorTouch
          : (firstTouch ?? priorTouch);

        const rendered = renderSniperTouch({
          template,
          lead,
          mailbox,
          domain,
          parentTouch: threadingParent,
          now,
        });
        const hourAgoIso = new Date(now.getTime() - 3_600_000).toISOString();
        const dayStartIso = new Date(
          Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0),
        ).toISOString();
        const policyResult = evaluateOutboundPolicy({
          lead,
          campaign,
          domain,
          mailbox,
          template,
          renderedSubject: rendered.subject,
          renderedBody: rendered.body,
          touchNumber: template.touchNumber,
          transportMode,
          isSuppressed: lead.contactEmail ? isEmailOrDomainSuppressed(db, lead.contactEmail) : false,
          hourlySentCount: countSentTouchesSince(db, {
            mailboxId: mailbox.id,
            transportMode,
            sinceIso: hourAgoIso,
          }),
          dailyMailboxSentCount: countSentTouchesSince(db, {
            mailboxId: mailbox.id,
            transportMode,
            sinceIso: dayStartIso,
          }),
          dailyDomainSentCount: countSentTouchesSince(db, {
            domainId: domain.id,
            transportMode,
            sinceIso: dayStartIso,
          }),
          priorTouch,
          firstTouch,
          hasActiveTouchForNumber: Boolean(
            findActiveTouch(db, lead.id, lead.campaignId, template.touchNumber),
          ),
          now,
        });

        io.stdout(JSON.stringify({ transportMode, rendered, policyResult }, null, 2));
        return policyResult.allowed ? 0 : 1;
      }

      if (cmd === 'sequence' && sub === 'dispatch') {
        const leadId = requireFlag(flags, 'lead');
        const mailboxId = requireFlag(flags, 'mailbox');
        const templateId = requireFlag(flags, 'template');
        const live = getFlagBool(flags, 'live');
        const mailbox = getSenderMailboxById(db, mailboxId);
        if (!mailbox) throw new Error(`Mailbox not found: ${mailboxId}`);

        const transport: OutboundTransport = live
          ? resolveCliLiveTransport(mailbox.providerType)
          : new DryRunTransport();

        const result = await reserveAndDispatch(db, {
          leadId,
          mailboxId,
          templateId,
          transport,
          actor: 'cli',
        });
        io.stdout(JSON.stringify(result, null, 2));
        return result.ok ? 0 : 1;
      }

      if (cmd === 'inbound' && sub === 'process') {
        const fromEmail = requireFlag(flags, 'from');
        const bodyText = requireFlag(flags, 'body');
        const result = processInboundEvent(db, {
          fromEmail,
          subject: getFlagString(flags, 'subject'),
          bodyText,
          leadId: getFlagString(flags, 'lead'),
          touchId: getFlagString(flags, 'touch'),
          campaignId: getFlagString(flags, 'campaign'),
          actor: 'cli',
        });
        io.stdout(JSON.stringify(result, null, 2));
        return 0;
      }

      if (cmd === 'diagnostics') {
        const asOfStr = getFlagString(flags, 'as-of');
        const asOfDate = asOfStr ? new Date(asOfStr) : new Date();
        const report = buildDiagnosticsReport(db, asOfDate);
        io.stdout(JSON.stringify(report, null, 2));
        return report.ok ? 0 : 2;
      }

      if (cmd === 'mcp') {
        keepOpen = true;
        await startStdioMcpServer(db);
        return 0;
      }

      if (cmd === 'web') {
        keepOpen = true;
        const host = getFlagString(flags, 'host') ?? env.CRM_WEB_HOST ?? '127.0.0.1';
        const port = getFlagInt(flags, 'port') ?? Number.parseInt(env.CRM_WEB_PORT ?? '4310', 10);
        const rawAllowedHosts = getFlagString(flags, 'allowed-hosts') ?? env.CRM_WEB_ALLOWED_HOSTS;
        const allowedHosts = rawAllowedHosts
          ? rawAllowedHosts
              .split(',')
              .map((h) => h.trim())
              .filter(Boolean)
          : undefined;
        const started = await startCrmWebServer(db, { host, port, allowedHosts });
        io.stdout(`Customer Discovery CRM Web Dashboard listening at ${started.url}`);
        return 0;
      }

      throw new Error(`Unknown command: ${positionals.join(' ')}`);
    } finally {
      if (!keepOpen) {
        db.close();
      }
    }
  } catch (error) {
    io.stderr(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

function isExecutedAsMain(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isExecutedAsMain()) {
  runCli(process.argv.slice(2)).then((code) => {
    if (code !== 0) {
      process.exitCode = code;
    }
  });
}
