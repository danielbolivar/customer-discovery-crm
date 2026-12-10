import { Badge } from '@/components/ui/badge'
import {
  formatMode,
  formatOceanLevel,
  formatRole,
  formatSignal,
  formatStage,
  formatTouchStatus,
  formatVerdict,
} from '@/lib/i18n'
import type {
  BuyerRole,
  CampaignMode,
  Language,
  LeadStage,
  OceanLevel,
  ScorecardVerdict,
  SignalVerdict,
  TouchStatus,
} from '@/lib/types'

export function VerdictBadge({
  verdict,
  lang = 'ES',
}: {
  verdict: ScorecardVerdict
  lang?: Language
}) {
  const label = formatVerdict(verdict, lang)
  switch (verdict) {
    case 'GO_PROMOTE':
      return <Badge variant="success">{label}</Badge>
    case 'HOLD_END_USER_ONLY':
    case 'ITERATE_WEDGE':
      return <Badge variant="warning">{label}</Badge>
    case 'FALSIFY_KILL':
      return <Badge variant="destructive">{label}</Badge>
    default:
      return <Badge variant="secondary">{label}</Badge>
  }
}

export function ModeBadge({
  mode,
  lang = 'ES',
}: {
  mode: CampaignMode
  lang?: Language
}) {
  return (
    <Badge variant={mode === 'MODE_B' ? 'default' : 'outline'}>
      {formatMode(mode, lang)}
    </Badge>
  )
}

export function RoleBadge({ role }: { role: BuyerRole }) {
  const label = formatRole(role)
  switch (role) {
    case 'ECONOMIC_BUYER':
      return <Badge variant="default">{label}</Badge>
    case 'CHAMPION':
      return <Badge variant="success">{label}</Badge>
    case 'CHANNEL_PARTNER':
      return <Badge variant="outline">{label}</Badge>
    default:
      return <Badge variant="secondary">{label}</Badge>
  }
}

export function StageBadge({
  stage,
  lang = 'ES',
}: {
  stage: LeadStage
  lang?: Language
}) {
  const label = formatStage(stage, lang)
  if (stage === 'LEVEL_4_5_COMMITTED' || stage === 'LEVEL_3_SAMPLE') {
    return <Badge variant="success">{label}</Badge>
  }
  if (stage === 'OPTED_OUT' || stage === 'BOUNCED' || stage === 'DISQUALIFIED') {
    return <Badge variant="destructive">{label}</Badge>
  }
  if (
    stage === 'REPLIED' ||
    stage === 'INTERVIEW_SCHEDULED' ||
    stage === 'INTERVIEWED'
  ) {
    return <Badge variant="default">{label}</Badge>
  }
  return <Badge variant="secondary">{label}</Badge>
}

export function OceanLevelBadge({ level }: { level: OceanLevel }) {
  const label = formatOceanLevel(level)
  switch (level) {
    case 'SNIPER_BATCH':
      return <Badge variant="default">{label}</Badge>
    case 'WEDGE_COHORT':
      return <Badge variant="success">{label}</Badge>
    case 'SUB_SEGMENT':
      return <Badge variant="secondary">{label}</Badge>
    default:
      return <Badge variant="outline">{label}</Badge>
  }
}

export function SignalBadge({
  verdict,
  lang = 'ES',
}: {
  verdict: SignalVerdict
  lang?: Language
}) {
  const label = formatSignal(verdict, lang)
  switch (verdict) {
    case 'VALID_SIGNAL':
      return <Badge variant="success">{label}</Badge>
    case 'CONTAMINATED':
      return <Badge variant="destructive">{label}</Badge>
    case 'WARM_FAVOR':
      return <Badge variant="warning">{label}</Badge>
    default:
      return <Badge variant="outline">{label}</Badge>
  }
}

export function TouchStatusBadge({
  status,
  lang = 'ES',
}: {
  status: TouchStatus
  lang?: Language
}) {
  const label = formatTouchStatus(status, lang)
  if (status === 'SENT' || status === 'REPLIED') {
    return <Badge variant="success">{label}</Badge>
  }
  if (status === 'DRY_RUN_SENT' || status === 'SCHEDULED') {
    return <Badge variant="default">{label}</Badge>
  }
  if (
    status === 'BLOCKED_BY_POLICY' ||
    status === 'BOUNCED' ||
    status === 'FAILED'
  ) {
    return <Badge variant="destructive">{label}</Badge>
  }
  return <Badge variant="secondary">{label}</Badge>
}
