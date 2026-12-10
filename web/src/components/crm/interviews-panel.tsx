"use client"

import * as React from 'react'
import { Field, FieldLabel } from '@ui-sdk/react/field'
import { toast } from '@ui-sdk/react/toast'
import {
  FlaskConicalIcon,
  MessageSquarePlusIcon,
  ShieldCheckIcon,
  Trash2Icon,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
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
import { type CopyDict, formatUsd } from '@/lib/i18n'
import type {
  BuyerRole,
  DiscoveryChannel,
  Experiment,
  ExperimentStatus,
  ExperimentType,
  Interview,
  Language,
  Lead,
  SignalVerdict,
} from '@/lib/types'
import { RoleBadge, SignalBadge } from './status-badges'

interface InterviewsPanelProps {
  campaignId: string
  leads: Lead[]
  interviews: Interview[]
  experiments: Experiment[]
  overdueExperimentIds: Set<string>
  preselectedLeadId?: string | null
  copy: CopyDict
  onMutated: () => Promise<void>
}

export function InterviewsPanel({
  campaignId,
  leads,
  interviews,
  experiments,
  overdueExperimentIds,
  preselectedLeadId,
  copy,
  onMutated,
}: InterviewsPanelProps) {
  const t = copy.interviews
  const [intOpen, setIntOpen] = React.useState(false)
  const [expOpen, setExpOpen] = React.useState(false)

  // Interview form state
  const [intLeadId, setIntLeadId] = React.useState<string>(
    preselectedLeadId || 'NONE',
  )
  const [language, setLanguage] = React.useState<Language>('EN')
  const [region, setRegion] = React.useState('US')
  const [channel, setChannel] = React.useState<DiscoveryChannel>('COLD_EMAIL')
  const [buyerRole, setBuyerRole] = React.useState<BuyerRole>('ECONOMIC_BUYER')
  const [signalVerdict, setSignalVerdict] =
    React.useState<SignalVerdict>('VALID_SIGNAL')
  const [painScore, setPainScore] = React.useState('4')
  const [commitmentLevel, setCommitmentLevel] = React.useState('3')
  const [statusQuoUsd, setStatusQuoUsd] = React.useState('85000')
  const [weeklyHours, setWeeklyHours] = React.useState('14')
  const [quotesText, setQuotesText] = React.useState('')
  const [notes, setNotes] = React.useState('')
  const [recordingBotUsed, setRecordingBotUsed] = React.useState(false)
  const [pitchedBeforeBlindWindow, setPitchedBeforeBlindWindow] =
    React.useState(false)
  const [lastIncident90d, setLastIncident90d] = React.useState(true)
  const [savingInt, setSavingInt] = React.useState(false)

  // Experiment form state
  const [expLeadId, setExpLeadId] = React.useState<string>('NONE')
  const [expType, setExpType] = React.useState<ExperimentType>('SHADOW_AUDIT')
  const [expStatus, setExpStatus] = React.useState<ExperimentStatus>('ACTIVE')
  const [mutualNda, setMutualNda] = React.useState(true)
  const [itarClear, setItarClear] = React.useState(true)
  const [phiClear, setPhiClear] = React.useState(true)
  const [zdrVerified, setZdrVerified] = React.useState(true)
  const [marginPct, setMarginPct] = React.useState('78')
  const [humanHours, setHumanHours] = React.useState('6')
  const [passed, setPassed] = React.useState(false)
  const [expSummary, setExpSummary] = React.useState('')
  const [savingExp, setSavingExp] = React.useState(false)

  const leadMap = React.useMemo(
    () => new Map(leads.map((l) => [l.id, l])),
    [leads],
  )

  React.useEffect(() => {
    if (preselectedLeadId && leadMap.has(preselectedLeadId)) {
      const lead = leadMap.get(preselectedLeadId)!
      setIntLeadId(lead.id)
      setLanguage(lead.language)
      setRegion(lead.region)
      setBuyerRole(lead.buyerRole)
      setChannel(lead.channel)
      setIntOpen(true)
    }
  }, [preselectedLeadId, leadMap])

  async function handleSaveInterview(e: React.FormEvent) {
    e.preventDefault()
    setSavingInt(true)
    try {
      const selectedLead = intLeadId !== 'NONE' ? leadMap.get(intLeadId) : null
      const verbatimQuotes = quotesText
        .split('\n')
        .map((q) => q.trim())
        .filter(Boolean)
      await crmApi.createInterview({
        campaignId,
        oceanId: selectedLead?.oceanId ?? null,
        leadId: selectedLead?.id ?? null,
        language,
        region: region.trim().toUpperCase() || 'GLOBAL',
        channel,
        buyerRole,
        signalVerdict,
        painScore: Math.max(0, Math.min(5, Number(painScore) || 0)),
        commitmentLevel: Math.max(0, Math.min(5, Number(commitmentLevel) || 0)),
        statusQuoAnnualCostUsd: statusQuoUsd ? Number(statusQuoUsd) : null,
        weeklyHoursBurned: weeklyHours ? Number(weeklyHours) : null,
        recordingBotUsed,
        pitchedBeforeBlindWindow,
        lastIncident90d,
        verbatimQuotes,
        shorthandNotes: notes.trim(),
      })
      toast.success('Interview logged & scorecard recomputed')
      setQuotesText('')
      setNotes('')
      setIntOpen(false)
      await onMutated()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to log interview')
    } finally {
      setSavingInt(false)
    }
  }

  async function handleSaveExperiment(e: React.FormEvent) {
    e.preventDefault()
    setSavingExp(true)
    try {
      const due = new Date(Date.now() + 30 * 86_400_000).toISOString()
      await crmApi.upsertExperiment({
        campaignId,
        leadId: expLeadId === 'NONE' ? null : expLeadId,
        experimentType: expType,
        mutualNdaSigned: mutualNda,
        itarEarCleared: itarClear,
        phiCleared: phiClear,
        zeroPublicLlmVerified: zdrVerified,
        retentionPurgeDueAt: due,
        projectedGrossMarginPct: marginPct ? Number(marginPct) : null,
        humanHoursSpent: humanHours ? Number(humanHours) : null,
        successMetricPassed: passed,
        status: expStatus,
        summary: expSummary.trim(),
      })
      toast.success('Level-3 NDA experiment saved (30-day purge SLA armed)')
      setExpSummary('')
      setExpOpen(false)
      await onMutated()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save experiment')
    } finally {
      setSavingExp(false)
    }
  }

  async function handleMarkPurged(exp: Experiment) {
    try {
      await crmApi.upsertExperiment({
        id: exp.id,
        campaignId: exp.campaignId,
        leadId: exp.leadId,
        experimentType: exp.experimentType,
        mutualNdaSigned: exp.mutualNdaSigned,
        itarEarCleared: exp.itarEarCleared,
        phiCleared: exp.phiCleared,
        zeroPublicLlmVerified: exp.zeroPublicLlmVerified,
        retentionPurgeDueAt: exp.retentionPurgeDueAt,
        purgedAt: new Date().toISOString(),
        humanHoursSpent: exp.humanHoursSpent,
        projectedGrossMarginPct: exp.projectedGrossMarginPct,
        successMetricPassed: exp.successMetricPassed,
        status: 'PURGED',
        summary: exp.summary,
      })
      toast.success(`Data purged for ${exp.id}`)
      await onMutated()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update purge')
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-tight text-foreground sm:text-lg">
            {t.title}
          </h2>
          <p className="text-xs text-muted-foreground">{t.subtitle}</p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Dialog open={intOpen} onOpenChange={setIntOpen}>
            <DialogTrigger render={<Button className="w-full sm:w-auto" />}>
              <MessageSquarePlusIcon className="size-4" aria-hidden="true" />
              {t.logInterviewBtn}
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t.logInterviewBtn}</DialogTitle>
                <DialogDescription>
                  Mom Test blind-window discipline: score verified past behavior,
                  never compliments.
                </DialogDescription>
              </DialogHeader>
              <form
                onSubmit={handleSaveInterview}
                className="flex flex-col gap-3"
              >
                <Field>
                  <FieldLabel>Lead</FieldLabel>
                  <Select
                    value={intLeadId}
                    onValueChange={(v) => {
                      if (!v) return
                      setIntLeadId(v)
                      const lead = leadMap.get(v)
                      if (lead) {
                        setLanguage(lead.language)
                        setRegion(lead.region)
                        setBuyerRole(lead.buyerRole)
                        setChannel(lead.channel)
                      }
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="NONE">— Unlinked —</SelectItem>
                      {leads.map((l) => (
                        <SelectItem key={l.id} value={l.id}>
                          {l.companyName} ({l.contactName || l.buyerRole})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field>
                    <FieldLabel>Buyer role</FieldLabel>
                    <Select
                      value={buyerRole}
                      onValueChange={(v) => v && setBuyerRole(v as BuyerRole)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ECONOMIC_BUYER">
                          ECONOMIC_BUYER
                        </SelectItem>
                        <SelectItem value="CHAMPION">CHAMPION</SelectItem>
                        <SelectItem value="END_USER">END_USER</SelectItem>
                        <SelectItem value="CHANNEL_PARTNER">
                          CHANNEL_PARTNER
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>

                  <Field>
                    <FieldLabel>Signal verdict</FieldLabel>
                    <Select
                      value={signalVerdict}
                      onValueChange={(v) =>
                        v && setSignalVerdict(v as SignalVerdict)
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="VALID_SIGNAL">
                          VALID_SIGNAL
                        </SelectItem>
                        <SelectItem value="CONTAMINATED">
                          CONTAMINATED
                        </SelectItem>
                        <SelectItem value="WARM_FAVOR">WARM_FAVOR</SelectItem>
                        <SelectItem value="OUT_OF_ICP">OUT_OF_ICP</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Field>
                    <FieldLabel>{t.pain} (0–5)</FieldLabel>
                    <Input
                      type="number"
                      min={0}
                      max={5}
                      value={painScore}
                      onValueChange={setPainScore}
                    />
                  </Field>
                  <Field>
                    <FieldLabel>{t.commitment} (0–5)</FieldLabel>
                    <Input
                      type="number"
                      min={0}
                      max={5}
                      value={commitmentLevel}
                      onValueChange={setCommitmentLevel}
                    />
                  </Field>
                  <Field>
                    <FieldLabel>Region</FieldLabel>
                    <Input value={region} onValueChange={setRegion} />
                  </Field>
                  <Field>
                    <FieldLabel>Lang</FieldLabel>
                    <Select
                      value={language}
                      onValueChange={(v) => v && setLanguage(v as Language)}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="EN">EN</SelectItem>
                        <SelectItem value="ES">ES</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <Field>
                    <FieldLabel>{t.statusQuo} ($/yr)</FieldLabel>
                    <Input
                      type="number"
                      value={statusQuoUsd}
                      onValueChange={setStatusQuoUsd}
                    />
                  </Field>
                  <Field>
                    <FieldLabel>{t.hoursWeek}</FieldLabel>
                    <Input
                      type="number"
                      value={weeklyHours}
                      onValueChange={setWeeklyHours}
                    />
                  </Field>
                </div>

                <Field>
                  <FieldLabel>{t.quotes} (1 / line)</FieldLabel>
                  <Textarea
                    value={quotesText}
                    onValueChange={setQuotesText}
                    placeholder="We burned 16 hours last month chasing missing 7501 broker corrections."
                  />
                </Field>

                <Field>
                  <FieldLabel>Shorthand notes</FieldLabel>
                  <Textarea value={notes} onValueChange={setNotes} />
                </Field>

                <div className="flex flex-col gap-2 rounded-[4px] border border-border bg-[#0d0f14] p-3">
                  <Field data-orientation="horizontal">
                    <Checkbox
                      checked={lastIncident90d}
                      onCheckedChange={(v) => setLastIncident90d(v === true)}
                    />
                    <FieldLabel className="normal-case tracking-normal text-foreground">
                      Concrete incident in last 90 days
                    </FieldLabel>
                  </Field>
                  <Field data-orientation="horizontal">
                    <Checkbox
                      checked={recordingBotUsed}
                      onCheckedChange={(v) => setRecordingBotUsed(v === true)}
                    />
                    <FieldLabel className="normal-case tracking-normal text-foreground">
                      Recording bot used (anti-pattern warning)
                    </FieldLabel>
                  </Field>
                  <Field data-orientation="horizontal">
                    <Checkbox
                      checked={pitchedBeforeBlindWindow}
                      onCheckedChange={(v) =>
                        setPitchedBeforeBlindWindow(v === true)
                      }
                    />
                    <FieldLabel className="normal-case tracking-normal text-foreground">
                      Pitched before blind window (contaminates signal)
                    </FieldLabel>
                  </Field>
                </div>

                <DialogFooter>
                  <DialogClose render={<Button variant="outline" />}>
                    {copy.oceans.cancel}
                  </DialogClose>
                  <Button type="submit" disabled={savingInt}>
                    {t.logInterviewBtn}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>

          <Dialog open={expOpen} onOpenChange={setExpOpen}>
            <DialogTrigger
              render={<Button variant="outline" className="w-full sm:w-auto" />}
            >
              <FlaskConicalIcon className="size-4" aria-hidden="true" />
              {t.logExperimentBtn}
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t.logExperimentBtn}</DialogTitle>
                <DialogDescription>
                  Track Mutual NDA, ITAR/EAR & PHI clearance, Zero-Public-LLM
                  ZDR, and 30-day data purge SLA.
                </DialogDescription>
              </DialogHeader>
              <form
                onSubmit={handleSaveExperiment}
                className="flex flex-col gap-3"
              >
                <Field>
                  <FieldLabel>Lead</FieldLabel>
                  <Select
                    value={expLeadId}
                    onValueChange={(v) => v && setExpLeadId(v)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="NONE">— Unlinked —</SelectItem>
                      {leads.map((l) => (
                        <SelectItem key={l.id} value={l.id}>
                          {l.companyName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field>
                    <FieldLabel>Experiment type</FieldLabel>
                    <Select
                      value={expType}
                      onValueChange={(v) =>
                        v && setExpType(v as ExperimentType)
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="SHADOW_AUDIT">
                          SHADOW_AUDIT
                        </SelectItem>
                        <SelectItem value="CONCIERGE_MANUAL">
                          CONCIERGE_MANUAL
                        </SelectItem>
                        <SelectItem value="DESIGN_PARTNER_PROTOTYPE">
                          DESIGN_PARTNER_PROTOTYPE
                        </SelectItem>
                        <SelectItem value="PRE_PRODUCT_INVOICE_TEST">
                          PRE_PRODUCT_INVOICE_TEST
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>

                  <Field>
                    <FieldLabel>Status</FieldLabel>
                    <Select
                      value={expStatus}
                      onValueChange={(v) =>
                        v && setExpStatus(v as ExperimentStatus)
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="PLANNED">PLANNED</SelectItem>
                        <SelectItem value="ACTIVE">ACTIVE</SelectItem>
                        <SelectItem value="COMPLETED">COMPLETED</SelectItem>
                        <SelectItem value="FAILED">FAILED</SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <Field>
                    <FieldLabel>{t.margin} (%)</FieldLabel>
                    <Input
                      type="number"
                      value={marginPct}
                      onValueChange={setMarginPct}
                    />
                  </Field>
                  <Field>
                    <FieldLabel>Human hours</FieldLabel>
                    <Input
                      type="number"
                      value={humanHours}
                      onValueChange={setHumanHours}
                    />
                  </Field>
                </div>

                <div className="grid grid-cols-1 gap-2 rounded-[4px] border border-border bg-[#0d0f14] p-3 sm:grid-cols-2">
                  <Field data-orientation="horizontal">
                    <Checkbox
                      checked={mutualNda}
                      onCheckedChange={(v) => setMutualNda(v === true)}
                    />
                    <FieldLabel className="normal-case tracking-normal text-foreground">
                      {t.ndaSigned}
                    </FieldLabel>
                  </Field>
                  <Field data-orientation="horizontal">
                    <Checkbox
                      checked={itarClear}
                      onCheckedChange={(v) => setItarClear(v === true)}
                    />
                    <FieldLabel className="normal-case tracking-normal text-foreground">
                      {t.itarCleared}
                    </FieldLabel>
                  </Field>
                  <Field data-orientation="horizontal">
                    <Checkbox
                      checked={phiClear}
                      onCheckedChange={(v) => setPhiClear(v === true)}
                    />
                    <FieldLabel className="normal-case tracking-normal text-foreground">
                      {t.phiCleared}
                    </FieldLabel>
                  </Field>
                  <Field data-orientation="horizontal">
                    <Checkbox
                      checked={zdrVerified}
                      onCheckedChange={(v) => setZdrVerified(v === true)}
                    />
                    <FieldLabel className="normal-case tracking-normal text-foreground">
                      {t.zdrVerified}
                    </FieldLabel>
                  </Field>
                  <Field data-orientation="horizontal" className="sm:col-span-2">
                    <Checkbox
                      checked={passed}
                      onCheckedChange={(v) => setPassed(v === true)}
                    />
                    <FieldLabel className="normal-case tracking-normal text-foreground">
                      Success metric passed
                    </FieldLabel>
                  </Field>
                </div>

                <Field>
                  <FieldLabel>Summary</FieldLabel>
                  <Textarea
                    value={expSummary}
                    onValueChange={setExpSummary}
                    placeholder="Shadow audit on 50 historical customs entries under Mutual NDA."
                  />
                </Field>

                <DialogFooter>
                  <DialogClose render={<Button variant="outline" />}>
                    {copy.oceans.cancel}
                  </DialogClose>
                  <Button type="submit" disabled={savingExp}>
                    {t.logExperimentBtn}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <Tabs defaultValue="interviews" className="w-full">
        <TabsList
          aria-label="Discovery evidence"
          className="grid h-auto w-full grid-cols-2 rounded-[4px] border border-border bg-[#0d0f14] p-1 sm:inline-flex sm:w-fit"
        >
          <TabsTrigger value="interviews" className="min-h-9 px-3 text-xs">
            {t.interviewsTab} ({interviews.length})
          </TabsTrigger>
          <TabsTrigger value="experiments" className="min-h-9 px-3 text-xs">
            {t.experimentsTab} ({experiments.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="interviews" className="mt-3">
          {interviews.length === 0 ? (
            <Card>
              <CardContent className="py-8 text-center text-xs text-muted-foreground">
                {t.emptyInterviews}
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {interviews.map((iv) => {
                const lead = iv.leadId ? leadMap.get(iv.leadId) : null
                return (
                  <Card key={iv.id} size="sm">
                    <CardContent className="flex flex-col gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <SignalBadge verdict={iv.signalVerdict} />
                          <RoleBadge role={iv.buyerRole} />
                          <Badge variant="outline">
                            {iv.region} · {iv.language}
                          </Badge>
                        </div>
                        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                          {iv.interviewDate.slice(0, 10)}
                        </span>
                      </div>

                      {lead && (
                        <div className="text-xs font-semibold text-foreground">
                          {lead.companyName}{' '}
                          <span className="font-normal text-muted-foreground">
                            · {lead.contactName || lead.contactTitle}
                          </span>
                        </div>
                      )}

                      <div className="grid grid-cols-3 gap-2 rounded-[2px] border border-border bg-[#0d0f14] p-2.5 font-mono text-xs tabular-nums">
                        <div>
                          <div className="text-[10px] text-muted-foreground uppercase">
                            {t.pain}
                          </div>
                          <div className="text-sm font-semibold text-primary">
                            {iv.painScore} / 5
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-muted-foreground uppercase">
                            {t.commitment}
                          </div>
                          <div className="text-sm font-semibold text-foreground">
                            L{iv.commitmentLevel} / 5
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-muted-foreground uppercase">
                            {t.statusQuo}
                          </div>
                          <div className="text-sm font-semibold text-foreground">
                            {formatUsd(iv.statusQuoAnnualCostUsd)}
                          </div>
                        </div>
                      </div>

                      {iv.verbatimQuotes.length > 0 && (
                        <div className="space-y-1.5">
                          {iv.verbatimQuotes.map((q, i) => (
                            <blockquote
                              key={i}
                              className="border-l-2 border-primary/70 pl-2.5 text-xs italic text-foreground break-words"
                            >
                              “{q}”
                            </blockquote>
                          ))}
                        </div>
                      )}

                      {iv.shorthandNotes && (
                        <p className="text-xs text-muted-foreground break-words">
                          {iv.shorthandNotes}
                        </p>
                      )}
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="experiments" className="mt-3">
          {experiments.length === 0 ? (
            <Card>
              <CardContent className="py-8 text-center text-xs text-muted-foreground">
                {t.emptyExperiments}
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {experiments.map((exp) => {
                const isOverdue = overdueExperimentIds.has(exp.id)
                const lead = exp.leadId ? leadMap.get(exp.leadId) : null
                return (
                  <Card key={exp.id} size="sm">
                    <CardContent className="flex flex-col gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant="default">{exp.experimentType}</Badge>
                          <Badge
                            variant={
                              exp.status === 'PURGED' || exp.successMetricPassed
                                ? 'success'
                                : isOverdue
                                  ? 'destructive'
                                  : 'secondary'
                            }
                          >
                            {isOverdue ? t.overdue : exp.status}
                          </Badge>
                        </div>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {exp.id}
                        </span>
                      </div>

                      {lead && (
                        <div className="text-xs font-semibold text-foreground">
                          {lead.companyName}
                        </div>
                      )}

                      <div className="flex flex-wrap gap-1.5">
                        <Badge
                          variant={exp.mutualNdaSigned ? 'success' : 'destructive'}
                        >
                          <ShieldCheckIcon
                            className="size-3"
                            aria-hidden="true"
                          />
                          {t.ndaSigned}
                        </Badge>
                        <Badge
                          variant={exp.itarEarCleared ? 'success' : 'destructive'}
                        >
                          {t.itarCleared}
                        </Badge>
                        <Badge
                          variant={
                            exp.zeroPublicLlmVerified ? 'success' : 'destructive'
                          }
                        >
                          {t.zdrVerified}
                        </Badge>
                      </div>

                      {exp.summary && (
                        <p className="text-xs text-muted-foreground break-words">
                          {exp.summary}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2 font-mono text-[11px] text-muted-foreground tabular-nums">
                        <div>
                          {t.margin}:{' '}
                          <strong className="text-foreground">
                            {exp.projectedGrossMarginPct != null
                              ? `${exp.projectedGrossMarginPct}%`
                              : '—'}
                          </strong>
                          {' · '}
                          {exp.purgedAt
                            ? `${t.purged}: ${exp.purgedAt.slice(0, 10)}`
                            : `${t.purgeDue}: ${exp.retentionPurgeDueAt?.slice(0, 10) ?? '—'}`}
                        </div>

                        {!exp.purgedAt && (
                          <Button
                            variant={isOverdue ? 'destructive' : 'outline'}
                            size="xs"
                            onClick={() => handleMarkPurged(exp)}
                          >
                            <Trash2Icon className="size-3" aria-hidden="true" />
                            {t.markPurged}
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                )
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}
