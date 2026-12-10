import {
  Meter,
  MeterIndicator,
  MeterLabel,
  MeterTrack,
  MeterValue,
} from '@ui-sdk/react/meter'
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  Globe2Icon,
  ShieldAlertIcon,
  UsersIcon,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { type CopyDict, formatPct, formatUsd } from '@/lib/i18n'
import type { Campaign, ScorecardEvaluationResult } from '@/lib/types'
import { ModeBadge, VerdictBadge } from './status-badges'

interface OverviewPanelProps {
  campaign: Campaign
  scorecard: ScorecardEvaluationResult | null
  copy: CopyDict
}

export function OverviewPanel({
  campaign,
  scorecard,
  copy,
}: OverviewPanelProps) {
  const t = copy.overview
  const metrics = scorecard?.metrics
  const validPrimaryN = metrics?.primaryInterviewsValid ?? 0
  const targetN = Math.max(campaign.targetPrimaryN, 1)
  const pain4Pct = Math.round((metrics?.pain4PlusRate ?? 0) * 100)
  const regionsList = Object.entries(metrics?.regionsCovered ?? {})

  return (
    <div className="flex min-w-0 flex-col gap-5">
      {/* Executive Campaign Telemetry Banner */}
      <div className="carbon-grid-bg rounded-[4px] border border-border bg-[#0d0f14] p-4 sm:p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-primary">
                {campaign.id}
              </span>
              <ModeBadge mode={campaign.mode} />
              {scorecard && <VerdictBadge verdict={scorecard.verdict} />}
              {scorecard && (
                <Badge variant="outline">{scorecard.checkpoint}</Badge>
              )}
            </div>
            <h1 className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
              {campaign.name}
            </h1>
            <p className="max-w-3xl text-xs leading-relaxed text-muted-foreground sm:text-sm">
              {campaign.wedgeSummary || t.subtitle}
            </p>
          </div>

          <div className="flex shrink-0 flex-row flex-wrap gap-3 border-t border-border pt-3 sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
            <div className="text-left sm:text-right">
              <div className="font-mono text-[10px] tracking-wider text-muted-foreground uppercase">
                {t.acvTarget}
              </div>
              <div className="font-mono text-sm font-semibold text-foreground tabular-nums">
                {campaign.targetAcvMinUsd || campaign.targetAcvMaxUsd
                  ? `${formatUsd(campaign.targetAcvMinUsd)} – ${formatUsd(campaign.targetAcvMaxUsd)}`
                  : '—'}
              </div>
            </div>
            {campaign.linkedIdeaId && (
              <div className="flex flex-wrap gap-1.5">
                <Badge variant="secondary">{campaign.linkedIdeaId}</Badge>
                {campaign.linkedProblemId && (
                  <Badge variant="outline">{campaign.linkedProblemId}</Badge>
                )}
              </div>
            )}
          </div>
        </div>

        {scorecard?.endUserOnlyHold && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2.5 rounded-[4px] border border-[#f59e0b]/45 bg-[#2a1d06] p-3 text-xs text-[#fde68a]"
          >
            <AlertTriangleIcon
              className="mt-0.5 size-4 shrink-0 text-[#fbbf24]"
              aria-hidden="true"
            />
            <span>{t.endUserHold}</span>
          </div>
        )}
      </div>

      {/* KPI Telemetry Grid */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <Card size="sm">
          <CardContent className="flex flex-col gap-2.5">
            <Meter
              value={Math.min(validPrimaryN, targetN)}
              min={0}
              max={targetN}
              format={() => `${validPrimaryN} / ${campaign.targetPrimaryN}`}
              className="flex flex-col gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <MeterLabel className="font-mono text-[11px] tracking-wide text-muted-foreground uppercase">
                  {t.kpiValidN}
                </MeterLabel>
                <MeterValue className="font-mono text-xs text-muted-foreground tabular-nums" />
              </div>
              <div className="font-mono text-2xl font-semibold text-foreground tabular-nums">
                {validPrimaryN}
                <span className="ml-1.5 text-sm font-normal text-muted-foreground">
                  / {campaign.targetPrimaryN}
                </span>
              </div>
              <MeterTrack>
                <MeterIndicator />
              </MeterTrack>
            </Meter>
          </CardContent>
        </Card>

        <Card size="sm">
          <CardContent className="flex flex-col gap-2.5">
            <Meter
              value={pain4Pct}
              min={0}
              max={100}
              className="flex flex-col gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <MeterLabel className="font-mono text-[11px] tracking-wide text-muted-foreground uppercase">
                  {t.kpiPain4}
                </MeterLabel>
                <MeterValue className="font-mono text-xs text-muted-foreground tabular-nums" />
              </div>
              <div className="font-mono text-2xl font-semibold text-foreground tabular-nums">
                {formatPct(metrics?.pain4PlusRate ?? 0)}
                <span className="ml-2 text-xs font-normal text-muted-foreground">
                  (Pain &gt;=3: {formatPct(metrics?.pain3PlusRate ?? 0)})
                </span>
              </div>
              <MeterTrack>
                <MeterIndicator />
              </MeterTrack>
            </Meter>
          </CardContent>
        </Card>

        <Card size="sm">
          <CardContent className="flex flex-col gap-1.5">
            <span className="font-mono text-[11px] tracking-wide text-muted-foreground uppercase">
              {t.kpiStatusQuo}
            </span>
            <div className="font-mono text-2xl font-semibold text-foreground tabular-nums">
              {formatUsd(metrics?.medianStatusQuoUsd)}
            </div>
            <p className="text-xs text-muted-foreground">
              {t.kpiLevel3}:{' '}
              <span className="font-mono text-foreground tabular-nums">
                {metrics?.level3PlusCount ?? 0}
              </span>{' '}
              · {t.kpiLevel45}:{' '}
              <span className="font-mono text-foreground tabular-nums">
                {metrics?.level45Count ?? 0}
              </span>
            </p>
          </CardContent>
        </Card>

        <Card size="sm">
          <CardContent className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] tracking-wide text-muted-foreground uppercase">
                {t.kpiRegions}
              </span>
              <Globe2Icon
                className="size-3.5 text-muted-foreground"
                aria-hidden="true"
              />
            </div>
            <div className="font-mono text-2xl font-semibold text-foreground tabular-nums">
              {regionsList.length}
              <span className="ml-1.5 text-sm font-normal text-muted-foreground">
                / min {campaign.minRegions}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {regionsList.length > 0 ? (
                regionsList.map(([reg, count]) => (
                  <Badge key={reg} variant="secondary">
                    {reg}: {count}
                  </Badge>
                ))
              ) : (
                <span className="text-xs text-muted-foreground">—</span>
              )}
            </div>
          </CardContent>
        </Card>

        <Card size="sm">
          <CardContent className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] tracking-wide text-muted-foreground uppercase">
                {t.funnelSnapshot}
              </span>
              <UsersIcon
                className="size-3.5 text-muted-foreground"
                aria-hidden="true"
              />
            </div>
            <div className="grid grid-cols-3 gap-2 pt-0.5">
              <div>
                <div className="font-mono text-lg font-semibold text-foreground tabular-nums">
                  {metrics?.sourced ?? 0}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {t.sourced}
                </div>
              </div>
              <div>
                <div className="font-mono text-lg font-semibold text-foreground tabular-nums">
                  {metrics?.contacted ?? 0}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {t.contacted}
                </div>
              </div>
              <div>
                <div className="font-mono text-lg font-semibold text-primary tabular-nums">
                  {metrics?.replied ?? 0}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {t.replied}
                </div>
              </div>
            </div>
            <div className="flex gap-3 border-t border-border pt-1.5 font-mono text-[11px] text-muted-foreground tabular-nums">
              <span>
                {t.optedOut}: {metrics?.optedOut ?? 0}
              </span>
              <span>
                {t.bounced}: {metrics?.bounced ?? 0}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card size="sm">
          <CardContent className="flex flex-col gap-2">
            <span className="font-mono text-[11px] tracking-wide text-muted-foreground uppercase">
              {t.experimentsSummary}
            </span>
            <div className="font-mono text-2xl font-semibold text-foreground tabular-nums">
              {scorecard?.experimentsSummary.passed ?? 0}
              <span className="ml-1.5 text-sm font-normal text-muted-foreground">
                / {scorecard?.experimentsSummary.total ?? 0} PASS
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span>
                Min margin:{' '}
                <strong className="font-mono text-foreground">
                  {scorecard?.experimentsSummary.minGrossMarginPct != null
                    ? `${scorecard.experimentsSummary.minGrossMarginPct}%`
                    : '—'}
                </strong>
              </span>
              {(scorecard?.experimentsSummary.overduePurgeCount ?? 0) > 0 && (
                <Badge variant="destructive">
                  OVERDUE: {scorecard?.experimentsSummary.overduePurgeCount}
                </Badge>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Diagnostics + Red-Team Prohibitions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="border-b border-border">
            <CardTitle className="flex items-center gap-2">
              <CheckCircle2Icon
                className="size-4 text-primary"
                aria-hidden="true"
              />
              {t.reasonsTitle}
            </CardTitle>
            <CardDescription>
              {t.verdictLabel}: {scorecard?.verdict ?? '—'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="flex flex-col gap-2">
              {(scorecard?.reasons ?? []).map((reason, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2.5 rounded-[2px] border border-border bg-[#0d0f14] px-3 py-2 text-xs leading-relaxed text-foreground"
                >
                  <span className="mt-0.5 font-mono text-[11px] text-primary tabular-nums">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="min-w-0 break-words">{reason}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-b border-border">
            <CardTitle className="flex items-center gap-2">
              <ShieldAlertIcon
                className="size-4 text-[#f87171]"
                aria-hidden="true"
              />
              {t.prohibitionsTitle}
            </CardTitle>
            <CardDescription>
              Guardrails obligatorios antes de cualquier outreach o NDA.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {campaign.redTeamProhibitions.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {campaign.redTeamProhibitions.map((rule, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 rounded-[2px] border border-[#ef4444]/30 bg-[#1a0d10] px-3 py-2 text-xs leading-relaxed text-[#fecaca]"
                  >
                    <span className="mt-0.5 font-mono text-[11px] text-[#f87171]">
                      !
                    </span>
                    <span className="min-w-0 break-words">{rule}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">
                {t.noProhibitions}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Partner Cohort & Contamination Isolation */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card size="sm">
          <CardHeader className="border-b border-border">
            <CardTitle>{t.partnerTitle}</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-3 gap-3 pt-1">
            <div>
              <div className="font-mono text-lg font-semibold text-foreground tabular-nums">
                {scorecard?.partnerCohort.validInterviews ?? 0} /{' '}
                {scorecard?.partnerCohort.targetN ?? campaign.targetPartnerN}
              </div>
              <div className="text-[11px] text-muted-foreground">Valid n</div>
            </div>
            <div>
              <div className="font-mono text-lg font-semibold text-foreground tabular-nums">
                {formatPct(scorecard?.partnerCohort.pain3PlusRate ?? 0)}
              </div>
              <div className="text-[11px] text-muted-foreground">Pain &gt;=3</div>
            </div>
            <div>
              <div className="font-mono text-lg font-semibold text-foreground tabular-nums">
                {scorecard?.partnerCohort.level3PlusCount ?? 0}
              </div>
              <div className="text-[11px] text-muted-foreground">Level 3+</div>
            </div>
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader className="border-b border-border">
            <CardTitle>{t.excludedTitle}</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-3 gap-3 pt-1">
            <div>
              <div className="font-mono text-lg font-semibold text-[#f87171] tabular-nums">
                {scorecard?.excludedCounts.contaminated ?? 0}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {t.contaminated}
              </div>
            </div>
            <div>
              <div className="font-mono text-lg font-semibold text-[#fbbf24] tabular-nums">
                {scorecard?.excludedCounts.warmFavor ?? 0}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {t.warmFavor}
              </div>
            </div>
            <div>
              <div className="font-mono text-lg font-semibold text-muted-foreground tabular-nums">
                {scorecard?.excludedCounts.outOfIcp ?? 0}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {t.outOfIcp}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
