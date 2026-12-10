"use client"

import * as React from 'react'
import { Field, FieldLabel } from '@ui-sdk/react/field'
import { toast } from '@ui-sdk/react/toast'
import {
  MailIcon,
  MessageSquarePlusIcon,
  PlusIcon,
  SearchIcon,
  ShieldAlertIcon,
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
import { Textarea } from '@/components/ui/textarea'
import { crmApi } from '@/lib/api'
import type { CopyDict } from '@/lib/i18n'
import type {
  BuyerRole,
  DiscoveryChannel,
  Language,
  Lead,
  LeadStage,
  Ocean,
} from '@/lib/types'
import { RoleBadge, StageBadge } from './status-badges'

interface LeadsPanelProps {
  campaignId: string
  leads: Lead[]
  oceans: Ocean[]
  copy: CopyDict
  onMutated: () => Promise<void>
  onQuickCompose: (leadId: string) => void
  onQuickInterview: (leadId: string) => void
}

export function LeadsPanel({
  campaignId,
  leads,
  oceans,
  copy,
  onMutated,
  onQuickCompose,
  onQuickInterview,
}: LeadsPanelProps) {
  const t = copy.leads
  const [search, setSearch] = React.useState('')
  const [stageFilter, setStageFilter] = React.useState<string>('ALL')
  const [roleFilter, setRoleFilter] = React.useState<string>('ALL')
  const [langFilter, setLangFilter] = React.useState<string>('ALL')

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
      if (stageFilter !== 'ALL' && lead.stage !== stageFilter) return false
      if (roleFilter !== 'ALL' && lead.buyerRole !== roleFilter) return false
      if (langFilter !== 'ALL' && lead.language !== langFilter) return false
      if (!q) return true
      return (
        lead.companyName.toLowerCase().includes(q) ||
        (lead.contactName ?? '').toLowerCase().includes(q) ||
        (lead.contactEmail ?? '').toLowerCase().includes(q) ||
        lead.contactTitle.toLowerCase().includes(q) ||
        lead.publicTrigger.toLowerCase().includes(q)
      )
    })
  }, [leads, search, stageFilter, roleFilter, langFilter])

  async function handleCreateLead(e: React.FormEvent) {
    e.preventDefault()
    if (!companyName.trim()) return
    setSubmitting(true)
    try {
      const res = await crmApi.upsertLead({
        campaignId,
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
      toast.success(`Lead saved: ${res.lead.companyName}`)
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
      await onMutated()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save lead')
    } finally {
      setSubmitting(false)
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

        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger render={<Button className="w-full sm:w-auto" />}>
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
                      <SelectItem value="EN">EN</SelectItem>
                      <SelectItem value="ES">ES</SelectItem>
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
                      <SelectItem value="COLD_EMAIL">COLD_EMAIL</SelectItem>
                      <SelectItem value="LINKEDIN">LINKEDIN</SelectItem>
                      <SelectItem value="SALES_SAFARI_DM">
                        SALES_SAFARI_DM
                      </SelectItem>
                      <SelectItem value="REFERRAL">REFERRAL</SelectItem>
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
                          {o.level} · {o.name}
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

              <div className="flex flex-col gap-2.5 rounded-[4px] border border-border bg-[#0d0f14] p-3">
                <Field data-orientation="horizontal">
                  <Checkbox
                    checked={itarEarRestricted}
                    onCheckedChange={(v) => setItarEarRestricted(v === true)}
                  />
                  <FieldLabel className="normal-case tracking-normal text-foreground">
                    {t.itarLabel}
                  </FieldLabel>
                </Field>
                <Field data-orientation="horizontal">
                  <Checkbox
                    checked={phiPresent}
                    onCheckedChange={(v) => setPhiPresent(v === true)}
                  />
                  <FieldLabel className="normal-case tracking-normal text-foreground">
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

      {/* Filters Toolbar */}
      <div className="grid grid-cols-1 gap-2.5 rounded-[4px] border border-border bg-card p-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative flex items-center">
          <SearchIcon
            className="pointer-events-none absolute left-3 size-3.5 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            aria-label={t.searchPlaceholder}
            value={search}
            onValueChange={setSearch}
            placeholder={t.searchPlaceholder}
            className="pl-8"
          />
        </div>

        <Select
          value={stageFilter}
          onValueChange={(v) => v && setStageFilter(v)}
        >
          <SelectTrigger aria-label={t.filterStage}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">
              {t.filterStage}: {t.all}
            </SelectItem>
            {(
              [
                'SOURCED',
                'QUEUED',
                'TOUCH_1_SENT',
                'TOUCH_2_SENT',
                'REPLIED',
                'INTERVIEW_SCHEDULED',
                'INTERVIEWED',
                'LEVEL_3_SAMPLE',
                'LEVEL_4_5_COMMITTED',
                'OPTED_OUT',
                'BOUNCED',
              ] as LeadStage[]
            ).map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={roleFilter} onValueChange={(v) => v && setRoleFilter(v)}>
          <SelectTrigger aria-label={t.filterRole}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">
              {t.filterRole}: {t.all}
            </SelectItem>
            <SelectItem value="ECONOMIC_BUYER">ECONOMIC_BUYER</SelectItem>
            <SelectItem value="CHAMPION">CHAMPION</SelectItem>
            <SelectItem value="END_USER">END_USER</SelectItem>
            <SelectItem value="CHANNEL_PARTNER">CHANNEL_PARTNER</SelectItem>
          </SelectContent>
        </Select>

        <Select value={langFilter} onValueChange={(v) => v && setLangFilter(v)}>
          <SelectTrigger aria-label={t.filterLang}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">
              {t.filterLang}: {t.all}
            </SelectItem>
            <SelectItem value="EN">EN</SelectItem>
            <SelectItem value="ES">ES</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {filteredLeads.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-xs text-muted-foreground">
            {t.empty}
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Mobile Stacked Cards (Zero Horizontal Overflow <768px) */}
          <div className="flex flex-col gap-3 md:hidden">
            {filteredLeads.map((lead) => (
              <Card key={lead.id} size="sm">
                <CardContent className="flex flex-col gap-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-foreground break-words">
                        {lead.companyName}
                      </div>
                      <div className="text-xs text-muted-foreground break-words">
                        {lead.contactName || '—'}
                        {lead.contactTitle ? ` · ${lead.contactTitle}` : ''}
                      </div>
                      {lead.contactEmail && (
                        <div className="mt-0.5 font-mono text-[11px] text-muted-foreground break-all">
                          {lead.contactEmail}
                        </div>
                      )}
                    </div>
                    <Badge variant="outline">
                      {lead.region} · {lead.language}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    <StageBadge stage={lead.stage} />
                    <RoleBadge role={lead.buyerRole} />
                    {lead.itarEarRestricted && (
                      <Badge variant="destructive">
                        <ShieldAlertIcon className="size-3" aria-hidden="true" />
                        ITAR/EAR
                      </Badge>
                    )}
                    {lead.phiPresent && <Badge variant="warning">PHI</Badge>}
                  </div>

                  {lead.publicTrigger && (
                    <div className="rounded-[2px] border border-border bg-[#0d0f14] p-2.5 text-xs leading-relaxed text-muted-foreground break-words">
                      <span className="font-mono text-[10px] text-foreground uppercase">
                        Trigger:{' '}
                      </span>
                      {lead.publicTrigger}
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-2 pt-1 min-[360px]:grid-cols-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => onQuickCompose(lead.id)}
                    >
                      <MailIcon className="size-3.5" aria-hidden="true" />
                      {t.quickCompose}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => onQuickInterview(lead.id)}
                    >
                      <MessageSquarePlusIcon
                        className="size-3.5"
                        aria-hidden="true"
                      />
                      {t.quickInterview}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Desktop Carbon Data Table (>=768px) */}
          <div className="hidden overflow-hidden rounded-[4px] border border-border bg-card md:block">
            <table className="w-full table-fixed border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border bg-[#0d0f14] font-mono text-[11px] text-muted-foreground uppercase">
                  <th className="w-[24%] px-4 py-2.5 font-medium">
                    {t.colCompany}
                  </th>
                  <th className="w-[15%] px-3 py-2.5 font-medium">
                    {t.colRole}
                  </th>
                  <th className="w-[10%] px-3 py-2.5 font-medium">
                    {t.colRegion}
                  </th>
                  <th className="w-[14%] px-3 py-2.5 font-medium">
                    {t.colStage}
                  </th>
                  <th className="w-[23%] px-3 py-2.5 font-medium">
                    {t.colTrigger}
                  </th>
                  <th className="w-[14%] px-3 py-2.5 text-right font-medium">
                    {t.colActions}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredLeads.map((lead) => (
                  <tr
                    key={lead.id}
                    className="transition-colors hover:bg-[#171a21]"
                  >
                    <td className="px-4 py-3 align-top">
                      <div className="font-semibold text-foreground break-words">
                        {lead.companyName}
                      </div>
                      <div className="mt-0.5 text-muted-foreground break-words">
                        {lead.contactName || '—'} · {lead.contactTitle || '—'}
                      </div>
                      {lead.contactEmail && (
                        <div className="mt-0.5 font-mono text-[11px] text-muted-foreground break-all">
                          {lead.contactEmail}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3 align-top">
                      <div className="flex flex-col items-start gap-1">
                        <RoleBadge role={lead.buyerRole} />
                        {lead.itarEarRestricted && (
                          <Badge variant="destructive">ITAR/EAR</Badge>
                        )}
                        {lead.phiPresent && (
                          <Badge variant="warning">PHI</Badge>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3 align-top font-mono tabular-nums">
                      <div>{lead.region}</div>
                      <div className="text-muted-foreground">
                        {lead.language}
                      </div>
                    </td>
                    <td className="px-3 py-3 align-top">
                      <StageBadge stage={lead.stage} />
                    </td>
                    <td className="px-3 py-3 align-top leading-relaxed text-muted-foreground break-words">
                      {lead.publicTrigger || '—'}
                    </td>
                    <td className="px-3 py-3 text-right align-top">
                      <div className="flex flex-col items-end gap-1.5">
                        <Button
                          variant="outline"
                          size="xs"
                          onClick={() => onQuickCompose(lead.id)}
                        >
                          <MailIcon className="size-3" aria-hidden="true" />
                          {t.quickCompose}
                        </Button>
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => onQuickInterview(lead.id)}
                        >
                          {t.quickInterview}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
