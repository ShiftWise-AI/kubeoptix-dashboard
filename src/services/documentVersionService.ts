import {
  SETTINGS_AUTHORS_PATH,
  SETTINGS_COSTUMERS_LIST_PATH,
  SETTINGS_DOCUMENTS_PATH,
  SETTINGS_VERSIONS_PATH,
} from '../config/api'
import { unzipSync } from 'fflate'
import { LocalizedError } from '../utils/uiMessage'
import { ApiRequestError, executeRequest } from './httpClient'

export type Person = {
  id: string
  name: string
  position: string
  email: string
}

export type ReportMetadataOptions = {
  customers: Person[]
  authors: Person[]
}

export type DocumentComponentKind = 'report' | 'appendix' | 'asset'

export type DocumentComponent = {
  kind: DocumentComponentKind
  logicalPath: string
  ordinal: number
  content?: string
  mimeType?: string
  size?: number
  checksum?: string
}

export type DocumentMetadata = {
  title: string
  projectManager: string
  costumer: string
  authorIds: string[]
  costumersListIds: string[]
  description: string
}

export type SaveDocumentInput = DocumentMetadata & {
  documentName: string
  markdownContent: string
  appendixFileNames?: string[]
  assetFileNames?: string[]
}

export type DocumentCompleteness = 'complete' | 'incomplete' | 'conflicting'
export type DocumentProvenance = 'created' | 'restored' | 'legacy'

export type DocumentVersion = DocumentMetadata & {
  id: string
  documentId: string
  sequence: number
  label: string
  createdAt: string
  parentVersionId: string | null
  restoredFromVersionId: string | null
  completeness: DocumentCompleteness
  provenance: DocumentProvenance
  provenanceDetail: string | null
  etag: string | null
  components: DocumentComponent[]
  markdownContent: string
}

export type DocumentDraft = DocumentMetadata & {
  updatedAt: string | null
  baseVersionId: string | null
  etag: string | null
  components: DocumentComponent[]
  markdownContent: string
}

export type DocumentState = {
  id: string
  alias: string
  etag: string | null
  currentVersionId: string | null
  currentVersion: DocumentVersion | null
  draft: DocumentDraft | null
  archived: boolean
}

export type ExistingDocumentSummary = DocumentMetadata & {
  documentId: string
  etag: string | null
  currentVersionId: string | null
  versionNumber: number
  draft: DocumentDraft | null
  markdownContent: string
  completeness: DocumentCompleteness
  provenance: DocumentProvenance
  provenanceDetail: string | null
  legacy: boolean
}

export type DocumentVersionComparison = {
  fromVersionId: string
  toVersionId: string
  metadata: unknown[]
  components: unknown[]
}

export type DocumentVersionManifest = {
  versionId: string
  checksum: string | null
  generatedAt: string | null
  components: DocumentComponent[]
  raw: Record<string, unknown>
}

const REPORTER_API_PATH = '/api/reporter'
const COMBO_DELIMITER = '::'
const COMBO_DOCUMENT_NAME_PATTERN = /^(.*)::([0-9a-fA-F-]{36})::([0-9a-fA-F-]{36})$/

function normalizePeople(payload: unknown): Person[] {
  if (!Array.isArray(payload)) {
    return []
  }

  return payload
    .map((item): Person | null => {
      if (typeof item !== 'object' || item === null) {
        return null
      }

      const record = item as Record<string, unknown>
      if (typeof record.id !== 'string' || typeof record.name !== 'string') {
        return null
      }

      return {
        id: record.id,
        name: record.name,
        position: typeof record.position === 'string' ? record.position : '',
        email: typeof record.email === 'string' ? record.email : '',
      }
    })
    .filter((item): item is Person => item !== null)
    .sort((left, right) => left.name.localeCompare(right.name))
}

async function fetchPeople(path: string): Promise<Person[]> {
  const response = await executeRequest('GET', path)
  return normalizePeople(response.payload)
}

