import { render, screen } from '@testing-library/react'
import { createAgent } from '@ui-sdk/react/agent'
import { expect, test } from 'vitest'
import { CrmWorkspace, type WorkspaceSnapshot } from './crm-workspace'

const FIXTURE: WorkspaceSnapshot = {
  campaigns: [
    {
      id: 'CAMP-001',
      name: 'Customs Multi-Broker Audit',
      mode: 'MODE_B',
      status: 'READY_TO_LAUNCH',
      linkedIdeaId: 'IDEA-009',
      linkedProblemId: 'PROB-010',
      linkedHypothesisId: 'HYP-011',
      wedgeSummary: 'Cross-border 7501 customs entry reconciliation.',
      redTeamProhibitions: ['No public LLM uploads of ITAR/EAR documents.'],
      targetAcvMinUsd: 18000,
      targetAcvMaxUsd: 48000,
      targetPrimaryN: 15,
      targetPartnerN: 10,
      minRegions: 2,
      sourceMarkdownPath: null,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ],
  diagnostics: {
    ok: true,
    timestamp: '2026-12-10T00:00:00.000Z',
    transportMode: 'DRY_RUN',
    counts: {
      campaigns: 1,
      leads: 1,
      domains: 1,
      mailboxes: 1,
      suppressions: 0,
      experiments: 0,
      overduePurgeCount: 0,
    },
    overdueRetentionExperiments: [],
    domainsSummary: [],
    mailboxesSummary: [],
    recentAuditLogs: [],
  },
  domains: [
    {
      id: 'DOM-1',
      domain: 'notes.example',
      isPrimaryCorporateDomain: false,
      isFreeWebmail: false,
      spfVerified: true,
      dkimVerified: true,
      dmarcVerified: true,
      dailyDomainLimit: 25,
      warmupStartedAt: '2026-11-20T00:00:00.000Z',
      warmupStageDay: 20,
      physicalAddress: '100 Main St, Austin, TX',
      status: 'ACTIVE',
      createdAt: '2026-11-20T00:00:00.000Z',
      updatedAt: '2026-11-20T00:00:00.000Z',
    },
  ],
  mailboxes: [
    {
      id: 'MBX-1',
      domainId: 'DOM-1',
      emailAddress: 'founder@notes.example',
      displayName: 'Founder Research',
      senderIdentityLine: 'Founder Research',
      providerType: 'DRY_RUN',
      dailyLimit: 25,
      hourlyLimit: 5,
      minJitterSeconds: 180,
      maxJitterSeconds: 420,
      warmupEnabled: true,
      status: 'ACTIVE',
      createdAt: '2026-11-20T00:00:00.000Z',
      updatedAt: '2026-11-20T00:00:00.000Z',
    },
  ],
  suppressions: [],
  scorecard: {
    campaignId: 'CAMP-001',
    mode: 'MODE_B',
    checkpoint: 'CHECKPOINT_1',
    verdict: 'INSUFFICIENT_SAMPLE',
    reasons: ['Valid primary ICP interviews (2) below target minimum (15).'],
    metrics: {
      campaignId: 'CAMP-001',
      oceanId: null,
      sourced: 1,
      contacted: 1,
      replied: 1,
      optedOut: 0,
      bounced: 0,
      primaryInterviewsValid: 2,
      partnerInterviewsValid: 0,
      excludedInterviews: 0,
      pain3PlusRate: 1,
      pain4PlusRate: 0.5,
      medianStatusQuoUsd: 72000,
      level3PlusCount: 1,
      level45Count: 0,
      regionsCovered: { US: 1, DE: 1 },
    },
    partnerCohort: {
      validInterviews: 0,
      targetN: 10,
      pain3PlusRate: 0,
      level3PlusCount: 0,
      avgCommitment: 0,
    },
    excludedCounts: {
      contaminated: 0,
      warmFavor: 0,
      outOfIcp: 0,
      totalExcluded: 0,
    },
    endUserOnlyHold: false,
    experimentsSummary: {
      total: 0,
      completed: 0,
      passed: 0,
      failed: 0,
      overduePurgeCount: 0,
      minGrossMarginPct: null,
    },
  },
  oceans: [
    {
      id: 'OCN-1',
      parentId: null,
      campaignId: 'CAMP-001',
      name: 'Mid-market Importers (US/EU)',
      level: 'BROAD_OCEAN',
      status: 'EXPLORING',
      regionScope: ['US', 'DE'],
      languages: ['EN'],
      icpCriteria: {},
      antiPatterns: [],
      narrowingRationale: 'Initial global discovery ocean.',
      targetAcvUsd: 36000,
      estimatedAccounts: 1200,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ],
  hierarchy: [],
  leads: [
    {
      id: 'LEAD-1',
      campaignId: 'CAMP-001',
      oceanId: 'OCN-1',
      companyName: 'Sierra Aerospace Tooling',
      companyDomain: 'sierra.example',
      companySizeEmployees: 180,
      companyRevenueBand: '$25M-$100M',
      region: 'US',
      language: 'EN',
      contactName: 'Rachel Kim',
      contactFirstName: 'Rachel',
      contactTitle: 'VP Supply Chain',
      contactEmail: 'rachel@sierra.example',
      linkedinUrl: null,
      buyerRole: 'ECONOMIC_BUYER',
      cohortType: 'PRIMARY_ICP',
      channel: 'COLD_EMAIL',
      publicTrigger: 'Hiring NetSuite Trade Compliance Lead in Phoenix',
      triggerSourceUrl: null,
      triggerVerifiedAt: null,
      minedJargon: '7501 entry reconciliation',
      itarEarRestricted: false,
      phiPresent: false,
      stage: 'QUEUED',
      referredByLeadId: null,
      icpTags: ['netsuite'],
      notes: '',
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ],
  templates: [
    {
      id: 'TPL-1',
      campaignId: 'CAMP-001',
      oceanId: null,
      touchNumber: 1,
      dayOffset: 0,
      channel: 'COLD_EMAIL',
      language: 'EN',
      cohortTarget: 'PRIMARY_ICP',
      subjectTemplate: 'Quick question on {{company_name}}',
      bodyTemplate: 'Hi {{first_name}}, saw {{public_trigger}}.',
      requiresTrigger: true,
      allowExternalLinks: false,
      maxWords: 120,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  ],
  touches: [],
  interviews: [],
  experiments: [],
  overdueExperiments: [],
}

test('an agent can inspect every control, switch language, and navigate sections', async () => {
  const agent = createAgent()
  render(<CrmWorkspace initialLanguage="EN" initialData={FIXTURE} />)

  const components = agent
    .snapshot()
    .filter(
      (entry) =>
        !entry.offPage &&
        entry.component !== 'more' &&
        entry.component !== 'closed',
    )

  for (const entry of components) {
    expect(
      entry.label,
      `${entry.component} ${entry.ref} is missing an accessible label`,
    ).toBeTruthy()
  }

  expect(screen.getByText('Customs Multi-Broker Audit')).toBeTruthy()

  // Switch language from EN to ES through ui-sdk SegmentedControl
  const langResult = await agent.act({
    steps: [{ ref: 'Language', action: 'setValue', args: ['ES'] }],
  })
  expect(langResult.ok, langResult.error?.message).toBe(true)
  expect(screen.getByText('Diagnóstico del motor de reglas')).toBeTruthy()

  // Switch back to EN and navigate to Leads and Sequences tabs
  const navResult = await agent.act({
    steps: [
      { ref: 'Language', action: 'setValue', args: ['EN'] },
      { ref: 'Primary navigation', action: 'setValue', args: ['Leads'] },
    ],
  })
  expect(navResult.ok, navResult.error?.message).toBe(true)
  expect(screen.getAllByText('Sierra Aerospace Tooling').length).toBeGreaterThan(
    0,
  )

  const seqResult = await agent.act({
    steps: [
      { ref: 'Primary navigation', action: 'setValue', args: ['Sequences'] },
    ],
  })
  expect(seqResult.ok, seqResult.error?.message).toBe(true)
  expect(screen.getByText('Touch Composer & Policy Inspector')).toBeTruthy()

  // Confirm data-agent-confirm blocks unapproved dispatch attempts
  const blockedDispatch = await agent.act({
    steps: [{ ref: 'Dispatch DRY_RUN', action: 'press' }],
  })
  expect(blockedDispatch.ok).toBe(false)
})
