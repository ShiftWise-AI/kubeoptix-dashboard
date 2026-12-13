import { describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { I18nProvider } from '../../i18n'
import { WorkflowStepper, type WorkflowStep } from './WorkflowStepper'
import { getWorkflowStepVariant } from './workflowState'

vi.mock('@patternfly/react-core', () => ({
  Spinner: () => createElement('span', { 'data-testid': 'workflow-spinner' }),
}))

const base = { isCurrent: false, isComplete: false, isInProgress: false, isBlocked: false }

describe('getWorkflowStepVariant', () => {
  it('marks completed steps as success, even when current', () => {
    expect(getWorkflowStepVariant({ ...base, isComplete: true })).toBe('success')
    expect(getWorkflowStepVariant({ ...base, isComplete: true, isCurrent: true })).toBe('success')
  })

  it('marks the current or running step as info', () => {
    expect(getWorkflowStepVariant({ ...base, isCurrent: true })).toBe('info')
    expect(getWorkflowStepVariant({ ...base, isComplete: true, isInProgress: true })).toBe('info')
  })

  it('marks steps with unmet prerequisites as pending', () => {
    expect(getWorkflowStepVariant({ ...base, isBlocked: true })).toBe('pending')
    expect(getWorkflowStepVariant(base)).toBe('default')
  })
})

describe('WorkflowStepper', () => {
    function renderSteps(overrides: Partial<WorkflowStep> = {}) {
      const steps: WorkflowStep[] = [
        { ...base, id: 'harvester', title: 'Collect', description: 'Collect namespaces', isComplete: true, isDisabled: false, onSelect: () => {} },
        { ...base, id: 'analyzer', title: 'Analyze', description: 'Analyze telemetry', isCurrent: true, isDisabled: false, onSelect: () => {}, ...overrides },
        { ...base, id: 'reports', title: 'Reports', description: 'Review reports', isBlocked: true, isDisabled: true, onSelect: () => {} },
      ]
      return renderToStaticMarkup(createElement(I18nProvider, null, createElement(WorkflowStepper, { steps })))
    }

    it('renders connected stage cards with current-step semantics and disabled pending navigation', () => {
      const html = renderSteps()
      expect(html).toContain('workflow-step--success')
      expect(html).toContain('workflow-step--info" aria-current="step"')
      expect(html).toContain('workflow-step--pending')
      expect(html).toContain('disabled="" aria-labelledby="workflow-step-reports-title"')
      expect(html).toContain('aria-describedby="workflow-step-analyzer-description"')
      expect(html).toContain('aria-hidden="true">2</span>')
      expect(html).not.toContain('pf-v6-c-progress-stepper')
    })

    it('keeps a running completed step blue and busy instead of showing its completion check', () => {
      const html = renderSteps({ isComplete: true, isInProgress: true })
      expect(html).toContain('workflow-step--info" aria-current="step" aria-busy="true"')
      expect(html).toContain('data-testid="workflow-spinner"')
      expect(html.match(/workflow-step--success/g)).toHaveLength(1)
    })
})