export async function fetchDocumentDependencies(): Promise<ReportMetadataOptions> {
  const [customers, authors] = await Promise.all([
    fetchPeople(SETTINGS_COSTUMERS_LIST_PATH),
    fetchPeople(SETTINGS_AUTHORS_PATH),
  ])
  return { customers, authors }
}

export async function createPerson(kind: 'author' | 'customer', input: Omit<Person, 'id'>): Promise<void> {
  await executeRequest('POST', kind === 'author' ? SETTINGS_AUTHORS_PATH : SETTINGS_COSTUMERS_LIST_PATH, input)
}

export async function deletePerson(kind: 'author' | 'customer', id: string): Promise<void> {
  const path = kind === 'author' ? SETTINGS_AUTHORS_PATH : SETTINGS_COSTUMERS_LIST_PATH
  await executeRequest('DELETE', `${path}/${encodeURIComponent(id)}`)
}

export async function fetchReportMetadataOptions(): Promise<ReportMetadataOptions> {
  return fetchDocumentDependencies()
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? value as Record<string, unknown> : null
}

function asString(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return []
  }
  return value
    .map((item) => typeof item === 'string'
      ? item
      : asString(asRecord(item)?.id))
    .filter((item): item is string => item !== null)
}

function asNumber(value: unknown): number {
  const number = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(number) ? number : 0
}

function normalizeDocumentVersionNumber(value: unknown): number {
  const number = asNumber(value)
  if (number <= 0) {
    return 1
  }
  if (number < 1) {
    return Math.max(1, Math.round(number * 10))
  }
  return Math.max(1, Math.trunc(number))
}

function resolveDocumentVersionNumber(sequence: unknown, label: string | null): number {
  if (asNumber(sequence) > 0) {
    return normalizeDocumentVersionNumber(sequence)
  }
  return normalizeDocumentVersionNumber(label)
}

export function formatDocumentVersion(sequence: number): string {
  return `${normalizeDocumentVersionNumber(sequence)}.0`
}

function unwrapCollection(payload: unknown): unknown[] {
  if (Array.isArray(payload)) {
    return payload
  }
  const record = asRecord(payload)
  if (!record) {
    return []
  }
  for (const key of ['items', 'content', 'documents', 'versions', 'data']) {
    if (Array.isArray(record[key])) {
      return record[key]
    }
  }
  return [record]
}

function normalizeComponents(payload: unknown): DocumentComponent[] {
  if (!Array.isArray(payload)) {
    return []
  }
  return payload.flatMap((item, index): DocumentComponent[] => {
    const record = asRecord(item)
    const logicalPath = asString(record?.logicalPath) ?? asString(record?.path)
    const rawKind = asString(record?.kind) ?? asString(record?.type)
    if (!record || !logicalPath || !rawKind || !['report', 'appendix', 'asset'].includes(rawKind)) {
      return []
    }
    return [{
      kind: rawKind as DocumentComponentKind,
      logicalPath,
      ordinal: asNumber(record.ordinal) || index,
      content: asString(record.content)
        ?? asString(record.markdownContent)
        ?? asString(record.reportContent)
        ?? undefined,
      mimeType: asString(record.mimeType)
        ?? asString(record.mediaType)
        ?? asString(record.contentType)
        ?? undefined,
      size: typeof record.size === 'number'
        ? record.size
        : typeof record.sizeBytes === 'number'
          ? record.sizeBytes
          : undefined,
      checksum: asString(record.checksum) ?? asString(record.sha256) ?? undefined,
    }]
  })
}

function normalizeMetadata(payload: unknown): DocumentMetadata | null {
  const record = asRecord(payload)
  const metadata = asRecord(record?.metadata) ?? record
  if (!metadata) {
    return null
  }
  return {
    title: asString(metadata.title) ?? '',
    projectManager: asString(metadata.projectManager) ?? '',
    costumer: asString(metadata.costumer) ?? asString(metadata.customer) ?? asString(metadata.customerName) ?? '',
    authorIds: asStringArray(metadata.authorIds ?? metadata.authors),
    costumersListIds: asStringArray(
      metadata.costumersListIds ?? metadata.customers ?? metadata.customerIds,
    ),
    description: asString(metadata.description) ?? '',
  }
}

