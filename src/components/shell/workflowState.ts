export type WorkflowStepVariant = 'default' | 'success' | 'info' | 'pending'

export interface WorkflowStepStatus {
  isCurrent: boolean
  isComplete: boolean
  isInProgress: boolean
  /** True when the step's prerequisites are not met yet (e.g. no collection before Analyze). */
  isBlocked: boolean
}

/** Maps a workflow step status to the PatternFly ProgressStep variant. */
export function getWorkflowStepVariant({ isCurrent, isComplete, isInProgress, isBlocked }: WorkflowStepStatus): WorkflowStepVariant {
  if (isInProgress) {
    return 'info'
  }
  if (isComplete) {
    return 'success'
  }
  if (isCurrent) {
    return 'info'
  }
  if (isBlocked) {
    return 'pending'
  }
  return 'default'
}
