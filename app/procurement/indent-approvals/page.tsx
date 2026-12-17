import { IndentApprovalQueue } from '@/components/procurement/indent-approval-queue'

export default function ProcurementIndentApprovalsPage() {
  return (
    <IndentApprovalQueue
      title="Indent Approvals (Procurement Leader)"
      subtitle="Audit and approve indents submitted by procurement members before forwarding Purchase Orders to Accounts."
    />
  )
}
