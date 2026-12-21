import { redirect } from 'next/navigation'

export const runtime = 'nodejs'
export const preferredRegion = 'sin1'

export default function ProjectCoordinatorConveyancePage() {
  redirect('/conveyance')
}
