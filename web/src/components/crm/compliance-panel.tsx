"use client"

import * as React from 'react'
import { Field, FieldLabel } from '@ui-sdk/react/field'
import { toast } from '@ui-sdk/react/toast'
import {
  BanIcon,
  CheckCircle2Icon,
  GlobeIcon,
  MailIcon,
  PlusIcon,
  ShieldAlertIcon,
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
import { crmApi } from '@/lib/api'
import {
  type CopyDict,
  formatSuppressionReason,
  humanizeCode,
} from '@/lib/i18n'
import type {
  DiagnosticsReport,
  Language,
  SenderDomain,
  SenderMailbox,
  SuppressionEntry,
  SuppressionReason,
} from '@/lib/types'

interface CompliancePanelProps {
  domains: SenderDomain[]
  mailboxes: SenderMailbox[]
  suppressions: SuppressionEntry[]
  diagnostics: DiagnosticsReport | null
  lang: Language
  copy: CopyDict
  onMutated: () => Promise<void>
}

export function CompliancePanel({
  domains,
  mailboxes,
  suppressions,
  diagnostics,
  lang,
  copy,
  onMutated,
}: CompliancePanelProps) {
  const t = copy.compliance

  const [domOpen, setDomOpen] = React.useState(false)
  const [domainName, setDomainName] = React.useState('')
  const [physicalAddress, setPhysicalAddress] = React.useState('')
  const [spf, setSpf] = React.useState(false)
  const [dkim, setDkim] = React.useState(false)
  const [dmarc, setDmarc] = React.useState(false)
  const [savingDom, setSavingDom] = React.useState(false)

  const [supOpen, setSupOpen] = React.useState(false)
  const [supEmail, setSupEmail] = React.useState('')
  const [supReason, setSupReason] = React.useState<SuppressionReason>(
    'MANUAL_DO_NOT_CONTACT',
  )
  const [supNote, setSupNote] = React.useState('')
  const [savingSup, setSavingSup] = React.useState(false)

  const capByMailboxId = React.useMemo(() => {
    const map = new Map<string, number>()
    for (const m of diagnostics?.mailboxesSummary ?? []) {
      map.set(m.id, m.effectiveDailyCap)
    }
    return map
  }, [diagnostics])

  async function handleSaveDomain(e: React.FormEvent) {
    e.preventDefault()
    if (!domainName.trim()) return
    setSavingDom(true)
    try {
      await crmApi.upsertDomain({
        domain: domainName.trim().toLowerCase(),
        isPrimaryCorporateDomain: false,
        spfVerified: spf,
        dkimVerified: dkim,
        dmarcVerified: dmarc,
        physicalAddress: physicalAddress.trim(),
        status: spf && dkim && dmarc ? 'WARMING' : 'PAUSED',
      })
      toast.success(
        lang === 'ES'
          ? `Dominio secundario registrado: ${domainName.trim()}`
          : `Secondary domain registered: ${domainName.trim()}`,
      )
      setDomainName('')
      setPhysicalAddress('')
      setDomOpen(false)
      await onMutated()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save domain')
    } finally {
      setSavingDom(false)
    }
  }

  async function handleAddSuppression(e: React.FormEvent) {
    e.preventDefault()
    if (!supEmail.trim()) return
    setSavingSup(true)
    try {
      await crmApi.addSuppression({
        email: supEmail.trim().toLowerCase(),
        reason: supReason,
        sourceText: supNote.trim() || 'Added from CRM UI',
      })
      toast.success(
        lang === 'ES'
          ? `Suprimido globalmente: ${supEmail.trim()}`
          : `Suppressed globally: ${supEmail.trim()}`,
      )
      setSupEmail('')
      setSupNote('')
      setSupOpen(false)
      await onMutated()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Suppression failed')
    } finally {
      setSavingSup(false)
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
          <Dialog open={domOpen} onOpenChange={setDomOpen}>
            <DialogTrigger render={<Button className="w-full sm:w-auto" />}>
              <PlusIcon className="size-4" aria-hidden="true" />
              {t.addDomainBtn}
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t.addDomainBtn}</DialogTitle>
                <DialogDescription>
                  {lang === 'ES'
                    ? 'Registra siempre un dominio secundario aislado para outreach, nunca tu dominio corporativo principal.'
                    : 'Always register an isolated secondary outreach domain (never your primary corporate domain).'}
                </DialogDescription>
              </DialogHeader>
              <form
                onSubmit={handleSaveDomain}
                className="flex flex-col gap-3"
              >
                <Field>
                  <FieldLabel>
                    {lang === 'ES' ? 'Dominio secundario' : 'Secondary domain'}
                  </FieldLabel>
                  <Input
                    required
                    value={domainName}
                    onValueChange={setDomainName}
                    placeholder="research-notes.example"
                  />
                </Field>
                <Field>
                  <FieldLabel>
                    {lang === 'ES'
                      ? 'Dirección postal física (CAN-SPAM)'
                      : 'CAN-SPAM physical postal address'}
                  </FieldLabel>
                  <Input
                    value={physicalAddress}
                    onValueChange={setPhysicalAddress}
                    placeholder="1200 Market St, Suite 400, San Francisco, CA"
                  />
                </Field>
                <div className="flex flex-col gap-2 rounded-[8px] border border-border bg-background p-3">
                  <Field data-orientation="horizontal">
                    <Checkbox
                      checked={spf}
                      onCheckedChange={(v) => setSpf(v === true)}
                    />
                    <FieldLabel className="text-foreground">
                      SPF verified
                    </FieldLabel>
                  </Field>
                  <Field data-orientation="horizontal">
                    <Checkbox
                      checked={dkim}
                      onCheckedChange={(v) => setDkim(v === true)}
                    />
                    <FieldLabel className="text-foreground">
                      DKIM verified
                    </FieldLabel>
                  </Field>
                  <Field data-orientation="horizontal">
                    <Checkbox
                      checked={dmarc}
                      onCheckedChange={(v) => setDmarc(v === true)}
                    />
                    <FieldLabel className="text-foreground">
                      DMARC verified
                    </FieldLabel>
                  </Field>
                </div>
                <DialogFooter>
                  <DialogClose render={<Button variant="outline" />}>
                    {copy.oceans.cancel}
                  </DialogClose>
                  <Button type="submit" disabled={savingDom}>
                    {t.addDomainBtn}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>

          <Dialog open={supOpen} onOpenChange={setSupOpen}>
            <DialogTrigger
              render={
                <Button variant="outline" className="w-full sm:w-auto" />
              }
            >
              <BanIcon className="size-4" aria-hidden="true" />
              {t.addSuppressionBtn}
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t.addSuppressionBtn}</DialogTitle>
                <DialogDescription>
                  {lang === 'ES'
                    ? 'Bloquea permanentemente futuros envíos a esta dirección en todas las campañas.'
                    : 'Permanently blocks all future outreach to this address across every campaign.'}
                </DialogDescription>
              </DialogHeader>
              <form
                onSubmit={handleAddSuppression}
                className="flex flex-col gap-3"
              >
                <Field>
                  <FieldLabel>Email</FieldLabel>
                  <Input
                    type="email"
                    required
                    value={supEmail}
                    onValueChange={setSupEmail}
                    placeholder="optout@company.example"
                  />
                </Field>
                <Field>
                  <FieldLabel>
                    {lang === 'ES' ? 'Motivo' : 'Reason'}
                  </FieldLabel>
                  <Select
                    value={supReason}
                    onValueChange={(v) =>
                      v && setSupReason(v as SuppressionReason)
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="MANUAL_DO_NOT_CONTACT">
                        {formatSuppressionReason('MANUAL_DO_NOT_CONTACT', lang)}
                      </SelectItem>
                      <SelectItem value="OPT_OUT_REPLY">
                        {formatSuppressionReason('OPT_OUT_REPLY', lang)}
                      </SelectItem>
                      <SelectItem value="ITAR_EAR_EXCLUDED">
                        {formatSuppressionReason('ITAR_EAR_EXCLUDED', lang)}
                      </SelectItem>
                      <SelectItem value="HARD_BOUNCE">
                        {formatSuppressionReason('HARD_BOUNCE', lang)}
                      </SelectItem>
                      <SelectItem value="SPAM_COMPLAINT">
                        {formatSuppressionReason('SPAM_COMPLAINT', lang)}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel>
                    {lang === 'ES' ? 'Nota de origen' : 'Source note'}
                  </FieldLabel>
                  <Input
                    value={supNote}
                    onValueChange={setSupNote}
                    placeholder="Requested removal"
                  />
                </Field>
                <DialogFooter>
                  <DialogClose render={<Button variant="outline" />}>
                    {copy.oceans.cancel}
                  </DialogClose>
                  <Button
                    type="submit"
                    variant="destructive"
                    disabled={savingSup}
                  >
                    {t.addSuppressionBtn}
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Domains & Mailboxes */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-[10px] border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
            <h2 className="flex items-center gap-2 font-heading text-sm font-semibold text-foreground">
              <GlobeIcon className="size-4 text-primary" aria-hidden="true" />
              {t.domainsTitle}
            </h2>
            <span className="text-xs text-muted-foreground tabular-nums">
              {domains.length}
            </span>
          </div>
          <div className="divide-y divide-border px-5 py-2">
            {domains.map((dom) => {
              const dnsOk =
                dom.spfVerified && dom.dkimVerified && dom.dmarcVerified
              return (
                <div key={dom.id} className="flex flex-col gap-2 py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground break-all">
                      {dom.domain}
                    </span>
                    <Badge variant={dnsOk ? 'success' : 'destructive'}>
                      {dnsOk ? (
                        <CheckCircle2Icon
                          className="size-3"
                          aria-hidden="true"
                        />
                      ) : (
                        <ShieldAlertIcon
                          className="size-3"
                          aria-hidden="true"
                        />
                      )}
                      {dnsOk ? t.dnsReady : t.dnsPending}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant={
                        dom.isPrimaryCorporateDomain ? 'destructive' : 'secondary'
                      }
                    >
                      {dom.isPrimaryCorporateDomain
                        ? t.primaryBlocked
                        : t.secondarySafe}
                    </Badge>
                    <Badge variant={dom.spfVerified ? 'success' : 'outline'}>
                      SPF
                    </Badge>
                    <Badge variant={dom.dkimVerified ? 'success' : 'outline'}>
                      DKIM
                    </Badge>
                    <Badge variant={dom.dmarcVerified ? 'success' : 'outline'}>
                      DMARC
                    </Badge>
                  </div>
                  <div className="text-xs text-muted-foreground tabular-nums">
                    {t.warmupDay} {dom.warmupStageDay} · Max{' '}
                    {dom.dailyDomainLimit}/d · {humanizeCode(dom.status)}
                  </div>
                </div>
              )
            })}
          </div>
        </section>

        <section className="rounded-[10px] border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
            <h2 className="flex items-center gap-2 font-heading text-sm font-semibold text-foreground">
              <MailIcon className="size-4 text-primary" aria-hidden="true" />
              {t.mailboxesTitle}
            </h2>
            <span className="text-xs text-muted-foreground tabular-nums">
              {mailboxes.length}
            </span>
          </div>
          <div className="divide-y divide-border px-5 py-2">
            {mailboxes.map((mbx) => {
              const effCap = capByMailboxId.get(mbx.id) ?? mbx.dailyLimit
              return (
                <div key={mbx.id} className="flex flex-col gap-1.5 py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground break-all">
                      {mbx.emailAddress}
                    </span>
                    <Badge variant="default">
                      {humanizeCode(mbx.providerType)}
                    </Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
                    <span>
                      {t.dailyCap}:{' '}
                      <strong className="font-medium text-foreground">
                        {effCap}/d
                      </strong>
                    </span>
                    <span>· {mbx.hourlyLimit}/hr</span>
                    <span>· {humanizeCode(mbx.status)}</span>
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      </div>

      {/* Suppression List + Audit Trail */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-[10px] border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
            <h2 className="font-heading text-sm font-semibold text-foreground">
              {t.suppressionTitle}
            </h2>
            <span className="text-xs text-muted-foreground tabular-nums">
              {suppressions.length}
            </span>
          </div>
          <div className="px-5 py-2">
            {suppressions.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">
                {t.emptySuppressions}
              </p>
            ) : (
              <div className="divide-y divide-border">
                {suppressions.map((s) => (
                  <div
                    key={s.id}
                    className="flex flex-col gap-1.5 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-foreground break-all">
                        {s.emailNormalized}
                      </div>
                      <div className="text-xs text-muted-foreground break-words">
                        {s.sourceText}
                      </div>
                    </div>
                    <Badge variant="destructive">
                      {formatSuppressionReason(s.reason, lang)}
                    </Badge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="rounded-[10px] border border-border bg-card">
          <div className="border-b border-border px-5 py-3.5">
            <h2 className="font-heading text-sm font-semibold text-foreground">
              {t.auditTitle}
            </h2>
          </div>
          <div className="max-h-72 divide-y divide-border overflow-y-auto px-5 py-2">
            {(diagnostics?.recentAuditLogs ?? []).map((log) => (
              <div key={log.id} className="flex flex-col gap-0.5 py-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-primary">
                    {humanizeCode(log.eventType)}
                  </span>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {log.createdAt.slice(0, 19).replace('T', ' ')}
                  </span>
                </div>
                <div className="text-xs text-muted-foreground break-all">
                  {log.entityType} · {log.entityId} · {log.actor}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  )
}