function normalizeCompleteness(value: unknown): DocumentCompleteness {
  if (value === 'incomplete' || value === 'conflicting') {
    return value
  }
  return 'complete'
}

function normalizeProvenance(value: unknown): DocumentProvenance {
  if (value === 'restored' || value === 'legacy' || value === 'migrated') {
    return value === 'migrated' ? 'legacy' : value
  }
  return 'created'
}

function normalizeDraft(payload: unknown, etag: string | null): DocumentDraft | null {
  const record = asRecord(payload)
  const metadata = normalizeMetadata(record?.draft ?? record)
  if (!record || !metadata) {
    return null
  }
  const components = normalizeComponents(record.components ?? asRecord(record.content)?.components)
  const markdownContent = asString(record.markdownContent)
    ?? asString(record.reportContent)
    ?? components.find((component) => component.kind === 'report')?.content
    ?? ''
  return {
    ...metadata,
    updatedAt: asString(record.updatedAt),
    baseVersionId: asString(record.baseVersionId),
    etag: etag ?? asString(record.etag),
    components,
    markdownContent,
  }
}

function normalizeVersion(payload: unknown, documentId: string): DocumentVersion | null {
  const record = asRecord(payload)
  const snapshot = asRecord(record?.snapshot)
  const content = asRecord(record?.content)
  const metadata = normalizeMetadata(snapshot ?? content ?? record)
  if (!record || !metadata) {
    return null
  }
  const id = asString(record.id) ?? asString(record.versionId)
  if (!id) {
    return null
  }
  const components = normalizeComponents(
    record.components
      ?? snapshot?.components
      ?? content?.components,
  )
  const backendLabel = asString(record.label) ?? asString(record.versionLabel)
  const sequence = resolveDocumentVersionNumber(
    record.sequence ?? record.versionNumber ?? record.number,
    backendLabel,
  )
  const provenance = asRecord(record.provenance)
  return {
    ...metadata,
    id,
    documentId: asString(record.documentId) ?? documentId,
    sequence,
    label: formatDocumentVersion(sequence),
    createdAt: asString(record.createdAt) ?? '',
    parentVersionId: asString(record.parentVersionId),
    restoredFromVersionId: asString(record.restoredFromVersionId),
    completeness: normalizeCompleteness(record.completeness ?? record.status),
    provenance: normalizeProvenance(provenance?.kind ?? record.provenance),
    provenanceDetail: asString(provenance?.detail ?? record.provenanceDetail),
    etag: asString(record.etag),
    components,
    markdownContent: asString(record.markdownContent)
      ?? asString(record.reportContent)
      ?? (typeof record.content === 'string' ? record.content : null)
      ?? asString(snapshot?.markdownContent)
      ?? asString(snapshot?.reportContent)
      ?? (typeof snapshot?.content === 'string' ? snapshot.content : null)
      ?? asString(content?.markdownContent)
      ?? asString(content?.reportContent)
      ?? components.find((component) => component.kind === 'report')?.content
      ?? '',
  }
}

export function resolveVersionMarkdownContent(
  version: Pick<DocumentVersion, 'components' | 'markdownContent'>,
  manifest: Pick<DocumentVersionManifest, 'components'> | null,
): string | null {
  const candidates = [
    version.markdownContent,
    version.components.find((component) => component.kind === 'report')?.content,
    manifest?.components.find((component) => component.kind === 'report')?.content,
  ]
  return candidates.find((candidate): candidate is string => (
    typeof candidate === 'string' && candidate.trim().length > 0
  )) ?? null
}

