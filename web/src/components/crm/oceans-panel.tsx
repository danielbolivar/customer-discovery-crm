"use client"

import * as React from 'react'
import { Field, FieldLabel } from '@ui-sdk/react/field'
import { toast } from '@ui-sdk/react/toast'
import { FilterIcon, GitBranchIcon } from 'lucide-react'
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
import { type CopyDict, formatUsd } from '@/lib/i18n'
import type { Ocean, OceanHierarchyNode, OceanLevel } from '@/lib/types'
import { OceanLevelBadge } from './status-badges'

interface OceansPanelProps {
  campaignId: string
  oceans: Ocean[]
  hierarchy: OceanHierarchyNode[]
  copy: CopyDict
  onMutated: () => Promise<void>
}

function flattenHierarchy(
  nodes: OceanHierarchyNode[],
): Array<{ ocean: Ocean; depth: number; leadCount: number }> {
  const out: Array<{ ocean: Ocean; depth: number; leadCount: number }> = []
  const visit = (items: OceanHierarchyNode[]) => {
    for (const item of items) {
      out.push({
        ocean: item.ocean,
        depth: item.depth,
        leadCount: item.leadCount,
      })
      if (item.children?.length) visit(item.children)
    }
  }
  visit(nodes)
  return out
}

export function OceansPanel({
  campaignId,
  oceans,
  hierarchy,
  copy,
  onMutated,
}: OceansPanelProps) {
  const t = copy.oceans
  const [open, setOpen] = React.useState(false)
  const [parentOceanId, setParentOceanId] = React.useState<string>(
    oceans[0]?.id ?? '',
  )
  const [name, setName] = React.useState('')
  const [level, setLevel] = React.useState<
    Exclude<OceanLevel, 'BROAD_OCEAN'>
  >('WEDGE_COHORT')
  const [rationale, setRationale] = React.useState('')
  const [regionsCsv, setRegionsCsv] = React.useState('')
  const [tagsCsv, setTagsCsv] = React.useState('')
  const [minEmp, setMinEmp] = React.useState('')
  const [maxEmp, setMaxEmp] = React.useState('')
  const [excludeItar, setExcludeItar] = React.useState(true)
  const [excludePhi, setExcludePhi] = React.useState(false)
  const [submitting, setSubmitting] = React.useState(false)

  React.useEffect(() => {
    if (oceans.length > 0 && !oceans.some((o) => o.id === parentOceanId)) {
      setParentOceanId(oceans[0].id)
    }
  }, [oceans, parentOceanId])

  const flatNodes = React.useMemo(() => {
    if (hierarchy.length > 0) return flattenHierarchy(hierarchy)
    return oceans.map((ocean) => ({ ocean, depth: 0, leadCount: 0 }))
  }, [hierarchy, oceans])

  async function handleNarrow(e: React.FormEvent) {
    e.preventDefault()
    if (!parentOceanId || !name.trim() || !rationale.trim()) return
    setSubmitting(true)
    try {
      const regions = regionsCsv
        .split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean)
      const requiredTags = tagsCsv
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)

      const res = await crmApi.narrowOcean({
        campaignId,
        parentOceanId,
        name: name.trim(),
        level,
        narrowingRationale: rationale.trim(),
        filter: {
          ...(regions.length ? { regions } : {}),
          ...(requiredTags.length ? { requiredTags } : {}),
          ...(minEmp ? { minEmployees: Number(minEmp) } : {}),
          ...(maxEmp ? { maxEmployees: Number(maxEmp) } : {}),
          excludeItarEar: excludeItar,
          excludePhi,
        },
      })
      toast.success(
        `${res.ocean.name} (${res.movedLeadCount} leads reassigned)`,
      )
      setName('')
      setRationale('')
      setRegionsCsv('')
      setTagsCsv('')
      setMinEmp('')
      setMaxEmp('')
      setOpen(false)
      await onMutated()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to narrow ocean')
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
          <DialogTrigger
            render={
              <Button disabled={oceans.length === 0} className="w-full sm:w-auto" />
            }
          >
            <FilterIcon className="size-4" aria-hidden="true" />
            {t.narrowBtn}
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t.dialogTitle}</DialogTitle>
              <DialogDescription>{t.dialogDesc}</DialogDescription>
            </DialogHeader>
            <form onSubmit={handleNarrow} className="flex flex-col gap-3.5">
              <Field>
                <FieldLabel>{t.parentOcean}</FieldLabel>
                <Select
                  value={parentOceanId}
                  onValueChange={(v) => v && setParentOceanId(v)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {oceans.map((o) => (
                      <SelectItem key={o.id} value={o.id}>
                        {o.level} · {o.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <Field>
                <FieldLabel>{t.newName}</FieldLabel>
                <Input
                  value={name}
                  onValueChange={setName}
                  required
                  placeholder="US/MX Aerospace CNC Wedge (50-250 emp)"
                />
              </Field>

              <Field>
                <FieldLabel>{t.level}</FieldLabel>
                <Select
                  value={level}
                  onValueChange={(v) =>
                    v && setLevel(v as Exclude<OceanLevel, 'BROAD_OCEAN'>)
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="SUB_SEGMENT">SUB_SEGMENT</SelectItem>
                    <SelectItem value="WEDGE_COHORT">WEDGE_COHORT</SelectItem>
                    <SelectItem value="SNIPER_BATCH">SNIPER_BATCH</SelectItem>
                  </SelectContent>
                </Select>
              </Field>

              <Field>
                <FieldLabel>{t.rationaleLabel}</FieldLabel>
                <Textarea
                  value={rationale}
                  onValueChange={setRationale}
                  required
                  placeholder="Highest verified pain signal from multi-broker audits."
                />
              </Field>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Field>
                  <FieldLabel>{t.regionsCsv}</FieldLabel>
                  <Input
                    value={regionsCsv}
                    onValueChange={setRegionsCsv}
                    placeholder="US, MX, DE"
                  />
                </Field>
                <Field>
                  <FieldLabel>{t.tagsCsv}</FieldLabel>
                  <Input
                    value={tagsCsv}
                    onValueChange={setTagsCsv}
                    placeholder="netsuite, multi-broker"
                  />
                </Field>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <Field>
                  <FieldLabel>{t.minEmp}</FieldLabel>
                  <Input
                    type="number"
                    value={minEmp}
                    onValueChange={setMinEmp}
                    placeholder="50"
                  />
                </Field>
                <Field>
                  <FieldLabel>{t.maxEmp}</FieldLabel>
                  <Input
                    type="number"
                    value={maxEmp}
                    onValueChange={setMaxEmp}
                    placeholder="500"
                  />
                </Field>
              </div>

              <div className="flex flex-col gap-2.5 rounded-[4px] border border-border bg-[#0d0f14] p-3">
                <Field data-orientation="horizontal">
                  <Checkbox
                    checked={excludeItar}
                    onCheckedChange={(v) => setExcludeItar(v === true)}
                  />
                  <FieldLabel className="normal-case tracking-normal text-foreground">
                    {t.excludeItar}
                  </FieldLabel>
                </Field>
                <Field data-orientation="horizontal">
                  <Checkbox
                    checked={excludePhi}
                    onCheckedChange={(v) => setExcludePhi(v === true)}
                  />
                  <FieldLabel className="normal-case tracking-normal text-foreground">
                    {t.excludePhi}
                  </FieldLabel>
                </Field>
              </div>

              <DialogFooter>
                <DialogClose render={<Button variant="outline" />}>
                  {t.cancel}
                </DialogClose>
                <Button type="submit" disabled={submitting}>
                  {t.submit}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {flatNodes.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center text-xs text-muted-foreground">
            {t.empty}
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {flatNodes.map(({ ocean, depth, leadCount }) => {
            const indentClass =
              depth === 0
                ? ''
                : depth === 1
                  ? 'ml-3 sm:ml-6 border-l-2 border-l-border pl-3'
                  : depth === 2
                    ? 'ml-5 sm:ml-12 border-l-2 border-l-primary/50 pl-3'
                    : 'ml-6 sm:ml-16 border-l-2 border-l-primary pl-3'

            return (
              <div key={ocean.id} className={indentClass}>
                <Card size="sm">
                  <CardContent className="flex flex-col gap-3">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <GitBranchIcon
                            className="size-3.5 shrink-0 text-primary"
                            aria-hidden="true"
                          />
                          <OceanLevelBadge level={ocean.level} />
                          <Badge variant="outline">{ocean.status}</Badge>
                          <span className="font-mono text-[11px] text-muted-foreground">
                            {ocean.id}
                          </span>
                        </div>
                        <h3 className="text-sm font-semibold text-foreground break-words">
                          {ocean.name}
                        </h3>
                      </div>

                      <div className="flex shrink-0 flex-wrap gap-3 font-mono text-xs tabular-nums">
                        <div className="rounded-[2px] border border-border bg-[#0d0f14] px-2.5 py-1">
                          <span className="text-muted-foreground">
                            {t.leadsAssigned}:{' '}
                          </span>
                          <strong className="text-foreground">{leadCount}</strong>
                        </div>
                        {ocean.estimatedAccounts != null && (
                          <div className="rounded-[2px] border border-border bg-[#0d0f14] px-2.5 py-1">
                            <span className="text-muted-foreground">
                              {t.accountsEst}:{' '}
                            </span>
                            <strong className="text-foreground">
                              {ocean.estimatedAccounts.toLocaleString()}
                            </strong>
                          </div>
                        )}
                        {ocean.targetAcvUsd != null && (
                          <div className="rounded-[2px] border border-border bg-[#0d0f14] px-2.5 py-1">
                            <strong className="text-primary">
                              {formatUsd(ocean.targetAcvUsd)}
                            </strong>
                          </div>
                        )}
                      </div>
                    </div>

                    {ocean.narrowingRationale && (
                      <p className="text-xs leading-relaxed text-muted-foreground break-words">
                        <span className="font-mono text-[10px] text-foreground uppercase">
                          {t.rationale}:{' '}
                        </span>
                        {ocean.narrowingRationale}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5">
                      {ocean.regionScope.map((reg) => (
                        <Badge key={reg} variant="secondary">
                          {reg}
                        </Badge>
                      ))}
                      {ocean.languages.map((lng) => (
                        <Badge key={lng} variant="outline">
                          {lng}
                        </Badge>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
