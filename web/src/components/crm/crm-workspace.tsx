"use client"

import * as React from 'react'
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from '@ui-sdk/react/segmented-control'
import { toast } from '@ui-sdk/react/toast'
import {
  AlertTriangleIcon,
  BarChart3Icon,
  CompassIcon,
  FlaskConicalIcon,
  MenuIcon,
  RefreshCwIcon,
  SendIcon,
  ShieldCheckIcon,
  UsersIcon,
  XIcon,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '@/components/ui/drawer'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { crmApi } from '@/lib/api'
import { I18N, type NavSection } from '@/lib/i18n'
import type {
  Campaign,
  DiagnosticsReport,
  Experiment,
  Interview,
  Language,
  Lead,
  Ocean,
  OceanHierarchyNode,
  OutboundTouch,
  ScorecardEvaluationResult,
  SenderDomain,
  SenderMailbox,
  SequenceTemplate,
  SuppressionEntry,
} from '@/lib/types'
import { CompliancePanel } from './compliance-panel'
import { InterviewsPanel } from './interviews-panel'
import { LeadsPanel } from './leads-panel'
import { OceansPanel } from './oceans-panel'
import { OverviewPanel } from './overview-panel'
import { SequencesPanel } from './sequences-panel'

export interface WorkspaceSnapshot {
  campaigns: Campaign[]
  diagnostics: DiagnosticsReport | null
  domains: SenderDomain[]
  mailboxes: SenderMailbox[]
  suppressions: SuppressionEntry[]
  scorecard: ScorecardEvaluationResult | null
  oceans: Ocean[]
  hierarchy: OceanHierarchyNode[]
  leads: Lead[]
  templates: SequenceTemplate[]
  touches: OutboundTouch[]
  interviews: Interview[]
  experiments: Experiment[]
  overdueExperiments: Experiment[]
}

interface CrmWorkspaceProps {
  initialLanguage?: Language
  initialData?: WorkspaceSnapshot
}

const NAV_ITEMS: Array<{
  id: NavSection
  icon: React.ComponentType<{ className?: string }>
}> = [
  { id: 'overview', icon: BarChart3Icon },
  { id: 'oceans', icon: CompassIcon },
  { id: 'leads', icon: UsersIcon },
  { id: 'sequences', icon: SendIcon },
  { id: 'interviews', icon: FlaskConicalIcon },
  { id: 'compliance', icon: ShieldCheckIcon },
]

export function CrmWorkspace({
  initialLanguage = 'ES',
  initialData,
}: CrmWorkspaceProps) {
  const [language, setLanguage] = React.useState<Language>(initialLanguage)
  const [section, setSection] = React.useState<NavSection>('overview')
  const [mobileNavOpen, setMobileNavOpen] = React.useState(false)
  const [loading, setLoading] = React.useState(!initialData)
  const [refreshing, setRefreshing] = React.useState(false)
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null)

  const [campaigns, setCampaigns] = React.useState<Campaign[]>(
    initialData?.campaigns ?? [],
  )
  const [selectedCampaignId, setSelectedCampaignId] = React.useState<string>(
    initialData?.campaigns[0]?.id ?? '',
  )
  const [diagnostics, setDiagnostics] =
    React.useState<DiagnosticsReport | null>(initialData?.diagnostics ?? null)
  const [domains, setDomains] = React.useState<SenderDomain[]>(
    initialData?.domains ?? [],
  )
  const [mailboxes, setMailboxes] = React.useState<SenderMailbox[]>(
    initialData?.mailboxes ?? [],
  )
  const [suppressions, setSuppressions] = React.useState<SuppressionEntry[]>(
    initialData?.suppressions ?? [],
  )

  const [scorecard, setScorecard] =
    React.useState<ScorecardEvaluationResult | null>(
      initialData?.scorecard ?? null,
    )
  const [oceans, setOceans] = React.useState<Ocean[]>(initialData?.oceans ?? [])
  const [hierarchy, setHierarchy] = React.useState<OceanHierarchyNode[]>(
    initialData?.hierarchy ?? [],
  )
  const [leads, setLeads] = React.useState<Lead[]>(initialData?.leads ?? [])
  const [templates, setTemplates] = React.useState<SequenceTemplate[]>(
    initialData?.templates ?? [],
  )
  const [touches, setTouches] = React.useState<OutboundTouch[]>(
    initialData?.touches ?? [],
  )
  const [interviews, setInterviews] = React.useState<Interview[]>(
    initialData?.interviews ?? [],
  )
  const [experiments, setExperiments] = React.useState<Experiment[]>(
    initialData?.experiments ?? [],
  )
  const [overdueExperiments, setOverdueExperiments] = React.useState<
    Experiment[]
  >(initialData?.overdueExperiments ?? [])

  const [composeLeadId, setComposeLeadId] = React.useState<string | null>(null)
  const [interviewLeadId, setInterviewLeadId] = React.useState<string | null>(
    null,
  )

  const copy = I18N[language]

  React.useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const langParam = params.get('lang')?.toUpperCase()
    if (langParam === 'ES' || langParam === 'EN') {
      setLanguage(langParam)
    }
  }, [])

  React.useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language.toLowerCase()
    }
  }, [language])

  const loadCampaignSlice = React.useCallback(async (campaignId: string) => {
    if (!campaignId) return
    const [scRes, ocnRes, leadsRes, tplRes, touchRes, intRes, expRes] =
      await Promise.all([
        crmApi.getScorecard(campaignId),
        crmApi.getOceans(campaignId),
        crmApi.getLeads({ campaignId }),
        crmApi.getTemplates(campaignId),
        crmApi.getTouches(campaignId),
        crmApi.getInterviews(campaignId),
        crmApi.getExperiments(campaignId),
      ])
    setScorecard(scRes)
    setOceans(ocnRes.oceans)
    setHierarchy(ocnRes.hierarchy)
    setLeads(leadsRes.leads)
    setTemplates(tplRes.templates)
    setTouches(touchRes.touches)
    setInterviews(intRes.interviews)
    setExperiments(expRes.experiments)
    setOverdueExperiments(expRes.overdue)
  }, [])

  const loadAll = React.useCallback(
    async (preferredCampaignId?: string) => {
      setRefreshing(true)
      setErrorMsg(null)
      try {
        const [campRes, diagRes, domRes, mbxRes, supRes] = await Promise.all([
          crmApi.getCampaigns(),
          crmApi.getDiagnostics(),
          crmApi.getDomains(),
          crmApi.getMailboxes(),
          crmApi.getSuppressions(),
        ])
        setCampaigns(campRes.campaigns)
        setDiagnostics(diagRes)
        setDomains(domRes.domains)
        setMailboxes(mbxRes.mailboxes)
        setSuppressions(supRes.suppressions)

        const targetId =
          preferredCampaignId &&
          campRes.campaigns.some((c) => c.id === preferredCampaignId)
            ? preferredCampaignId
            : campRes.campaigns[0]?.id ?? ''
        setSelectedCampaignId(targetId)
        if (targetId) {
          await loadCampaignSlice(targetId)
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to reach CRM API'
        setErrorMsg(msg)
        toast.error(msg)
      } finally {
        setLoading(false)
        setRefreshing(false)
      }
    },
    [loadCampaignSlice],
  )

  React.useEffect(() => {
    if (initialData) return
    void loadAll()
  }, [initialData, loadAll])

  async function handleSelectCampaign(nextId: string | null) {
    if (!nextId || nextId === selectedCampaignId) return
    setSelectedCampaignId(nextId)
    setComposeLeadId(null)
    setInterviewLeadId(null)
    if (initialData) return
    setRefreshing(true)
    try {
      await loadCampaignSlice(nextId)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to switch campaign')
    } finally {
      setRefreshing(false)
    }
  }

  function handleLanguageChange(next: string | null) {
    if (next !== 'ES' && next !== 'EN') return
    setLanguage(next)
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href)
      url.searchParams.set('lang', next.toLowerCase())
      window.history.replaceState(null, '', url)
    }
  }

  const activeCampaign =
    campaigns.find((c) => c.id === selectedCampaignId) ?? campaigns[0] ?? null
  const overdueIds = React.useMemo(
    () => new Set(overdueExperiments.map((e) => e.id)),
    [overdueExperiments],
  )
  const totalOverdue = diagnostics?.counts.overduePurgeCount ?? 0

  const navCounts: Record<NavSection, number | null> = {
    overview: null,
    oceans: oceans.length,
    leads: leads.length,
    sequences: touches.length,
    interviews: interviews.length + experiments.length,
    compliance: domains.length + suppressions.length,
  }

  return (
    <div className="flex min-h-dvh w-full max-w-full flex-col bg-background text-foreground">
      {/* Top Architectural Utility Bar */}
      <header className="sticky top-0 z-30 flex h-14 w-full shrink-0 items-center justify-between gap-2 border-b border-border bg-[#0b0d11]/95 px-3 backdrop-blur-xs sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          {/* Mobile Navigation Drawer Trigger */}
          <Drawer
            open={mobileNavOpen}
            onOpenChange={setMobileNavOpen}
            swipeDirection="left"
          >
            <DrawerTrigger
              render={
                <Button
                  variant="outline"
                  size="icon"
                  className="lg:hidden"
                  aria-label={copy.openMenu}
                />
              }
            >
              <MenuIcon className="size-4" aria-hidden="true" />
            </DrawerTrigger>
            <DrawerContent>
              <DrawerHeader className="flex flex-row items-center justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <DrawerTitle>{copy.appName}</DrawerTitle>
                  <DrawerDescription>{copy.appSubtitle}</DrawerDescription>
                </div>
                <DrawerClose
                  render={
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={copy.closeMenu}
                    />
                  }
                >
                  <XIcon className="size-4" aria-hidden="true" />
                </DrawerClose>
              </DrawerHeader>

              <nav
                aria-label={copy.navLabel}
                className="flex flex-1 flex-col gap-1 p-3"
              >
                {NAV_ITEMS.map(({ id, icon: Icon }) => {
                  const isActive = section === id
                  const count = navCounts[id]
                  return (
                    <Button
                      key={id}
                      variant={isActive ? 'secondary' : 'ghost'}
                      className={
                        isActive
                          ? 'min-h-11 w-full justify-between border-l-2 border-l-primary bg-[#171a21] text-foreground'
                          : 'min-h-11 w-full justify-between text-muted-foreground'
                      }
                      onClick={() => {
                        setSection(id)
                        setMobileNavOpen(false)
                      }}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="size-4 shrink-0" aria-hidden="true" />
                        <span>{copy.nav[id]}</span>
                      </span>
                      {count !== null && (
                        <span
                          aria-hidden="true"
                          className="font-mono text-[11px] text-muted-foreground tabular-nums"
                        >
                          {count}
                        </span>
                      )}
                    </Button>
                  )
                })}
              </nav>

              <div className="border-t border-border p-3">
                <Badge variant="default" className="w-full justify-center py-1">
                  {diagnostics?.transportMode ?? 'DRY_RUN'}
                </Badge>
              </div>
            </DrawerContent>
          </Drawer>

          {/* Brand Identity */}
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              aria-hidden="true"
              className="flex size-8 shrink-0 items-center justify-center rounded-[2px] border border-primary/50 bg-[#2a1d06] font-mono text-xs font-bold tracking-tight text-primary"
            >
              CD
            </div>
            <div className="min-w-0">
              <div className="truncate text-sm leading-tight font-semibold tracking-tight text-foreground">
                {copy.appName}
              </div>
              <div className="hidden truncate font-mono text-[10px] tracking-wide text-muted-foreground uppercase sm:block">
                {copy.appSubtitle}
              </div>
            </div>
          </div>
        </div>

        {/* Desktop Campaign Switcher */}
        <div className="hidden min-w-0 flex-1 items-center justify-center px-4 lg:flex">
          <div className="w-full max-w-md">
            <Select
              value={selectedCampaignId}
              onValueChange={handleSelectCampaign}
              disabled={campaigns.length === 0}
            >
              <SelectTrigger aria-label={copy.campaignSelector} size="sm">
                <SelectValue placeholder={copy.campaignSelector} />
              </SelectTrigger>
              <SelectContent>
                {campaigns.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.id} · {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Right Utility Controls */}
        <div className="flex shrink-0 items-center gap-2">
          <Badge variant="default" className="hidden xl:inline-flex">
            {diagnostics?.transportMode ?? 'DRY_RUN'}
          </Badge>

          <SegmentedControl
            aria-label="Language"
            value={language}
            onValueChange={handleLanguageChange}
            className="relative inline-flex items-center rounded-[4px] border border-border bg-[#111318] p-0.5"
          >
            <SegmentedControlIndicator className="pointer-events-none absolute inset-y-0.5 left-(--segmented-control-indicator-left) w-(--segmented-control-indicator-width) rounded-[2px] bg-[#232936] transition-all duration-150" />
            <SegmentedControlItem
              value="ES"
              className="relative z-10 inline-flex min-h-8 min-w-9 cursor-pointer items-center justify-center px-2 font-mono text-xs font-medium text-muted-foreground data-checked:text-foreground"
            >
              ES
            </SegmentedControlItem>
            <SegmentedControlItem
              value="EN"
              className="relative z-10 inline-flex min-h-8 min-w-9 cursor-pointer items-center justify-center px-2 font-mono text-xs font-medium text-muted-foreground data-checked:text-foreground"
            >
              EN
            </SegmentedControlItem>
          </SegmentedControl>

          <Button
            variant="outline"
            size="icon"
            className="size-9"
            aria-label={copy.refresh}
            disabled={refreshing}
            onClick={() => void loadAll(selectedCampaignId)}
          >
            <RefreshCwIcon
              className={refreshing ? 'size-4 animate-spin' : 'size-4'}
              aria-hidden="true"
            />
          </Button>
        </div>
      </header>

      {/* Mobile & Tablet Campaign Bar (Full-Width, Zero Overflow) */}
      <div className="flex flex-col gap-2 border-b border-border bg-[#0d0f14] px-3 py-2.5 lg:hidden">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">
            {copy.nav[section]}
          </span>
          <Badge variant="default">
            {diagnostics?.transportMode ?? 'DRY_RUN'}
          </Badge>
        </div>
        <Select
          value={selectedCampaignId}
          onValueChange={handleSelectCampaign}
          disabled={campaigns.length === 0}
        >
          <SelectTrigger aria-label={`${copy.campaignSelector} (mobile)`}>
            <SelectValue placeholder={copy.campaignSelector} />
          </SelectTrigger>
          <SelectContent>
            {campaigns.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {c.id} · {c.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Overdue NDA Retention SLA Banner */}
      {totalOverdue > 0 && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ef4444]/40 bg-[#2b0d11] px-4 py-2 text-xs text-[#fecaca]"
        >
          <div className="flex items-center gap-2">
            <AlertTriangleIcon
              className="size-4 shrink-0 text-[#f87171]"
              aria-hidden="true"
            />
            <span>{copy.overdueAlert(totalOverdue)}</span>
          </div>
          <Button
            variant="destructive"
            size="xs"
            onClick={() => setSection('interviews')}
          >
            {copy.nav.interviews}
          </Button>
        </div>
      )}

      {/* Main Workspace Frame */}
      <Tabs
        value={section}
        onValueChange={(v) => v && setSection(v as NavSection)}
        orientation="vertical"
        className="flex min-h-0 min-w-0 flex-1 flex-row gap-0"
      >
        {/* IBM Carbon Desktop Left Navigation Rail */}
        <aside className="hidden w-60 shrink-0 flex-col justify-between border-r border-border bg-[#0d0f14] lg:flex">
          <TabsList
            aria-label={copy.navLabel}
            variant="line"
            className="flex h-auto! w-full shrink-0 flex-col items-stretch justify-start! gap-1 rounded-none bg-transparent p-2.5"
          >
            {NAV_ITEMS.map(({ id, icon: Icon }) => {
              const count = navCounts[id]
              return (
                <TabsTrigger
                  key={id}
                  value={id}
                  className="flex h-10! min-h-10 w-full flex-none cursor-pointer items-center justify-between! rounded-[3px] border border-transparent px-3 py-2 text-xs font-medium text-muted-foreground transition-colors after:hidden hover:bg-[#171a21] hover:text-foreground data-selected:border-border! data-selected:border-l-2! data-selected:border-l-primary! data-selected:bg-[#171a21]! data-selected:text-foreground!"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{copy.nav[id]}</span>
                  </span>
                  {count !== null && (
                    <span
                      aria-hidden="true"
                      className="ml-2 shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums"
                    >
                      {count}
                    </span>
                  )}
                </TabsTrigger>
              )
            })}
          </TabsList>

          {/* Telemetry Footer inside Rail */}
          <div className="border-t border-border p-3 font-mono text-[11px] text-muted-foreground">
            <div className="flex items-center justify-between py-0.5">
              <span>Campaigns</span>
              <span className="text-foreground tabular-nums">
                {diagnostics?.counts.campaigns ?? campaigns.length}
              </span>
            </div>
            <div className="flex items-center justify-between py-0.5">
              <span>Total Leads</span>
              <span className="text-foreground tabular-nums">
                {diagnostics?.counts.leads ?? leads.length}
              </span>
            </div>
            <div className="flex items-center justify-between py-0.5">
              <span>Suppressed</span>
              <span className="text-foreground tabular-nums">
                {diagnostics?.counts.suppressions ?? suppressions.length}
              </span>
            </div>
          </div>
        </aside>

        {/* Main Content Viewport */}
        <main className="min-w-0 flex-1 px-3 py-4 sm:px-5 sm:py-5 lg:px-7 lg:py-6">
          <div className="mx-auto w-full max-w-6xl min-w-0">
            {errorMsg && (
              <div
                role="alert"
                className="mb-4 rounded-[4px] border border-[#ef4444]/40 bg-[#2b0d11] p-3 text-xs text-[#fecaca]"
              >
                {errorMsg}
              </div>
            )}

            {loading ? (
              <div className="flex min-h-60 items-center justify-center rounded-[4px] border border-border bg-card p-8 font-mono text-xs text-muted-foreground">
                {copy.loading}
              </div>
            ) : !activeCampaign ? (
              <div className="flex min-h-60 items-center justify-center rounded-[4px] border border-border bg-card p-8 text-xs text-muted-foreground">
                {copy.noCampaign}
              </div>
            ) : (
              <>
                <TabsContent value="overview">
                  <OverviewPanel
                    campaign={activeCampaign}
                    scorecard={scorecard}
                    copy={copy}
                  />
                </TabsContent>

                <TabsContent value="oceans">
                  <OceansPanel
                    campaignId={activeCampaign.id}
                    oceans={oceans}
                    hierarchy={hierarchy}
                    copy={copy}
                    onMutated={() => loadAll(activeCampaign.id)}
                  />
                </TabsContent>

                <TabsContent value="leads">
                  <LeadsPanel
                    campaignId={activeCampaign.id}
                    leads={leads}
                    oceans={oceans}
                    copy={copy}
                    onMutated={() => loadAll(activeCampaign.id)}
                    onQuickCompose={(id) => {
                      setComposeLeadId(id)
                      setSection('sequences')
                    }}
                    onQuickInterview={(id) => {
                      setInterviewLeadId(id)
                      setSection('interviews')
                    }}
                  />
                </TabsContent>

                <TabsContent value="sequences">
                  <SequencesPanel
                    campaignId={activeCampaign.id}
                    leads={leads}
                    mailboxes={mailboxes}
                    templates={templates}
                    touches={touches}
                    preselectedLeadId={composeLeadId}
                    copy={copy}
                    onMutated={() => loadAll(activeCampaign.id)}
                  />
                </TabsContent>

                <TabsContent value="interviews">
                  <InterviewsPanel
                    campaignId={activeCampaign.id}
                    leads={leads}
                    interviews={interviews}
                    experiments={experiments}
                    overdueExperimentIds={overdueIds}
                    preselectedLeadId={interviewLeadId}
                    copy={copy}
                    onMutated={() => loadAll(activeCampaign.id)}
                  />
                </TabsContent>

                <TabsContent value="compliance">
                  <CompliancePanel
                    domains={domains}
                    mailboxes={mailboxes}
                    suppressions={suppressions}
                    diagnostics={diagnostics}
                    copy={copy}
                    onMutated={() => loadAll(activeCampaign.id)}
                  />
                </TabsContent>
              </>
            )}
          </div>
        </main>
      </Tabs>
    </div>
  )
}