function normalizeDocument(payload: unknown, etag: string | null = null): DocumentState | null {
  const record = asRecord(payload)
  const id = asString(record?.id) ?? asString(record?.documentId)
  if (!record || !id) {
    return null
  }
  const alias = asString(record.alias)
    ?? asString(record.legacyName)
    ?? asString(record.documentName)
    ?? ''
  if (!alias) {
    return null
  }
  const currentVersion = normalizeVersion(record.currentVersion, id)
  return {
    id,
    alias,
    etag: etag ?? asString(record.etag),
    currentVersionId: asString(record.currentVersionId) ?? currentVersion?.id ?? null,
    currentVersion,
    draft: normalizeDraft(record.draft, asString(record.draftEtag)),
    archived: record.archived === true || record.status === 'archived',
  }
}

function documentPath(documentId: string): string {
  return `${SETTINGS_DOCUMENTS_PATH}/${encodeURIComponent(documentId)}`
}

function draftPath(documentId: string): string {
  return `${documentPath(documentId)}/draft`
}

function versionsPath(documentId: string): string {
  return `${documentPath(documentId)}/versions`
}

function versionPath(documentId: string, versionId: string): string {
  return `${versionsPath(documentId)}/${encodeURIComponent(versionId)}`
}

async function findDocumentByAlias(alias: string): Promise<DocumentState | null> {
  const result = await executeRequest(
    'GET',
    `${SETTINGS_DOCUMENTS_PATH}?alias=${encodeURIComponent(alias)}`,
  )
  return unwrapCollection(result.payload)
    .map((item) => normalizeDocument(item, result.headers.get('ETag')))
    .find((item): item is DocumentState => item !== null && item.alias === alias && !item.archived)
    ?? null
}

async function fetchDocument(documentId: string): Promise<DocumentState | null> {
  const result = await executeRequest('GET', documentPath(documentId))
  return normalizeDocument(result.payload, result.headers.get('ETag'))
}

async function fetchDraft(documentId: string): Promise<DocumentDraft | null> {
  try {
    const result = await executeRequest('GET', draftPath(documentId))
    return normalizeDraft(result.payload, result.headers.get('ETag'))
  } catch (error) {
    if (error instanceof ApiRequestError && error.statusCode === 404) {
      return null
    }
    throw error
  }
}

async function hydrateDocument(documentId: string, fallback: DocumentState | null): Promise<DocumentState> {
  let document = fallback
  if (!document || !document.currentVersion) {
    document = await fetchDocument(documentId) ?? document
  }
  if (!document) {
    throw new ApiRequestError('The document response did not include a UUID.', 502, null, 'invalidResponse')
  }
  const draft = document.draft ?? await fetchDraft(documentId)
  const hydrated: DocumentState = { ...document, draft }
  if (hydrated.currentVersion || !hydrated.currentVersionId) {
    return hydrated
  }
  return {
    ...hydrated,
    currentVersion: await fetchDocumentVersion(documentId, hydrated.currentVersionId),
  }
}

function parseComboDocumentName(documentName: string): { baseName: string; authorId: string; costumersListId: string } | null {
  const match = COMBO_DOCUMENT_NAME_PATTERN.exec(documentName)
  return match ? { baseName: match[1], authorId: match[2], costumersListId: match[3] } : null
}

type LegacyDocumentRecord = {
  documentName: string
  title: string
  projectManager: string
  costumer: string
  authorId: string | null
  costumersListId: string | null
}

function normalizeLegacyDocumentRecord(payload: unknown): LegacyDocumentRecord | null {
  const record = asRecord(payload)
  if (!record || !asString(record.documentName)) {
    return null
  }
  return {
    documentName: record.documentName as string,
    title: asString(record.title) ?? '',
    projectManager: asString(record.projectManager) ?? '',
    costumer: asString(record.costumer) ?? '',
    authorId: asString(record.authorId),
    costumersListId: asString(record.costumersListId),
  }
}

