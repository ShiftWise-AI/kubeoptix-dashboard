import { describe, expect, it } from 'vitest'
import { isAssessmentFilesAccessDisabled } from './assessmentFilesState'

describe('isAssessmentFilesAccessDisabled', () => {
  it('disables access while collection is active or starting', () => {
    expect(isAssessmentFilesAccessDisabled(true, false)).toBe(true)
    expect(isAssessmentFilesAccessDisabled(false, true)).toBe(true)
  })

  it('allows access after collection ends', () => {
    expect(isAssessmentFilesAccessDisabled(false, false)).toBe(false)
  })
})
