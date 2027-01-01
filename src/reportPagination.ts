const REPORTS_PER_PAGE = 10

export function paginateReports<T extends { name: string }>(reports: T[], search: string, page: number) {
  const query = search.trim().replace(/\.(md|markdown)$/i, '').toLocaleLowerCase()
  const filtered = query
    ? reports.filter((report) => report.name.replace(/\.(md|markdown)$/i, '').toLocaleLowerCase().includes(query))
    : reports
  const pageCount = Math.max(1, Math.ceil(filtered.length / REPORTS_PER_PAGE))
  const currentPage = Math.max(1, Math.min(page, pageCount))
  const start = (currentPage - 1) * REPORTS_PER_PAGE

  return {
    reports: filtered.slice(start, start + REPORTS_PER_PAGE),
    total: filtered.length,
    currentPage,
    pageCount,
  }
}

export { REPORTS_PER_PAGE }
