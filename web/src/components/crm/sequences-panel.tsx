"use client"

import * as React from 'react'
import { Field, FieldLabel } from '@ui-sdk/react/field'
import { toast } from '@ui-sdk/react/toast'
import {
  CheckCircle2Icon,
  InboxIcon,
  SendIcon,
  ShieldXIcon,
  SparklesIcon,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { crmApi } from '@/lib/api'
import {
  type CopyDict,
  formatChannel,
  humanizeCode,
} from '@/lib/i18n'
import type {
  Language,
  Lead,
  OutboundTouch,
  RenderTouchResponse,
  SenderMailbox,
  SequenceTemplate,
} from '@/lib/types'
import { TouchStatusBadge } from './status-badges'

interface SequencesPanelProps {
  campaignId: string
  leads: Lead[]
  mailboxes: SenderMailbox[]
  templates: SequenceTemplate[]
  touches: OutboundTouch[]
  preselectedLeadId?: string | null
  lang: Language
  copy: CopyDict
  onMutated: () => Promise<void>
}

export function SequencesPanel({
  campaignId,
  leads,
  mailboxes,
  templates,
  touches,
  preselectedLeadId,
  lang,
  copy,
  onMutated,
}: SequencesPanelProps) {
  const t = copy.sequences
  const [leadId, setLeadId] = React.useState<string>(
    preselectedLeadId || leads[0]?.id || '',
  )
  const [mailboxId, setMailboxId] = React.useState<string>(
    mailboxes[0]?.id || '',
  )
  const [templateId, setTemplateId] = React.useState<string>(
    templates[0]?.id || '',
  )
  const [preview, setPreview] = React.useState<RenderTouchResponse | null>(null)
  const [rendering, setRendering] = React.useState(false)
  const [dispatching, setDispatching] = React.useState(false)

  const [inboundEmail, setInboundEmail] = React.useState('')
  const [inboundSubject, setInboundSubject] = React.useState('Re: quick question')
  const [inboundBody, setInboundBody] = React.useState('')
  const [inboundBusy, setInboundBusy] = React.useState(false)

  React.useEffect(() => {
    if (preselectedLeadId && leads.some((l) => l.id === preselectedLeadId)) {
      setLeadId(preselectedLeadId)
      const lead = leads.find((l) => l.id === preselectedLeadId)
      if (lead?.contactEmail) setInboundEmail(lead.contactEmail)
    } else if (leads.length > 0 && !leads.some((l) => l.id === leadId)) {
      setLeadId(leads[0].id)
    }
  }, [preselectedLeadId, leads, leadId])

  React.useEffect(() => {
    if (mailboxes.length > 0 && !mailboxes.some((m) => m.id === mailboxId)) {
      setMailboxId(mailboxes[0].id)
    }
  }, [mailboxes, mailboxId])

  React.useEffect(() => {
    if (templates.length > 0 && !templates.some((tp) => tp.id === templateId)) {
      setTemplateId(templates[0].id)
    }
  }, [templates, templateId])

  const leadMap = React.useMemo(
    () => new Map(leads.map((l) => [l.id, l])),
    [leads],
  )

  async function handleRender() {
    if (!leadId || !mailboxId || !templateId) return
    setRendering(true)
    try {
      const res = await crmApi.renderTouch({
        campaignId,
        leadId,
        mailboxId,
        templateId,
        dryRun: true,
      })
      setPreview(res)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Render failed')
    } finally {
      setRendering(false)
    }
  }

  async function handleDispatch() {
    if (!leadId || !mailboxId || !templateId) return
    setDispatching(true)
    try {
      const res = await crmApi.dispatchTouch({
        campaignId,
        leadId,
        mailboxId,
        templateId,
        dryRun: true,
      })
      if (res.ok) {
        toast.success(
          lang === 'ES'
            ? 'Touch despachado en Dry Run y registrado'
            : 'Dry Run touch dispatched and logged',
        )
      } else {
        toast.warning(t.policyFail)
      }
      await onMutated()
      await handleRender()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Dispatch blocked')
      await onMutated()
    } finally {
      setDispatching(false)
    }
  }

  async function handleInbound(e: React.FormEvent) {
    e.preventDefault()
    if (!inboundEmail.trim() || !inboundBody.trim()) return
    setInboundBusy(true)
    try {
      const res = await crmApi.processInbound({
        fromEmail: inboundEmail.trim(),
        subject: inboundSubject.trim(),
        bodyText: inboundBody.trim(),
        campaignId,
      })
      toast.success(
        `${humanizeCode(res.classification)}${res.autoSuppressed ? ' · Auto-suppressed' : ''}`,
      )
      setInboundBody('')
      await onMutated()
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Inbound processing failed',
      )
    } finally {
      setInboundBusy(false)
    }
  }

  const wordCount = preview
    ? preview.rendered.body.trim().split(/\s+/).filter(Boolean).length
    : 0

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div className="space-y-1">
        <h1 className="font-heading text-xl font-semibold tracking-tight text-foreground sm:text-[22px]">
          {t.title}
        </h1>
        <p className="text-xs text-muted-foreground sm:text-[13px]">
          {t.subtitle}
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Composer + Policy Inspector */}
        <section className="flex min-w-0 flex-col rounded-[10px] border border-border bg-card lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-3.5">
            <h2 className="font-heading text-sm font-semibold text-foreground">
              {t.composerTitle}
            </h2>
            <span className="text-xs text-muted-foreground">
              {copy.transportSafe}
            </span>
          </div>

          <div className="flex flex-col gap-4 p-5">
            <div className="grid grid-cols-1 gap-3">
              <Field>
                <FieldLabel>{t.selectLead}</FieldLabel>
                <Select
                  value={leadId}
                  onValueChange={(v) => {
                    if (!v) return
                    setLeadId(v)
                    setPreview(null)
                    const chosen = leadMap.get(v)
                    if (chosen?.contactEmail) setInboundEmail(chosen.contactEmail)
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {leads.map((l) => (
                      <SelectItem key={l.id} value={l.id}>
                        {l.companyName} — {l.contactName || l.contactTitle} (
                        {l.language})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel>{t.selectMailbox}</FieldLabel>
                  <Select
                    value={mailboxId}
                    onValueChange={(v) => {
                      if (v) {
                        setMailboxId(v)
                        setPreview(null)
                      }
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {mailboxes.map((m) => (
                        <SelectItem key={m.id} value={m.id}>
                          {m.emailAddress} ({humanizeCode(m.status)})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>

                <Field>
                  <FieldLabel>{t.selectTemplate}</FieldLabel>
                  <Select
                    value={templateId}
                    onValueChange={(v) => {
                      if (v) {
                        setTemplateId(v)
                        setPreview(null)
                      }
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {templates.map((tp) => (
                        <SelectItem key={tp.id} value={tp.id}>
                          Touch {tp.touchNumber} (D+{tp.dayOffset}) ·{' '}
                          {tp.language} · {formatChannel(tp.channel)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              </div>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                variant="outline"
                onClick={handleRender}
                disabled={rendering || !leadId || !mailboxId || !templateId}
                className="w-full sm:w-auto"
              >
                <SparklesIcon className="size-4" aria-hidden="true" />
                {t.renderBtn}
              </Button>
              <Button
                onClick={handleDispatch}
                disabled={
                  dispatching ||
                  !leadId ||
                  !mailboxId ||
                  !templateId ||
                  (preview !== null && !preview.policyResult.allowed)
                }
                data-agent-confirm="Dispatches a DRY_RUN outbound discovery touch record into SQLite"
                className="w-full sm:w-auto"
              >
                <SendIcon className="size-4" aria-hidden="true" />
                {t.dispatchBtn}
              </Button>
            </div>

            {preview && (
              <div className="flex flex-col gap-3 rounded-[8px] border border-border bg-background p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {preview.policyResult.allowed ? (
                    <Badge variant="success">
                      <CheckCircle2Icon className="size-3" aria-hidden="true" />
                      {t.policyPass}
                    </Badge>
                  ) : (
                    <Badge variant="destructive">
                      <ShieldXIcon className="size-3" aria-hidden="true" />
                      {t.policyFail}
                    </Badge>
                  )}

                  <div className="flex flex-wrap gap-3 text-xs text-muted-foreground tabular-nums">
                    <span>
                      {t.wordCount}:{' '}
                      <strong className="font-medium text-foreground">
                        {wordCount}
                      </strong>
                    </span>
                    <span>
                      {t.effectiveCap}:{' '}
                      <strong className="font-medium text-foreground">
                        {preview.policyResult.effectiveDailyLimit}/d
                      </strong>
                    </span>
                  </div>
                </div>

                {preview.policyResult.violations.length > 0 && (
                  <ul className="flex flex-col gap-1.5">
                    {preview.policyResult.violations.map((v, i) => (
                      <li
                        key={i}
                        className="rounded-[6px] border border-(--err-border) bg-(--err-bg) px-3 py-2 text-xs text-(--err-fg) break-words"
                      >
                        <span className="font-semibold">
                          {humanizeCode(v.code)}:{' '}
                        </span>
                        {v.message}
                      </li>
                    ))}
                  </ul>
                )}

                <div className="overflow-hidden rounded-[8px] border border-border bg-card">
                  <div className="border-b border-border px-3.5 py-2.5 text-xs">
                    <span className="text-muted-foreground">{t.subject}: </span>
                    <span className="font-medium text-foreground break-words">
                      {preview.rendered.subject}
                    </span>
                  </div>
                  <div className="max-h-64 overflow-y-auto px-3.5 py-3 text-[13px] leading-relaxed whitespace-pre-wrap break-words text-(--ink-secondary)">
                    {preview.rendered.body}
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Inbound Reply / Opt-Out Simulator */}
        <section className="flex min-w-0 flex-col rounded-[10px] border border-border bg-card lg:col-span-5">
          <div className="border-b border-border px-5 py-3.5">
            <h2 className="flex items-center gap-2 font-heading text-sm font-semibold text-foreground">
              <InboxIcon className="size-4 text-primary" aria-hidden="true" />
              {t.inboundTitle}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {t.inboundDesc}
            </p>
          </div>
          <div className="p-5">
            <form onSubmit={handleInbound} className="flex flex-col gap-3">
              <Field>
                <FieldLabel>{t.fromEmail}</FieldLabel>
                <Input
                  type="email"
                  required
                  value={inboundEmail}
                  onValueChange={setInboundEmail}
                  placeholder="contact@company.example"
                />
              </Field>
              <Field>
                <FieldLabel>{t.inboundSubject}</FieldLabel>
                <Input
                  value={inboundSubject}
                  onValueChange={setInboundSubject}
                />
              </Field>
              <Field>
                <FieldLabel>{t.inboundBody}</FieldLabel>
                <Textarea
                  required
                  value={inboundBody}
                  onValueChange={setInboundBody}
                  placeholder="Por favor dar de baja / Please remove me — or: Happy to talk Tuesday 2pm."
                />
              </Field>
              <Button
                type="submit"
                variant="outline"
                disabled={inboundBusy}
                className="w-full"
              >
                {t.inboundBtn}
              </Button>
            </form>
          </div>
        </section>
      </div>

      {/* Touch History */}
      <section className="rounded-[10px] border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="font-heading text-sm font-semibold text-foreground">
            {t.historyTitle}
          </h2>
          <span className="text-xs text-muted-foreground tabular-nums">
            {touches.length}
          </span>
        </div>
        <div className="px-5 py-2">
          {touches.length === 0 ? (
            <p className="py-8 text-center text-xs text-muted-foreground">
              {t.historyEmpty}
            </p>
          ) : (
            <div className="flex flex-col divide-y divide-border">
              {touches.map((touch) => {
                const lead = leadMap.get(touch.leadId)
                return (
                  <div
                    key={touch.id}
                    className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-foreground">
                          {lead?.companyName ?? touch.leadId}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          Touch {touch.touchNumber}
                        </span>
                        <TouchStatusBadge status={touch.status} lang={lang} />
                      </div>
                      <div className="text-xs font-medium text-(--ink-secondary) break-words">
                        {touch.renderedSubject}
                      </div>
                      <p className="line-clamp-2 text-xs text-muted-foreground break-words">
                        {touch.renderedBody}
                      </p>
                    </div>
                    <div className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {(touch.sentAt ?? touch.createdAt)
                        .slice(0, 16)
                        .replace('T', ' ')}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
