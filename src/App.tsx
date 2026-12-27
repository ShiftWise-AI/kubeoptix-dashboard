import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import {
  ActionList,
  ActionListItem,
  Alert,
  Button,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  CardTitle,
  Content,
  Flex,
  FlexItem,
  Form,
  Grid,
  GridItem,
  Label,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalVariant,
  Page,
  PageSection,
  Progress,
  Spinner,
  Title,
  TreeView,
} from '@patternfly/react-core'
import type { TreeViewDataItem } from '@patternfly/react-core'
import {
  ArrowRightIcon,
  CpuIcon,
  DownloadIcon,
  ExclamationTriangleIcon,
  FileAltIcon,
  FolderIcon,
  FolderOpenIcon,
  MagicIcon,
  PlayIcon,
  TrashIcon,
} from '@patternfly/react-icons'
import ConfigurationsPage from './ConfigurationsPage'
import DocumentDependenciesPage from './DocumentDependenciesPage'
import type { DocumentReport } from './DocumentDependenciesPage'
import { EmptyListState, SkeletonList } from './components/ListStates'
import dashboardLogo from '../image/logo.png'
import {
  fetchSystemSettings,
  getLlmProviderDisplay,
  updateSystemSettings,
  type Language,
  type LlmProviderDisplay,
  type SystemSettings,
} from './services/settingsService'
import { useI18n, type TranslationKey } from './i18n'
import {
  ANALYZER_ASSESSMENT_NAMESPACES_PATH,
  ANALYZER_REPORT_FILES_PATH,
  ANALYZER_STATUS_PATH,
  CORE_AI_REPORTS_PATH,
  getApiPath,
} from './config/api'
import { ApiRequestError, executeRequest } from './services/httpClient'
import { runAnalysis, type AnalysisMode } from './services/analysisService'
import { fetchAuthSession, logout, type AuthSession } from './services/authService'
import {
  downloadAssessment,
  fetchCollectionStatus,
  getAssessmentDownloadErrorKey,
  getCollectionErrorKey,
  getCollectionFailureKey,
  isAssessmentCollectionRunning,
  mergeNamespaceCollectionStatuses,
  settleNamespaceCollectionStatuses,
  type NamespaceCollectionState,
} from './services/harvesterService'
import { isAssessmentFilesAccessDisabled } from './assessmentFilesState'
import { formatUiMessage, hasMessageKey, LocalizedError, toUiMessage, type UiMessage } from './utils/uiMessage'
import { useColorScheme } from './theme/colorScheme'
import { AppMasthead } from './components/shell/AppMasthead'
import { AppSidebar } from './components/shell/AppSidebar'
import { WorkflowStepper, type WorkflowStep } from './components/shell/WorkflowStepper'
import { NamespaceSelector } from './components/namespaces/NamespaceSelector'
import type { MenuKey } from './components/shell/types'
import { groupReportFiles } from './reportGrouping'
import anthropicLogo from '@lobehub/icons-static-svg/icons/anthropic.svg'
import azureLogo from '@lobehub/icons-static-svg/icons/azure.svg'
import cursorLogo from '@lobehub/icons-static-svg/icons/cursor.svg'
import geminiLogo from '@lobehub/icons-static-svg/icons/gemini.svg'
import openaiLogo from '@lobehub/icons-static-svg/icons/openai.svg'
import xaiLogo from '@lobehub/icons-static-svg/icons/xai.svg'


type ApiResponseState = {
  pending: boolean
  statusCode: number | null
  payload: unknown
  error: UiMessage | null
}

type AnalyzerReportFile = {
  name: string
  createdAt: string | null
  appendixFileNames?: string[]
  assetFileNames?: string[]
}

type SystemSettingsState =
  | { status: 'loading' }
  | { status: 'error'; error: UiMessage }
  | { status: 'ready'; settings: SystemSettings | null }

const MESSAGE_DISMISS_DELAY_MS = 10_000

function useAutoDismissMessage(message: UiMessage | string | null, clearMessage: () => void) {
  const clearMessageRef = useRef(clearMessage)
  clearMessageRef.current = clearMessage

  useEffect(() => {
    if (!message) {
      return
    }

    const timeoutId = window.setTimeout(() => clearMessageRef.current(), MESSAGE_DISMISS_DELAY_MS)
    return () => window.clearTimeout(timeoutId)
  }, [message])
}

const HARVESTER_COLLECT_PATH = getApiPath('harvester', '/collect')
const HARVESTER_CLEANUP_PATH = getApiPath('harvester', '/assessment')
const HARVESTER_ASSESSMENT_PATH = getApiPath('harvester', '/assessment')
const HARVESTER_NAMESPACES_PATH = getApiPath('harvester', '/namespaces')
const REPORTER_API_PATH = '/api/reporter'

function getReporterReportPath(fileName: string): string {
  return `${REPORTER_API_PATH}/report/${encodeURIComponent(fileName)}`
}

const initialResponseState = (): ApiResponseState => ({
  pending: false,
  statusCode: null,
  payload: null,
  error: null,
})

function normalizeNamespacesResponse(payload: unknown): string[] {
  function normalizeArray(values: unknown[]): string[] {
    const parsed = values
      .map((item) => {
        if (typeof item === 'string') {
          return item
        }

        if (typeof item === 'object' && item !== null) {
          const candidate = item as Record<string, unknown>
          if (typeof candidate.name === 'string') {
            return candidate.name
          }
          if (typeof candidate.namespace === 'string') {
            return candidate.namespace
          }
          if (typeof candidate.folder === 'string') {
            return candidate.folder
          }
        }

        return null
      })
      .filter((item): item is string => Boolean(item))

    return Array.from(new Set(parsed)).sort()
  }

  if (Array.isArray(payload)) {
    return normalizeArray(payload)
  }

  if (typeof payload !== 'object' || payload === null) {
    return []
  }

  const candidateKeys = ['namespaces', 'folders', 'items', 'data']

  for (const key of candidateKeys) {
    const value = (payload as Record<string, unknown>)[key]
    if (Array.isArray(value)) {
      return normalizeArray(value)
    }

    if (typeof value === 'string') {
      return value
        .split(/[\s,]+/)
        .map((item) => item.trim())
        .filter(Boolean)
        .sort()
    }
  }

  return []
}

function normalizeCollectionProgress(payload: unknown): number {
  const rawProgress = typeof payload === 'number' ? payload : Number(payload)

  if (!Number.isFinite(rawProgress)) {
    throw new LocalizedError('harvester.invalidProgress')
  }

  return Math.min(100, Math.max(0, rawProgress))
}

function normalizeProgressResponse(payload: unknown): number {
  if (typeof payload === 'object' && payload !== null && 'progress' in payload) {
    return normalizeCollectionProgress((payload as Record<string, unknown>).progress)
  }

  return normalizeCollectionProgress(payload)
}

// core-ai status responses may include the file currently being analyzed (current_file).
function extractCurrentFile(payload: unknown): string | null {
  if (typeof payload !== 'object' || payload === null) {
    return null
  }

  const currentFile = (payload as Record<string, unknown>).current_file
  return typeof currentFile === 'string' && currentFile.trim() ? currentFile : null
}

function extractFileProgress(payload: unknown): { processed: number; total: number } {
  if (typeof payload !== 'object' || payload === null) {
    return { processed: 0, total: 0 }
  }

  const value = payload as Record<string, unknown>
  const processed = typeof value.files_processed === 'number' ? value.files_processed : 0
  const total = typeof value.files_total === 'number' ? value.files_total : 0
  return {
    processed: Math.max(0, Math.floor(processed)),
    total: Math.max(0, Math.floor(total)),
  }
}

function normalizeAssessmentTree(payload: unknown, parentPath = ''): TreeViewDataItem {
  if (typeof payload !== 'object' || payload === null) {
    throw new LocalizedError('harvester.invalidFileTree')
  }

  const node = payload as Record<string, unknown>
  if (typeof node.name !== 'string' || (node.type !== 'directory' && node.type !== 'file')) {
    throw new LocalizedError('harvester.invalidFileTreeNode')
  }

  const path = `${parentPath}/${node.name}`
  const isDirectory = node.type === 'directory'
  const children = Array.isArray(node.children)
    ? node.children.map((child) => normalizeAssessmentTree(child, path))
    : []

  return {
    id: path,
    name: node.name,
    icon: isDirectory ? <FolderIcon /> : <FileAltIcon />,
    expandedIcon: isDirectory ? <FolderOpenIcon /> : undefined,
    children: isDirectory ? children : undefined,
    defaultExpanded: parentPath === '',
  }
}

