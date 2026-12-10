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
  ShieldAlertIcon,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import {
  type CopyDict,
  formatCheckpoint,
  formatMode,
  formatPct,
  formatUsd,
  formatVerdict,
} from '@/lib/i18n'
import type {
  Campaign,
  Language,
  ScorecardEvaluationResult,
} from '@/lib/types'
import { VerdictBadge } from './status-badges'

interface OverviewPanelProps {
  campaign: Campaign
  scorecard: ScorecardEvaluationResult | null
  lang: Language
  copy: CopyDict
}

export function OverviewPanel({
  campaign,
  scorecard,
  lang,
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
      {/* Executive Campaign Context Header */}
      <div className="flex flex-col gap-3 rounded-[10px] border border-border bg-card p-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="font-medium text-primary">{campaign.id}</span>
              <span aria-hidden="true">·</span>
              <span>{formatMode(campaign.mode, lang)}</span>
              {scorecard && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{formatCheckpoint(scorecard.checkpoint, lang)}</span>
                </>
              )}
              {scorecard && (
                <VerdictBadge verdict={scorecard.verdict} lang={lang} />
              )}
            </div>
            <h1 className="font-heading text-xl font-semibold tracking-tight text-foreground sm:text-[22px]">
              {campaign.name}
            </h1>
            <p className="max-w-3xl text-xs leading-relaxed text-muted-foreground sm:text-[13.5px]">
              {campaign.wedgeSummary || t.subtitle}
            </p>
          </div>

          <div className="flex shrink-0 flex-row flex-wrap items-baseline gap-4 border-t border-border pt-3 sm:flex-col sm:items-end sm:gap-1 sm:border-t-0 sm:pt-0">
            <span className="text-xs text-muted-foreground">{t.acvTarget}</span>
            <span className="font-heading text-base font-semibold text-foreground tabular-nums">
              {campaign.targetAcvMinUsd || campaign.targetAcvMaxUsd
                ? `${formatUsd(campaign.targetAcvMinUsd)} – ${formatUsd(campaign.targetAcvMaxUsd)}`
                : '—'}
            </span>
            {campaign.linkedIdeaId && (
              <span className="text-xs text-muted-foreground">
                {campaign.linkedIdeaId}
                {campaign.linkedProblemId
                  ? ` · ${campaign.linkedProblemId}`
                  : ''}
              </span>
            )}
          </div>
        </div>

        {scorecard?.endUserOnlyHold && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[8px] border border-(--warn-border) bg-(--warn-bg) px-3.5 py-2.5 text-xs text-(--warn-fg)"
          >
            <AlertTriangleIcon
              className="mt-0.5 size-4 shrink-0"
              aria-hidden="true"
            />
            <span>{t.endUserHold}</span>
          </div>
        )}
      </div>

      {/* Flat Hairline KPI Strip (4 Primary Metrics) */}
      <div className="grid grid-cols-1 divide-y divide-border overflow-hidden rounded-[10px] border border-border bg-card sm:grid-cols-2 sm:divide-y-0 xl:grid-cols-4">
        <div className="flex flex-col gap-2.5 p-4 sm:border-r sm:border-b sm:border-border xl:border-b-0">
          <Meter
            value={Math.min(validPrimaryN, targetN)}
            min={0}
            max={targetN}
            format={() => `${validPrimaryN} / ${campaign.targetPrimaryN}`}
            className="flex flex-col gap-2"
          >
            <div className="flex items-center justify-between gap-2">
              <MeterLabel className="text-xs font-medium text-muted-foreground">
                {t.kpiValidN}
              </MeterLabel>
              <MeterValue className="text-xs text-muted-foreground tabular-nums" />
            </div>
            <div className="font-heading text-2xl font-semibold tracking-tight text-foreground tabular-nums">
              {validPrimaryN}
              <span className="ml-1 text-sm font-normal text-muted-foreground">
                / {campaign.targetPrimaryN}
              </span>
            </div>
            <MeterTrack>
              <MeterIndicator />
            </MeterTrack>
          </Meter>
        </div>

        <div className="flex flex-col gap-2.5 p-4 sm:border-b sm:border-border xl:border-r xl:border-b-0">
          <Meter
            value={pain4Pct}
            min={0}
            max={100}
            className="flex flex-col gap-2"
          >
            <div className="flex items-center justify-between gap-2">
              <MeterLabel className="text-xs font-medium text-muted-foreground">
                {t.kpiPain4}
              </MeterLabel>
              <MeterValue className="text-xs text-muted-foreground tabular-nums" />
            </div>
            <div className="font-heading text-2xl font-semibold tracking-tight text-foreground tabular-nums">
              {formatPct(metrics?.pain4PlusRate ?? 0)}
              <span className="ml-2 text-xs font-normal text-muted-foreground">
                (3+: {formatPct(metrics?.pain3PlusRate ?? 0)})
              </span>
            </div>
            <MeterTrack>
              <MeterIndicator />
            </MeterTrack>
          </Meter>
        </div>

        <div className="flex flex-col justify-between gap-1.5 p-4 sm:border-r sm:border-border">
          <span className="text-xs font-medium text-muted-foreground">
            {t.kpiStatusQuo}
          </span>
          <div className="font-heading text-2xl font-semibold tracking-tight text-foreground tabular-nums">
            {formatUsd(metrics?.medianStatusQuoUsd)}
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            {t.kpiLevel3}:{' '}
            <strong className="font-medium text-foreground">
              {metrics?.level3PlusCount ?? 0}
            </strong>{' '}
            · {t.kpiLevel45}:{' '}
            <strong className="font-medium text-foreground">
              {metrics?.level45Count ?? 0}
            </strong>
          </p>
        </div>

        <div className="flex flex-col justify-between gap-2 p-4">
          <span className="text-xs font-medium text-muted-foreground">
            {t.kpiRegions}
          </span>
          <div className="font-heading text-2xl font-semibold tracking-tight text-foreground tabular-nums">
            {regionsList.length}
            <span className="ml-1 text-sm font-normal text-muted-foreground">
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
        </div>
      </div>

      {/* Funnel Pulse & NDA Experiments Summary */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-[10px] border border-border bg-card p-5">
          <h2 className="font-heading text-sm font-semibold text-foreground">
            {t.funnelSnapshot}
          </h2>
          <div className="mt-4 grid grid-cols-3 gap-4 border-b border-border pb-4">
            <div>
              <div className="font-heading text-xl font-semibold text-foreground tabular-nums">
                {metrics?.sourced ?? 0}
              </div>
              <div className="text-xs text-muted-foreground">{t.sourced}</div>
            </div>
            <div>
              <div className="font-heading text-xl font-semibold text-foreground tabular-nums">
                {metrics?.contacted ?? 0}
              </div>
              <div className="text-xs text-muted-foreground">{t.contacted}</div>
            </div>
            <div>
              <div className="font-heading text-xl font-semibold text-primary tabular-nums">
                {metrics?.replied ?? 0}
              </div>
              <div className="text-xs text-muted-foreground">{t.replied}</div>
            </div>
          </div>
          <div className="mt-3 flex gap-5 text-xs text-muted-foreground tabular-nums">
            <span>
              {t.optedOut}:{' '}
              <strong className="font-medium text-foreground">
                {metrics?.optedOut ?? 0}
              </strong>
            </span>
            <span>
              {t.bounced}:{' '}
              <strong className="font-medium text-foreground">
                {metrics?.bounced ?? 0}
              </strong>
            </span>
          </div>
        </section>

        <section className="rounded-[10px] border border-border bg-card p-5">
          <h2 className="font-heading text-sm font-semibold text-foreground">
            {t.experimentsSummary}
          </h2>
          <div className="mt-4 flex flex-wrap items-baseline justify-between gap-2">
            <div className="font-heading text-2xl font-semibold text-foreground tabular-nums">
              {scorecard?.experimentsSummary.passed ?? 0}
              <span className="ml-1.5 text-sm font-normal text-muted-foreground">
                / {scorecard?.experimentsSummary.total ?? 0}{' '}
                {lang === 'ES' ? 'aprobados' : 'passed'}
              </span>
            </div>
            {(scorecard?.experimentsSummary.overduePurgeCount ?? 0) > 0 && (
              <Badge variant="destructive">
                {copy.interviews.overdue}:{' '}
                {scorecard?.experimentsSummary.overduePurgeCount}
              </Badge>
            )}
          </div>
          <p className="mt-3 text-xs text-muted-foreground tabular-nums">
            {lang === 'ES' ? 'Margen bruto mínimo' : 'Min gross margin'}:{' '}
            <strong className="font-medium text-foreground">
              {scorecard?.experimentsSummary.minGrossMarginPct != null
                ? `${scorecard.experimentsSummary.minGrossMarginPct}%`
                : '—'}
            </strong>
          </p>
        </section>
      </div>

      {/* Diagnostics + Red-Team Prohibitions */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-[10px] border border-border bg-card">
          <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3.5">
            <h2 className="flex items-center gap-2 font-heading text-sm font-semibold text-foreground">
              <CheckCircle2Icon
                className="size-4 text-primary"
                aria-hidden="true"
              />
              {t.reasonsTitle}
            </h2>
            {scorecard && (
              <span className="text-xs text-muted-foreground">
                {formatVerdict(scorecard.verdict, lang)}
              </span>
            )}
          </div>
          <ul className="divide-y divide-border px-5 py-2">
            {(scorecard?.reasons ?? []).map((reason, idx) => (
              <li
                key={idx}
                className="flex items-start gap-3 py-2.5 text-xs leading-relaxed text-(--ink-secondary)"
              >
                <span className="mt-0.5 text-[11px] font-semibold text-primary tabular-nums">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <span className="min-w-0 break-words">{reason}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-[10px] border border-border bg-card">
          <div className="border-b border-border px-5 py-3.5">
            <h2 className="flex items-center gap-2 font-heading text-sm font-semibold text-foreground">
              <ShieldAlertIcon
                className="size-4 text-(--err-fg)"
                aria-hidden="true"
              />
              {t.prohibitionsTitle}
            </h2>
          </div>
          <div className="p-5">
            {campaign.redTeamProhibitions.length > 0 ? (
              <ul className="flex flex-col gap-2">
                {campaign.redTeamProhibitions.map((rule, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-2.5 rounded-[8px] border border-(--err-border) bg-(--err-bg) px-3 py-2 text-xs leading-relaxed text-(--err-fg)"
                  >
                    <span className="mt-0.5 font-semibold" aria-hidden="true">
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
          </div>
        </section>
      </div>

      {/* Partner Cohort & Contamination Isolation */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-[10px] border border-border bg-card p-5">
          <h2 className="font-heading text-sm font-semibold text-foreground">
            {t.partnerTitle}
          </h2>
          <div className="mt-4 grid grid-cols-3 gap-4">
            <div>
              <div className="font-heading text-lg font-semibold text-foreground tabular-nums">
                {scorecard?.partnerCohort.validInterviews ?? 0} /{' '}
                {scorecard?.partnerCohort.targetN ?? campaign.targetPartnerN}
              </div>
              <div className="text-xs text-muted-foreground">Valid n</div>
            </div>
            <div>
              <div className="font-heading text-lg font-semibold text-foreground tabular-nums">
                {formatPct(scorecard?.partnerCohort.pain3PlusRate ?? 0)}
              </div>
              <div className="text-xs text-muted-foreground">Pain 3+</div>
            </div>
            <div>
              <div className="font-heading text-lg font-semibold text-foreground tabular-nums">
                {scorecard?.partnerCohort.level3PlusCount ?? 0}
              </div>
              <div className="text-xs text-muted-foreground">Nivel 3+</div>
            </div>
          </div>
        </section>

        <section className="rounded-[10px] border border-border bg-card p-5">
          <h2 className="font-heading text-sm font-semibold text-foreground">
            {t.excludedTitle}
          </h2>
          <div className="mt-4 grid grid-cols-3 gap-4">
            <div>
              <div className="font-heading text-lg font-semibold text-(--err-fg) tabular-nums">
                {scorecard?.excludedCounts.contaminated ?? 0}
              </div>
              <div className="text-xs text-muted-foreground">
                {t.contaminated}
              </div>
            </div>
            <div>
              <div className="font-heading text-lg font-semibold text-(--warn-fg) tabular-nums">
                {scorecard?.excludedCounts.warmFavor ?? 0}
              </div>
              <div className="text-xs text-muted-foreground">
                {t.warmFavor}
              </div>
            </div>
            <div>
              <div className="font-heading text-lg font-semibold text-muted-foreground tabular-nums">
                {scorecard?.excludedCounts.outOfIcp ?? 0}
              </div>
              <div className="text-xs text-muted-foreground">{t.outOfIcp}</div>
            </div>
          </div>
        </section>
      </div>
    </div>
  )
}
