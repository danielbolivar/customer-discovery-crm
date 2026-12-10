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
  EllipsisIcon,
  FlaskConicalIcon,
  FolderKanbanIcon,
  InboxIcon,
  MenuIcon,
  MoonIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  RefreshCwIcon,
  SendIcon,
  ShieldCheckIcon,
  SunIcon,
  XIcon,
} from 'lucide-react'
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

type ThemeMode = 'light' | 'dark'

const NAV_ITEMS: Array<{
  id: NavSection
  icon: React.ComponentType<{ className?: string }>
}> = [
  { id: 'leads', icon: InboxIcon },
  { id: 'overview', icon: BarChart3Icon },
  { id: 'sequences', icon: SendIcon },
  { id: 'oceans', icon: CompassIcon },
  { id: 'interviews', icon: FlaskConicalIcon },
  { id: 'compliance', icon: ShieldCheckIcon },
]

const MOBILE_BAR_ITEMS: Array<{
  id: NavSection
  icon: React.ComponentType<{ className?: string }>
}> = [
  { id: 'leads', icon: InboxIcon },
  { id: 'overview', icon: BarChart3Icon },
  { id: 'sequences', icon: SendIcon },
  { id: 'oceans', icon: CompassIcon },
]

function applyThemeToDocument(theme: ThemeMode) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.dataset.colorScheme = theme
  root.classList.toggle('dark', theme === 'dark')
}