function normalizeAnalyzerReports(payload: unknown): AnalyzerReportFile[] {
  function normalizeEntry(entry: unknown): AnalyzerReportFile | null {
    if (typeof entry === 'string') {
      return { name: entry, createdAt: null }
    }

    if (typeof entry !== 'object' || entry === null) {
      return null
    }

    const candidate = entry as Record<string, unknown>
    if (typeof candidate.name !== 'string') {
      return null
    }

    return {
      name: candidate.name,
      createdAt: typeof candidate.created_at === 'string'
        ? candidate.created_at
        : typeof candidate.created_at_iso === 'string'
          ? candidate.created_at_iso
          : null,
    }
  }

  const filesSource = (() => {
    if (Array.isArray(payload)) {
      return payload
    }

    if (typeof payload !== 'object' || payload === null) {
      return []
    }

    const files = (payload as Record<string, unknown>).files
    return Array.isArray(files) ? files : []
  })()

  const files = filesSource
    .map((entry) => normalizeEntry(entry))
    .filter((entry): entry is AnalyzerReportFile => entry !== null)

  return groupReportFiles(files).map((report) => ({
    name: report.fileName,
    createdAt: report.createdAt,
    appendixFileNames: report.appendixFileNames,
    assetFileNames: report.assetFileNames,
  }))
}

async function fetchReportContent(fileName: string): Promise<string> {
  const response = await fetch(getReporterReportPath(fileName), {
    method: 'GET',
    headers: { Accept: 'text/markdown, text/plain' },
  })
  const text = await response.text()

  if (!response.ok) {
    if (response.status === 401 && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('kubeoptix-auth-expired'))
    }
    let message = `Request failed with status ${response.status}`

    try {
      const payload = JSON.parse(text) as unknown
      if (typeof payload === 'object' && payload !== null && 'error' in payload) {
        message = String(payload.error)
      }
    } catch {
      if (text.trim()) {
        message = text
      }
    }

    throw new ApiRequestError(message, response.status, text)
  }

  try {
    const payload = JSON.parse(text) as unknown
    if (typeof payload === 'object' && payload !== null && 'content' in payload) {
      const content = (payload as Record<string, unknown>).content
      return typeof content === 'string' ? content : JSON.stringify(content, null, 2)
    }
    return JSON.stringify(payload, null, 2)
  } catch {
    return text
  }
}

async function saveReportContent(fileName: string, content: string, signal: AbortSignal): Promise<void> {
  const response = await fetch(getReporterReportPath(fileName), {
    method: 'POST',
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
    body: content,
    signal,
  })

  if (!response.ok) {
    if (response.status === 401 && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('kubeoptix-auth-expired'))
    }
    const responseText = await response.text()
    let message = responseText || `Request failed with status ${response.status}`

    try {
      const payload = JSON.parse(responseText) as unknown
      if (typeof payload === 'object' && payload !== null && 'error' in payload) {
        message = String(payload.error)
      }
    } catch {
      // Keep the plain-text response as the error message.
    }

    throw new ApiRequestError(message, response.status, responseText)
  }
}

// Removes the raw report file from disk via the core-ai-api report deletion endpoint.
// The API expects the filename as a path segment (DELETE /reports/{fileName}), not a JSON body.
async function deleteReportContent(fileName: string): Promise<void> {
  const response = await fetch(`${CORE_AI_REPORTS_PATH}/${encodeURIComponent(fileName)}`, {
    method: 'DELETE',
  })

  // Treat "already gone" as success so repeated/idempotent deletes don't surface an error.
  if (!response.ok && response.status !== 404) {
    if (response.status === 401 && typeof window !== 'undefined') {
      window.dispatchEvent(new Event('kubeoptix-auth-expired'))
    }
    const responseText = await response.text()
    let message = responseText || `Request failed with status ${response.status}`

    try {
      const payload = JSON.parse(responseText) as unknown
      if (typeof payload === 'object' && payload !== null && 'detail' in payload) {
        const detail = (payload as { detail: unknown }).detail
        if (typeof detail === 'object' && detail !== null && 'message' in detail) {
          message = String((detail as { message: unknown }).message)
        } else if (typeof detail === 'string') {
          message = detail
        }
      } else if (typeof payload === 'object' && payload !== null && 'error' in payload) {
        message = String(payload.error)
      }
    } catch {
      // Keep the plain-text response as the error message.
    }

    throw new ApiRequestError(message, response.status, responseText)
  }
}

type AnalysisMethodOption = {
  mode: AnalysisMode
  icon: ReactNode
  titleKey: TranslationKey
  descriptionKey: TranslationKey
}

const analysisMethodOptions: readonly AnalysisMethodOption[] = [
  { mode: 'predictive', icon: <CpuIcon />, titleKey: 'analyzer.modeMl', descriptionKey: 'analyzer.modeMlDescription' },
  { mode: 'generative', icon: <MagicIcon />, titleKey: 'analyzer.modeLlm', descriptionKey: 'analyzer.modeLlmDescription' },
]

function getLlmProviderPresentation(provider: LlmProviderDisplay, t: (key: TranslationKey) => string): {
  name: string
  logo?: string
} {
  switch (provider) {
    case 'openai':
      return { name: t('settings.providerOpenAi'), logo: openaiLogo }
    case 'gemini':
      return { name: t('settings.providerGemini'), logo: geminiLogo }
    case 'anthropic':
      return { name: t('settings.providerAnthropic'), logo: anthropicLogo }
    case 'xai':
      return { name: t('settings.providerXai'), logo: xaiLogo }
    case 'cursor':
      return { name: 'Cursor', logo: cursorLogo }
    case 'azure_openai':
      return { name: 'Azure OpenAI', logo: azureLogo }
    default:
      return { name: t('analyzer.llmUnknownProvider') }
  }
}

