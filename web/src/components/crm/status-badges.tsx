import { Badge } from '@/components/ui/badge'
import type {
  BuyerRole,
  CampaignMode,
  LeadStage,
  OceanLevel,
  ScorecardVerdict,
  SignalVerdict,
  TouchStatus,
} from '@/lib/types'

export function VerdictBadge({ verdict }: { verdict: ScorecardVerdict }) {
  switch (verdict) {
    case 'GO_PROMOTE':
      return <Badge variant="success">GO_PROMOTE</Badge>
    case 'HOLD_END_USER_ONLY':
      return <Badge variant="warning">HOLD · END_USER_ONLY</Badge>
    case 'ITERATE_WEDGE':
      return <Badge variant="warning">ITERATE_WEDGE</Badge>
    case 'FALSIFY_KILL':
      return <Badge variant="destructive">FALSIFY_KILL</Badge>
    default:
      return <Badge variant="secondary">INSUFFICIENT_SAMPLE</Badge>
  }
}

export function ModeBadge({ mode }: { mode: CampaignMode }) {
  return (
    <Badge variant={mode === 'MODE_B' ? 'default' : 'outline'}>
      {mode === 'MODE_B' ? 'MODE B · HYPOTHESIS' : 'MODE A · EXPLORE'}
    </Badge>
  )
}

export function RoleBadge({ role }: { role: BuyerRole }) {
  switch (role) {
    case 'ECONOMIC_BUYER':
      return <Badge variant="default">ECONOMIC BUYER</Badge>
    case 'CHAMPION':
      return <Badge variant="success">CHAMPION</Badge>
    case 'CHANNEL_PARTNER':
      return <Badge variant="outline">CHANNEL PARTNER</Badge>
    default:
      return <Badge variant="secondary">END USER</Badge>
  }
}

export function StageBadge({ stage }: { stage: LeadStage }) {
  if (stage === 'LEVEL_4_5_COMMITTED' || stage === 'LEVEL_3_SAMPLE') {
    return <Badge variant="success">{stage}</Badge>
  }
  if (stage === 'OPTED_OUT' || stage === 'BOUNCED' || stage === 'DISQUALIFIED') {
    return <Badge variant="destructive">{stage}</Badge>
  }
  if (
    stage === 'REPLIED' ||
    stage === 'INTERVIEW_SCHEDULED' ||
    stage === 'INTERVIEWED'
  ) {
    return <Badge variant="default">{stage}</Badge>
  }
  return <Badge variant="secondary">{stage}</Badge>
}

export function OceanLevelBadge({ level }: { level: OceanLevel }) {
  switch (level) {
    case 'SNIPER_BATCH':
      return <Badge variant="default">SNIPER BATCH</Badge>
    case 'WEDGE_COHORT':
      return <Badge variant="success">WEDGE COHORT</Badge>
    case 'SUB_SEGMENT':
      return <Badge variant="secondary">SUB-SEGMENT</Badge>
    default:
      return <Badge variant="outline">BROAD OCEAN</Badge>
  }
}

export function SignalBadge({ verdict }: { verdict: SignalVerdict }) {
  switch (verdict) {
    case 'VALID_SIGNAL':
      return <Badge variant="success">VALID SIGNAL</Badge>
    case 'CONTAMINATED':
      return <Badge variant="destructive">CONTAMINATED</Badge>
    case 'WARM_FAVOR':
      return <Badge variant="warning">WARM FAVOR</Badge>
    default:
      return <Badge variant="outline">OUT OF ICP</Badge>
  }
}

export function TouchStatusBadge({ status }: { status: TouchStatus }) {
  if (status === 'SENT' || status === 'REPLIED') {
    return <Badge variant="success">{status}</Badge>
  }
  if (status === 'DRY_RUN_SENT' || status === 'SCHEDULED') {
    return <Badge variant="default">{status}</Badge>
  }
  if (
    status === 'BLOCKED_BY_POLICY' ||
    status === 'BOUNCED' ||
    status === 'FAILED'
  ) {
    return <Badge variant="destructive">{status}</Badge>
  }
  return <Badge variant="secondary">{status}</Badge>
}
