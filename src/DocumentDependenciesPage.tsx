import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  ActionGroup,
  Alert,
  Button,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  CardTitle,
  Checkbox,
  Content,
  DataList,
  DataListAction,
  DataListCell,
  DataListItem,
  DataListItemCells,
  DataListItemRow,
  EmptyState,
  EmptyStateBody,
  Flex,
  FlexItem,
  Form,
  FormGroup,
  FormHelperText,
  Grid,
  GridItem,
  HelperText,
  HelperTextItem,
  Label,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalVariant,
  PageSection,
  Pagination,
  PaginationVariant,
  SearchInput,
  TextArea,
  TextInput,
  Title,
  ToggleGroup,
  ToggleGroupItem,
  Tooltip,
  Truncate,
} from '@patternfly/react-core'
import { CheckCircleIcon, DownloadIcon, EyeIcon, FileAltIcon, FileInvoiceIcon, FilePdfIcon, PencilAltIcon, PlusIcon, SyncAltIcon, TrashIcon, UserIcon, UsersIcon } from '@patternfly/react-icons'
import MarkdownViewer from './MarkdownViewer'
import ReportMarkdownEditor from './ReportMarkdownEditor'
import { SkeletonList } from './components/ListStates'
import {
  createPerson,
  deleteDocument,
  deletePerson,
  fetchAllDocumentBaseNames,
  fetchDocumentDependencies,
  fetchExistingDocument,
  fetchReportPdf,
  saveDocument,
  type Person,
} from './services/documentVersionService'
import { useI18n } from './i18n'
import { useDateTimeFormatter } from './i18n/useDateTimeFormatter'
import { formatUiMessage, LocalizedError, toUiMessage, type UiMessage } from './utils/uiMessage'
import { paginateReports, REPORTS_PER_PAGE } from './reportPagination'
import { fetchReportsZip, ReportsDownloadError } from './services/coreAiService'

type DialogKind = 'author' | 'customer' | null
type ReportViewMode = 'edit' | 'preview'

interface DocumentNotice {
  variant: 'success' | 'warning' | 'danger'
  message: UiMessage
}

export interface DocumentReport {
  name: string
  createdAt: string | null
}

interface DocumentDependenciesPageProps {
  reports: DocumentReport[]
  isLoadingReports: boolean
  reportsError: string | null
  onRefreshReports: () => void
  fetchReportContent: (fileName: string) => Promise<string>
  saveReportContent: (fileName: string, content: string) => Promise<void>
  deleteReportContent: (fileName: string) => Promise<void>
}

interface DependencyCardModel {
  kind: Exclude<DialogKind, null>
  title: string
  icon: ReactNode
  people: Person[]
  selectedIds: string[]
  emptyMessage: string
  addLabel: string
  onToggle: (id: string, checked: boolean) => void
  selectionHint?: string
}

// Versioning status of a report's document, used to render the draft/versioned indicator.
type ReportDocumentStatus = {
  isVersioned: boolean
  versionNumber: number
}

type SavedDocumentForExport = {
  fileName: string
  customer: string
  description: string
  version: number
  author: string
  projectManager: string
}

// Snapshot of the last saved state for the selected report's document, used to detect edits.
type DocumentBaseline = {
  title: string
  description: string
  projectManager: string
  costumer: string
  authorIds: string[]
  costumersListIds: string[]
  markdownContent: string
}

function sameIdSet(left: string[], right: string[]): boolean {
  if (left.length !== right.length) {
    return false
  }

  const sortedLeft = [...left].sort()
  const sortedRight = [...right].sort()
  return sortedLeft.every((id, index) => id === sortedRight[index])
}

