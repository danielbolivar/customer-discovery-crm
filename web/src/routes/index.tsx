import { createFileRoute } from '@tanstack/react-router'
import { CrmWorkspace } from '@/components/crm/crm-workspace'

export const Route = createFileRoute('/')({
  component: HomePage,
})

function HomePage() {
  return <CrmWorkspace />
}
