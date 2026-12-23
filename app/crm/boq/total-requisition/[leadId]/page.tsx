import { auth } from '@clerk/nextjs/server'
import { redirect, notFound } from 'next/navigation'
import { getLeadTotalRequisitionData } from '@/lib/boq-service'
import { TotalRequisitionClient } from './_components/total-requisition-client'

export const revalidate = 0

interface PageProps {
  params: Promise<{
    leadId: string
  }>
}

export default async function TotalRequisitionPage({ params }: PageProps) {
  const { userId } = await auth()
  if (!userId) {
    redirect('/')
  }

  const { leadId } = await params
  if (!leadId) {
    notFound()
  }

  const data = await getLeadTotalRequisitionData(leadId)
  if (!data) {
    notFound()
  }

  return (
    <TotalRequisitionClient
      lead={data.lead}
      detailQuotation={data.detailQuotation}
      simpleRequisition={data.simpleRequisition}
      floorRequisitions={data.floorRequisitions}
    />
  )
}
