import { ConveyanceVerificationModule } from '@/components/conveyance/conveyance-verification-module'
import { ACCOUNTS_DEFAULT_COLUMNS } from '@/lib/conveyance-columns'

export const runtime = 'nodejs'
export const preferredRegion = 'sin1'

export default function AccountsConveyancePage() {
  return (
    <div className="flex flex-col min-h-screen">
      <ConveyanceVerificationModule
        roleTitle="Accounts Conveyance"
        roleSubtitle="Audit submitted conveyance leaves, verify travel expense claims, and disburse payments to mark records as paid."
        departmentBadgeText="Accounts Disbursement"
        initialStatus="ALL"
        initialViewMode="list"
        dateBy="submitted"
        defaultColumns={ACCOUNTS_DEFAULT_COLUMNS}
        fullWidth
      />
    </div>
  )
}