async function fetchLegacyDocumentCombos(baseName: string): Promise<LegacyDocumentRecord[]> {
  const response = await executeRequest('GET', SETTINGS_DOCUMENTS_PATH)
  return unwrapCollection(response.payload)
    .map(normalizeLegacyDocumentRecord)
    .filter((item): item is LegacyDocumentRecord => item !== null)
    .filter((item) => parseComboDocumentName(item.documentName)?.baseName === baseName)
}

async function fetchLegacyExistingDocument(baseName: string): Promise<ExistingDocumentSummary | null> {
  const combos = await fetchLegacyDocumentCombos(baseName)
  if (combos.length === 0) {
    return null
  }
  const versionsResponse = await executeRequest('GET', SETTINGS_VERSIONS_PATH)
  let latest: { versionNumber: number; description: string; markdownContent: string } | null = null
  for (const item of unwrapCollection(versionsResponse.payload)) {
    const record = asRecord(item)
    if (parseComboDocumentName(asString(record?.documentName) ?? '')?.baseName !== baseName) {
      continue
    }
    const versionNumber = normalizeDocumentVersionNumber(record?.versionNumber)
    if (!latest || versionNumber > latest.versionNumber) {
      latest = {
        versionNumber,
        description: asString(record?.description) ?? '',
        markdownContent: asString(record?.markdownContent) ?? '',
      }
    }
  }
  const representative = combos[0]
  const metadata = {
    title: representative.title,
    projectManager: representative.projectManager,
    costumer: representative.costumer,
    authorIds: Array.from(new Set(
      combos.map((combo) => combo.authorId).filter((id): id is string => id !== null),
    )),
    costumersListIds: Array.from(new Set(
      combos.map((combo) => combo.costumersListId).filter((id): id is string => id !== null),
    )),
    description: latest?.description ?? '',
  }
  return {
    ...metadata,
    documentId: baseName,
    etag: null,
    currentVersionId: null,
    versionNumber: latest?.versionNumber ?? 0,
    draft: null,
    markdownContent: latest?.markdownContent ?? '',
    completeness: 'incomplete',
    provenance: 'legacy',
    provenanceDetail: 'legacy',
    legacy: true,
  }
}

export async function fetchExistingDocument(baseName: string): Promise<ExistingDocumentSummary | null> {
  const normalizedBaseName = baseName.trim()
  if (!normalizedBaseName) {
    return null
  }
  const found = await findDocumentByAlias(normalizedBaseName)
  if (!found) {
    return fetchLegacyExistingDocument(normalizedBaseName)
  }
  const document = await hydrateDocument(found.id, found)
  const snapshot = document.draft ?? document.currentVersion
  const metadata = snapshot ?? {
    title: normalizedBaseName,
    projectManager: '',
    costumer: '',
    authorIds: [],
    costumersListIds: [],
    description: '',
  }
  return {
    ...metadata,
    documentId: document.id,
    etag: document.draft?.etag ?? document.etag,
    currentVersionId: document.currentVersionId,
    versionNumber: document.currentVersion?.sequence ?? 0,
    draft: document.draft,
    markdownContent: snapshot?.markdownContent ?? '',
    completeness: document.currentVersion?.completeness ?? 'complete',
    provenance: document.currentVersion?.provenance ?? 'created',
    provenanceDetail: document.currentVersion?.provenanceDetail ?? null,
    legacy: document.currentVersion?.provenance === 'legacy',
  }
}

function buildComponents(input: SaveDocumentInput): DocumentComponent[] {
  const appendices = (input.appendixFileNames ?? []).map((logicalPath, index) => ({
    kind: 'appendix' as const,
    logicalPath,
    ordinal: index,
  }))
  const assets = (input.assetFileNames ?? []).map((logicalPath, index) => ({
    kind: 'asset' as const,
    logicalPath,
    ordinal: index,
  }))
  return [{
    kind: 'report',
    logicalPath: `${input.documentName}.md`,
    ordinal: 0,
    content: input.markdownContent,
    mimeType: 'text/markdown',
  }, ...appendices, ...assets]
}

