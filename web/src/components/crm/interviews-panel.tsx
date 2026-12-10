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
  type CopyDict,
  formatExperimentStatus,
  formatExperimentType,
  formatRole,
  formatSignal,
  formatUsd,
} from '@/lib/i18n'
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
  lang: Language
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
  lang,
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
      toast.success(
        lang === 'ES'
          ? 'Entrevista registrada y scorecard recalculado'
          : 'Interview logged and scorecard recomputed',
      )
      setQuotesText('')
      setNotes('')
      setIntOpen(false)
      await onMutated()
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to log interview',
      )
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
      toast.success(
        lang === 'ES'
          ? 'Experimento Nivel-3 guardado (purga a 30 días activa)'
          : 'Level-3 NDA experiment saved (30-day purge SLA armed)',
      )
      setExpSummary('')
      setExpOpen(false)
      await onMutated()
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to save experiment',
      )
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
      toast.success(
        lang === 'ES'
          ? `Datos purgados para ${exp.id}`
          : `Data purged for ${exp.id}`,
      )
      await onMutated()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to update purge')
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h1 className="font-heading text-xl font-semibold tracking-tight text-foreground sm:text-[22px]">
            {t.title}
          </h1>
          <p className="text-xs text-muted-foreground sm:text-[13px]">
            {t.subtitle}
          </p>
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
                  {lang === 'ES'
                    ? 'Disciplina Mom Test: evalúa comportamiento pasado verificado, nunca cumplidos.'
                    : 'Mom Test blind-window discipline: score verified past behavior, never compliments.'}
                </DialogDescription>
              </DialogHeader>
              <form
                onSubmit={handleSaveInterview}
                className="flex flex-col gap-3"
              >
                <Field>
                  <FieldLabel>{copy.sequences.selectLead}</FieldLabel>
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
                      <SelectItem value="NONE">—</SelectItem>
                      {leads.map((l) => (
                        <SelectItem key={l.id} value={l.id}>
                          {l.companyName} ({l.contactName || formatRole(l.buyerRole)})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field>
                    <FieldLabel>{copy.leads.buyerRole}</FieldLabel>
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
                    <FieldLabel>
                      {lang === 'ES' ? 'Veredicto de señal' : 'Signal verdict'}
                    </FieldLabel>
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
                          {formatSignal('VALID_SIGNAL', lang)}
                        </SelectItem>
                        <SelectItem value="CONTAMINATED">
                          {formatSignal('CONTAMINATED', lang)}
                        </SelectItem>
                        <SelectItem value="WARM_FAVOR">
                          {formatSignal('WARM_FAVOR', lang)}
                        </SelectItem>
                        <SelectItem value="OUT_OF_ICP">
                          {formatSignal('OUT_OF_ICP', lang)}
                        </SelectItem>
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
                    <FieldLabel>
                      {lang === 'ES' ? 'Región' : 'Region'}
                    </FieldLabel>
                    <Input value={region} onValueChange={setRegion} />
                  </Field>
                  <Field>
                    <FieldLabel>{copy.leads.language}</FieldLabel>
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
                  <FieldLabel>{t.quotes} (1 / línea)</FieldLabel>
                  <Textarea
                    value={quotesText}
                    onValueChange={setQuotesText}
                    placeholder="We burned 16 hours last month chasing missing 7501 broker corrections."
                  />
                </Field>

                <Field>
                  <FieldLabel>
                    {lang === 'ES' ? 'Notas breves' : 'Shorthand notes'}
                  </FieldLabel>
                  <Textarea value={notes} onValueChange={setNotes} />
                </Field>

                <div className="flex flex-col gap-2 rounded-[8px] border border-border bg-background p-3">
                  <Field data-orientation="horizontal">
                    <Checkbox
                      checked={lastIncident90d}
                      onCheckedChange={(v) => setLastIncident90d(v === true)}
                    />
                    <FieldLabel className="text-foreground">
                      {lang === 'ES'
                        ? 'Incidente concreto en los últimos 90 días'
                        : 'Concrete incident in last 90 days'}
                    </FieldLabel>
                  </Field>
                  <Field data-orientation="horizontal">
                    <Checkbox
                      checked={recordingBotUsed}
                      onCheckedChange={(v) => setRecordingBotUsed(v === true)}
                    />
                    <FieldLabel className="text-foreground">
                      {lang === 'ES'
                        ? 'Bot de grabación usado (alerta anti-patrón)'
                        : 'Recording bot used (anti-pattern warning)'}
                    </FieldLabel>
                  </Field>
                  <Field data-orientation="horizontal">
                    <Checkbox
                      checked={pitchedBeforeBlindWindow}
                      onCheckedChange={(v) =>
                        setPitchedBeforeBlindWindow(v === true)
                      }
                    />
                    <FieldLabel className="text-foreground">
                      {lang === 'ES'
                        ? 'Se hizo pitch antes de la ventana ciega (contamina señal)'
                        : 'Pitched before blind window (contaminates signal)'}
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
                  {lang === 'ES'
                    ? 'Controla NDA mutuo, limpieza ITAR/EAR y PHI, Zero-Public-LLM y purga de datos a 30 días.'
                    : 'Track Mutual NDA, ITAR/EAR & PHI clearance, Zero-Public-LLM ZDR, and 30-day data purge SLA.'}
                </DialogDescription>
              </DialogHeader>
              <form
                onSubmit={handleSaveExperiment}
                className="flex flex-col gap-3"
              >
                <Field>
                  <FieldLabel>{copy.sequences.selectLead}</FieldLabel>
                  <Select
                    value={expLeadId}
                    onValueChange={(v) => v && setExpLeadId(v)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="NONE">—</SelectItem>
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
                    <FieldLabel>
                      {lang === 'ES' ? 'Tipo de experimento' : 'Experiment type'}
                    </FieldLabel>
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
                          {formatExperimentType('SHADOW_AUDIT', lang)}
                        </SelectItem>
                        <SelectItem value="CONCIERGE_MANUAL">
                          {formatExperimentType('CONCIERGE_MANUAL', lang)}
                        </SelectItem>
                        <SelectItem value="DESIGN_PARTNER_PROTOTYPE">
                          {formatExperimentType(
                            'DESIGN_PARTNER_PROTOTYPE',
                            lang,
                          )}
                        </SelectItem>
                        <SelectItem value="PRE_PRODUCT_INVOICE_TEST">
                          {formatExperimentType(
                            'PRE_PRODUCT_INVOICE_TEST',
                            lang,
                          )}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </Field>

                  <Field>
                    <FieldLabel>
                      {lang === 'ES' ? 'Estado' : 'Status'}
                    </FieldLabel>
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
                        <SelectItem value="PLANNED">
                          {formatExperimentStatus('PLANNED', lang)}
                        </SelectItem>
                        <SelectItem value="ACTIVE">
                          {formatExperimentStatus('ACTIVE', lang)}
                        </SelectItem>
                        <SelectItem value="COMPLETED">
                          {formatExperimentStatus('COMPLETED', lang)}
                        </SelectItem>
                        <SelectItem value="FAILED">
                          {formatExperimentStatus('FAILED', lang)}
                        </SelectItem>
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
                    <FieldLabel>
                      {lang === 'ES' ? 'Horas manuales' : 'Human hours'}
                    </FieldLabel>
                    <Input
                      type="number"
                      value={humanHours}
                      onValueChange={setHumanHours}
                    />
                  </Field>
                </div>

                <div className="grid grid-cols-1 gap-2 rounded-[8px] border border-border bg-background p-3 sm:grid-cols-2">
                  <Field data-orientation="horizontal">
                    <Checkbox
                      checked={mutualNda}
                      onCheckedChange={(v) => setMutualNda(v === true)}
                    />
                    <FieldLabel className="text-foreground">
                      {t.ndaSigned}
                    </FieldLabel>
                  </Field>
                  <Field data-orientation="horizontal">
                    <Checkbox
                      checked={itarClear}
                      onCheckedChange={(v) => setItarClear(v === true)}
                    />
                    <FieldLabel className="text-foreground">
                      {t.itarCleared}
                    </FieldLabel>
                  </Field>
                  <Field data-orientation="horizontal">
                    <Checkbox
                      checked={phiClear}
                      onCheckedChange={(v) => setPhiClear(v === true)}
                    />
                    <FieldLabel className="text-foreground">
                      {t.phiCleared}
                    </FieldLabel>
                  </Field>
                  <Field data-orientation="horizontal">
                    <Checkbox
                      checked={zdrVerified}
                      onCheckedChange={(v) => setZdrVerified(v === true)}
                    />
                    <FieldLabel className="text-foreground">
                      {t.zdrVerified}
                    </FieldLabel>
                  </Field>
                  <Field data-orientation="horizontal" className="sm:col-span-2">
                    <Checkbox
                      checked={passed}
                      onCheckedChange={(v) => setPassed(v === true)}
                    />
                    <FieldLabel className="text-foreground">
                      {lang === 'ES'
                        ? 'Métrica de éxito aprobada'
                        : 'Success metric passed'}
                    </FieldLabel>
                  </Field>
                </div>

                <Field>
                  <FieldLabel>
                    {lang === 'ES' ? 'Resumen' : 'Summary'}
                  </FieldLabel>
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
          aria-label={t.title}
          variant="line"
          className="w-full justify-start"
        >
          <TabsTrigger value="interviews">
            {t.interviewsTab}
            <span
              aria-hidden="true"
              className="ml-1 text-xs text-muted-foreground tabular-nums"
            >
              {interviews.length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="experiments">
            {t.experimentsTab}
            <span
              aria-hidden="true"
              className="ml-1 text-xs text-muted-foreground tabular-nums"
            >
              {experiments.length}
            </span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="interviews" className="mt-4">
          {interviews.length === 0 ? (
            <div className="rounded-[10px] border border-border bg-card py-10 text-center text-xs text-muted-foreground">
              {t.emptyInterviews}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {interviews.map((iv) => {
                const lead = iv.leadId ? leadMap.get(iv.leadId) : null
                return (
                  <article
                    key={iv.id}
                    className="flex flex-col gap-3.5 rounded-[10px] border border-border bg-card p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <SignalBadge verdict={iv.signalVerdict} lang={lang} />
                        <RoleBadge role={iv.buyerRole} />
                        <span className="text-xs text-muted-foreground">
                          {iv.region} · {iv.language}
                        </span>
                      </div>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {iv.interviewDate.slice(0, 10)}
                      </span>
                    </div>

                    {lead && (
                      <div className="font-heading text-sm font-semibold text-foreground">
                        {lead.companyName}
                        <span className="ml-1.5 font-sans text-xs font-normal text-muted-foreground">
                          · {lead.contactName || lead.contactTitle}
                        </span>
                      </div>
                    )}

                    <div className="grid grid-cols-3 divide-x divide-border rounded-[8px] border border-border bg-background text-xs tabular-nums">
                      <div className="px-3 py-2.5">
                        <div className="text-[11px] text-muted-foreground">
                          {t.pain}
                        </div>
                        <div className="mt-0.5 font-heading text-base font-semibold text-primary">
                          {iv.painScore} / 5
                        </div>
                      </div>
                      <div className="px-3 py-2.5">
                        <div className="text-[11px] text-muted-foreground">
                          {t.commitment}
                        </div>
                        <div className="mt-0.5 font-heading text-base font-semibold text-foreground">
                          L{iv.commitmentLevel} / 5
                        </div>
                      </div>
                      <div className="px-3 py-2.5">
                        <div className="text-[11px] text-muted-foreground">
                          {t.statusQuo}
                        </div>
                        <div className="mt-0.5 font-heading text-base font-semibold text-foreground">
                          {formatUsd(iv.statusQuoAnnualCostUsd)}
                        </div>
                      </div>
                    </div>

                    {iv.verbatimQuotes.length > 0 && (
                      <div className="space-y-1.5">
                        {iv.verbatimQuotes.map((q, i) => (
                          <blockquote
                            key={i}
                            className="border-l-2 border-primary pl-3 text-xs italic text-foreground break-words"
                          >
                            “{q}”
                          </blockquote>
                        ))}
                      </div>
                    )}

                    {iv.shorthandNotes && (
                      <p className="text-xs leading-relaxed text-muted-foreground break-words">
                        {iv.shorthandNotes}
                      </p>
                    )}
                  </article>
                )
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="experiments" className="mt-4">
          {experiments.length === 0 ? (
            <div className="rounded-[10px] border border-border bg-card py-10 text-center text-xs text-muted-foreground">
              {t.emptyExperiments}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {experiments.map((exp) => {
                const isOverdue = overdueExperimentIds.has(exp.id)
                const lead = exp.leadId ? leadMap.get(exp.leadId) : null
                return (
                  <article
                    key={exp.id}
                    className="flex flex-col gap-3 rounded-[10px] border border-border bg-card p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="default">
                          {formatExperimentType(exp.experimentType, lang)}
                        </Badge>
                        <Badge
                          variant={
                            exp.status === 'PURGED' || exp.successMetricPassed
                              ? 'success'
                              : isOverdue
                                ? 'destructive'
                                : 'secondary'
                          }
                        >
                          {isOverdue
                            ? t.overdue
                            : formatExperimentStatus(exp.status, lang)}
                        </Badge>
                      </div>
                      <span className="text-xs text-muted-foreground">
                        {exp.id}
                      </span>
                    </div>

                    {lead && (
                      <div className="font-heading text-sm font-semibold text-foreground">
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
                      <p className="text-xs leading-relaxed text-(--ink-secondary) break-words">
                        {exp.summary}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted-foreground tabular-nums">
                      <div>
                        {t.margin}:{' '}
                        <strong className="font-medium text-foreground">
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
                  </article>
                )
              })}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  )
}