function DocumentDependenciesPage({
  reports,
  isLoadingReports,
  reportsError,
  onRefreshReports,
  fetchReportContent,
  saveReportContent,
  deleteReportContent,
}: DocumentDependenciesPageProps) {
  const { t } = useI18n()
  const { formatDateTime } = useDateTimeFormatter()
  const [authors, setAuthors] = useState<Person[]>([])
  const [customers, setCustomers] = useState<Person[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<UiMessage | null>(null)
  const [dialogKind, setDialogKind] = useState<DialogKind>(null)
  const [name, setName] = useState('')
  const [position, setPosition] = useState('')
  const [email, setEmail] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [deletingPersonId, setDeletingPersonId] = useState<string | null>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [projectManager, setProjectManager] = useState('')
  const [costumer, setCostumer] = useState('')
  // Author and Costumers list are multi-valued: the API only stores one authorId/costumersListId
  // per document row, so one document row is created per selected author x customer combination.
  const [authorIds, setAuthorIds] = useState<string[]>([])
  const [costumersListIds, setCostumersListIds] = useState<string[]>([])
  const [documentName, setDocumentName] = useState('')
  const [selectedReportName, setSelectedReportName] = useState('')
  const [markdownContent, setMarkdownContent] = useState('')
  const [isLoadingMarkdown, setIsLoadingMarkdown] = useState(false)
  const [markdownContentError, setMarkdownContentError] = useState<UiMessage | null>(null)
  const [isSavingDocument, setIsSavingDocument] = useState(false)
  const [documentNotice, setDocumentNotice] = useState<DocumentNotice | null>(null)
  const [savedDocumentForExport, setSavedDocumentForExport] = useState<SavedDocumentForExport | null>(null)
  const [isExportingPdf, setIsExportingPdf] = useState(false)
  const [pdfExportError, setPdfExportError] = useState<UiMessage | null>(null)
  const [baseline, setBaseline] = useState<DocumentBaseline | null>(null)
  const [isCheckingExistingDocument, setIsCheckingExistingDocument] = useState(false)
  const [isPreviewOpen, setIsPreviewOpen] = useState(false)
  const [isEditorOpen, setIsEditorOpen] = useState(false)
  const [viewMode, setViewMode] = useState<ReportViewMode>('edit')
  // Draft/versioned indicator per report, keyed by report file name.
  const [documentStatusByReport, setDocumentStatusByReport] = useState<Map<string, ReportDocumentStatus>>(new Map())
  const [deleteTargetReport, setDeleteTargetReport] = useState<string | null>(null)
  const [isDeletingReport, setIsDeletingReport] = useState(false)
  const [deleteReportError, setDeleteReportError] = useState<UiMessage | null>(null)
  // Base report names already saved as documents in the database (looked up before the disk listing).
  const [dbReportBaseNames, setDbReportBaseNames] = useState<string[]>([])
  const [isLoadingDbReportBaseNames, setIsLoadingDbReportBaseNames] = useState(true)
  const [reportPage, setReportPage] = useState(1)
  const [reportSearch, setReportSearch] = useState('')
  const [isDownloadingReports, setIsDownloadingReports] = useState(false)
  const [reportsDownloadNotice, setReportsDownloadNotice] = useState<{
    variant: 'warning' | 'info' | 'danger'
    message: UiMessage
  } | null>(null)
  const reportLoadSequence = useRef(0)

  async function downloadReports() {
    if (isDownloadingReports) return
    setIsDownloadingReports(true)
    setReportsDownloadNotice(null)
    try {
      const blob = await fetchReportsZip()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      try {
        link.href = url
        link.download = 'reports.zip'
        document.body.appendChild(link)
        link.click()
      } finally {
        link.remove()
        URL.revokeObjectURL(url)
      }
    } catch (downloadError) {
      const reason = downloadError instanceof ReportsDownloadError ? downloadError.reason : 'other'
      setReportsDownloadNotice({
        variant: reason === 'inProgress' ? 'warning' : reason === 'noReports' ? 'info' : 'danger',
        message: {
          key: reason === 'inProgress'
            ? 'reports.downloadInProgress'
            : reason === 'noReports'
              ? 'reports.downloadNoReports'
              : 'reports.downloadError',
        },
      })
    } finally {
      setIsDownloadingReports(false)
    }
  }

  async function loadDbReportBaseNames() {
    setIsLoadingDbReportBaseNames(true)
    try {
      setDbReportBaseNames(await fetchAllDocumentBaseNames())
    } catch {
      setDbReportBaseNames([])
    } finally {
      setIsLoadingDbReportBaseNames(false)
    }
  }

  // The reports list is resolved DB-first: every document already saved in the database is shown
  // even if its source file was removed from disk, then the disk listing fills in the rest (drafts).
  const mergedReports = useMemo(() => {
    const reportsByName = new Map<string, DocumentReport>()
    for (const baseName of dbReportBaseNames) {
      const name = `${baseName}.md`
      reportsByName.set(name, { name, createdAt: null })
    }
    for (const report of reports) {
      reportsByName.set(report.name, { name: report.name, createdAt: report.createdAt ?? reportsByName.get(report.name)?.createdAt ?? null })
    }
    return Array.from(reportsByName.values()).sort((left, right) => left.name.localeCompare(right.name))
  }, [dbReportBaseNames, reports])

  const reportPagination = useMemo(
    () => paginateReports(mergedReports, reportSearch, reportPage),
    [mergedReports, reportSearch, reportPage],
  )
  const { reports: paginatedReports, total: filteredReportCount, pageCount: reportPageCount, currentPage: currentReportPage } = reportPagination

  async function loadDependencies() {
    setIsLoading(true)
    try {
      const dependencies = await fetchDocumentDependencies()
      setAuthors(dependencies.authors)
      setCustomers(dependencies.customers)
      setError(null)
    } catch (loadError) {
      setError(toUiMessage(loadError, 'reports.couldNotLoadDependencies'))
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => { void loadDependencies() }, [])
  useEffect(() => { void loadDbReportBaseNames() }, [])

  useEffect(() => {
    if (reportPage > reportPageCount) {
      setReportPage(reportPageCount)
    }
  }, [reportPage, reportPageCount])

  // Keep the selection consistent if the report list changes (e.g. after "Delete all").
  useEffect(() => {
    if (selectedReportName && !mergedReports.some((report) => report.name === selectedReportName)) {
      void selectReport('')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mergedReports])

  // Determine, for every listed report, whether it is still a draft (no saved version yet)
  // or already versioned, so the list can render a visual indicator per item.
  useEffect(() => {
    let cancelled = false

    async function loadStatuses() {
      const statusEntries = await Promise.all(paginatedReports.map(async (report) => {
        const documentName = report.name.replace(/\.md$/i, '')
        try {
          const existingDocument = await fetchExistingDocument(documentName)
          return [report.name, {
            isVersioned: existingDocument !== null,
            versionNumber: existingDocument?.versionNumber ?? 0,
          }] as const
        } catch {
          return [report.name, { isVersioned: false, versionNumber: 0 }] as const
        }
      }))

      if (!cancelled) {
        setDocumentStatusByReport((previous) => {
          const next = new Map(previous)
          for (const [reportName, status] of statusEntries) {
            next.set(reportName, status)
          }
          return next
        })
      }
    }

    void loadStatuses()
    return () => { cancelled = true }
  }, [paginatedReports])

  function openDialog(kind: Exclude<DialogKind, null>) {
    setName(''); setPosition(''); setEmail(''); setDialogKind(kind)
  }

  function toggleAuthor(id: string, checked: boolean) {
    setAuthorIds((previousSelection) => (
      checked
        ? Array.from(new Set([...previousSelection, id]))
        : previousSelection.filter((item) => item !== id)
    ))
  }

  function toggleCostumersListEntry(id: string, checked: boolean) {
    setCostumersListIds((previousSelection) => (
      checked
        ? Array.from(new Set([...previousSelection, id]))
        : previousSelection.filter((item) => item !== id)
    ))
  }

  async function submit() {
    if (!dialogKind) return
    setIsSaving(true)
    try {
      await createPerson(dialogKind, { name, position, email })
      setDialogKind(null)
      await loadDependencies()
    } catch (saveError) {
      setError(toUiMessage(saveError, 'reports.couldNotSaveDependency'))
    } finally { setIsSaving(false) }
  }

  async function removePerson(kind: 'author' | 'customer', person: Person) {
    setDeletingPersonId(person.id)
    setError(null)
    try {
      await deletePerson(kind, person.id)
      await loadDependencies()
    } catch (deleteError) {
      setError(toUiMessage(deleteError, kind === 'author' ? 'reports.couldNotRemoveAuthor' : 'reports.couldNotRemoveCustomer'))
    } finally {
      setDeletingPersonId(null)
    }
  }

  async function submitDocument() {
    if (!title.trim() || !description.trim() || !projectManager.trim() || !costumer.trim() || authorIds.length === 0 || costumersListIds.length === 0 || !selectedReportName || !markdownContent.trim()) {
      setDocumentNotice({ variant: 'warning', message: { key: 'reports.completeFields' } })
      return
    }

    setIsSavingDocument(true)
    setDocumentNotice(null)
    setSavedDocumentForExport(null)
    setPdfExportError(null)
    try {
      // Keep the source report file in sync with the edited markdown before versioning it.
      await saveReportContent(selectedReportName, markdownContent)

      // One document row is created/updated per selected author x customer combo (all sharing
      // the base documentName + the same new version number).
      const nextVersion = await saveDocument({
        documentName,
        title: title.trim(),
        description: description.trim(),
        projectManager: projectManager.trim(),
        costumer: costumer.trim(),
        authorIds,
        costumersListIds,
        markdownContent,
      })
      const selectedAuthorNames = authors
        .filter((author) => authorIds.includes(author.id))
        .map((author) => author.name)
        .join(', ')
      setSavedDocumentForExport({
        fileName: selectedReportName,
        customer: costumer.trim(),
        description: description.trim(),
        version: nextVersion,
        author: selectedAuthorNames,
        projectManager: projectManager.trim(),
      })
      // The just-saved state becomes the new baseline, so Save disables again until the next edit.
      setBaseline({
        title: title.trim(),
        description: description.trim(),
        projectManager: projectManager.trim(),
        costumer: costumer.trim(),
        authorIds,
        costumersListIds,
        markdownContent,
      })
      setDocumentNotice({ variant: 'success', message: { key: 'reports.versionSaved', params: { version: nextVersion.toFixed(1) } } })
      // Flip the report's list indicator from "draft" to "versioned" immediately.
      setDocumentStatusByReport((previous) => {
        const next = new Map(previous)
        next.set(selectedReportName, { isVersioned: true, versionNumber: nextVersion })
        return next
      })
      // Once the content is versioned in the database, the raw file on disk is no longer needed.
      try {
        await deleteReportContent(selectedReportName)
      } catch (deleteError) {
        // Non-fatal: the document is already versioned even if the disk copy could not be removed.
        console.warn('Could not delete report file from disk after versioning:', deleteError)
      }
      await loadDbReportBaseNames()
      onRefreshReports()
    } catch (saveError) {
      setDocumentNotice({ variant: 'danger', message: toUiMessage(saveError, 'reports.couldNotSaveVersion') })
    } finally {
      setIsSavingDocument(false)
    }
  }

  // The report file may already be gone from disk after versioning, so the current markdown
  // content (from the DB / editor state) is submitted directly; the file name is the only key.
  async function exportSavedDocumentPdf() {
    if (!savedDocumentForExport) {
      return
    }

    setIsExportingPdf(true)
    setPdfExportError(null)
    try {
      const pdfBlob = await fetchReportPdf(
        savedDocumentForExport.fileName,
        markdownContent,
        savedDocumentForExport.version,
      )
      const downloadUrl = URL.createObjectURL(pdfBlob)
      const downloadLink = document.createElement('a')
      downloadLink.href = downloadUrl
      downloadLink.download = savedDocumentForExport.fileName.replace(/\.md$/i, '.pdf')
      document.body.appendChild(downloadLink)
      downloadLink.click()
      downloadLink.remove()
      URL.revokeObjectURL(downloadUrl)
    } catch (exportError) {
      setPdfExportError(toUiMessage(exportError, 'reports.couldNotExportPdf'))
    } finally {
      setIsExportingPdf(false)
    }
  }

  function downloadMarkdown() {
    if (!selectedReportName) {
      return
    }

    const markdownBlob = new Blob([markdownContent], { type: 'text/markdown;charset=utf-8' })
    const downloadUrl = URL.createObjectURL(markdownBlob)
    const downloadLink = document.createElement('a')
    downloadLink.href = downloadUrl
    downloadLink.download = selectedReportName
    document.body.appendChild(downloadLink)
    downloadLink.click()
    downloadLink.remove()
    URL.revokeObjectURL(downloadUrl)
  }

  function requestDeleteReport(reportName: string) {
    setDeleteReportError(null)
    setDeleteTargetReport(reportName)
  }

  async function confirmDeleteReport() {
    if (!deleteTargetReport) {
      return
    }

    const reportName = deleteTargetReport
    setIsDeletingReport(true)
    setDeleteReportError(null)
    try {
      // Both APIs are always triggered: removing the DB document (no-op if never versioned)
      // and removing the raw file from disk.
      await deleteDocument(reportName.replace(/\.md$/i, ''))
      await deleteReportContent(reportName)

      setDocumentStatusByReport((previous) => {
        const next = new Map(previous)
        next.delete(reportName)
        return next
      })

      if (selectedReportName === reportName) {
        await selectReport('')
      }

      setDeleteTargetReport(null)
      await loadDbReportBaseNames()
      onRefreshReports()
    } catch (deleteError) {
      setDeleteReportError(toUiMessage(deleteError, 'reports.couldNotDelete'))
    } finally {
      setIsDeletingReport(false)
    }
  }

  async function handleReportSelection(reportName: string) {
    if (!selectedReportName || reportName === selectedReportName) {
      await selectReport(reportName)
      return
    }

    if (!isDirty) {
      await selectReport(reportName)
      return
    }

    if (window.confirm(t('reports.switchReportWarning'))) {
      await selectReport(reportName)
    }
  }

  async function selectReport(reportName: string) {
    const loadSequence = ++reportLoadSequence.current
    setSelectedReportName(reportName)
    setMarkdownContent('')
    setMarkdownContentError(null)
    setSavedDocumentForExport(null)
    setPdfExportError(null)
    setDocumentNotice(null)
    setBaseline(null)
    setIsPreviewOpen(false)
    setViewMode('edit')

    if (!reportName) {
      setDocumentName('')
      setTitle('')
      setDescription('')
      setProjectManager('')
      setCostumer('')
      setAuthorIds([])
      setCostumersListIds([])
      return
    }

    // The report file name (without extension) is the document's unique identity
    // (documentName, PK/UK) and is also used as the default title.
    const derivedDocumentName = reportName.replace(/\.md$/i, '')
    setDocumentName(derivedDocumentName)
    setTitle(derivedDocumentName)
    setDescription('')
    setIsLoadingMarkdown(true)
    setIsCheckingExistingDocument(true)

    try {
      // The raw file may already have been removed from disk once a document is versioned
      // (see submitDocument), so a content fetch failure alone should not be treated as fatal.
      const [content, existingDocument] = await Promise.all([
        fetchReportContent(reportName).catch(() => null),
        fetchExistingDocument(derivedDocumentName),
      ])

      if (loadSequence !== reportLoadSequence.current) {
        return
      }

      if (existingDocument) {
        setTitle(existingDocument.title || derivedDocumentName)
        setDescription(existingDocument.description)
        setProjectManager(existingDocument.projectManager)
        setCostumer(existingDocument.costumer)
        setAuthorIds(existingDocument.authorIds)
        setCostumersListIds(existingDocument.costumersListIds)
        const loadedMarkdown = existingDocument.markdownContent || content || ''
        setMarkdownContent(loadedMarkdown)
        setBaseline({
          title: existingDocument.title || derivedDocumentName,
          description: existingDocument.description,
          projectManager: existingDocument.projectManager,
          costumer: existingDocument.costumer,
          authorIds: existingDocument.authorIds,
          costumersListIds: existingDocument.costumersListIds,
          markdownContent: loadedMarkdown,
        })
        // Already-saved documents can be exported right away, without requiring a fresh save.
        setSavedDocumentForExport({
          fileName: reportName,
          customer: existingDocument.costumer,
          description: existingDocument.description || existingDocument.title || derivedDocumentName,
          version: existingDocument.versionNumber,
          author: authors
            .filter((author) => existingDocument.authorIds.includes(author.id))
            .map((author) => author.name)
            .join(', '),
          projectManager: existingDocument.projectManager,
        })
      } else if (content === null) {
        throw new LocalizedError('reports.couldNotLoadContent')
      } else {
        setProjectManager('')
        setCostumer('')
        setAuthorIds([])
        setCostumersListIds([])
        setMarkdownContent(content)
      }
    } catch (loadError) {
      if (loadSequence === reportLoadSequence.current) {
        setMarkdownContentError(toUiMessage(loadError, 'reports.couldNotLoadContent'))
      }
    } finally {
      if (loadSequence === reportLoadSequence.current) {
        setIsLoadingMarkdown(false)
        setIsCheckingExistingDocument(false)
      }
    }
  }

  const selectedAuthorCount = authors.filter((author) => authorIds.includes(author.id)).length
  const selectedCustomerCount = customers.filter((customer) => costumersListIds.includes(customer.id)).length

  const cards: DependencyCardModel[] = [
    {
      kind: 'author',
      title: t('reports.authorsCount', { count: selectedAuthorCount }),
      icon: <UserIcon className="section-title-icon" />,
      people: authors,
      selectedIds: authorIds,
      emptyMessage: t('reports.noAuthors'),
      addLabel: t('reports.addAuthor'),
      onToggle: toggleAuthor,
    },
    {
      kind: 'customer',
      title: t('reports.customersCount', { count: selectedCustomerCount }),
      icon: <UsersIcon className="section-title-icon" />,
      people: customers,
      selectedIds: costumersListIds,
      emptyMessage: t('reports.noCustomers'),
      addLabel: t('reports.addCustomer'),
      onToggle: toggleCostumersListEntry,
      selectionHint: t('reports.selectCustomers'),
    },
  ]

  const isReportListLoading = isLoadingReports || isLoadingDbReportBaseNames

  // Save is only relevant once something differs from the last loaded/saved state.
  const isDirty = !baseline
    || baseline.title !== title.trim()
    || baseline.description !== description.trim()
    || baseline.projectManager !== projectManager.trim()
    || baseline.costumer !== costumer.trim()
    || !sameIdSet(baseline.authorIds, authorIds)
    || !sameIdSet(baseline.costumersListIds, costumersListIds)
    || baseline.markdownContent !== markdownContent

  // "Reset changes" restores the document metadata to the last saved version, or to the
  // initial draft values. Markdown content is autosaved to disk, so it is left untouched.
  const metadataResetTarget = baseline ?? {
    title: selectedReportName.replace(/\.md$/i, ''),
    description: '',
    projectManager: '',
    costumer: '',
    authorIds: [] as string[],
    costumersListIds: [] as string[],
  }
  const hasMetadataChanges = selectedReportName !== '' && (
    metadataResetTarget.title !== title
    || metadataResetTarget.description !== description
    || metadataResetTarget.projectManager !== projectManager
    || metadataResetTarget.costumer !== costumer
    || !sameIdSet(metadataResetTarget.authorIds, authorIds)
    || !sameIdSet(metadataResetTarget.costumersListIds, costumersListIds)
  )

  function resetChanges() {
    setTitle(metadataResetTarget.title)
    setDescription(metadataResetTarget.description)
    setProjectManager(metadataResetTarget.projectManager)
    setCostumer(metadataResetTarget.costumer)
    setAuthorIds(metadataResetTarget.authorIds)
    setCostumersListIds(metadataResetTarget.costumersListIds)
    setDocumentNotice(null)
  }

  const selectedDocumentStatus = documentStatusByReport.get(selectedReportName)
  const isEditorReady = selectedReportName !== '' && !isLoadingMarkdown

  function renderStatusLabel(reportName: string) {
    const status = documentStatusByReport.get(reportName)
    if (status?.isVersioned) {
      return (
        <Label isCompact color="green" icon={<CheckCircleIcon />}>
          {t('reports.versioned', { version: status.versionNumber.toFixed(1) })}
        </Label>
      )
    }
    return (
      <Label isCompact color="yellow" icon={<PencilAltIcon />}>
        {t('reports.draft')}
      </Label>
    )
  }

  function renderPeopleCard(card: DependencyCardModel) {
    const headingId = `document-${card.kind}-heading`

    return (
      <Card isCompact className="report-people-card" aria-labelledby={headingId}>
        <CardHeader
          actions={{
            hasNoOffset: true,
            actions: (
              <Button variant="secondary" size="sm" icon={<PlusIcon />} onClick={() => openDialog(card.kind)}>
                {card.addLabel}
              </Button>
            ),
          }}
        >
          <CardTitle>
            <Title headingLevel="h3" size="md" id={headingId}>
              <span className="section-title report-people-card__title">
                {card.icon}
                <span>
                  {card.title}
                  <span className="pf-v6-c-form__label-required" aria-hidden="true"> *</span>
                </span>
              </span>
            </Title>
          </CardTitle>
        </CardHeader>
        <CardBody>
          {isLoading ? <SkeletonList label={t('common.loading')} rows={3} /> : null}
          {!isLoading && card.people.length === 0 ? (
            <EmptyState variant="xs" className="report-people-empty" headingLevel="h4" titleText={card.emptyMessage} />
          ) : null}
          {!isLoading && card.people.length > 0 ? (
            <>
              <ul className="report-people-list" aria-labelledby={headingId}>
                {card.people.map((person) => (
                  <li key={person.id}>
                    <Checkbox
                      id={card.kind === 'author' ? `document-author-${person.id}` : `document-costumers-list-${person.id}`}
                      label={person.name}
                      isChecked={card.selectedIds.includes(person.id)}
                      onChange={(_event, checked) => card.onToggle(person.id, checked)}
                    />
                    <Tooltip content={t('reports.removePerson', { name: person.name })}>
                      <Button
                        variant="plain"
                        size="sm"
                        aria-label={t('reports.removePerson', { name: person.name })}
                        icon={<TrashIcon />}
                        onClick={() => void removePerson(card.kind, person)}
                        isDisabled={deletingPersonId !== null}
                        isLoading={deletingPersonId === person.id}
                      />
                    </Tooltip>
                  </li>
                ))}
              </ul>
              {card.selectionHint ? (
                <HelperText className="report-people-hint">
                  <HelperTextItem>{card.selectionHint}</HelperTextItem>
                </HelperText>
              ) : null}
            </>
          ) : null}
        </CardBody>
      </Card>
    )
  }

  function renderReportList() {
    if (isReportListLoading) {
      return <SkeletonList label={t('reports.loadingReports')} rows={5} />
    }

    if (mergedReports.length === 0 || filteredReportCount === 0) {
      return (
        <EmptyState
          variant="sm"
          headingLevel="h3"
          icon={FileAltIcon}
          titleText={mergedReports.length === 0 ? t('reports.noReports') : t('reports.noSearchResults')}
        />
      )
    }

    return (
      <DataList
        isCompact
        className="reports-data-list"
        aria-label={t('reports.reportFiles')}
        selectedDataListItemId={selectedReportName}
        onSelectDataListItem={(_event, id) => { void handleReportSelection(id) }}
      >
        {paginatedReports.map((report, index) => {
          const labelId = `report-item-${index}-name`
          return (
            <DataListItem key={report.name} id={report.name} aria-labelledby={labelId}>
              <DataListItemRow>
                <DataListItemCells
                  dataListCells={[
                    <DataListCell key="report">
                      <Flex direction={{ default: 'column' }} spaceItems={{ default: 'spaceItemsXs' }}>
                        <Flex
                          spaceItems={{ default: 'spaceItemsSm' }}
                          alignItems={{ default: 'alignItemsCenter' }}
                          flexWrap={{ default: 'nowrap' }}
                        >
                          <FileAltIcon className="section-title-icon" aria-hidden="true" />
                          <span id={labelId} className="reports-data-list__name">
                            <Truncate content={report.name} />
                          </span>
                        </Flex>
                        <Flex spaceItems={{ default: 'spaceItemsSm' }} alignItems={{ default: 'alignItemsCenter' }}>
                          {report.createdAt ? (
                            <FlexItem>
                              <Tooltip content={report.createdAt}>
                                <time className="reports-data-list__date" dateTime={report.createdAt} tabIndex={0}>
                                  {formatDateTime(report.createdAt, undefined, report.createdAt)}
                                </time>
                              </Tooltip>
                            </FlexItem>
                          ) : null}
                          <FlexItem>{renderStatusLabel(report.name)}</FlexItem>
                        </Flex>
                      </Flex>
                    </DataListCell>,
                  ]}
                />
                <DataListAction
                  id={`report-item-${index}-actions`}
                  aria-labelledby={`report-item-${index}-actions ${labelId}`}
                  aria-label={t('reports.deleteReport')}
                >
                  <Tooltip content={t('reports.deleteReport')}>
                    <Button
                      variant="plain"
                      aria-label={`${t('reports.deleteReport')} ${report.name}`}
                      icon={<TrashIcon />}
                      onClick={(event) => { event.stopPropagation(); requestDeleteReport(report.name) }}
                    />
                  </Tooltip>
                </DataListAction>
              </DataListItemRow>
            </DataListItem>
          )
        })}
      </DataList>
    )
  }

  return <PageSection>
    {error ? (
      <Alert isInline variant="danger" title={t('reports.dependencyError')} className="reports-page-alert">
        {formatUiMessage(error, t)}
      </Alert>
    ) : null}
    <Grid hasGutter>
      <GridItem md={4}>
        <Card isFullHeight className="reports-list-card">
          <CardHeader
            actions={{
              hasNoOffset: true,
              actions: (
                <Tooltip content={t('common.refresh')}>
                  <Button
                    type="button"
                    variant="plain"
                    icon={<SyncAltIcon />}
                    aria-label={t('common.refresh')}
                    onClick={onRefreshReports}
                    isDisabled={isReportListLoading}
                  />
                </Tooltip>
              ),
            }}
          >
            <CardTitle>
              <Title headingLevel="h2" size="lg">
                <span className="section-title"><FileInvoiceIcon className="section-title-icon" />{t('reports.generatedReports')}</span>
              </Title>
            </CardTitle>
            <Content component="p" className="card-subtitle" aria-live="polite">
              {t('reports.paginationCount', { count: mergedReports.length })}
            </Content>
          </CardHeader>
          <CardBody className="reports-list-card__body">
            {reportsDownloadNotice ? (
              <Alert isInline variant={reportsDownloadNotice.variant} title={formatUiMessage(reportsDownloadNotice.message, t)} />
            ) : null}
            {reportsError ? <Alert isInline variant="warning" title={t('reports.couldNotLoadReports')}>{reportsError}</Alert> : null}
            {deleteReportError ? (
              <Alert isInline variant="danger" title={t('reports.couldNotDeleteTitle')}>{formatUiMessage(deleteReportError, t)}</Alert>
            ) : null}
            <SearchInput
              aria-label={t('reports.search')}
              placeholder={t('reports.search')}
              value={reportSearch}
              onChange={(_event, value) => {
                setReportSearch(value)
                setReportPage(1)
              }}
              onClear={() => {
                setReportSearch('')
                setReportPage(1)
              }}
            />
            <div className="reports-list-toolbar">
              {!isReportListLoading && filteredReportCount > 0 ? (
                <Pagination
                  className="reports-pagination"
                  variant={PaginationVariant.top}
                  isCompact
                  itemCount={filteredReportCount}
                  perPage={REPORTS_PER_PAGE}
                  page={currentReportPage}
                  perPageOptions={[]}
                  onSetPage={(_event, page) => setReportPage(page)}
                  titles={{
                    items: t('reports.paginationItems'),
                    itemsPerPage: t('reports.paginationItemsPerPage'),
                    ofWord: t('reports.paginationOf'),
                    page: t('reports.paginationPage'),
                    pages: t('reports.paginationPages'),
                    paginationAriaLabel: t('reports.paginationLabel'),
                    perPageSuffix: t('reports.paginationPerPageSuffix'),
                    currPageAriaLabel: t('reports.paginationCurrentPage'),
                    toFirstPageAriaLabel: t('reports.paginationFirstPage'),
                    toPreviousPageAriaLabel: t('reports.paginationPreviousPage'),
                    toNextPageAriaLabel: t('reports.paginationNextPage'),
                    toLastPageAriaLabel: t('reports.paginationLastPage'),
                  }}
                />
              ) : <span />}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={<DownloadIcon />}
                onClick={() => void downloadReports()}
                isDisabled={isDownloadingReports}
                isLoading={isDownloadingReports}
              >
                {t('reports.downloadAll')}
              </Button>
            </div>
            {renderReportList()}
          </CardBody>
        </Card>
      </GridItem>
      <GridItem md={8}>
        <Card isFullHeight className="report-detail-card" aria-live="polite">
          {selectedReportName ? (
            <CardHeader
              actions={{
                hasNoOffset: true,
                actions: (
                  <Flex
                    spaceItems={{ default: 'spaceItemsSm' }}
                    alignItems={{ default: 'alignItemsCenter' }}
                    flexWrap={{ default: 'wrap', xl: 'nowrap' }}
                  >
                    <ToggleGroup isCompact aria-label={t('reports.viewMode')}>
                      <ToggleGroupItem
                        buttonId="report-view-mode-edit"
                        icon={<PencilAltIcon />}
                        text={t('reports.editMetadata')}
                        isSelected={viewMode === 'edit'}
                        isDisabled={!isEditorReady}
                        onChange={() => setViewMode('edit')}
                      />
                      <ToggleGroupItem
                        buttonId="report-view-mode-preview"
                        icon={<EyeIcon />}
                        text={t('reports.previewReport')}
                        isSelected={viewMode === 'preview'}
                        isDisabled={!isEditorReady}
                        onChange={() => setViewMode('preview')}
                      />
                    </ToggleGroup>
                    <Button
                      type="button"
                      variant="secondary"
                      icon={<DownloadIcon />}
                      onClick={downloadMarkdown}
                      isDisabled={!isEditorReady}
                    >
                      {t('reports.download')}
                    </Button>
                  </Flex>
                ),
              }}
            >
              <Flex
                spaceItems={{ default: 'spaceItemsSm' }}
                alignItems={{ default: 'alignItemsCenter' }}
                flexWrap={{ default: 'nowrap' }}
                className="report-detail-card__title"
              >
                <CardTitle>
                  <Title headingLevel="h2" size="lg"><Truncate content={selectedReportName} /></Title>
                </CardTitle>
                <FlexItem>{renderStatusLabel(selectedReportName)}</FlexItem>
              </Flex>
            </CardHeader>
          ) : null}
          <CardBody className={selectedReportName ? 'report-detail-card__body' : 'report-detail-card__body report-detail-card__body--empty'}>
            {!selectedReportName && !isLoadingMarkdown ? (
              <EmptyState headingLevel="h3" icon={FileAltIcon} titleText={t('reports.selectReport')}>
                <EmptyStateBody>{t('reports.chooseReport')}</EmptyStateBody>
              </EmptyState>
            ) : null}
            {isLoadingMarkdown ? <SkeletonList label={t('reports.loadingReport')} rows={8} /> : null}
            {markdownContentError ? (
              <Alert isInline variant="danger" title={t('reports.couldNotLoadTitle')}>{formatUiMessage(markdownContentError, t)}</Alert>
            ) : null}
            {isEditorReady ? (
              <>
                <Alert isInline variant="info" title={t('reports.versionHelp')}>
                  {selectedDocumentStatus?.isVersioned
                    ? t('reports.documentExists', { version: selectedDocumentStatus.versionNumber.toFixed(1) })
                    : null}
                </Alert>
                {documentNotice ? (
                  <Alert isInline variant={documentNotice.variant} title={formatUiMessage(documentNotice.message, t)} />
                ) : null}
                {pdfExportError ? (
                  <Alert isInline variant="danger" title={t('reports.couldNotExportTitle')}>{formatUiMessage(pdfExportError, t)}</Alert>
                ) : null}
                <Form
                  id="document-control-form"
                  hidden={viewMode !== 'edit'}
                  onSubmit={(event) => { event.preventDefault(); void submitDocument() }}
                >
                  <Grid hasGutter md={6}>
                    <GridItem>
                      <FormGroup label={t('reports.documentTitle')} isRequired fieldId="document-title">
                        <TextInput id="document-title" value={title} onChange={(_event, value) => setTitle(value)} />
                      </FormGroup>
                    </GridItem>
                    <GridItem>
                      <FormGroup label={t('reports.documentName')} fieldId="document-name">
                        <TextInput
                          id="document-name"
                          value={documentName}
                          readOnlyVariant="default"
                          aria-describedby="document-name-helper"
                        />
                        <FormHelperText>
                          <HelperText id="document-name-helper">
                            <HelperTextItem>{t('reports.documentNameHelp')}</HelperTextItem>
                          </HelperText>
                        </FormHelperText>
                      </FormGroup>
                    </GridItem>
                    <GridItem md={12}>
                      <FormGroup label={t('reports.description')} isRequired fieldId="document-description">
                        <TextArea
                          id="document-description"
                          rows={3}
                          resizeOrientation="vertical"
                          value={description}
                          onChange={(_event, value) => setDescription(value)}
                        />
                      </FormGroup>
                    </GridItem>
                    <GridItem>
                      <FormGroup label={t('reports.projectManager')} isRequired fieldId="document-project-manager">
                        <TextInput id="document-project-manager" value={projectManager} onChange={(_event, value) => setProjectManager(value)} />
                      </FormGroup>
                    </GridItem>
                    <GridItem>
                      <FormGroup label={t('reports.customer')} isRequired fieldId="document-costumer">
                        <TextInput id="document-costumer" value={costumer} onChange={(_event, value) => setCostumer(value)} />
                      </FormGroup>
                    </GridItem>
                    {cards.map((card) => <GridItem key={card.kind}>{renderPeopleCard(card)}</GridItem>)}
                  </Grid>
                </Form>
                {viewMode === 'preview' ? (
                  <section className="report-preview-pane" aria-label={t('reports.reportPreview')}>
                    <div className="report-preview-pane__toolbar">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        icon={<PencilAltIcon />}
                        isDisabled={isSavingDocument}
                        onClick={() => setIsEditorOpen(true)}
                      >
                        {t('reports.editContent')}
                      </Button>
                    </div>
                    <div className="report-preview-pane__viewer">
                      <MarkdownViewer content={markdownContent} />
                    </div>
                  </section>
                ) : null}
              </>
            ) : null}
          </CardBody>
          {isEditorReady ? (
            <CardFooter>
              <ActionGroup className="report-detail-card__actions">
                <Button
                  type="submit"
                  form="document-control-form"
                  variant="primary"
                  isLoading={isSavingDocument}
                  isDisabled={isSavingDocument || isCheckingExistingDocument || !isDirty}
                >
                  {t('reports.saveDocument')}
                </Button>
                {savedDocumentForExport ? (
                  <Button
                    type="button"
                    variant="secondary"
                    icon={<FilePdfIcon />}
                    onClick={() => void exportSavedDocumentPdf()}
                    isLoading={isExportingPdf}
                  >
                    {t('reports.exportPdf')}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="link"
                  onClick={resetChanges}
                  isDisabled={isSavingDocument || !hasMetadataChanges}
                >
                  {t('reports.resetChanges')}
                </Button>
              </ActionGroup>
            </CardFooter>
          ) : null}
        </Card>
      </GridItem>
    </Grid>
    {isEditorOpen && selectedReportName ? (
      <ReportMarkdownEditor
        key={selectedReportName}
        isOpen={!isPreviewOpen}
        fileName={selectedReportName}
        content={markdownContent}
        onChange={setMarkdownContent}
        saveContent={saveReportContent}
        onPreview={() => setIsPreviewOpen(true)}
        onClose={() => setIsEditorOpen(false)}
      />
    ) : null}
    <Modal
      className="report-preview-modal"
      width="min(76rem, 94vw)"
      isOpen={isPreviewOpen}
      onClose={() => setIsPreviewOpen(false)}
    >
      <ModalHeader title={selectedReportName || t('reports.reportPreview')} labelId="report-preview-modal-title" />
      <ModalBody id="report-preview-modal-description">
        <MarkdownViewer content={markdownContent} />
      </ModalBody>
      <ModalFooter>
        <Button variant="link" onClick={() => setIsPreviewOpen(false)}>{t('common.close')}</Button>
      </ModalFooter>
    </Modal>
    <Modal variant={ModalVariant.medium} isOpen={dialogKind !== null} onClose={() => setDialogKind(null)}>
      <ModalHeader title={dialogKind === 'author' ? t('reports.addAuthor') : dialogKind === 'customer' ? t('reports.addCustomer') : ''} />
      <ModalBody><Form>
        <FormGroup label={t('common.name')} isRequired><TextInput value={name} onChange={(_event, value) => setName(value)} /></FormGroup><FormGroup label={t('common.position')}><TextInput value={position} onChange={(_event, value) => setPosition(value)} /></FormGroup><FormGroup label={t('common.email')}><TextInput value={email} onChange={(_event, value) => setEmail(value)} /></FormGroup>
      </Form></ModalBody>
      <ModalFooter><Button variant="primary" onClick={() => void submit()} isLoading={isSaving}>{t('common.save')}</Button><Button variant="link" onClick={() => setDialogKind(null)}>{t('common.cancel')}</Button></ModalFooter>
    </Modal>
    <Modal
      variant={ModalVariant.small}
      isOpen={deleteTargetReport !== null}
      onClose={() => { if (!isDeletingReport) { setDeleteTargetReport(null) } }}
    >
      <ModalHeader
        title={t('common.confirmActionTitle')}
        titleIconVariant="danger"
        labelId="delete-report-modal-title"
      />
      <ModalBody id="delete-report-modal-description">
        {t('reports.deleteModalBefore')}{' '}
        <strong>{deleteTargetReport}</strong>
        {documentStatusByReport.get(deleteTargetReport ?? '')?.isVersioned
          ? t('reports.deleteModalAfterVersioned')
          : t('reports.deleteModalAfterPlain')}
      </ModalBody>
      <ModalFooter>
        <Button variant="danger" onClick={() => void confirmDeleteReport()} isLoading={isDeletingReport}>
          {t('common.yesDelete')}
        </Button>
        <Button variant="link" onClick={() => setDeleteTargetReport(null)} isDisabled={isDeletingReport}>
          {t('common.cancel')}
        </Button>
      </ModalFooter>
    </Modal>
  </PageSection>

}

export default DocumentDependenciesPage