function buildDraftPayload(input: SaveDocumentInput): Record<string, unknown> {
  return {
    metadata: {
      title: input.title,
      description: input.description,
      projectManager: input.projectManager,
      costumer: input.costumer,
      authorIds: input.authorIds,
      costumersListIds: input.costumersListIds,
    },
    components: buildComponents(input),
  }
}

export async function saveDocumentDraft(input: SaveDocumentInput): Promise<{ document: DocumentState; draft: DocumentDraft }> {
  if (input.authorIds.length === 0 || input.costumersListIds.length === 0) {
    throw new LocalizedError('reports.completeFields')
  }
  if (!input.description.trim()) {
    throw new LocalizedError('reports.completeFields')
  }

  const existing = await findDocumentByAlias(input.documentName)
  const draftPayload = buildDraftPayload(input)
  if (existing) {
    const headers = existing.draft?.etag ? { 'If-Match': existing.draft.etag } : undefined
    const result = await executeRequest('PUT', draftPath(existing.id), draftPayload, { headers })
    const draft = normalizeDraft(result.payload, result.headers.get('ETag'))
    if (!draft) {
      throw new ApiRequestError('The API did not return the saved draft.', 502, result.payload, 'invalidResponse')
    }
    return { document: { ...existing, draft }, draft }
  }

  const result = await executeRequest('POST', SETTINGS_DOCUMENTS_PATH, {
    alias: input.documentName,
    draft: draftPayload,
  })
  let document = normalizeDocument(result.payload, result.headers.get('ETag'))
  if (!document) {
    document = await findDocumentByAlias(input.documentName)
  }
  if (!document) {
    throw new ApiRequestError('The API did not return a document UUID.', 502, result.payload, 'invalidResponse')
  }
  const draft = document.draft
    ? { ...document.draft, etag: document.draft.etag ?? result.headers.get('ETag') }
    : normalizeDraft(asRecord(result.payload)?.draft, result.headers.get('ETag'))
  if (!draft) {
    throw new ApiRequestError('The API did not return the saved draft.', 502, result.payload, 'invalidResponse')
  }
  return { document: { ...document, draft }, draft }
}

function requireVersion(payload: unknown, documentId: string, etag: string | null = null): DocumentVersion {
  const version = normalizeVersion(payload, documentId)
  if (!version) {
    throw new ApiRequestError('The API did not return a complete version.', 502, payload, 'invalidResponse')
  }
  return { ...version, etag: etag ?? version.etag }
}

export function createIdempotencyKey(): string {
  return globalThis.crypto?.randomUUID?.()
    ?? `document-${Date.now()}-${Math.random().toString(16).slice(2)}`
}

export async function publishDocumentVersion(
  documentId: string,
  expectedCurrentVersionId: string | null,
  idempotencyKey: string,
  etag: string | null = null,
): Promise<DocumentVersion> {
  const result = await executeRequest('POST', versionsPath(documentId), {
    expectedCurrentVersionId,
  }, {
    headers: {
      'Idempotency-Key': idempotencyKey,
      ...(etag ? { 'If-Match': etag } : {}),
    },
  })
  return requireVersion(result.payload, documentId, result.headers.get('ETag'))
}

export async function saveDocument(input: SaveDocumentInput): Promise<number> {
  const { document } = await saveDocumentDraft(input)
  const version = await publishDocumentVersion(
    document.id,
    document.currentVersionId,
    createIdempotencyKey(),
  )
  return version.sequence
}

export async function fetchDocumentVersions(documentId: string): Promise<DocumentVersion[]> {
  const result = await executeRequest('GET', versionsPath(documentId))
  return unwrapCollection(result.payload)
    .map((item) => normalizeVersion(item, documentId))
    .filter((item): item is DocumentVersion => item !== null)
    .sort((left, right) => right.sequence - left.sequence)
}

export async function fetchDocumentVersion(documentId: string, versionId: string): Promise<DocumentVersion> {
  const result = await executeRequest('GET', versionPath(documentId, versionId))
  return requireVersion(result.payload, documentId, result.headers.get('ETag'))
}

