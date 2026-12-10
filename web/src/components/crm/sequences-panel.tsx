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
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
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
import type { CopyDict } from '@/lib/i18n'
import type {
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
        toast.success('DRY_RUN touch dispatched & logged')
      } else {
        toast.warning('Touch blocked by Policy Engine')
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
        `${res.classification}${res.autoSuppressed ? ' · AUTO-SUPPRESSED' : ''}`,
      )
      setInboundBody('')
      await onMutated()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Inbound processing failed')
    } finally {
      setInboundBusy(false)
    }
  }

  const wordCount = preview
    ? preview.rendered.body.trim().split(/\s+/).filter(Boolean).length
    : 0

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <div>
        <h2 className="text-base font-semibold tracking-tight text-foreground sm:text-lg">
          {t.title}
        </h2>
        <p className="text-xs text-muted-foreground">{t.subtitle}</p>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Composer + Policy Inspector */}
        <Card className="lg:col-span-7">
          <CardHeader className="border-b border-border">
            <CardTitle>{t.composerTitle}</CardTitle>
            <CardDescription>{copy.transportSafe}</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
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
                        {l.companyName} — {l.contactName || l.contactTitle} ({l.language})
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
                          {m.emailAddress} ({m.status})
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
                          T{tp.touchNumber} (D+{tp.dayOffset}) · {tp.language} ·{' '}
                          {tp.channel}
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
              <div className="flex flex-col gap-3 rounded-[4px] border border-border bg-[#0d0f14] p-3.5">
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

                  <div className="flex flex-wrap gap-2 font-mono text-[11px] text-muted-foreground tabular-nums">
                    <span>
                      {t.wordCount}: <strong className="text-foreground">{wordCount}</strong>
                    </span>
                    <span>
                      {t.effectiveCap}:{' '}
                      <strong className="text-foreground">
                        {preview.policyResult.effectiveDailyLimit}/day
                      </strong>
                    </span>
                  </div>
                </div>

                {preview.policyResult.violations.length > 0 && (
                  <ul className="flex flex-col gap-1.5">
                    {preview.policyResult.violations.map((v, i) => (
                      <li
                        key={i}
                        className="rounded-[2px] border border-[#ef4444]/40 bg-[#2b0d11] px-2.5 py-1.5 text-xs text-[#fecaca] break-words"
                      >
                        <span className="font-mono font-semibold text-[#f87171]">
                          {v.code}:{' '}
                        </span>
                        {v.message}
                      </li>
                    ))}
                  </ul>
                )}

                <div className="space-y-1">
                  <div className="font-mono text-[10px] text-muted-foreground uppercase">
                    {t.subject}
                  </div>
                  <div className="rounded-[2px] border border-border bg-card px-3 py-2 font-mono text-xs text-foreground break-words">
                    {preview.rendered.subject}
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="font-mono text-[10px] text-muted-foreground uppercase">
                    {t.body}
                  </div>
                  <pre className="max-h-64 overflow-y-auto rounded-[2px] border border-border bg-card p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap break-words text-foreground">
                    {preview.rendered.body}
                  </pre>
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Inbound Reply / Opt-Out Simulator */}
        <Card className="lg:col-span-5">
          <CardHeader className="border-b border-border">
            <CardTitle className="flex items-center gap-2">
              <InboxIcon className="size-4 text-primary" aria-hidden="true" />
              {t.inboundTitle}
            </CardTitle>
            <CardDescription>{t.inboundDesc}</CardDescription>
          </CardHeader>
          <CardContent>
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
                  placeholder="Por favor dar de baja / Please remove me from your list — or: Happy to talk Tuesday 2pm."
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
          </CardContent>
        </Card>
      </div>

      {/* Touch History */}
      <Card>
        <CardHeader className="border-b border-border">
          <CardTitle>
            {t.historyTitle} ({touches.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {touches.length === 0 ? (
            <p className="py-4 text-center text-xs text-muted-foreground">
              {t.historyEmpty}
            </p>
          ) : (
            <div className="flex flex-col divide-y divide-border">
              {touches.map((touch) => {
                const lead = leadMap.get(touch.leadId)
                return (
                  <div
                    key={touch.id}
                    className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline">T{touch.touchNumber}</Badge>
                        <TouchStatusBadge status={touch.status} />
                        <Badge variant="secondary">{touch.transportMode}</Badge>
                        <span className="font-mono text-[11px] text-muted-foreground">
                          {lead?.companyName ?? touch.leadId}
                        </span>
                      </div>
                      <div className="text-xs font-medium text-foreground break-words">
                        {touch.renderedSubject}
                      </div>
                      <p className="line-clamp-2 text-xs text-muted-foreground break-words">
                        {touch.renderedBody}
                      </p>
                    </div>
                    <div className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                      {(touch.sentAt ?? touch.createdAt).slice(0, 16).replace('T', ' ')}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