function App() {
  const { t, language, setLanguage, locale } = useI18n()
  const { colorScheme, setColorScheme } = useColorScheme()
  const [authSession, setAuthSession] = useState<AuthSession | null>(null)
  const [authError, setAuthError] = useState(false)
  const [activeMenu, setActiveMenu] = useState<MenuKey>('harvester')
  const [systemSettingsState, setSystemSettingsState] = useState<SystemSettingsState>({ status: 'loading' })
  const [isSavingSettings, setIsSavingSettings] = useState(false)
  const [isSavingLanguage, setIsSavingLanguage] = useState(false)
  const [languageSaveError, setLanguageSaveError] = useState<UiMessage | null>(null)
  const [availableNamespaces, setAvailableNamespaces] = useState<string[]>([])
  const [selectedNamespaces, setSelectedNamespaces] = useState<string[]>([])
  const [isLoadingNamespaces, setIsLoadingNamespaces] = useState(false)
  const [loadNamespacesError, setLoadNamespacesError] = useState<UiMessage | null>(null)
  const [availableAnalyzerNamespaces, setAvailableAnalyzerNamespaces] = useState<string[]>([])
  const [selectedAnalyzerNamespaces, setSelectedAnalyzerNamespaces] = useState<string[]>([])
  const [isLoadingAnalyzerNamespaces, setIsLoadingAnalyzerNamespaces] = useState(false)
  const [loadAnalyzerNamespacesError, setLoadAnalyzerNamespacesError] = useState<UiMessage | null>(null)
  const [hasAttemptedAutoLoadAnalyzerNamespaces, setHasAttemptedAutoLoadAnalyzerNamespaces] = useState(false)
  const [hasLoadedAnalyzerNamespaces, setHasLoadedAnalyzerNamespaces] = useState(false)
  const [mode, setMode] = useState<AnalysisMode>('predictive')
  const [defaultAnalysisMode, setDefaultAnalysisMode] = useState<AnalysisMode | null>(null)
  const [isLlmModelConfigured, setIsLlmModelConfigured] = useState<boolean | null>(null)
  const [isLlmWarningModalOpen, setIsLlmWarningModalOpen] = useState(false)
  const [isDeleteAssessmentModalOpen, setIsDeleteAssessmentModalOpen] = useState(false)
  const [isAssessmentFilesModalOpen, setIsAssessmentFilesModalOpen] = useState(false)
  const [analyzerReports, setAnalyzerReports] = useState<AnalyzerReportFile[]>([])
  const [isLoadingAnalyzerReports, setIsLoadingAnalyzerReports] = useState(false)
  const [analyzerReportsError, setAnalyzerReportsError] = useState<UiMessage | null>(null)
  const [assessmentTree, setAssessmentTree] = useState<TreeViewDataItem[]>([])
  const [isLoadingAssessmentTree, setIsLoadingAssessmentTree] = useState(false)
  const [assessmentTreeError, setAssessmentTreeError] = useState<UiMessage | null>(null)
  const [isDownloadingAssessment, setIsDownloadingAssessment] = useState(false)
  const [assessmentDownloadError, setAssessmentDownloadError] = useState<UiMessage | null>(null)
  const [isCollectionInProgress, setIsCollectionInProgress] = useState(false)
  const [isCollectionStatusPolling, setIsCollectionStatusPolling] = useState(false)
  const [hasCollectionStarted, setHasCollectionStarted] = useState(false)
  const [hasCollectionSucceeded, setHasCollectionSucceeded] = useState(false)
  const [collectionProgress, setCollectionProgress] = useState(0)
  const [collectionNamespaceStatuses, setCollectionNamespaceStatuses] = useState<Record<string, NamespaceCollectionState> | null>(null)
  const [collectionCompletionMessage, setCollectionCompletionMessage] = useState<TranslationKey | null>(null)
  const [collectionStatusError, setCollectionStatusError] = useState<UiMessage | null>(null)
  const [isAnalyzerStatusPolling, setIsAnalyzerStatusPolling] = useState(false)
  const [isPredictiveStatusPolling, setIsPredictiveStatusPolling] = useState(false)
  const [predictiveExecutionId, setPredictiveExecutionId] = useState<string | null>(null)
  const [isAnalyzerInProgress, setIsAnalyzerInProgress] = useState(false)
  const [hasAnalyzerStarted, setHasAnalyzerStarted] = useState(false)
  const [analyzerProgress, setAnalyzerProgress] = useState(0)
  const [analyzerCurrentFile, setAnalyzerCurrentFile] = useState<string | null>(null)
  const [analyzerFilesProgress, setAnalyzerFilesProgress] = useState({ processed: 0, total: 0 })
  const [analyzerCompletionMessage, setAnalyzerCompletionMessage] = useState<TranslationKey | null>(null)
  const [analyzerStatusError, setAnalyzerStatusError] = useState<UiMessage | null>(null)
  const [predictiveStatusError, setPredictiveStatusError] = useState<UiMessage | null>(null)

  const [collectResponse, setCollectResponse] = useState<ApiResponseState>(initialResponseState)
  const [cleanupAssessmentResponse, setCleanupAssessmentResponse] = useState<ApiResponseState>(initialResponseState)
  const [runResponse, setRunResponse] = useState<ApiResponseState>(initialResponseState)

  const mastheadLogo = dashboardLogo
  const systemSettings = systemSettingsState.status === 'ready' ? systemSettingsState.settings : undefined
  const isSystemConfigured = systemSettings === undefined ? null : systemSettings !== null
  const hasAssessmentContent = assessmentTree.some(function hasFiles(node): boolean {
    return node.children === undefined || node.children.some(hasFiles)
  })
  const isAssessmentDownloadDisabled = isCollectionInProgress
    || collectResponse.pending
    || isDownloadingAssessment
    || cleanupAssessmentResponse.pending
    || !hasAssessmentContent
  const isAssessmentFilesDisabled = isAssessmentFilesAccessDisabled(
    isCollectionInProgress,
    collectResponse.pending,
  )
  const collectionCompleted = hasCollectionSucceeded && !isCollectionInProgress && !collectResponse.error
  const analysisCompleted = hasAnalyzerStarted
    && !isAnalyzerInProgress
    && !analyzerStatusError
    && !predictiveStatusError

  useAutoDismissMessage(loadNamespacesError, () => setLoadNamespacesError(null))
  useAutoDismissMessage(loadAnalyzerNamespacesError, () => setLoadAnalyzerNamespacesError(null))
  useAutoDismissMessage(analyzerReportsError, () => setAnalyzerReportsError(null))
  useAutoDismissMessage(assessmentTreeError, () => setAssessmentTreeError(null))
  useAutoDismissMessage(collectionStatusError, () => setCollectionStatusError(null))
  useAutoDismissMessage(analyzerStatusError, () => setAnalyzerStatusError(null))
  useAutoDismissMessage(predictiveStatusError, () => setPredictiveStatusError(null))
  useAutoDismissMessage(languageSaveError, () => setLanguageSaveError(null))
  useAutoDismissMessage(collectionCompletionMessage, () => {
    setCollectionCompletionMessage(null)
    setHasCollectionStarted(false)
    setCollectionProgress(0)
    setCollectionNamespaceStatuses(null)
  })
  useAutoDismissMessage(analyzerCompletionMessage, () => setAnalyzerCompletionMessage(null))

  async function handleDownloadAssessment() {
    if (isAssessmentDownloadDisabled) {
      return
    }
    setIsDownloadingAssessment(true)
    setAssessmentDownloadError(null)
    try {
      const archive = await downloadAssessment()
      const url = URL.createObjectURL(archive.blob)
      try {
        const link = document.createElement('a')
        link.href = url
        link.download = archive.filename
        document.body.appendChild(link)
        link.click()
        link.remove()
      } finally {
        URL.revokeObjectURL(url)
      }
    } catch (error) {
      console.error('Error downloading assessment:', error)
      const errorKey = getAssessmentDownloadErrorKey(error)
      if (errorKey === 'harvester.downloadCollectionRunning') {
        setHasCollectionStarted(true)
        setHasCollectionSucceeded(false)
        setCollectionCompletionMessage(null)
        setCollectionProgress(0)
        setCollectionNamespaceStatuses({})
        setIsCollectionInProgress(true)
        setIsCollectionStatusPolling(true)
      } else if (errorKey === 'harvester.downloadNotFound' || errorKey === 'harvester.downloadEmpty') {
        setAssessmentTree([])
      }
      setAssessmentDownloadError({ key: errorKey ?? 'harvester.downloadError' })
    } finally {
      setIsDownloadingAssessment(false)
    }
  }

  useEffect(() => {
    if (__DEVELOPMENT_MODE__) {
      setAuthSession({ authenticated: true, username: 'development' })
      return
    }

    let active = true
    const loadSession = async () => {
      try {
        const session = await fetchAuthSession()
        if (!active) return
        setAuthSession(session)
        if (!session.authenticated) {
          setAuthError(true)
        } else {
          window.sessionStorage.removeItem('kubeoptix-auth-redirected')
        }
      } catch {
        if (active) setAuthError(true)
      }
    }

    void loadSession()
    const intervalId = window.setInterval(() => void loadSession(), 60_000)
    const handleExpired = () => {
      setAuthSession({ authenticated: false })
      setAuthError(true)
    }
    window.addEventListener('kubeoptix-auth-expired', handleExpired)
    return () => {
      active = false
      window.clearInterval(intervalId)
      window.removeEventListener('kubeoptix-auth-expired', handleExpired)
    }
  }, [])

  useEffect(() => {
    if (!authError || __DEVELOPMENT_MODE__) return
    const alreadyRedirected = window.sessionStorage.getItem('kubeoptix-auth-redirected')
    if (alreadyRedirected) return
    window.sessionStorage.setItem('kubeoptix-auth-redirected', 'true')
    const timeoutId = window.setTimeout(() => {
      window.location.assign('/oauth2/start?rd=/')
    }, 1500)
    return () => window.clearTimeout(timeoutId)
  }, [authError])

  async function handleLogout() {
    try {
      await logout()
    } catch {
      // Clearing the local session is best-effort: even if it fails (timeout, network
      // hiccup, upstream error), still proceed to end the OAuth proxy session below
      // instead of leaving the user stuck on the page with no feedback.
      setAuthError(true)
    }
    window.location.assign('/oauth2/sign_out')
  }

  useEffect(() => {
    document.documentElement.lang = locale
  }, [locale])

  // Analyzer's assessment namespaces are the ones with collected data; unknown until that request succeeds.
  const collectedNamespaces = useMemo(
    () => (hasLoadedAnalyzerNamespaces ? new Set(availableAnalyzerNamespaces) : null),
    [hasLoadedAnalyzerNamespaces, availableAnalyzerNamespaces],
  )

  const selectedNamespacesText = useMemo(() => selectedNamespaces.join(' '), [selectedNamespaces])

  async function loadNamespaces() {
    setIsLoadingNamespaces(true)
    setLoadNamespacesError(null)

    try {
      const result = await executeRequest('GET', HARVESTER_NAMESPACES_PATH)
      const parsedNamespaces = normalizeNamespacesResponse(result.payload)

      if (parsedNamespaces.length === 0) {
        throw new LocalizedError('harvester.noNamespacesReturned')
      }

      setAvailableNamespaces(parsedNamespaces)
      setSelectedNamespaces((previousSelection) => {
        return previousSelection.filter((item) => parsedNamespaces.includes(item))
      })
    } catch (error) {
      setLoadNamespacesError(toUiMessage(error, 'harvester.couldNotLoadNamespaces'))
      setAvailableNamespaces([])
      setSelectedNamespaces([])
    } finally {
      setIsLoadingNamespaces(false)
    }
  }

  useEffect(() => {
    void loadNamespaces()
  }, [])

  const handleSettingsChange = useCallback((settings: SystemSettings | null) => {
    setSystemSettingsState({ status: 'ready', settings })
    if (!settings) {
      setIsLlmModelConfigured(false)
      return
    }

    setLanguage(settings.language)
    const defaultMode: AnalysisMode = settings.defaultExtractionMethod === 'ml' ? 'predictive' : 'generative'
    setMode(defaultMode)
    setDefaultAnalysisMode(defaultMode)
    setIsLlmModelConfigured(typeof settings.llmModel === 'string' && settings.llmModel.trim() !== '')
  }, [setLanguage])

  useEffect(() => {
    if (systemSettingsState.status !== 'loading') {
      return
    }

    // The dashboard cannot be used until the system settings record is created at least once.
    let active = true
    void (async () => {
      try {
        const settings = await fetchSystemSettings()
        if (!active) return
        handleSettingsChange(settings)
        if (!settings) {
          setActiveMenu('configurations')
        }
      } catch {
        if (active) {
          setSystemSettingsState({ status: 'error', error: { key: 'settings.couldNotLoadDetail' } })
        }
      }
    })()
    return () => { active = false }
  }, [handleSettingsChange, systemSettingsState.status])

  async function handleLanguageChange(nextLanguage: Language) {
    if (nextLanguage === language || systemSettings === undefined || isSavingLanguage || isSavingSettings) {
      return
    }

    setLanguageSaveError(null)
    setLanguage(nextLanguage)
    if (!systemSettings) {
      return
    }

    setIsSavingLanguage(true)
    try {
      const updated = await updateSystemSettings({ language: nextLanguage })
      setSystemSettingsState({ status: 'ready', settings: updated })
    } catch (error) {
      setLanguage(language)
      setLanguageSaveError(toUiMessage(error, 'common.unknownRequestError'))
    } finally {
      setIsSavingLanguage(false)
    }
  }

  async function loadAnalyzerNamespaces() {
    setIsLoadingAnalyzerNamespaces(true)
    setLoadAnalyzerNamespacesError(null)

    try {
      const result = await executeRequest('GET', ANALYZER_ASSESSMENT_NAMESPACES_PATH)
      const parsedNamespaces = normalizeNamespacesResponse(result.payload)

      setAvailableAnalyzerNamespaces(parsedNamespaces)
      setHasLoadedAnalyzerNamespaces(true)
      setSelectedAnalyzerNamespaces((previousSelection) => {
        return previousSelection.filter((item) => parsedNamespaces.includes(item))
      })
    } catch (error) {
      setHasLoadedAnalyzerNamespaces(false)
      setLoadAnalyzerNamespacesError(toUiMessage(error, 'analyzer.couldNotLoadNamespaces'))
      setAvailableAnalyzerNamespaces([])
      setSelectedAnalyzerNamespaces([])
    } finally {
      setIsLoadingAnalyzerNamespaces(false)
    }
  }

  async function loadAnalyzerReports() {
    setIsLoadingAnalyzerReports(true)
    setAnalyzerReportsError(null)

    try {
      const result = await executeRequest('GET', ANALYZER_REPORT_FILES_PATH)
      const parsedReports = normalizeAnalyzerReports(result.payload)
      setAnalyzerReports(parsedReports)
    } catch (error) {
      setAnalyzerReportsError(toUiMessage(error, 'analyzer.couldNotLoadReports'))
      setAnalyzerReports([])
    } finally {
      setIsLoadingAnalyzerReports(false)
    }
  }

  function openAnalyzerReports() {
    setActiveMenu('reports')
  }

  useEffect(() => {
    if (
      activeMenu === 'analyzer'
      && availableAnalyzerNamespaces.length === 0
      && !isLoadingAnalyzerNamespaces
      && !hasAttemptedAutoLoadAnalyzerNamespaces
    ) {
      setHasAttemptedAutoLoadAnalyzerNamespaces(true)
      void loadAnalyzerNamespaces()
    }
  }, [
    activeMenu,
    availableAnalyzerNamespaces.length,
    isLoadingAnalyzerNamespaces,
    hasAttemptedAutoLoadAnalyzerNamespaces,
  ])

  useEffect(() => {
    if (activeMenu === 'harvester') {
      void loadNamespaces()
      void loadAnalyzerNamespaces()
      return
    }

    setIsDeleteAssessmentModalOpen(false)
    setIsAssessmentFilesModalOpen(false)
    if (activeMenu === 'analyzer') {
      void loadAnalyzerNamespaces()
    } else if (activeMenu === 'reports') {
      void loadAnalyzerReports()
    }
  }, [activeMenu])

  useEffect(() => {
    if (!isCollectionStatusPolling) {
      return
    }

    let isActive = true
    let pollingTimeout: number | undefined

    async function pollCollectionStatus() {
      try {
        const status = await fetchCollectionStatus()

        if (!isActive) {
          return
        }

        setCollectionProgress(status.progress)
        setCollectionStatusError(null)
        setCollectionNamespaceStatuses((previous) => {
          if (!status.namespaceStatuses) {
            if (status.state === 'completed') {
              return null
            }
            return Object.fromEntries(
              Object.keys(previous ?? {}).map((namespace) => [namespace, 'unavailable' as const]),
            )
          }
          const merged = mergeNamespaceCollectionStatuses(previous ?? {}, status.namespaceStatuses ?? [])
          if (status.state === 'failed' || status.state === 'idle') {
            return settleNamespaceCollectionStatuses(merged, 'failed')
          }
          if (status.state === 'completed') {
            return settleNamespaceCollectionStatuses(merged, 'completed')
          }
          return merged
        })

        if (status.state === 'failed' || status.state === 'idle') {
          setIsCollectionStatusPolling(false)
          setIsCollectionInProgress(false)
          setHasCollectionStarted(false)
          setHasCollectionSucceeded(false)
          setCollectResponse({ pending: false, statusCode: null, payload: null,
            error: { key: status.error ? getCollectionFailureKey(status.error.code) : 'harvester.collectionFailed' } })
          setAssessmentTree([])
          setAvailableAnalyzerNamespaces([])
          return
        }

        if (status.state === 'completed') {
          setIsCollectionStatusPolling(false)
          setIsCollectionInProgress(false)
          setHasCollectionSucceeded(true)
          setCollectResponse((previousState) => ({ ...previousState, pending: false }))
          setCollectionCompletionMessage('harvester.collectionCompletedContinue')
          setAssessmentDownloadError((previous) =>
            hasMessageKey(previous, 'harvester.downloadCollectionRunning') ? null : previous,
          )
          void loadNamespaces()
          void loadAnalyzerNamespaces()
          return
        }
      } catch {
        if (!isActive) {
          return
        }

        setCollectionStatusError({ key: 'harvester.couldNotRetrieveStatus' })
      }

      pollingTimeout = window.setTimeout(pollCollectionStatus, 2000)
    }

    void pollCollectionStatus()

    return () => {
      isActive = false
      if (pollingTimeout !== undefined) {
        window.clearTimeout(pollingTimeout)
      }
    }
  }, [isCollectionStatusPolling])

  useEffect(() => {
    if (isAssessmentFilesDisabled) {
      return
    }

    if (activeMenu !== 'harvester' && !isAssessmentFilesModalOpen) {
      return
    }

    let isActive = true
    let pollingTimeout: number | undefined

    async function pollAssessmentTree() {
      if (assessmentTree.length === 0) {
        setIsLoadingAssessmentTree(true)
      }

      try {
        const result = await executeRequest('GET', HARVESTER_ASSESSMENT_PATH)
        const tree = [normalizeAssessmentTree(result.payload)]

        if (isActive) {
          setAssessmentTree(tree)
          setAssessmentTreeError(null)
        }
      } catch (error) {
        if (isActive) {
          if (isAssessmentCollectionRunning(error)) {
            setAssessmentTreeError(null)
            setHasCollectionStarted(true)
            setHasCollectionSucceeded(false)
            setCollectionNamespaceStatuses({})
            setIsCollectionInProgress(true)
            setIsCollectionStatusPolling(true)
            return
          }
          console.error('Error loading assessment tree:', error)
          setAssessmentTree([])
          setAssessmentTreeError(
            error instanceof ApiRequestError && error.statusCode === 404
              ? null
              : toUiMessage(error, 'harvester.couldNotLoadAssessmentFiles'),
          )
        }
      } finally {
        if (isActive) {
          setIsLoadingAssessmentTree(false)
          pollingTimeout = window.setTimeout(pollAssessmentTree, 3000)
        }
      }
    }

    void pollAssessmentTree()

    return () => {
      isActive = false
      if (pollingTimeout !== undefined) {
        window.clearTimeout(pollingTimeout)
      }
    }
  }, [activeMenu, isAssessmentFilesModalOpen, isAssessmentFilesDisabled])

  useEffect(() => {
    if (!isPredictiveStatusPolling || !predictiveExecutionId) {
      return
    }

    let isActive = true
    let pollingTimeout: number | undefined
    const executionId = predictiveExecutionId

    async function pollPredictiveStatus() {
      try {
        const result = await executeRequest(
          'GET',
          `${CORE_AI_REPORTS_PATH}/${encodeURIComponent(executionId)}/status`,
        )
        const progress = normalizeProgressResponse(result.payload)

        if (!isActive) {
          return
        }

        setAnalyzerProgress(progress)
        setAnalyzerCurrentFile(extractCurrentFile(result.payload))
        setAnalyzerFilesProgress(extractFileProgress(result.payload))
        setPredictiveStatusError(null)

        if (progress >= 100) {
          setIsPredictiveStatusPolling(false)
          setIsAnalyzerInProgress(false)
          setAnalyzerCurrentFile(null)
          setRunResponse((previousState) => ({ ...previousState, pending: false }))
          setAnalyzerCompletionMessage('analyzer.analysisCompletedOpenReports')
          void loadAnalyzerReports()
          return
        }
      } catch (error) {
        if (!isActive) {
          return
        }

        setPredictiveStatusError(toUiMessage(error, 'analyzer.couldNotRetrievePredictiveStatus'))
      }

      pollingTimeout = window.setTimeout(pollPredictiveStatus, 750)
    }

    void pollPredictiveStatus()

    return () => {
      isActive = false
      if (pollingTimeout !== undefined) {
        window.clearTimeout(pollingTimeout)
      }
    }
  }, [isPredictiveStatusPolling, predictiveExecutionId])

  useEffect(() => {
    if (!isAnalyzerStatusPolling) {
      return
    }

    let isActive = true
    let pollingTimeout: number | undefined

    async function pollAnalyzerStatus() {
      try {
        const result = await executeRequest('GET', ANALYZER_STATUS_PATH)
        const progress = normalizeProgressResponse(result.payload)

        if (!isActive) {
          return
        }

        setAnalyzerProgress(progress)
        setAnalyzerCurrentFile(extractCurrentFile(result.payload))
        setAnalyzerFilesProgress(extractFileProgress(result.payload))
        setAnalyzerStatusError(null)

        if (progress >= 100) {
          setIsAnalyzerStatusPolling(false)
          setIsAnalyzerInProgress(false)
          setRunResponse((previousState) => ({ ...previousState, pending: false }))
          setAnalyzerCompletionMessage('analyzer.analysisCompletedOpenReports')
          void loadAnalyzerReports()
          return
        }
      } catch (error) {
        if (!isActive) {
          return
        }

        setAnalyzerStatusError(toUiMessage(error, 'analyzer.couldNotRetrieveStatus'))
      }

      pollingTimeout = window.setTimeout(pollAnalyzerStatus, 750)
    }

    void pollAnalyzerStatus()

    return () => {
      isActive = false
      if (pollingTimeout !== undefined) {
        window.clearTimeout(pollingTimeout)
      }
    }
  }, [isAnalyzerStatusPolling])

  const collectionStepHint = isCollectionInProgress
    ? t('harvester.collecting')
    : collectionCompleted
      ? t('common.completed')
      : t('workflow.collectHint')

  const analyzerStepHint = isAnalyzerInProgress
    ? t('analyzer.analyzing')
    : analysisCompleted
      ? t('common.completed')
      : collectionCompleted || availableAnalyzerNamespaces.length > 0
        ? t('workflow.analyzeHint')
        : t('analyzer.runCollectionFirst')

  const reportsStepHint = isAnalyzerInProgress
    ? t('analyzer.analyzing')
    : analysisCompleted
      ? (analyzerReports.length > 0 ? t('workflow.reportsAvailable', { count: analyzerReports.length }) : t('workflow.viewGeneratedReports'))
      : t('workflow.viewGeneratedReports')

  async function handleCollect(event: FormEvent) {
    event.preventDefault()
    const requestBody = { namespaces: selectedNamespacesText }

    setCollectionProgress(0)
    setCollectionNamespaceStatuses(Object.fromEntries(
      selectedNamespaces.map((namespace) => [namespace, 'pending' as const]),
    ))
    setCollectionStatusError(null)
    setCollectionCompletionMessage(null)
    setIsCollectionStatusPolling(false)
    setHasCollectionStarted(true)
    setHasCollectionSucceeded(false)
    setIsCollectionInProgress(true)
    setCollectResponse((previousState) => ({
      ...previousState,
      pending: true,
      error: null,
    }))

    try {
      const result = await executeRequest('POST', HARVESTER_COLLECT_PATH, requestBody, { timeoutMs: 30000 })
      setCollectResponse({
        pending: true,
        statusCode: result.statusCode,
        payload: result.payload,
        error: null,
      })
      setIsCollectionStatusPolling(true)
    } catch (error) {
      if (error instanceof ApiRequestError && error.statusCode === 409) {
        setCollectionNamespaceStatuses({})
        setCollectResponse({
          pending: true,
          statusCode: error.statusCode,
          payload: error.payload,
          error: { key: 'harvester.collectionAlreadyRunning' },
        })
        setIsCollectionStatusPolling(true)
        return
      }

      setIsCollectionStatusPolling(false)
      setIsCollectionInProgress(false)
      setHasCollectionStarted(false)
      setCollectionNamespaceStatuses(null)
      setCollectResponse({
        pending: false,
        statusCode: null,
        payload: null,
        error: { key: getCollectionErrorKey(error) ?? 'harvester.collectionFailed' },
      })
    }
  }

  async function handleCleanupAssessment() {
    setIsDeleteAssessmentModalOpen(false)
    setCleanupAssessmentResponse((previousState) => ({
      ...previousState,
      pending: true,
      error: null,
    }))

    try {
      const result = await executeRequest('DELETE', HARVESTER_CLEANUP_PATH)
      setCleanupAssessmentResponse({
        pending: false,
        statusCode: result.statusCode,
        payload: result.payload,
        error: null,
      })
      setAssessmentTree([])
      setAssessmentDownloadError(null)
      setCollectionNamespaceStatuses(null)
      void loadAnalyzerNamespaces()
    } catch (error) {
      setCleanupAssessmentResponse({
        pending: false,
        statusCode: null,
        payload: null,
        error: toUiMessage(error, 'common.unknownRequestError'),
      })
    }
  }

  function handleRunAnalyzerSubmit(event: FormEvent) {
    event.preventDefault()

    if (mode === 'generative') {
      setIsLlmWarningModalOpen(true)
      return
    }

    void handleRunAnalyzer()
  }

  async function handleRunAnalyzer() {
    setAnalyzerProgress(0)
    setAnalyzerCurrentFile(null)
    setAnalyzerStatusError(null)
    setPredictiveStatusError(null)
    setAnalyzerCompletionMessage(null)
    setIsAnalyzerStatusPolling(false)
    setIsPredictiveStatusPolling(false)
    setPredictiveExecutionId(null)
    setIsAnalyzerInProgress(true)
    setHasAnalyzerStarted(true)
    setRunResponse((previousState) => ({
      ...previousState,
      pending: true,
      error: null,
    }))

    try {
      const result = await runAnalysis(mode, selectedAnalyzerNamespaces)

      if (mode === 'predictive') {
        if (!result.executionId) {
          throw new LocalizedError('analyzer.missingExecutionId')
        }

        setPredictiveExecutionId(result.executionId)
        setIsPredictiveStatusPolling(true)
        setRunResponse({
          pending: true,
          statusCode: result.statusCode,
          payload: result.payload,
          error: null,
        })
        return
      }

      if (!result.requiresStatusPolling) {
        setAnalyzerProgress(100)
        setIsAnalyzerInProgress(false)
        setAnalyzerCompletionMessage('analyzer.analysisCompletedOpenReports')
        setRunResponse({
          pending: false,
          statusCode: result.statusCode,
          payload: result.payload,
          error: null,
        })
        void loadAnalyzerReports()
        return
      }

      setRunResponse({
        pending: true,
        statusCode: result.statusCode,
        payload: result.payload,
        error: null,
      })
      setIsAnalyzerStatusPolling(true)
    } catch (error) {
      if (mode === 'generative' && error instanceof ApiRequestError && error.statusCode === 409) {
        setRunResponse({
          pending: true,
          statusCode: error.statusCode,
          payload: error.payload,
          error: null,
        })
        setIsAnalyzerStatusPolling(true)
        return
      }

      setHasAnalyzerStarted(false)
      setIsAnalyzerInProgress(false)
      setRunResponse({
        pending: false,
        statusCode: null,
        payload: null,
        error: toUiMessage(error, 'common.unknownRequestError'),
      })
    }
  }

  const hasCollectionData = collectionCompleted || availableAnalyzerNamespaces.length > 0
  const hasAnalysisData = analysisCompleted || analyzerReports.length > 0
  const workflowSteps: WorkflowStep[] = [
    {
      id: 'harvester',
      title: t('workflow.collectData'),
      description: collectionStepHint,
      isCurrent: activeMenu === 'harvester',
      isComplete: hasCollectionData,
      isInProgress: isCollectionInProgress,
      isBlocked: false,
      isDisabled: isSystemConfigured === false,
      onSelect: () => setActiveMenu('harvester'),
    },
    {
      id: 'analyzer',
      title: t('workflow.analyze'),
      description: analyzerStepHint,
      isCurrent: activeMenu === 'analyzer',
      isComplete: hasAnalysisData,
      isInProgress: isAnalyzerInProgress,
      isBlocked: !hasCollectionData,
      isDisabled: isSystemConfigured === false || isCollectionInProgress || (!collectionCompleted && availableAnalyzerNamespaces.length === 0),
      onSelect: () => setActiveMenu('analyzer'),
    },
    {
      id: 'reports',
      title: t('workflow.reviewReports'),
      description: reportsStepHint,
      isCurrent: activeMenu === 'reports',
      isComplete: false,
      isInProgress: false,
      isBlocked: !hasAnalysisData,
      isDisabled: isSystemConfigured === false || isCollectionInProgress || isAnalyzerInProgress || (!analysisCompleted && analyzerReports.length === 0),
      onSelect: openAnalyzerReports,
    },
  ]

  function handleMenuSelect(menu: MenuKey) {
    if (menu === 'reports') {
      openAnalyzerReports()
      return
    }
    if (menu === 'configurations' && menu !== activeMenu && !isSavingLanguage && !isSavingSettings) {
      setSystemSettingsState({ status: 'loading' })
    }
    setActiveMenu(menu)
  }

  return (
    <Page
      className="dashboard-page"
      masthead={
        <AppMasthead
          logoSrc={mastheadLogo}
          authSession={authSession}
          isUserMenuDisabled={isCollectionInProgress}
          isLanguageSelectorDisabled={systemSettings === undefined || isSavingLanguage || isSavingSettings}
          onLanguageChange={(nextLanguage) => void handleLanguageChange(nextLanguage)}
          colorScheme={colorScheme}
          onColorSchemeChange={setColorScheme}
          onLogout={() => void handleLogout()}
        />
      }
      sidebar={(
        <AppSidebar
          activeMenu={activeMenu}
          onSelect={handleMenuSelect}
          disabledItems={{
            harvester: isCollectionInProgress || isSystemConfigured === false,
            analyzer: isCollectionInProgress || isSystemConfigured === false,
            reports: isCollectionInProgress || isAnalyzerInProgress || isSystemConfigured === false,
          }}
        />
      )}
      isManagedSidebar
    >
      {authError ? (
        <PageSection>
          <Alert isInline variant="warning" title={t('auth.sessionExpired')} />
        </PageSection>
      ) : null}
      {systemSettingsState.status === 'error' ? (
        <PageSection>
          <Alert
            isInline
            variant="danger"
            title={t('settings.couldNotLoad')}
            actionLinks={(
              <Button variant="link" isInline onClick={() => setSystemSettingsState({ status: 'loading' })}>
                {t('common.refresh')}
              </Button>
            )}
          >
            {formatUiMessage(systemSettingsState.error, t)}
          </Alert>
        </PageSection>
      ) : null}
      {languageSaveError ? (
        <PageSection>
          <Alert isInline variant="danger" title={t('language.couldNotSave')}>
            {formatUiMessage(languageSaveError, t)}
          </Alert>
        </PageSection>
      ) : null}
      <Modal
        className="llm-warning-modal"
        variant={ModalVariant.small}
        isOpen={isLlmWarningModalOpen}
        onClose={() => setIsLlmWarningModalOpen(false)}
      >
        <ModalHeader title={t('analyzer.llmWarningTitle')} labelId="llm-warning-modal-title" />
        <ModalBody id="llm-warning-modal-description">
          {t('analyzer.llmWarningBody')}
        </ModalBody>
        <ModalFooter>
          <Button variant="primary" onClick={() => {
            setIsLlmWarningModalOpen(false)
            void handleRunAnalyzer()
          }}>
            {t('common.yesRun')}
          </Button>
          <Button variant="link" onClick={() => setIsLlmWarningModalOpen(false)}>
            {t('common.cancel')}
          </Button>
        </ModalFooter>
      </Modal>
      {isSystemConfigured === false ? (
        <PageSection>
          <Alert isInline variant="info" title={t('settings.initialRequired')}>
            {t('settings.initialRequiredBody')}
          </Alert>
        </PageSection>
      ) : null}
      {activeMenu !== 'configurations' ? (
        <PageSection className="workflow-section">
          <WorkflowStepper steps={workflowSteps} />
        </PageSection>
      ) : null}
      {activeMenu === 'harvester' ? (
        <>
          <PageSection>
            <Card className="harvester-card" aria-labelledby="harvester-card-title">
              <CardHeader
                actions={{
                  hasNoOffset: false,
                  actions: (
                    <Button
                      variant="secondary"
                      icon={<FolderOpenIcon />}
                      isDisabled={isAssessmentFilesDisabled}
                      onClick={() => {
                        if (isAssessmentFilesDisabled) {
                          return
                        }
                        setAssessmentDownloadError(null)
                        setIsAssessmentFilesModalOpen(true)
                      }}
                    >
                      {t('harvester.viewFiles')}
                    </Button>
                  ),
                }}
              >
                <CardTitle>
                  <Title headingLevel="h2" size="xl" id="harvester-card-title">{t('harvester.title')}</Title>
                </CardTitle>
                <Content component="p" className="card-subtitle">{t('harvester.subtitle')}</Content>
              </CardHeader>
              <CardBody>
                <Form id="harvester-collect-form" onSubmit={handleCollect}>
                  <NamespaceSelector
                    id="harvester-namespaces"
                    namespaces={availableNamespaces}
                    selected={selectedNamespaces}
                    onSelectedChange={setSelectedNamespaces}
                    onRefresh={() => void loadNamespaces()}
                    isLoading={isLoadingNamespaces}
                    isDisabled={isCollectionInProgress}
                    error={formatUiMessage(loadNamespacesError, t)}
                    collectedNamespaces={collectedNamespaces}
                    collectionStatuses={collectionNamespaceStatuses}
                  />
                  {availableNamespaces.length > 0 && !isLoadingNamespaces && !isCollectionInProgress && selectedNamespaces.length === 0 ? (
                    <Alert isInline variant="info" title={t('harvester.noActiveCollection')}>
                      {t('harvester.noActiveCollectionBody')}
                    </Alert>
                  ) : null}
                  {hasMessageKey(collectResponse.error, 'harvester.collectionAlreadyRunning') ? (
                    isCollectionInProgress ? (
                      <Alert isInline variant="info" title={formatUiMessage(collectResponse.error, t)} />
                    ) : null
                  ) : collectResponse.error ? (
                    <Alert isInline variant="danger" title={t(hasMessageKey(collectResponse.error, 'harvester.settingsUnavailable') ? 'harvester.collectFailed' : 'harvester.collectionFailed')}>
                      {formatUiMessage(collectResponse.error, t)}
                    </Alert>
                  ) : null}
                  {cleanupAssessmentResponse.error ? (
                    <Alert isInline variant="danger" title={t('harvester.deleteFailed')}>
                      {formatUiMessage(cleanupAssessmentResponse.error, t)}
                    </Alert>
                  ) : null}
                  {assessmentDownloadError && !isAssessmentFilesModalOpen ? (
                    <Alert isInline variant="danger" title={t('harvester.downloadError')}>
                      {formatUiMessage(assessmentDownloadError, t)}
                    </Alert>
                  ) : null}
                  {assessmentTreeError && !isAssessmentFilesModalOpen ? (
                    <Alert isInline variant="warning" title={t('harvester.couldNotLoadAssessmentFiles')}>
                      {formatUiMessage(assessmentTreeError, t)}
                    </Alert>
                  ) : null}
                  {hasCollectionStarted ? (
                    <div className="collection-progress" aria-live="polite">
                      <Progress
                        value={collectionProgress}
                        title={t('harvester.collectionProgress')}
                        measureLocation="inside"
                      />
                      {!collectionStatusError ? (
                        <p className="collection-progress-status">
                          {isCollectionInProgress
                            ? t('harvester.collecting')
                            : collectionCompletionMessage
                              ? t(collectionCompletionMessage)
                              : t('harvester.collectionCompleted')}
                        </p>
                      ) : (
                        <Alert isInline variant="warning" title={t('harvester.statusRetry')}>
                          {formatUiMessage(collectionStatusError, t)}
                        </Alert>
                      )}
                    </div>
                  ) : null}
                </Form>
              </CardBody>
              <CardFooter>
                <Flex
                  justifyContent={{ default: 'justifyContentSpaceBetween' }}
                  alignItems={{ default: 'alignItemsCenter' }}
                  gap={{ default: 'gapMd' }}
                >
                  <FlexItem>
                    <Button
                      type="submit"
                      form="harvester-collect-form"
                      variant="primary"
                      icon={<PlayIcon />}
                      isLoading={collectResponse.pending}
                      isDisabled={isCollectionInProgress || collectResponse.pending || selectedNamespaces.length === 0}
                    >
                      {t('harvester.runCollection')}
                    </Button>
                  </FlexItem>
                  <FlexItem>
                    <Button
                      type="button"
                      variant="secondary"
                      isDanger
                      icon={<TrashIcon />}
                      onClick={() => setIsDeleteAssessmentModalOpen(true)}
                      isLoading={cleanupAssessmentResponse.pending}
                      isDisabled={isCollectionInProgress || cleanupAssessmentResponse.pending || isDownloadingAssessment}
                    >
                      {t('harvester.deleteAllData')}
                    </Button>
                  </FlexItem>
                </Flex>
              </CardFooter>
            </Card>
          </PageSection>

          <Modal
            className="confirmation-modal"
            variant={ModalVariant.small}
            isOpen={isDeleteAssessmentModalOpen}
            onClose={() => setIsDeleteAssessmentModalOpen(false)}
            aria-labelledby="delete-assessments-modal-title"
            aria-describedby="delete-assessments-modal-description"
          >
            <ModalHeader title={t('harvester.deleteAllData')} titleIconVariant="warning" labelId="delete-assessments-modal-title" />
            <ModalBody id="delete-assessments-modal-description">
              <Alert isInline variant="warning" title={t('common.confirmActionTitle')}>
                {t('harvester.deleteModalBody')}
              </Alert>
            </ModalBody>
            <ModalFooter>
              <Button variant="danger" icon={<TrashIcon />} onClick={handleCleanupAssessment} isLoading={cleanupAssessmentResponse.pending}>
                {t('common.yesDelete')}
              </Button>
              <Button variant="link" onClick={() => setIsDeleteAssessmentModalOpen(false)}>
                {t('common.cancel')}
              </Button>
            </ModalFooter>
          </Modal>

          <Modal
            className="assessment-files-modal-box"
            backdropClassName="assessment-files-modal-backdrop"
            width="min(42rem, 92vw)"
            isOpen={isAssessmentFilesModalOpen}
            onClose={() => setIsAssessmentFilesModalOpen(false)}
          >
            <ModalHeader title={t('harvester.assessmentFiles')} labelId="assessment-files-modal-title" />
            <ModalBody id="assessment-files-modal-description">
              {isLoadingAssessmentTree && assessmentTree.length === 0 ? (
                <SkeletonList label={t('harvester.loadingAssessmentFiles')} rows={5} />
              ) : null}
              {assessmentTreeError ? (
                <p className="modal-feedback-message is-warning">{t('harvester.couldNotUpdateFileList', { error: formatUiMessage(assessmentTreeError, t) })}</p>
              ) : null}
              {assessmentDownloadError ? (
                <Alert isInline variant="danger" title={t('harvester.downloadError')}>
                  {formatUiMessage(assessmentDownloadError, t)}
                </Alert>
              ) : null}
              {assessmentTree.length > 0 ? (
                <div className="assessment-tree-container">
                  <TreeView
                    aria-label={t('harvester.assessmentTree')}
                    data={assessmentTree}
                    hasGuides
                    hasAnimations
                  />
                </div>
              ) : null}
              {!isLoadingAssessmentTree && !assessmentTreeError && assessmentTree.length === 0 ? (
                <EmptyListState title={t('harvester.noAssessmentFiles')} icon={<FolderOpenIcon />} />
              ) : null}
            </ModalBody>
            <ModalFooter className="assessment-files-modal-footer">
              <Button
                type="button"
                variant="secondary"
                icon={<DownloadIcon />}
                onClick={handleDownloadAssessment}
                isLoading={isDownloadingAssessment}
                isDisabled={isAssessmentDownloadDisabled}
                aria-busy={isDownloadingAssessment}
                className="transition-all duration-200"
              >
                {t('harvester.downloadDump')}
              </Button>
            </ModalFooter>
          </Modal>

        </>
      ) : activeMenu === 'configurations' ? (
        systemSettingsState.status === 'loading' ? (
          <PageSection>
            <Spinner size="lg" aria-label={t('settings.loading')} />
          </PageSection>
        ) : systemSettings !== undefined ? (
          <ConfigurationsPage
            settings={systemSettings}
            isSaving={isSavingSettings}
            isSavingLanguage={isSavingLanguage}
            onSavingChange={setIsSavingSettings}
            onSettingsChange={handleSettingsChange}
          />
        ) : null
      ) : activeMenu === 'analyzer' ? (
        <PageSection>
          <Card className="analyzer-card" aria-labelledby="analyzer-card-title">
            <CardHeader
              actions={{
                hasNoOffset: true,
                actions: (
                  <Button
                    variant="secondary"
                    icon={<FolderOpenIcon />}
                    onClick={openAnalyzerReports}
                    isDisabled={isAnalyzerInProgress}
                  >
                    {t('analyzer.viewReports')}
                  </Button>
                ),
              }}
            >
              <CardTitle>
                <Title headingLevel="h2" size="xl" id="analyzer-card-title">{t('analyzer.title')}</Title>
              </CardTitle>
              <Content component="p" className="card-subtitle">{t('analyzer.subtitle')}</Content>
            </CardHeader>
            <CardBody>
              <Form id="analyzer-run-form" onSubmit={handleRunAnalyzerSubmit}>
                <NamespaceSelector
                  id="analyzer-namespaces"
                  namespaces={availableAnalyzerNamespaces}
                  selected={selectedAnalyzerNamespaces}
                  onSelectedChange={setSelectedAnalyzerNamespaces}
                  onRefresh={() => void loadAnalyzerNamespaces()}
                  isLoading={isLoadingAnalyzerNamespaces}
                  isDisabled={isAnalyzerInProgress}
                  error={formatUiMessage(loadAnalyzerNamespacesError, t)}
                  emptyStateTitle={t('analyzer.noAssessmentData')}
                  emptyStateBody={t('analyzer.runCollectionFirst')}
                  emptyStateAction={(
                    <Button variant="link" icon={<ArrowRightIcon />} iconPosition="end" onClick={() => setActiveMenu('harvester')}>
                      {t('analyzer.goToHarvester')}
                    </Button>
                  )}
                />
                {availableAnalyzerNamespaces.length > 0
                  && !isLoadingAnalyzerNamespaces
                  && !isAnalyzerInProgress
                  && selectedAnalyzerNamespaces.length === 0 ? (
                    <Alert isInline variant="info" title={t('analyzer.selectNamespacesTitle')}>
                      {t('analyzer.selectNamespacesBody')}
                    </Alert>
                  ) : null}
                <section className="analysis-method" aria-labelledby="analysis-method-title">
                  <Title headingLevel="h3" size="md" id="analysis-method-title">{t('analyzer.analysisMethod')}</Title>
                  <Grid hasGutter md={6} role="radiogroup" aria-labelledby="analysis-method-title">
                    {analysisMethodOptions.map((option) => (
                      <GridItem key={option.mode}>
                        <Card
                          id={`analysis-mode-${option.mode}`}
                          className="analysis-method-card"
                          isSelectable
                          isCompact
                          isFullHeight
                          isSelected={mode === option.mode}
                          isDisabled={isAnalyzerInProgress}
                        >
                          <CardHeader
                            selectableActions={{
                              selectableActionId: `analysis-mode-${option.mode}-input`,
                              selectableActionAriaLabelledby: `analysis-mode-${option.mode}-title`,
                              name: 'analysis-mode',
                              variant: 'single',
                              isChecked: mode === option.mode,
                              onChange: () => setMode(option.mode),
                            }}
                          >
                            <CardTitle id={`analysis-mode-${option.mode}-title`}>
                              <Flex gap={{ default: 'gapSm' }} alignItems={{ default: 'alignItemsCenter' }}>
                                <FlexItem className="analysis-method-icon" aria-hidden="true">{option.icon}</FlexItem>
                                <FlexItem>{t(option.titleKey)}</FlexItem>
                                {defaultAnalysisMode === option.mode ? (
                                  <FlexItem>
                                    <Label isCompact color="blue">{t('analyzer.defaultBadge')}</Label>
                                  </FlexItem>
                                ) : null}
                              </Flex>
                            </CardTitle>
                          </CardHeader>
                          <CardBody>
                            <Content component="p" className="analysis-method-description">{t(option.descriptionKey)}</Content>
                            {option.mode === 'generative' && isLlmModelConfigured === false ? (
                              <Content component="p" className="analysis-method-warning">
                                <ExclamationTriangleIcon className="analysis-method-warning-icon" aria-hidden="true" />{' '}
                                {t('analyzer.llmModelNotConfigured')}{' '}
                                <Button variant="link" isInline onClick={() => setActiveMenu('configurations')}>
                                  {t('analyzer.openConfigurations')}
                                </Button>
                              </Content>
                            ) : option.mode === 'generative' && systemSettings?.llmModel?.trim() ? (
                              (() => {
                                const provider = getLlmProviderDisplay(systemSettings)
                                const providerPresentation = getLlmProviderPresentation(provider, t)
                                const model = systemSettings.llmModel.trim()
                                return (
                                  <Content
                                    component="p"
                                    className="analysis-method-provider"
                                  >
                                    <span className="analysis-method-provider-label">{t('analyzer.llmPoweredBy')}</span>
                                    <span className="analysis-method-provider-brand">
                                      {providerPresentation.logo ? (
                                        <span
                                          className="analysis-method-provider-logo"
                                          aria-hidden="true"
                                          style={{ maskImage: `url("${providerPresentation.logo}")` }}
                                        />
                                      ) : null}
                                      <strong>{providerPresentation.name}</strong>
                                    </span>
                                    <span className="analysis-method-provider-separator" aria-hidden="true">·</span>
                                    <span className="analysis-method-model">{model}</span>
                                  </Content>
                                )
                              })()
                            ) : null}
                          </CardBody>
                        </Card>
                      </GridItem>
                    ))}
                  </Grid>
                </section>
                {hasAnalyzerStarted ? (
                  <div className="collection-progress" aria-live="polite">
                    <Progress
                      value={analyzerProgress}
                      title={t('analyzer.progress')}
                      measureLocation="inside"
                    />
                    {isAnalyzerInProgress && analyzerCurrentFile ? (
                      <p className="collection-progress-file">
                        {t('analyzer.currentFile', { file: analyzerCurrentFile })}
                      </p>
                    ) : null}
                    {analyzerFilesProgress.total > 0 ? (
                      <p className="collection-progress-status">
                        {t('analyzer.filesProgress', analyzerFilesProgress)}
                      </p>
                    ) : null}
                    {!predictiveStatusError && !analyzerStatusError ? (
                      <p className="collection-progress-status">
                        {isAnalyzerInProgress
                          ? t('analyzer.analyzing')
                          : analyzerCompletionMessage
                            ? t(analyzerCompletionMessage)
                            : t('analyzer.analysisCompleted')}
                      </p>
                    ) : (
                      <Alert
                        isInline
                        variant="warning"
                        title={predictiveStatusError ? t('analyzer.predictiveStatusRetry') : t('analyzer.statusRetry')}
                      >
                        {formatUiMessage(predictiveStatusError ?? analyzerStatusError, t)}
                      </Alert>
                    )}
                  </div>
                ) : null}
                {runResponse.error ? (
                  <Alert isInline variant="danger" title={t('analyzer.runFailed')}>
                    {formatUiMessage(runResponse.error, t)}
                  </Alert>
                ) : null}
              </Form>
            </CardBody>
            <CardFooter>
              <ActionList>
                <ActionListItem>
                  <Button
                    type="submit"
                    form="analyzer-run-form"
                    variant="primary"
                    icon={<PlayIcon />}
                    isLoading={isAnalyzerInProgress}
                    isDisabled={isAnalyzerInProgress || selectedAnalyzerNamespaces.length === 0}
                  >
                    {t('analyzer.runAnalyzer')}
                  </Button>
                </ActionListItem>
              </ActionList>
            </CardFooter>
          </Card>
        </PageSection>
      ) : (
        <DocumentDependenciesPage
          reports={analyzerReports satisfies DocumentReport[]}
          isLoadingReports={isLoadingAnalyzerReports}
          reportsError={formatUiMessage(analyzerReportsError, t)}
          onRefreshReports={loadAnalyzerReports}
          fetchReportContent={fetchReportContent}
          saveReportContent={(fileName, content) => saveReportContent(fileName, content, new AbortController().signal)}
          deleteReportContent={deleteReportContent}
        />
      )}
    </Page>
  )
}

export default App
