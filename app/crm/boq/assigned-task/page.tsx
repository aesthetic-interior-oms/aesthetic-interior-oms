import { getBoqAssignedTasksPageData } from '@/lib/boq-service'
import { BoqAssignedTasksBoard } from '@/components/crm/boq/boq-assigned-tasks-board'

export const revalidate = 0

export default async function BoqAssignedTasksPage() {
  const { tasks, canAssignBoq, currentUserId } = await getBoqAssignedTasksPageData()

  return (
    <BoqAssignedTasksBoard
      initialTasks={tasks}
      canAssignBoq={canAssignBoq}
      currentUserId={currentUserId}
    />
  )
}
