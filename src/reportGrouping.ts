export interface ReportGroupFile {
  name: string
  createdAt: string | null
}

export interface ReportGroup {
  name: string
  fileName: string
  appendixFileNames: string[]
  assetFileNames: string[]
  createdAt: string | null
}

export function stripReportExtension(fileName: string): string {
  return fileName.replace(/\.(md|markdown|pdf|zip)$/i, '')
}

export function getReportBaseName(fileName: string): string {
  let baseName = stripReportExtension(fileName)

  baseName = baseName
    .replace(/^(appendix|appendices|anexo|anexos)[\s._-]+/i, '')
    .replace(/[\s._-]*(appendix|appendices|anexo|anexos)([\s._-]*\d+)?$/i, '')
    .replace(/[\s._-]*(assets?|generated-assets?)$/i, '')

  return baseName
}

export function isAppendixFile(fileName: string): boolean {
  return /(?:^|[\s._-])(appendix|appendices|anexo|anexos)(?:[\s._-]|\d*$)/i.test(fileName)
}

export function isAssetFile(fileName: string): boolean {
  const lowerName = fileName.toLocaleLowerCase()
  return /(?:^|\/)(?:assets?|generated-assets?)\//.test(lowerName)
    || /\.(?:png|jpe?g|gif|svg|webp|csv|xlsx?|json)$/i.test(fileName)
}

export function groupReportFiles(files: ReportGroupFile[]): ReportGroup[] {
  const reportGroups = new Map<string, ReportGroup>()

  for (const file of files) {
    if (!/\.md$/i.test(file.name) || isAppendixFile(file.name) || isAssetFile(file.name)) {
      continue
    }

    const fileName = file.name
    const name = stripReportExtension(fileName)
    reportGroups.set(name, {
      name,
      fileName,
      appendixFileNames: [],
      assetFileNames: [],
      createdAt: file.createdAt,
    })
  }

  for (const file of files) {
    const lowerName = file.name.toLocaleLowerCase()
    if (isAppendixFile(file.name)) {
      const appendixBase = getReportBaseName(file.name)
      const report = reportGroups.get(appendixBase)
      if (report) {
        report.appendixFileNames.push(file.name)
        continue
      }

      const matchingReport = Array.from(reportGroups.values()).find((candidate) =>
        lowerName.startsWith(candidate.name.toLocaleLowerCase().replace(/[^a-z0-9]/gi, '') + '_')
        || lowerName.startsWith(candidate.name.toLocaleLowerCase() + '-')
        || lowerName.startsWith(candidate.name.toLocaleLowerCase() + '_'),
      )
      if (matchingReport) {
        matchingReport.appendixFileNames.push(file.name)
      }
    } else if (isAssetFile(file.name)) {
      const assetBase = getReportBaseName(file.name)
      const report = reportGroups.get(assetBase)
      if (report) {
        report.assetFileNames.push(file.name)
        continue
      }

      const matchingReport = Array.from(reportGroups.values()).find((candidate) =>
        lowerName.includes(candidate.name.toLocaleLowerCase()),
      )
      if (matchingReport) {
        matchingReport.assetFileNames.push(file.name)
      }
    }
  }

  return Array.from(reportGroups.values()).sort((left, right) => left.name.localeCompare(right.name))
}
