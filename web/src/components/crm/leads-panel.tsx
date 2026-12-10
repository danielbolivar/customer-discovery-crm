"use client"

import * as React from 'react'
import { Field, FieldLabel } from '@ui-sdk/react/field'
import { toast } from '@ui-sdk/react/toast'
import {
  ArrowLeftIcon,
  CheckCircle2Icon,
  ExternalLinkIcon,
  MailIcon,
  MessageSquarePlusIcon,
  PlusIcon,
  SearchIcon,
  SendIcon,
  ShieldAlertIcon,
  ShieldXIcon,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { crmApi } from '@/lib/api'
import {
  cleanNoteText,
  type CopyDict,
  formatChannel,
  formatCheckpoint,
  formatMode,
  formatOceanLevel,
  formatRole,
  formatStage,
  formatUsd,
  humanizeCode,
} from '@/lib/i18n'
import type {
  BuyerRole,
  Campaign,
  DiscoveryChannel,
  Experiment,
  Interview,
  Language,
  Lead,
  LeadStage,
  Ocean,
  RenderTouchResponse,
  ScorecardEvaluationResult,
  SenderMailbox,
  SequenceTemplate,
} from '@/lib/types'
import { SignalBadge, StageBadge } from './status-badges'

type WorkflowBucket = 'ALL' | 'SOURCED' | 'TOUCH' | 'REPLIED' | 'INTERVIEW' | 'NDA'

interface LeadsPanelProps {
  campaign: Campaign
  scorecard: ScorecardEvaluationResult | null
  leads: Lead[]
  oceans: Ocean[]
  mailboxes: SenderMailbox[]
  templates: SequenceTemplate[]
  interviews: Interview[]
  experiments: Experiment[]
  lang: Language
  copy: CopyDict
  onMutated: () => Promise<void>
  onQuickCompose: (leadId: string) => void
  onQuickInterview: (leadId: string) => void
}

function leadMatchesBucket(lead: Lead, bucket: WorkflowBucket): boolean {
  switch (bucket) {
    case 'ALL':
      return true
    case 'SOURCED':
      return lead.stage === 'SOURCED' || lead.stage === 'QUEUED'
    case 'TOUCH':
      return (
        lead.stage === 'TOUCH_1_SENT' ||
        lead.stage === 'TOUCH_2_SENT' ||
        lead.stage === 'TOUCH_3_SENT' ||
        lead.stage === 'TOUCH_4_SENT'
      )
    case 'REPLIED':
      return lead.stage === 'REPLIED'
    case 'INTERVIEW':
      return (
        lead.stage === 'INTERVIEW_SCHEDULED' || lead.stage === 'INTERVIEWED'
      )
    case 'NDA':
      return (
        lead.stage === 'LEVEL_3_SAMPLE' || lead.stage === 'LEVEL_4_5_COMMITTED'
      )
  }
}

function stageToneClass(stage: LeadStage): string {
  if (
    stage === 'REPLIED' ||
    stage === 'LEVEL_3_SAMPLE' ||
    stage === 'LEVEL_4_5_COMMITTED'
  ) {
    return 'text-(--ok-fg)'
  }
  if (stage === 'OPTED_OUT' || stage === 'BOUNCED' || stage === 'DISQUALIFIED') {
    return 'text-(--err-fg)'
  }
  if (
    stage === 'TOUCH_1_SENT' ||
    stage === 'TOUCH_2_SENT' ||
    stage === 'TOUCH_3_SENT' ||
    stage === 'TOUCH_4_SENT' ||
    stage === 'INTERVIEW_SCHEDULED' ||
    stage === 'INTERVIEWED'
  ) {
    return 'text-primary'
  }
  return 'text-muted-foreground'
}

export function LeadsPanel({
  campaign,
  scorecard,
  leads,
  oceans,
  mailboxes,
  templates,
  interviews,
  experiments,
  lang,
  copy,
  onMutated,
  onQuickCompose,
  onQuickInterview,
}: LeadsPanelProps) {
  const t = copy.leads
  const [workflowBucket, setWorkflowBucket] =
    React.useState<WorkflowBucket>('ALL')
  const [search, setSearch] = React.useState('')
  const [roleFilter, setRoleFilter] = React.useState<string>('ALL')
  const [selectedLeadId, setSelectedLeadId] = React.useState<string>(
    leads[0]?.id ?? '',
  )
  const [mobileDetailOpen, setMobileDetailOpen] = React.useState(false)
  const [inspectorTab, setInspectorTab] = React.useState<
    'context' | 'touch1' | 'momtest'
  >('context')

  // Inline Touch 1 preview state
  const [inlinePreview, setInlinePreview] =
    React.useState<RenderTouchResponse | null>(null)
  const [renderingTouch, setRenderingTouch] = React.useState(false)
  const [dispatchingTouch, setDispatchingTouch] = React.useState(false)

  // Add lead dialog state
  const [open, setOpen] = React.useState(false)
  const [companyName, setCompanyName] = React.useState('')
  const [contactName, setContactName] = React.useState('')
  const [contactTitle, setContactTitle] = React.useState('')
  const [contactEmail, setContactEmail] = React.useState('')
  const [region, setRegion] = React.useState('US')
  const [language, setLanguage] = React.useState<Language>('EN')
  const [buyerRole, setBuyerRole] = React.useState<BuyerRole>('ECONOMIC_BUYER')
  const [channel, setChannel] = React.useState<DiscoveryChannel>('COLD_EMAIL')
  const [oceanId, setOceanId] = React.useState<string>(oceans[0]?.id ?? 'NONE')
  const [employees, setEmployees] = React.useState('')
  const [publicTrigger, setPublicTrigger] = React.useState('')
  const [minedJargon, setMinedJargon] = React.useState('')
  const [itarEarRestricted, setItarEarRestricted] = React.useState(false)
  const [phiPresent, setPhiPresent] = React.useState(false)
  const [submitting, setSubmitting] = React.useState(false)

  React.useEffect(() => {
    if (oceans.length > 0 && oceanId === 'NONE') {
      setOceanId(oceans[0].id)
    }
  }, [oceans, oceanId])

  const filteredLeads = React.useMemo(() => {
    const q = search.trim().toLowerCase()
    return leads.filter((lead) => {
      if (!leadMatchesBucket(lead, workflowBucket)) return false
      if (roleFilter !== 'ALL' && lead.buyerRole !== roleFilter) return false
      if (!q) return true
      return (
        lead.companyName.toLowerCase().includes(q) ||
        (lead.contactName ?? '').toLowerCase().includes(q) ||
        (lead.contactEmail ?? '').toLowerCase().includes(q) ||
        lead.contactTitle.toLowerCase().includes(q) ||
        lead.publicTrigger.toLowerCase().includes(q)
      )
    })
  }, [leads, workflowBucket, roleFilter, search])

  React.useEffect(() => {
    if (
      filteredLeads.length > 0 &&
      !filteredLeads.some((l) => l.id === selectedLeadId)
    ) {
      setSelectedLeadId(filteredLeads[0].id)
      setInlinePreview(null)
    }
  }, [filteredLeads, selectedLeadId])

  const selectedLead =
    filteredLeads.find((l) => l.id === selectedLeadId) ??
    filteredLeads[0] ??
    null

  const leadInterviews = React.useMemo(() => {
    if (!selectedLead) return []
    return interviews.filter((iv) => iv.leadId === selectedLead.id)
  }, [interviews, selectedLead])

  const latestInterview = leadInterviews[0] ?? null

  const defaultMailbox = mailboxes[0] ?? null
  const matchingTemplate = React.useMemo(() => {
    if (!selectedLead || templates.length === 0) return null
    return (
      templates.find(
        (tp) => tp.touchNumber === 1 && tp.language === selectedLead.language,
      ) ??
      templates.find((tp) => tp.touchNumber === 1) ??
      templates[0]
    )
  }, [selectedLead, templates])

  const loadInlineTouchPreview = React.useCallback(async () => {
    if (!selectedLead || !defaultMailbox || !matchingTemplate) {
      setInlinePreview(null)
      return
    }
    setRenderingTouch(true)
    try {
      const res = await crmApi.renderTouch({
        campaignId: campaign.id,
        leadId: selectedLead.id,
        mailboxId: defaultMailbox.id,
        templateId: matchingTemplate.id,
        dryRun: true,
      })
      setInlinePreview(res)
    } catch {
      setInlinePreview(null)
    } finally {
      setRenderingTouch(false)
    }
  }, [campaign.id, selectedLead, defaultMailbox, matchingTemplate])

  React.useEffect(() => {
    if (inspectorTab === 'touch1' && selectedLead) {
      void loadInlineTouchPreview()
    }
  }, [inspectorTab, selectedLead, loadInlineTouchPreview])

  async function handleInlineDispatch() {
    if (!selectedLead || !defaultMailbox || !matchingTemplate) return
    setDispatchingTouch(true)
    try {
      const res = await crmApi.dispatchTouch({
        campaignId: campaign.id,
        leadId: selectedLead.id,
        mailboxId: defaultMailbox.id,
        templateId: matchingTemplate.id,
        dryRun: true,
      })
      if (res.ok) {
        toast.success(
          lang === 'ES'
            ? 'Touch 1 despachado en Dry Run'
            : 'Touch 1 dispatched in Dry Run',
        )
      } else {
        toast.warning(copy.sequences.policyFail)
      }
      await onMutated()
      await loadInlineTouchPreview()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Dispatch blocked')
    } finally {
      setDispatchingTouch(false)
    }
  }

  async function handleCreateLead(e: React.FormEvent) {
    e.preventDefault()
    if (!companyName.trim()) return
    setSubmitting(true)
    try {
      const res = await crmApi.upsertLead({
        campaignId: campaign.id,
        oceanId: oceanId === 'NONE' ? null : oceanId,
        companyName: companyName.trim(),
        contactName: contactName.trim() || null,
        contactTitle: contactTitle.trim(),
        contactEmail: contactEmail.trim() || null,
        region: region.trim().toUpperCase() || 'GLOBAL',
        language,
        buyerRole,
        channel,
        companySizeEmployees: employees ? Number(employees) : null,
        publicTrigger: publicTrigger.trim(),
        minedJargon: minedJargon.trim() || null,
        itarEarRestricted,
        phiPresent,
      })
      toast.success(
        lang === 'ES'
          ? `Prospecto guardado: ${res.lead.companyName}`
          : `Lead saved: ${res.lead.companyName}`,
      )
      setCompanyName('')
      setContactName('')
      setContactTitle('')
      setContactEmail('')
      setEmployees('')
      setPublicTrigger('')
      setMinedJargon('')
      setItarEarRestricted(false)
      setPhiPresent(false)
      setOpen(false)
      setSelectedLeadId(res.lead.id)
      await onMutated()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save lead')
    } finally {
      setSubmitting(false)
    }
  }

  const workflowCells: Array<{
    key: Exclude<WorkflowBucket, 'ALL'>
    label: string
    count: number
    highlight?: boolean
  }> = [
    {
      key: 'SOURCED',
      label: copy.workflow.sourced,
      count: leads.filter((l) => leadMatchesBucket(l, 'SOURCED')).length,
    },
    {
      key: 'TOUCH',
      label: copy.workflow.touch14,
      count: leads.filter((l) => leadMatchesBucket(l, 'TOUCH')).length,
    },
    {
      key: 'REPLIED',
      label: copy.workflow.replied,
      count: leads.filter((l) => leadMatchesBucket(l, 'REPLIED')).length,
      highlight: true,
    },
    {
      key: 'INTERVIEW',
      label: copy.workflow.interviews,
      count: Math.max(
        leads.filter((l) => leadMatchesBucket(l, 'INTERVIEW')).length,
        interviews.length,
      ),
    },
    {
      key: 'NDA',
      label: copy.workflow.nda,
      count: Math.max(
        leads.filter((l) => leadMatchesBucket(l, 'NDA')).length,
        experiments.length,
      ),
    },
  ]

  const acvLabel =
    campaign.targetAcvMinUsd || campaign.targetAcvMaxUsd
      ? `${formatUsd(campaign.targetAcvMinUsd)}–${formatUsd(campaign.targetAcvMaxUsd)}`
      : null

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {/* Campaign Context Band */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            <span>{formatMode(campaign.mode, lang)}</span>
            {scorecard?.checkpoint && (
              <>
                <span aria-hidden="true">·</span>
                <span>{formatCheckpoint(scorecard.checkpoint, lang)}</span>
              </>
            )}
            {acvLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span>ACV {acvLabel}</span>
              </>
            )}
          </div>
          <h1 className="font-heading text-xl font-semibold tracking-tight text-foreground sm:text-[22px]">
            {campaign.name}
          </h1>
        </div>

        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger
            render={
              <Button variant="outline" className="w-full shrink-0 sm:w-auto" />
            }
          >
            <PlusIcon className="size-4" aria-hidden="true" />
            {t.addBtn}
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t.dialogTitle}</DialogTitle>
              <DialogDescription>{t.dialogDesc}</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleCreateLead} className="flex flex-col gap-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel>{t.companyName}</FieldLabel>
                  <Input
                    value={companyName}
                    onValueChange={setCompanyName}
                    required
                    placeholder="Apex Precision CNC"
                  />
                </Field>
                <Field>
                  <FieldLabel>{t.contactName}</FieldLabel>
                  <Input
                    value={contactName}
                    onValueChange={setContactName}
                    placeholder="Elena Rostova"
                  />
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel>{t.contactTitle}</FieldLabel>
                  <Input
                    value={contactTitle}
                    onValueChange={setContactTitle}
                    placeholder="VP Supply Chain"
                  />
                </Field>
                <Field>
                  <FieldLabel>{t.contactEmail}</FieldLabel>
                  <Input
                    type="email"
                    value={contactEmail}
                    onValueChange={setContactEmail}
                    placeholder="elena@company.example"
                  />
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Field>
                  <FieldLabel>{t.region}</FieldLabel>
                  <Input
                    value={region}
                    onValueChange={setRegion}
                    placeholder="US"
                  />
                </Field>
                <Field>
                  <FieldLabel>{t.language}</FieldLabel>
                  <Select
                    value={language}
                    onValueChange={(v) => v && setLanguage(v as Language)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="EN">English (EN)</SelectItem>
                      <SelectItem value="ES">Español (ES)</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel>{t.employees}</FieldLabel>
                  <Input
                    type="number"
                    value={employees}
                    onValueChange={setEmployees}
                    placeholder="140"
                  />
                </Field>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel>{t.buyerRole}</FieldLabel>
                  <Select
                    value={buyerRole}
                    onValueChange={(v) => v && setBuyerRole(v as BuyerRole)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ECONOMIC_BUYER">
                        {formatRole('ECONOMIC_BUYER')}
                      </SelectItem>
                      <SelectItem value="CHAMPION">
                        {formatRole('CHAMPION')}
                      </SelectItem>
                      <SelectItem value="END_USER">
                        {formatRole('END_USER')}
                      </SelectItem>
                      <SelectItem value="CHANNEL_PARTNER">
                        {formatRole('CHANNEL_PARTNER')}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </Field>

                <Field>
                  <FieldLabel>{t.channel}</FieldLabel>
                  <Select
                    value={channel}
                    onValueChange={(v) =>
                      v && setChannel(v as DiscoveryChannel)
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="COLD_EMAIL">
                        {formatChannel('COLD_EMAIL')}
                      </SelectItem>
                      <SelectItem value="LINKEDIN">
                        {formatChannel('LINKEDIN')}
                      </SelectItem>
                      <SelectItem value="SALES_SAFARI_DM">
                        {formatChannel('SALES_SAFARI_DM')}
                      </SelectItem>
                      <SelectItem value="REFERRAL">
                        {formatChannel('REFERRAL')}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </div>

              {oceans.length > 0 && (
                <Field>
                  <FieldLabel>{t.ocean}</FieldLabel>
                  <Select
                    value={oceanId}
                    onValueChange={(v) => v && setOceanId(v)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="NONE">—</SelectItem>
                      {oceans.map((o) => (
                        <SelectItem key={o.id} value={o.id}>
                          {formatOceanLevel(o.level)} · {o.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}

              <Field>
                <FieldLabel>{t.publicTrigger}</FieldLabel>
                <Textarea
                  value={publicTrigger}
                  onValueChange={setPublicTrigger}
                  placeholder="Hiring Trade Compliance Manager for NetSuite multi-broker entries"
                />
              </Field>

              <Field>
                <FieldLabel>{t.minedJargon}</FieldLabel>
                <Input
                  value={minedJargon}
                  onValueChange={setMinedJargon}
                  placeholder="7501 entry reconciliation"
                />
              </Field>

              <div className="flex flex-col gap-2.5 rounded-[8px] border border-border bg-background p-3">
                <Field data-orientation="horizontal">
                  <Checkbox
                    checked={itarEarRestricted}
                    onCheckedChange={(v) => setItarEarRestricted(v === true)}
                  />
                  <FieldLabel className="text-foreground">
                    {t.itarLabel}
                  </FieldLabel>
                </Field>
                <Field data-orientation="horizontal">
                  <Checkbox
                    checked={phiPresent}
                    onCheckedChange={(v) => setPhiPresent(v === true)}
                  />
                  <FieldLabel className="text-foreground">
                    {t.phiLabel}
                  </FieldLabel>
                </Field>
              </div>

              <DialogFooter>
                <DialogClose render={<Button variant="outline" />}>
                  {copy.oceans.cancel}
                </DialogClose>
                <Button type="submit" disabled={submitting}>
                  {t.submit}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {/* 5-Cell Flat Hairline Workflow Strip */}
      <div
        role="group"
        aria-label={t.filterStage}
        className="grid grid-cols-2 overflow-hidden rounded-[10px] border border-border bg-card sm:grid-cols-5"
      >
        {workflowCells.map((cell, idx) => {
          const isActive = workflowBucket === cell.key
          return (
            <button
              key={cell.key}
              type="button"
              onClick={() =>
                setWorkflowBucket((prev) =>
                  prev === cell.key ? 'ALL' : cell.key,
                )
              }
              aria-pressed={isActive}
              className={`relative flex cursor-pointer flex-col items-start gap-0.5 px-4 py-3 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset ${
                idx > 0 ? 'border-t border-border sm:border-t-0 sm:border-l' : ''
              } ${idx === 1 ? 'border-t-0' : ''} ${
                idx % 2 === 1 ? 'border-l border-border' : ''
              } ${
                idx === 4 ? 'col-span-2 sm:col-span-1' : ''
              } ${
                isActive
                  ? 'bg-accent/70 text-foreground'
                  : 'hover:bg-(--hover-surface)'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-[2px] bg-primary"
                />
              )}
              <span className="text-[11px] font-medium text-muted-foreground">
                {cell.label}
              </span>
              <span
                className={`font-heading text-xl font-semibold tracking-tight tabular-nums ${
                  isActive || cell.highlight
                    ? 'text-primary'
                    : 'text-foreground'
                }`}
              >
                {cell.count}
              </span>
            </button>
          )
        })}
      </div>

      {/* Master-Detail Split Frame */}
      <div className="grid min-w-0 grid-cols-1 overflow-hidden rounded-[10px] border border-border bg-card lg:grid-cols-[0.9fr_1.3fr]">
        {/* Left List Pane */}
        <div
          className={`flex min-w-0 flex-col border-border bg-background lg:border-r ${
            mobileDetailOpen ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {/* Compact Search + Role Filter Header */}
          <div className="flex flex-col gap-2 border-b border-border p-3">
            <div className="relative flex items-center">
              <SearchIcon
                className="pointer-events-none absolute left-3 size-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="lead-search"
                name="lead-search"
                aria-label={t.searchPlaceholder}
                value={search}
                onValueChange={setSearch}
                placeholder={t.searchPlaceholder}
                className="pl-8"
              />
            </div>

            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <Select
                  value={roleFilter}
                  onValueChange={(v) => v && setRoleFilter(v)}
                >
                  <SelectTrigger aria-label={t.filterRole} size="sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">
                      {t.filterRole}: {t.all}
                    </SelectItem>
                    <SelectItem value="ECONOMIC_BUYER">
                      {formatRole('ECONOMIC_BUYER')}
                    </SelectItem>
                    <SelectItem value="CHAMPION">
                      {formatRole('CHAMPION')}
                    </SelectItem>
                    <SelectItem value="END_USER">
                      {formatRole('END_USER')}
                    </SelectItem>
                    <SelectItem value="CHANNEL_PARTNER">
                      {formatRole('CHANNEL_PARTNER')}
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {workflowBucket !== 'ALL' && (
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => setWorkflowBucket('ALL')}
                >
                  {copy.workflow.all}
                </Button>
              )}
            </div>
          </div>

          {/* Lead Rows */}
          {filteredLeads.length === 0 ? (
            <div className="flex flex-1 items-center justify-center px-4 py-12 text-center text-xs text-muted-foreground">
              {t.empty}
            </div>
          ) : (
            <div
              role="listbox"
              aria-label={t.title}
              className="flex max-h-[560px] flex-col divide-y divide-border overflow-y-auto"
            >
              {filteredLeads.map((lead) => {
                const isSelected = selectedLead?.id === lead.id
                return (
                  <button
                    key={lead.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      setSelectedLeadId(lead.id)
                      setMobileDetailOpen(true)
                      setInlinePreview(null)
                    }}
                    className={`relative flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset ${
                      isSelected
                        ? 'bg-card'
                        : 'hover:bg-(--hover-surface)'
                    }`}
                  >
                    {isSelected && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-0 left-0 w-[3px] bg-primary"
                      />
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-[13.5px] font-semibold text-foreground">
                        {lead.companyName}
                      </div>
                      <div className="mt-0.5 truncate text-xs text-muted-foreground">
                        {lead.contactName || '—'}
                        {lead.contactTitle ? ` · ${lead.contactTitle}` : ''}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-0.5">
                      <span
                        className={`text-xs font-medium ${stageToneClass(lead.stage)}`}
                      >
                        {formatStage(lead.stage, lang)}
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {lead.region} · {lead.language}
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* Right Lead Inspector Pane */}
        <div
          className={`flex min-w-0 flex-col bg-card ${
            mobileDetailOpen ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!selectedLead ? (
            <div className="flex flex-1 items-center justify-center p-10 text-center text-xs text-muted-foreground">
              {t.selectPrompt}
            </div>
          ) : (
            <div className="flex min-w-0 flex-1 flex-col p-4 sm:p-6">
              {/* Mobile Back Button */}
              <div className="mb-3 lg:hidden">
                <Button
                  variant="ghost"
                  size="sm"
                  className="-ml-2 text-muted-foreground"
                  onClick={() => setMobileDetailOpen(false)}
                >
                  <ArrowLeftIcon className="size-4" aria-hidden="true" />
                  {t.backToList}
                </Button>
              </div>

              {/* Inspector Header */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <span>{formatRole(selectedLead.buyerRole)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedLead.region}</span>
                    <span aria-hidden="true">·</span>
                    <span>{selectedLead.language}</span>
                    {selectedLead.companySizeEmployees != null && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{selectedLead.companySizeEmployees} emp</span>
                      </>
                    )}
                  </div>
                  <h2 className="font-heading text-lg font-semibold tracking-tight text-foreground sm:text-xl">
                    {selectedLead.companyName}
                  </h2>
                  <div className="text-xs text-(--ink-secondary)">
                    {selectedLead.contactName || '—'}
                    {selectedLead.contactTitle
                      ? ` · ${selectedLead.contactTitle}`
                      : ''}
                    {selectedLead.contactEmail
                      ? ` · ${selectedLead.contactEmail}`
                      : ''}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <StageBadge stage={selectedLead.stage} lang={lang} />
                  {selectedLead.itarEarRestricted && (
                    <Badge variant="destructive">
                      <ShieldAlertIcon className="size-3" aria-hidden="true" />
                      {t.itarRestricted}
                    </Badge>
                  )}
                  {selectedLead.phiPresent && (
                    <Badge variant="warning">{t.phiRestricted}</Badge>
                  )}
                </div>
              </div>

              {/* Inner Inspector Tabs */}
              <Tabs
                value={inspectorTab}
                onValueChange={(v) =>
                  v && setInspectorTab(v as 'context' | 'touch1' | 'momtest')
                }
                className="mt-4 flex min-w-0 flex-1 flex-col"
              >
                <TabsList
                  variant="line"
                  aria-label={selectedLead.companyName}
                  className="w-full justify-start"
                >
                  <TabsTrigger value="context">{t.tabContext}</TabsTrigger>
                  <TabsTrigger value="touch1">{t.tabTouch1}</TabsTrigger>
                  <TabsTrigger value="momtest">
                    {t.tabMomTest}
                    {leadInterviews.length > 0 && (
                      <span
                        aria-hidden="true"
                        className="ml-1 text-xs text-muted-foreground tabular-nums"
                      >
                        {leadInterviews.length}
                      </span>
                    )}
                  </TabsTrigger>
                </TabsList>

                {/* Tab 1: Contexto */}
                <TabsContent value="context" className="mt-4 flex flex-col gap-4">
                  <div className="rounded-[8px] border border-border bg-background px-3.5 py-3">
                    <div className="text-[11px] font-medium text-muted-foreground">
                      {t.triggerLabel}
                    </div>
                    <p className="mt-1 text-[13.5px] leading-relaxed text-foreground break-words">
                      {selectedLead.publicTrigger || '—'}
                    </p>
                    {selectedLead.minedJargon && (
                      <div className="mt-2.5 border-t border-border pt-2 text-xs text-muted-foreground">
                        <span className="font-medium text-(--ink-secondary)">
                          {t.jargonLabel}:{' '}
                        </span>
                        {selectedLead.minedJargon}
                      </div>
                    )}
                  </div>

                  {/* 3-Column Hairline KPI Strip */}
                  <div className="grid grid-cols-3 divide-x divide-border rounded-[8px] border border-border bg-background">
                    <div className="px-3.5 py-3">
                      <div className="text-[11px] text-muted-foreground">
                        {t.painMetric}
                      </div>
                      <div className="mt-0.5 font-heading text-lg font-semibold text-foreground tabular-nums">
                        {latestInterview
                          ? `${latestInterview.painScore} / 5`
                          : '—'}
                      </div>
                    </div>
                    <div className="px-3.5 py-3">
                      <div className="text-[11px] text-muted-foreground">
                        {t.statusQuoMetric}
                      </div>
                      <div className="mt-0.5 font-heading text-lg font-semibold text-foreground tabular-nums">
                        {latestInterview
                          ? formatUsd(latestInterview.statusQuoAnnualCostUsd)
                          : '—'}
                      </div>
                    </div>
                    <div className="px-3.5 py-3">
                      <div className="text-[11px] text-muted-foreground">
                        {t.commitMetric}
                      </div>
                      <div className="mt-0.5 font-heading text-lg font-semibold text-primary tabular-nums">
                        {latestInterview
                          ? `Nivel ${latestInterview.commitmentLevel}`
                          : '—'}
                      </div>
                    </div>
                  </div>

                  {selectedLead.notes && (
                    <div className="text-xs leading-relaxed text-muted-foreground break-words">
                      <span className="font-medium text-(--ink-secondary)">
                        {t.notesLabel}:{' '}
                      </span>
                      {cleanNoteText(selectedLead.notes)}
                    </div>
                  )}

                  {/* Action Bar: ONE filled Primary CTA + ONE Hairline Secondary */}
                  <div className="mt-auto flex flex-col gap-2.5 border-t border-border pt-4 sm:flex-row sm:items-center">
                    <Button
                      onClick={() => setInspectorTab('touch1')}
                      className="w-full sm:w-auto"
                    >
                      <MailIcon className="size-4" aria-hidden="true" />
                      {t.dispatchTouch1}
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => onQuickInterview(selectedLead.id)}
                      className="w-full sm:w-auto"
                    >
                      <MessageSquarePlusIcon
                        className="size-4"
                        aria-hidden="true"
                      />
                      {t.quickInterview}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onQuickCompose(selectedLead.id)}
                      className="w-full sm:ml-auto sm:w-auto"
                    >
                      <ExternalLinkIcon
                        className="size-3.5"
                        aria-hidden="true"
                      />
                      {t.openInSequences}
                    </Button>
                  </div>
                </TabsContent>

                {/* Tab 2: Touch 1 Inline Preview & Dry Run Dispatch */}
                <TabsContent value="touch1" className="mt-4 flex flex-col gap-3.5">
                  {!defaultMailbox || !matchingTemplate ? (
                    <p className="rounded-[8px] border border-border bg-background p-4 text-xs text-muted-foreground">
                      {t.noTouchPreview}
                    </p>
                  ) : renderingTouch && !inlinePreview ? (
                    <div className="rounded-[8px] border border-border bg-background p-6 text-center text-xs text-muted-foreground">
                      {copy.loading}
                    </div>
                  ) : inlinePreview ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {inlinePreview.policyResult.allowed ? (
                          <Badge variant="success">
                            <CheckCircle2Icon
                              className="size-3"
                              aria-hidden="true"
                            />
                            {copy.sequences.policyPass}
                          </Badge>
                        ) : (
                          <Badge variant="destructive">
                            <ShieldXIcon
                              className="size-3"
                              aria-hidden="true"
                            />
                            {copy.sequences.policyFail}
                          </Badge>
                        )}
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {defaultMailbox.emailAddress} ·{' '}
                          {inlinePreview.policyResult.effectiveDailyLimit}/d
                        </span>
                      </div>

                      {inlinePreview.policyResult.violations.length > 0 && (
                        <ul className="flex flex-col gap-1.5">
                          {inlinePreview.policyResult.violations.map((v, i) => (
                            <li
                              key={i}
                              className="rounded-[8px] border border-(--err-border) bg-(--err-bg) px-3 py-2 text-xs text-(--err-fg) break-words"
                            >
                              <span className="font-semibold">
                                {humanizeCode(v.code)}:{' '}
                              </span>
                              {v.message}
                            </li>
                          ))}
                        </ul>
                      )}

                      <div className="rounded-[8px] border border-border bg-background">
                        <div className="border-b border-border px-3.5 py-2.5 text-xs">
                          <span className="text-muted-foreground">
                            {copy.sequences.subject}:{' '}
                          </span>
                          <span className="font-medium text-foreground">
                            {inlinePreview.rendered.subject}
                          </span>
                        </div>
                        <div className="max-h-56 overflow-y-auto px-3.5 py-3 text-[13px] leading-relaxed whitespace-pre-wrap break-words text-(--ink-secondary)">
                          {inlinePreview.rendered.body}
                        </div>
                      </div>

                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                        <Button
                          onClick={handleInlineDispatch}
                          disabled={
                            dispatchingTouch ||
                            !inlinePreview.policyResult.allowed
                          }
                          data-agent-confirm="Dispatches a DRY_RUN outbound discovery touch record into SQLite"
                          className="w-full sm:w-auto"
                        >
                          <SendIcon className="size-4" aria-hidden="true" />
                          {copy.sequences.dispatchBtn}
                        </Button>
                        <Button
                          variant="outline"
                          onClick={() => onQuickCompose(selectedLead.id)}
                          className="w-full sm:w-auto"
                        >
                          {t.openInSequences}
                        </Button>
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-col items-start gap-3 rounded-[8px] border border-border bg-background p-4">
                      <p className="text-xs text-muted-foreground">
                        {t.noTouchPreview}
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => onQuickCompose(selectedLead.id)}
                      >
                        {t.openInSequences}
                      </Button>
                    </div>
                  )}
                </TabsContent>

                {/* Tab 3: Mom Test Interviews */}
                <TabsContent value="momtest" className="mt-4 flex flex-col gap-3">
                  {leadInterviews.length === 0 ? (
                    <div className="flex flex-col items-start gap-3 rounded-[8px] border border-border bg-background p-4">
                      <p className="text-xs text-muted-foreground">
                        {t.noInterviewYet}
                      </p>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => onQuickInterview(selectedLead.id)}
                      >
                        <MessageSquarePlusIcon
                          className="size-3.5"
                          aria-hidden="true"
                        />
                        {t.quickInterview}
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-col divide-y divide-border rounded-[8px] border border-border bg-background">
                      {leadInterviews.map((iv) => (
                        <div key={iv.id} className="flex flex-col gap-2.5 p-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <SignalBadge
                              verdict={iv.signalVerdict}
                              lang={lang}
                            />
                            <span className="text-xs text-muted-foreground tabular-nums">
                              {iv.interviewDate.slice(0, 10)} · {t.painMetric}{' '}
                              {iv.painScore}/5 · L{iv.commitmentLevel}
                            </span>
                          </div>
                          {iv.verbatimQuotes.map((q, idx) => (
                            <blockquote
                              key={idx}
                              className="border-l-2 border-primary pl-3 text-xs italic text-foreground break-words"
                            >
                              “{q}”
                            </blockquote>
                          ))}
                          {iv.shorthandNotes && (
                            <p className="text-xs text-muted-foreground break-words">
                              {iv.shorthandNotes}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
