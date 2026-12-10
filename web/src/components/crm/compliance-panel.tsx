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
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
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
import type { CopyDict } from '@/lib/i18n'
import type {
  DiagnosticsReport,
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
  copy: CopyDict
  onMutated: () => Promise<void>
}

export function CompliancePanel({
  domains,
  mailboxes,
  suppressions,
  diagnostics,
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
      toast.success(`Secondary domain registered: ${domainName.trim()}`)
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
      toast.success(`Suppressed globally: ${supEmail.trim()}`)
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
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-base font-semibold tracking-tight text-foreground sm:text-lg">
            {t.title}
          </h2>
          <p className="text-xs text-muted-foreground">{t.subtitle}</p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Dialog open={domOpen} onOpenChange={setDomOpen}>
            <DialogTrigger
              render={<Button variant="outline" className="w-full sm:w-auto" />}
            >
              <PlusIcon className="size-4" aria-hidden="true" />
              {t.addDomainBtn}
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t.addDomainBtn}</DialogTitle>
                <DialogDescription>
                  Always register an isolated secondary outreach domain (never
                  your primary corporate domain).
                </DialogDescription>
              </DialogHeader>
              <form
                onSubmit={handleSaveDomain}
                className="flex flex-col gap-3"
              >
                <Field>
                  <FieldLabel>Secondary domain</FieldLabel>
                  <Input
                    required
                    value={domainName}
                    onValueChange={setDomainName}
                    placeholder="research-notes.example"
                  />
                </Field>
                <Field>
                  <FieldLabel>CAN-SPAM physical postal address</FieldLabel>
                  <Input
                    value={physicalAddress}
                    onValueChange={setPhysicalAddress}
                    placeholder="1200 Market St, Suite 400, San Francisco, CA"
                  />
                </Field>
                <div className="flex flex-col gap-2 rounded-[4px] border border-border bg-[#0d0f14] p-3">
                  <Field data-orientation="horizontal">
                    <Checkbox
                      checked={spf}
                      onCheckedChange={(v) => setSpf(v === true)}
                    />
                    <FieldLabel className="normal-case tracking-normal text-foreground">
                      SPF record verified
                    </FieldLabel>
                  </Field>
                  <Field data-orientation="horizontal">
                    <Checkbox
                      checked={dkim}
                      onCheckedChange={(v) => setDkim(v === true)}
                    />
                    <FieldLabel className="normal-case tracking-normal text-foreground">
                      DKIM selector verified
                    </FieldLabel>
                  </Field>
                  <Field data-orientation="horizontal">
                    <Checkbox
                      checked={dmarc}
                      onCheckedChange={(v) => setDmarc(v === true)}
                    />
                    <FieldLabel className="normal-case tracking-normal text-foreground">
                      DMARC policy verified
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
                <Button variant="destructive" className="w-full sm:w-auto" />
              }
            >
              <BanIcon className="size-4" aria-hidden="true" />
              {t.addSuppressionBtn}
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{t.addSuppressionBtn}</DialogTitle>
                <DialogDescription>
                  Permanently blocks all future outreach to this address across
                  every campaign.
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
                  <FieldLabel>Reason</FieldLabel>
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
                        MANUAL_DO_NOT_CONTACT
                      </SelectItem>
                      <SelectItem value="OPT_OUT_REPLY">
                        OPT_OUT_REPLY
                      </SelectItem>
                      <SelectItem value="ITAR_EAR_EXCLUDED">
                        ITAR_EAR_EXCLUDED
                      </SelectItem>
                      <SelectItem value="HARD_BOUNCE">HARD_BOUNCE</SelectItem>
                      <SelectItem value="SPAM_COMPLAINT">
                        SPAM_COMPLAINT
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field>
                  <FieldLabel>Source note</FieldLabel>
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
        <Card>
          <CardHeader className="border-b border-border">
            <CardTitle className="flex items-center gap-2">
              <GlobeIcon className="size-4 text-primary" aria-hidden="true" />
              {t.domainsTitle} ({domains.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {domains.map((dom) => {
              const dnsOk =
                dom.spfVerified && dom.dkimVerified && dom.dmarcVerified
              return (
                <div
                  key={dom.id}
                  className="flex flex-col gap-2 rounded-[2px] border border-border bg-[#0d0f14] p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-foreground break-all">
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
                  <div className="flex flex-wrap gap-1.5">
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
                  <div className="font-mono text-[11px] text-muted-foreground tabular-nums">
                    {t.warmupDay} {dom.warmupStageDay} · Max{' '}
                    {dom.dailyDomainLimit}/day · {dom.status}
                  </div>
                </div>
              )
            })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b border-border">
            <CardTitle className="flex items-center gap-2">
              <MailIcon className="size-4 text-primary" aria-hidden="true" />
              {t.mailboxesTitle} ({mailboxes.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {mailboxes.map((mbx) => {
              const effCap = capByMailboxId.get(mbx.id) ?? mbx.dailyLimit
              return (
                <div
                  key={mbx.id}
                  className="flex flex-col gap-2 rounded-[2px] border border-border bg-[#0d0f14] p-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-foreground break-all">
                      {mbx.emailAddress}
                    </span>
                    <Badge variant="default">{mbx.providerType}</Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted-foreground tabular-nums">
                    <span>
                      {t.dailyCap}:{' '}
                      <strong className="text-foreground">{effCap}/day</strong>
                    </span>
                    <span>· {mbx.hourlyLimit}/hr</span>
                    <span>· {mbx.status}</span>
                  </div>
                </div>
              )
            })}
          </CardContent>
        </Card>
      </div>

      {/* Suppression List + Audit Trail */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="border-b border-border">
            <CardTitle>
              {t.suppressionTitle} ({suppressions.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            {suppressions.length === 0 ? (
              <p className="py-4 text-center text-xs text-muted-foreground">
                {t.emptySuppressions}
              </p>
            ) : (
              <div className="flex flex-col divide-y divide-border">
                {suppressions.map((s) => (
                  <div
                    key={s.id}
                    className="flex flex-col gap-1 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs text-foreground break-all">
                        {s.emailNormalized}
                      </div>
                      <div className="text-[11px] text-muted-foreground break-words">
                        {s.sourceText}
                      </div>
                    </div>
                    <Badge variant="destructive">{s.reason}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b border-border">
            <CardTitle>{t.auditTitle}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex max-h-72 flex-col divide-y divide-border overflow-y-auto">
              {(diagnostics?.recentAuditLogs ?? []).map((log) => (
                <div
                  key={log.id}
                  className="flex flex-col gap-0.5 py-2 first:pt-0 last:pb-0"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-semibold text-primary">
                      {log.eventType}
                    </span>
                    <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
                      {log.createdAt.slice(0, 19).replace('T', ' ')}
                    </span>
                  </div>
                  <div className="font-mono text-[11px] text-muted-foreground break-all">
                    {log.entityType}:{log.entityId} · actor={log.actor}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
