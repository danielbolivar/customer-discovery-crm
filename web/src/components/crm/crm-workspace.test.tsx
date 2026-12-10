import { render, screen } from '@testing-library/react'
import { createAgent } from '@ui-sdk/react/agent'
import { beforeEach, expect, test } from 'vitest'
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

beforeEach(() => {
  window.localStorage.clear()
  document.documentElement.dataset.colorScheme = 'light'
  document.documentElement.classList.remove('dark')
})

test('B5 workspace passes agent accessibility, theme toggle, collapsible sidebar, language switch, and confirm gate', async () => {
  const agent = createAgent()
  render(<CrmWorkspace initialLanguage="EN" initialData={FIXTURE} />)

  // 1. Every active ui-sdk component must have an accessible label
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

  // 2. Default screen is Inbox Leads Master-Detail with humanized labels
  expect(screen.getByText('Customs Multi-Broker Audit')).toBeTruthy()
  expect(screen.getAllByText('Sierra Aerospace Tooling').length).toBeGreaterThan(
    0,
  )
  expect(
    screen.getByText('Hiring NetSuite Trade Compliance Lead in Phoenix'),
  ).toBeTruthy()
  expect(screen.getByText('Economic Buyer')).toBeTruthy()
  expect(screen.queryByText('ECONOMIC_BUYER')).toBeNull()

  // 3. Toggle Dark Mode symmetrically via accessible control
  const darkResult = await agent.act({
    steps: [{ ref: 'Switch to dark mode', action: 'press' }],
  })
  expect(darkResult.ok, darkResult.error?.message).toBe(true)
  expect(document.documentElement.dataset.colorScheme).toBe('dark')
  expect(document.documentElement.classList.contains('dark')).toBe(true)

  const lightResult = await agent.act({
    steps: [{ ref: 'Switch to light mode', action: 'press' }],
  })
  expect(lightResult.ok, lightResult.error?.message).toBe(true)
  expect(document.documentElement.dataset.colorScheme).toBe('light')
  expect(document.documentElement.classList.contains('dark')).toBe(false)

  // 4. Collapse and expand desktop sidebar while preserving accessible labels
  const collapseResult = await agent.act({
    steps: [{ ref: 'Collapse sidebar', action: 'press' }],
  })
  expect(collapseResult.ok, collapseResult.error?.message).toBe(true)
  expect(
    document.querySelector('aside')?.getAttribute('data-collapsed'),
  ).toBe('true')

  for (const entry of agent
    .snapshot()
    .filter(
      (e) =>
        !e.offPage && e.component !== 'more' && e.component !== 'closed',
    )) {
    expect(
      entry.label,
      `Collapsed ${entry.component} ${entry.ref} is missing an accessible label`,
    ).toBeTruthy()
  }

  const expandResult = await agent.act({
    steps: [{ ref: 'Expand sidebar', action: 'press' }],
  })
  expect(expandResult.ok, expandResult.error?.message).toBe(true)
  expect(
    document.querySelector('aside')?.getAttribute('data-collapsed'),
  ).toBe('false')

  // 5. Switch language from EN to ES and verify Scorecard localization
  const langAndScorecard = await agent.act({
    steps: [
      { ref: 'Interface language', action: 'setValue', args: ['ES'] },
      { ref: 'Navegación principal', action: 'setValue', args: ['Scorecard'] },
    ],
  })
  expect(langAndScorecard.ok, langAndScorecard.error?.message).toBe(true)
  expect(screen.getByText('Diagnóstico del motor de reglas')).toBeTruthy()

  // 6. Switch back to EN and navigate to Sequences
  const seqResult = await agent.act({
    steps: [
      { ref: 'Idioma de interfaz', action: 'setValue', args: ['EN'] },
      { ref: 'Primary navigation', action: 'setValue', args: ['Sequences'] },
    ],
  })
  expect(seqResult.ok, seqResult.error?.message).toBe(true)
  expect(screen.getByText('Touch Composer & Policy Inspector')).toBeTruthy()

  // 7. Confirm data-agent-confirm blocks unapproved Dry Run dispatch attempts
  const blockedDispatch = await agent.act({
    steps: [{ ref: 'Dispatch in Dry Run', action: 'press' }],
  })
  expect(blockedDispatch.ok).toBe(false)
})