export async function fetchVersionManifest(documentId: string, versionId: string): Promise<DocumentVersionManifest> {
  const result = await executeRequest('GET', `${versionPath(documentId, versionId)}/manifest`)
  const record = asRecord(result.payload)
  if (!record) {
    throw new ApiRequestError('The API returned an invalid version manifest.', 502, result.payload, 'invalidResponse')
  }
  return {
    versionId: asString(record.versionId) ?? versionId,
    checksum: asString(record.checksum) ?? asString(record.manifestChecksum),
    generatedAt: asString(record.generatedAt),
    components: normalizeComponents(record.components),
    raw: record,
  }
}

export async function compareDocumentVersions(
  documentId: string,
  fromVersionId: string,
  toVersionId: string,
): Promise<DocumentVersionComparison> {
  const result = await executeRequest('GET',
    `${versionsPath(documentId)}/compare?from=${encodeURIComponent(fromVersionId)}&to=${encodeURIComponent(toVersionId)}`)
  const record = asRecord(result.payload)
  return {
    fromVersionId,
    toVersionId,
    metadata: Array.isArray(record?.metadata)
      ? record.metadata
      : Array.isArray(record?.metadataChanges)
        ? record.metadataChanges
        : [],
    components: Array.isArray(record?.components)
      ? record.components
      : Array.isArray(record?.componentChanges)
        ? record.componentChanges
        : [],
  }
}

export async function restoreDocumentVersion(
  documentId: string,
  versionId: string,
  expectedCurrentVersionId: string | null,
  idempotencyKey: string,
  discardPendingDraft = false,
  etag: string | null = null,
): Promise<DocumentVersion> {
  const result = await executeRequest('POST', `${versionPath(documentId, versionId)}/restore`, {
    expectedCurrentVersionId,
    discardPendingDraft,
  }, {
    headers: {
      'Idempotency-Key': idempotencyKey,
      ...(etag ? { 'If-Match': etag } : {}),
    },
  })
  return requireVersion(result.payload, documentId, result.headers.get('ETag'))
}

export async function discardDocumentDraft(documentId: string, draftEtag: string | null): Promise<void> {
  await executeRequest('DELETE', draftPath(documentId), undefined, {
    headers: draftEtag ? { 'If-Match': draftEtag } : undefined,
  })
}

export async function archiveDocumentById(documentId: string, etag: string | null): Promise<void> {
  await executeRequest('POST', `${documentPath(documentId)}/archive`, undefined, {
    headers: etag ? { 'If-Match': etag } : undefined,
  })
}

export async function deleteDocument(baseName: string): Promise<void> {
  const document = await findDocumentByAlias(baseName)
  if (document) {
    await archiveDocumentById(document.id, document.etag)
    return
  }
  const combos = await fetchLegacyDocumentCombos(baseName)
  for (const combo of combos) {
    await executeRequest('DELETE', `${SETTINGS_DOCUMENTS_PATH}/${encodeURIComponent(combo.documentName)}`)
  }
}

export async function fetchAllDocumentBaseNames(): Promise<string[]> {
  const response = await executeRequest('GET', SETTINGS_DOCUMENTS_PATH)
  const aliases = unwrapCollection(response.payload).flatMap((item) => {
    const record = asRecord(item)
    if (record?.archived === true || record?.status === 'archived') {
      return []
    }
    const alias = asString(record?.alias) ?? asString(record?.legacyName)
    if (alias) {
      return [alias]
    }
    const documentName = asString(record?.documentName)
    const parsed = documentName ? parseComboDocumentName(documentName) : null
    return parsed ? [parsed.baseName] : documentName ? [documentName] : []
  })
  return Array.from(new Set(aliases))
}

