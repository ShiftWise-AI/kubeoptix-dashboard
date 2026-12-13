import { Spinner } from '@patternfly/react-core'
import { CheckIcon } from '@patternfly/react-icons'
import { useI18n } from '../../i18n'
import type { WorkflowStepId } from './types'
import { getWorkflowStepVariant, type WorkflowStepStatus } from './workflowState'

export interface WorkflowStep extends WorkflowStepStatus {
  id: WorkflowStepId
  title: string
  description: string
  isDisabled: boolean
  onSelect: () => void
}

export interface WorkflowStepperProps {
  steps: WorkflowStep[]
}

export function WorkflowStepper({ steps }: WorkflowStepperProps) {
  const { t } = useI18n()

  return (
    <nav aria-label={t('workflow.progress')}>
      <ol className="workflow-stepper">
        {steps.map((step, index) => {
          const titleId = `workflow-step-${step.id}-title`
          const descriptionId = `workflow-step-${step.id}-description`
          const variant = getWorkflowStepVariant(step)
          return (
            <li
              key={step.id}
              id={`workflow-step-${step.id}`}
              className={`workflow-step workflow-step--${variant}`}
              aria-current={step.isCurrent ? 'step' : undefined}
              aria-busy={step.isInProgress}
            >
              <button
                type="button"
                className="workflow-step-link"
                disabled={step.isDisabled}
                aria-labelledby={titleId}
                aria-describedby={descriptionId}
                onClick={step.onSelect}
              >
                <span className="workflow-step-icon" aria-hidden="true">
                  {step.isInProgress ? <Spinner size="md" /> : variant === 'success' ? <CheckIcon /> : index + 1}
                </span>
                <span className="workflow-step-text">
                  <span className="workflow-step-title" id={titleId}>{step.title}</span>
                  <span className="workflow-step-description" id={descriptionId}>{step.description}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </nav>
  )
}