export function CrmWorkspace({
  initialLanguage = 'ES',
  initialData,
}: CrmWorkspaceProps) {
  const [language, setLanguage] = React.useState<Language>(initialLanguage)
  const [theme, setTheme] = React.useState<ThemeMode>('light')
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false)
  const [section, setSection] = React.useState<NavSection>('leads')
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

  // Hydrate persisted language, theme, and sidebar state safely on mount
  React.useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const langParam = params.get('lang')?.toUpperCase()
    if (langParam === 'ES' || langParam === 'EN') {
      setLanguage(langParam)
    }

    try {
      const savedTheme = window.localStorage.getItem('crm-theme')
      const activeTheme: ThemeMode = savedTheme === 'dark' ? 'dark' : 'light'
      setTheme(activeTheme)
      applyThemeToDocument(activeTheme)

      const savedSidebar = window.localStorage.getItem('crm-sidebar-collapsed')
      if (savedSidebar === 'true') {
        setSidebarCollapsed(true)
      }
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }, [])

  React.useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = language.toLowerCase()
    }
  }, [language])

  function handleToggleTheme() {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    applyThemeToDocument(next)
    try {
      window.localStorage.setItem('crm-theme', next)
    } catch {
      // Ignore storage errors
    }
  }

  function handleToggleSidebar() {
    setSidebarCollapsed((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem('crm-sidebar-collapsed', String(next))
      } catch {
        // Ignore storage errors
      }
      return next
    })
  }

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
      toast.error(
        err instanceof Error ? err.message : 'Failed to switch campaign',
      )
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
    leads: leads.length,
    overview: null,
    sequences: touches.length,
    oceans: oceans.length,
    interviews: interviews.length + experiments.length,
    compliance: domains.length + suppressions.length,
  }

  const isSecondaryMobileSection =
    section === 'interviews' || section === 'compliance'

  return (
    <div className="flex min-h-dvh w-full max-w-full flex-col bg-background text-foreground">
      {/* Mobile & Tablet Slim Header (< 1024px) */}
      <header className="sticky top-0 z-30 flex h-13 w-full shrink-0 items-center justify-between gap-2 border-b border-border bg-card/95 px-3 backdrop-blur-xs lg:hidden">
        <div className="flex min-w-0 items-center gap-2">
          <Drawer
            open={mobileNavOpen}
            onOpenChange={setMobileNavOpen}
            swipeDirection="left"
          >
            <DrawerTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={copy.openMenu}
                />
              }
            >
              <MenuIcon className="size-4.5" aria-hidden="true" />
            </DrawerTrigger>
            <DrawerContent>
              <DrawerHeader className="flex flex-row items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="flex size-7 shrink-0 items-center justify-center rounded-[7px] bg-primary font-heading text-xs font-bold text-primary-foreground"
                  >
                    C
                  </span>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <DrawerTitle>{copy.appName}</DrawerTitle>
                    <DrawerDescription>{copy.appSubtitle}</DrawerDescription>
                  </div>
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

              {/* Drawer Campaign Switcher */}
              <div className="border-b border-border px-4 py-3">
                <div className="mb-1.5 text-[11px] font-medium text-muted-foreground">
                  {copy.campaignSelector}
                </div>
                <Select
                  value={selectedCampaignId}
                  onValueChange={(v) => {
                    void handleSelectCampaign(v)
                    setMobileNavOpen(false)
                  }}
                  disabled={campaigns.length === 0}
                >
                  <SelectTrigger
                    aria-label={`${copy.campaignSelector} (drawer)`}
                    size="sm"
                  >
                    <SelectValue placeholder={copy.campaignSelector} />
                  </SelectTrigger>
                  <SelectContent>
                    {campaigns.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Drawer Navigation Items (All 6 Modules) */}
              <nav
                aria-label={`${copy.navLabel} (mobile)`}
                className="flex flex-1 flex-col gap-1 p-3"
              >
                {NAV_ITEMS.map(({ id, icon: Icon }) => {
                  const isActive = section === id
                  const count = navCounts[id]
                  return (
                    <Button
                      key={id}
                      variant="ghost"
                      className={
                        isActive
                          ? 'min-h-11 w-full justify-between rounded-[8px] bg-accent font-semibold text-accent-foreground hover:bg-accent'
                          : 'min-h-11 w-full justify-between rounded-[8px] text-(--ink-secondary) hover:bg-(--hover-surface) hover:text-foreground'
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
                          className="text-xs text-muted-foreground tabular-nums"
                        >
                          {count}
                        </span>
                      )}
                    </Button>
                  )
                })}
              </nav>

              {/* Drawer Footer: Theme, Language & Dry Run Status */}
              <div className="flex flex-col gap-3 border-t border-border p-4">
                <div className="flex items-center justify-between gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleToggleTheme}
                    aria-label={
                      theme === 'dark'
                        ? `${copy.themeLight} (drawer)`
                        : `${copy.themeDark} (drawer)`
                    }
                    className="flex-1 justify-start"
                  >
                    {theme === 'dark' ? (
                      <SunIcon className="size-3.5" aria-hidden="true" />
                    ) : (
                      <MoonIcon className="size-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {theme === 'dark' ? copy.themeLight : copy.themeDark}
                    </span>
                  </Button>

                  <SegmentedControl
                    aria-label={`${copy.languageLabel} (drawer)`}
                    value={language}
                    onValueChange={handleLanguageChange}
                    className="relative inline-flex items-center rounded-[8px] border border-border bg-secondary p-0.5"
                  >
                    <SegmentedControlIndicator className="pointer-events-none absolute inset-y-0.5 left-(--segmented-control-indicator-left) w-(--segmented-control-indicator-width) rounded-[6px] bg-card shadow-xs transition-all duration-150" />
                    <SegmentedControlItem
                      value="ES"
                      className="relative z-10 inline-flex min-h-7 min-w-8 cursor-pointer items-center justify-center px-2 text-xs font-medium text-muted-foreground data-checked:text-foreground"
                    >
                      ES
                    </SegmentedControlItem>
                    <SegmentedControlItem
                      value="EN"
                      className="relative z-10 inline-flex min-h-7 min-w-8 cursor-pointer items-center justify-center px-2 text-xs font-medium text-muted-foreground data-checked:text-foreground"
                    >
                      EN
                    </SegmentedControlItem>
                  </SegmentedControl>
                </div>

                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span
                    aria-hidden="true"
                    className="size-2 shrink-0 rounded-full bg-(--ok-fg)"
                  />
                  <span>{copy.transportSafe}</span>
                </div>
              </div>
            </DrawerContent>
          </Drawer>

          <span
            aria-hidden="true"
            className="flex size-7 shrink-0 items-center justify-center rounded-[7px] bg-primary font-heading text-xs font-bold text-primary-foreground"
          >
            C
          </span>
          <div className="min-w-0">
            <div className="truncate font-heading text-sm font-semibold tracking-tight text-foreground">
              {copy.nav[section]}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={handleToggleTheme}
            aria-label={
              theme === 'dark'
                ? `${copy.themeLight} (mobile)`
                : `${copy.themeDark} (mobile)`
            }
          >
            {theme === 'dark' ? (
              <SunIcon className="size-4" aria-hidden="true" />
            ) : (
              <MoonIcon className="size-4" aria-hidden="true" />
            )}
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`${copy.refresh} (mobile)`}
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

      {/* Mobile Compact Campaign Selector Bar (< 1024px) */}
      <div className="flex items-center gap-2 border-b border-border bg-background px-3 py-2 lg:hidden">
        <div className="min-w-0 flex-1">
          <Select
            value={selectedCampaignId}
            onValueChange={handleSelectCampaign}
            disabled={campaigns.length === 0}
          >
            <SelectTrigger
              aria-label={`${copy.campaignSelector} (mobile)`}
              size="sm"
            >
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
        <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
          <span
            aria-hidden="true"
            className="size-1.5 rounded-full bg-(--ok-fg)"
          />
          Dry Run
        </span>
      </div>

      {/* Overdue NDA Retention SLA Banner */}
      {totalOverdue > 0 && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 border-b border-(--err-border) bg-(--err-bg) px-4 py-2 text-xs text-(--err-fg)"
        >
          <div className="flex items-center gap-2">
            <AlertTriangleIcon
              className="size-4 shrink-0"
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

      {/* Main Workspace Frame: Collapsible Desktop Sidebar + Viewport */}
      <Tabs
        value={section}
        onValueChange={(v) => v && setSection(v as NavSection)}
        orientation="vertical"
        className="flex min-h-0 min-w-0 flex-1 flex-row gap-0"
      >
        {/* Collapsible Desktop Sidebar (>= 1024px) */}
        <aside
          data-collapsed={sidebarCollapsed ? 'true' : 'false'}
          className={`sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] lg:flex ${
            sidebarCollapsed ? 'w-16' : 'w-60'
          }`}
        >
          {/* Sidebar Brand + Collapse Toggle */}
          <div
            className={`flex h-14 shrink-0 items-center border-b border-sidebar-border ${
              sidebarCollapsed
                ? 'justify-center px-2'
                : 'justify-between gap-2 px-4'
            }`}
          >
            {!sidebarCollapsed && (
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="flex size-7 shrink-0 items-center justify-center rounded-[7px] bg-primary font-heading text-xs font-bold text-primary-foreground"
                >
                  C
                </span>
                <span className="truncate font-heading text-sm font-semibold tracking-tight text-foreground">
                  {copy.appName}
                </span>
              </div>
            )}

            <Button
              variant="ghost"
              size="icon-sm"
              onClick={handleToggleSidebar}
              aria-label={
                sidebarCollapsed ? copy.expandSidebar : copy.collapseSidebar
              }
              title={
                sidebarCollapsed ? copy.expandSidebar : copy.collapseSidebar
              }
            >
              {sidebarCollapsed ? (
                <PanelLeftOpenIcon className="size-4" aria-hidden="true" />
              ) : (
                <PanelLeftCloseIcon className="size-4" aria-hidden="true" />
              )}
            </Button>
          </div>

          {/* Sidebar Campaign Switcher */}
          <div
            className={`shrink-0 border-b border-sidebar-border ${
              sidebarCollapsed ? 'flex justify-center p-2.5' : 'px-3 py-3'
            }`}
          >
            {sidebarCollapsed ? (
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={copy.campaignSelector}
                title={
                  activeCampaign
                    ? `${copy.campaignSelector}: ${activeCampaign.name}`
                    : copy.campaignSelector
                }
                onClick={handleToggleSidebar}
              >
                <FolderKanbanIcon className="size-4" aria-hidden="true" />
              </Button>
            ) : (
              <div className="flex flex-col gap-1.5">
                <span className="px-1 text-[11px] font-medium text-muted-foreground">
                  {copy.campaignSelector}
                </span>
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
            )}
          </div>

          {/* Sidebar Vertical Navigation */}
          <TabsList
            aria-label={copy.navLabel}
            variant="line"
            className={`flex h-auto! w-full flex-1 flex-col items-stretch justify-start! gap-1 overflow-y-auto border-none bg-transparent ${
              sidebarCollapsed ? 'p-2' : 'p-2.5'
            }`}
          >
            {NAV_ITEMS.map(({ id, icon: Icon }) => {
              const count = navCounts[id]
              return (
                <TabsTrigger
                  key={id}
                  value={id}
                  aria-label={copy.nav[id]}
                  title={sidebarCollapsed ? copy.nav[id] : undefined}
                  className={`flex h-10! min-h-10 w-full flex-none cursor-pointer items-center rounded-[8px] border border-transparent text-[13px] font-medium text-sidebar-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground aria-selected:bg-accent! aria-selected:font-semibold! aria-selected:text-accent-foreground! ${
                    sidebarCollapsed
                      ? 'justify-center! px-0'
                      : 'justify-between! px-3'
                  }`}
                >
                  <span
                    className={`flex min-w-0 items-center ${
                      sidebarCollapsed ? 'justify-center' : 'gap-2.5'
                    }`}
                  >
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    {!sidebarCollapsed && (
                      <span className="truncate">{copy.nav[id]}</span>
                    )}
                  </span>
                  {!sidebarCollapsed && count !== null && (
                    <span
                      aria-hidden="true"
                      className="ml-2 shrink-0 text-xs text-muted-foreground tabular-nums"
                    >
                      {count}
                    </span>
                  )}
                </TabsTrigger>
              )
            })}
          </TabsList>

          {/* Sidebar Utility Footer (Dry Run + Theme + ES/EN + Refresh) */}
          <div
            className={`shrink-0 border-t border-sidebar-border ${
              sidebarCollapsed
                ? 'flex flex-col items-center gap-2 py-3'
                : 'flex flex-col gap-2.5 p-3'
            }`}
          >
            {sidebarCollapsed ? (
              <>
                <span
                  title={copy.transportSafe}
                  aria-hidden="true"
                  className="size-2 rounded-full bg-(--ok-fg)"
                />
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={handleToggleTheme}
                  aria-label={
                    theme === 'dark' ? copy.switchToLight : copy.switchToDark
                  }
                  title={theme === 'dark' ? copy.themeLight : copy.themeDark}
                >
                  {theme === 'dark' ? (
                    <SunIcon className="size-4" aria-hidden="true" />
                  ) : (
                    <MoonIcon className="size-4" aria-hidden="true" />
                  )}
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() =>
                    handleLanguageChange(language === 'ES' ? 'EN' : 'ES')
                  }
                  aria-label={copy.languageLabel}
                  title={copy.languageLabel}
                  className="text-xs font-semibold"
                >
                  {language}
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={copy.refresh}
                  title={copy.refresh}
                  disabled={refreshing}
                  onClick={() => void loadAll(selectedCampaignId)}
                >
                  <RefreshCwIcon
                    className={refreshing ? 'size-4 animate-spin' : 'size-4'}
                    aria-hidden="true"
                  />
                </Button>
              </>
            ) : (
              <>
                <div className="flex items-center justify-between px-1 text-xs text-muted-foreground">
                  <span className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="size-2 rounded-full bg-(--ok-fg)"
                    />
                    <span>{copy.transportShort}</span>
                  </span>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="size-7"
                    aria-label={copy.refresh}
                    disabled={refreshing}
                    onClick={() => void loadAll(selectedCampaignId)}
                  >
                    <RefreshCwIcon
                      className={
                        refreshing ? 'size-3.5 animate-spin' : 'size-3.5'
                      }
                      aria-hidden="true"
                    />
                  </Button>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleToggleTheme}
                    aria-label={
                      theme === 'dark' ? copy.switchToLight : copy.switchToDark
                    }
                    className="min-w-0 flex-1 justify-start"
                  >
                    {theme === 'dark' ? (
                      <SunIcon className="size-3.5" aria-hidden="true" />
                    ) : (
                      <MoonIcon className="size-3.5" aria-hidden="true" />
                    )}
                    <span className="truncate">
                      {theme === 'dark' ? copy.themeLight : copy.themeDark}
                    </span>
                  </Button>

                  <SegmentedControl
                    aria-label={copy.languageLabel}
                    value={language}
                    onValueChange={handleLanguageChange}
                    className="relative inline-flex shrink-0 items-center rounded-[8px] border border-border bg-secondary p-0.5"
                  >
                    <SegmentedControlIndicator className="pointer-events-none absolute inset-y-0.5 left-(--segmented-control-indicator-left) w-(--segmented-control-indicator-width) rounded-[6px] bg-card shadow-xs transition-all duration-150" />
                    <SegmentedControlItem
                      value="ES"
                      className="relative z-10 inline-flex min-h-7 min-w-8 cursor-pointer items-center justify-center px-2 text-xs font-medium text-muted-foreground data-checked:text-foreground"
                    >
                      ES
                    </SegmentedControlItem>
                    <SegmentedControlItem
                      value="EN"
                      className="relative z-10 inline-flex min-h-7 min-w-8 cursor-pointer items-center justify-center px-2 text-xs font-medium text-muted-foreground data-checked:text-foreground"
                    >
                      EN
                    </SegmentedControlItem>
                  </SegmentedControl>
                </div>
              </>
            )}
          </div>
        </aside>

        {/* Main Content Viewport */}
        <main className="min-w-0 flex-1 px-3 pt-4 pb-22 sm:px-5 sm:pt-5 md:pb-6 lg:px-8 lg:py-7">
          <div className="mx-auto w-full max-w-[1140px] min-w-0">
            {errorMsg && (
              <div
                role="alert"
                className="mb-4 rounded-[8px] border border-(--err-border) bg-(--err-bg) px-4 py-3 text-xs text-(--err-fg)"
              >
                {errorMsg}
              </div>
            )}

            {loading ? (
              <div className="flex min-h-64 items-center justify-center rounded-[10px] border border-border bg-card p-8 text-xs text-muted-foreground">
                {copy.loading}
              </div>
            ) : !activeCampaign ? (
              <div className="flex min-h-64 items-center justify-center rounded-[10px] border border-border bg-card p-8 text-xs text-muted-foreground">
                {copy.noCampaign}
              </div>
            ) : (
              <>
                <TabsContent value="leads">
                  <LeadsPanel
                    campaign={activeCampaign}
                    scorecard={scorecard}
                    leads={leads}
                    oceans={oceans}
                    mailboxes={mailboxes}
                    templates={templates}
                    interviews={interviews}
                    experiments={experiments}
                    lang={language}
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

                <TabsContent value="overview">
                  <OverviewPanel
                    campaign={activeCampaign}
                    scorecard={scorecard}
                    lang={language}
                    copy={copy}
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
                    lang={language}
                    copy={copy}
                    onMutated={() => loadAll(activeCampaign.id)}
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

                <TabsContent value="interviews">
                  <InterviewsPanel
                    campaignId={activeCampaign.id}
                    leads={leads}
                    interviews={interviews}
                    experiments={experiments}
                    overdueExperimentIds={overdueIds}
                    preselectedLeadId={interviewLeadId}
                    lang={language}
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
                    lang={language}
                    copy={copy}
                    onMutated={() => loadAll(activeCampaign.id)}
                  />
                </TabsContent>
              </>
            )}
          </div>
        </main>
      </Tabs>

      {/* Fixed Minimal Mobile Bottom Bar (< 768px) */}
      <nav
        aria-label={copy.mobileBarLabel}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xs md:hidden"
      >
        <div className="grid h-14 grid-cols-5">
          {MOBILE_BAR_ITEMS.map(({ id, icon: Icon }) => {
            const isActive = section === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => setSection(id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex cursor-pointer flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset ${
                  isActive ? 'text-primary' : 'text-muted-foreground'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-3 top-0 h-[2px] rounded-b-full bg-primary"
                  />
                )}
                <Icon className="size-[18px]" aria-hidden="true" />
                <span className="max-w-full truncate px-1">
                  {copy.navShort[id]}
                </span>
              </button>
            )
          })}

          <button
            type="button"
            onClick={() => setMobileNavOpen(true)}
            aria-expanded={mobileNavOpen}
            className={`relative flex cursor-pointer flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset ${
              isSecondaryMobileSection
                ? 'text-primary'
                : 'text-muted-foreground'
            }`}
          >
            {isSecondaryMobileSection && (
              <span
                aria-hidden="true"
                className="absolute inset-x-3 top-0 h-[2px] rounded-b-full bg-primary"
              />
            )}
            <EllipsisIcon className="size-[18px]" aria-hidden="true" />
            <span>{copy.moreLabel}</span>
          </button>
        </div>
      </nav>
    </div>
  )
}
