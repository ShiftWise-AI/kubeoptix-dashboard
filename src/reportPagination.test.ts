import { describe, expect, it } from 'vitest'
import { paginateReports } from './reportPagination'

const reports = Array.from({ length: 25 }, (_, index) => ({
  name: `report-${String(index + 1).padStart(2, '0')}.md`,
}))

describe('report pagination', () => {
  it('returns ten reports per page and the remaining reports on the last page', () => {
    expect(paginateReports(reports, '', 1).reports).toEqual(reports.slice(0, 10))
    expect(paginateReports(reports, '', 2).reports).toEqual(reports.slice(10, 20))
    expect(paginateReports(reports, '', 3).reports).toEqual(reports.slice(20))
  })

  it('filters names case-insensitively before pagination', () => {
    const result = paginateReports(reports, ' REPORT-2 ', 1)
    expect(result.total).toBe(6)
    expect(result.reports).toEqual(reports.slice(19))
    expect(paginateReports(reports, 'missing', 1).reports).toEqual([])
  })

  it('clamps a page that no longer exists after filtering or deletion', () => {
    const result = paginateReports(reports, 'report-25', 3)
    expect(result.currentPage).toBe(1)
    expect(result.reports).toEqual(reports.slice(24))
  })
})
