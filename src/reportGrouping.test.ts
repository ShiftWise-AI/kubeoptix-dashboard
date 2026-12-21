import { describe, expect, it } from 'vitest'
import { groupReportFiles, stripReportExtension } from './reportGrouping'

describe('report grouping', () => {
  it('groups appendices and assets under one report and hides associated files', () => {
    const reports = groupReportFiles([
      { name: 'Cluster Report.md', createdAt: null },
      { name: 'Cluster Report_appendix.md', createdAt: null },
      { name: 'assets/Cluster Report/chart.png', createdAt: null },
      { name: 'Cluster Report.zip', createdAt: null },
      { name: 'Second Report.md', createdAt: null },
    ])

    expect(reports).toHaveLength(2)
    expect(reports[0].name).toBe('Cluster Report')
    expect(reports[0].appendixFileNames).toEqual(['Cluster Report_appendix.md'])
    expect(reports[0].assetFileNames).toEqual(['assets/Cluster Report/chart.png'])
  })

  it('displays report names without Markdown extensions', () => {
    expect(stripReportExtension('Kubernetes Assessment.md')).toBe('Kubernetes Assessment')
  })
})
