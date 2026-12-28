import { ConveyanceProjectClientsManager } from '@/components/conveyance/project-clients-manager'

export const runtime = 'nodejs'
export const preferredRegion = 'sin1'

export default function AccountsConveyanceProjectClientsPage() {
  return (
    <div className="flex flex-col min-h-screen">
      <ConveyanceProjectClientsManager />
    </div>
  )
}