async function throwOnResponseError(response: Response): Promise<never> {
  const responseText = await response.text()
  let payload: unknown = responseText
  try {
    payload = JSON.parse(responseText) as unknown
  } catch {
    // Preserve plain-text API failures.
  }
  const record = asRecord(payload)
  const message = asString(record?.detail)
    ?? asString(record?.message)
    ?? asString(record?.error)
    ?? responseText
    ?? `Request failed with status ${response.status}`
  throw new ApiRequestError(message, response.status, payload)
}

export async function fetchVersionArchive(documentId: string, versionId: string): Promise<Blob> {
  const response = await fetch(`${versionPath(documentId, versionId)}/archive`, {
    method: 'GET',
    // The backend produces application/octet-stream for this route; application/zip alone yields 406.
    headers: { Accept: 'application/octet-stream, application/zip' },
  })
  if (!response.ok) {
    await throwOnResponseError(response)
  }
  return response.blob()
}

export async function fetchVersionReportContent(
  documentId: string,
  versionId: string,
  component?: Pick<DocumentComponent, 'logicalPath'>,
): Promise<string> {
  try {
    const archive = await fetchVersionArchive(documentId, versionId)
    const entries = unzipSync(new Uint8Array(await archive.arrayBuffer()))
    const preferredPath = component?.logicalPath.replace(/^\/+/, '')
    const entryPath = preferredPath
      ? entries[preferredPath] ? preferredPath : undefined
      : Object.keys(entries).find((path) => {
          const normalizedPath = path.replace(/^\/+/, '')
          return normalizedPath !== 'manifest.json'
            && /\.(?:md|markdown|txt)$/i.test(normalizedPath)
        })
    const content = entryPath ? entries[entryPath] : undefined
    if (!content) {
      throw new LocalizedError('reports.versionContentUnavailable')
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(content)
  } catch (archiveError) {
    if (archiveError instanceof LocalizedError || archiveError instanceof ApiRequestError) {
      throw archiveError
    }
    throw new LocalizedError('reports.versionContentUnavailable')
  }
}

export async function fetchReportPdf(
  documentId: string,
  versionId: string,
  legacyVersionNumber?: never,
): Promise<Blob>
export async function fetchReportPdf(
  fileName: string,
  markdownContent: string,
  legacyVersionNumber: number,
): Promise<Blob>
export async function fetchReportPdf(
  documentOrFileName: string,
  versionIdOrMarkdown: string,
  legacyVersionNumber?: number,
): Promise<Blob> {
  const isLegacy = legacyVersionNumber !== undefined
  let response: Response
  if (isLegacy) {
    const saveResponse = await fetch(`${REPORTER_API_PATH}/report/${encodeURIComponent(documentOrFileName)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'text/markdown' },
      body: versionIdOrMarkdown,
    })
    if (!saveResponse.ok) {
      await throwOnResponseError(saveResponse)
    }
    const pdfUrl = new URL(
      `${REPORTER_API_PATH}/report/${encodeURIComponent(documentOrFileName)}/pdf`,
      window.location.origin,
    )
    pdfUrl.searchParams.set('versionNumber', formatDocumentVersion(legacyVersionNumber))
    response = await fetch(pdfUrl, { method: 'GET', headers: { Accept: 'application/pdf' } })
  } else {
    response = await fetch(
      `${versionPath(documentOrFileName, versionIdOrMarkdown)}/pdf`,
      { method: 'GET', headers: { Accept: 'application/pdf' } },
    )
  }
  if (!response.ok) {
    await throwOnResponseError(response)
  }
  return response.blob()
}

export async function fetchStoredReportPdf(fileName: string): Promise<Blob> {
  const response = await fetch(
    `${REPORTER_API_PATH}/report/${encodeURIComponent(fileName)}/pdf`,
    { method: 'GET', headers: { Accept: 'application/pdf' } },
  )
  if (!response.ok) {
    await throwOnResponseError(response)
  }
  return response.blob()
}

export function isLegacyDocumentName(documentName: string): boolean {
  return documentName.includes(COMBO_DELIMITER)
}
