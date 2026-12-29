import { afterEach, describe, expect, it, vi } from 'vitest'
import { SETTINGS_DOCUMENTS_PATH } from '../config/api'
import {
  fetchVersionArchive,
  fetchReportPdf,
  fetchStoredReportPdf,
  publishDocumentVersion,
  restoreDocumentVersion,
  saveDocumentDraft,
} from './documentVersionService'

const draftInput = {
  documentName: 'assessment',
  title: 'Assessment',
  description: 'Complete snapshot',
  projectManager: 'Manager',
  costumer: 'Customer',
  authorIds: ['author-1', 'author-2'],
  costumersListIds: ['customer-1', 'customer-2'],
  markdownContent: '# Report',
  appendixFileNames: ['assessment-appendix.md'],
  assetFileNames: ['logo.png'],
}

function draftPayload() {
  return {
    updatedAt: '2026-01-01T00:00:00Z',
    metadata: {
      title: 'Assessment',
      description: 'Complete snapshot',
      projectManager: 'Manager',
      costumer: 'Customer',
      authorIds: ['author-1', 'author-2'],
      costumersListIds: ['customer-1', 'customer-2'],
    },
    components: [
      { kind: 'report', logicalPath: 'assessment.md', ordinal: 0, content: '# Report' },
      { kind: 'appendix', logicalPath: 'assessment-appendix.md', ordinal: 0 },
      { kind: 'asset', logicalPath: 'logo.png', ordinal: 0 },
    ],
  }
}

function versionPayload(id = 'version-2') {
  return {
    ...draftPayload(),
    id,
    documentId: 'document-1',
    sequence: 2,
    label: '2',
    createdAt: '2026-01-02T00:00:00Z',
    completeness: 'complete',
    provenance: 'created',
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('document version client', () => {
  it('creates one logical document with an aggregated draft instead of author x customer rows', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json([]))
      .mockResolvedValueOnce(Response.json({
        id: 'document-1',
        alias: 'assessment',
        draft: draftPayload(),
      }, { status: 201, headers: { ETag: '"draft-1"' } }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await saveDocumentDraft(draftInput)

    expect(result.document.id).toBe('document-1')
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(fetchMock.mock.calls[1][0]).toBe(SETTINGS_DOCUMENTS_PATH)
    const body = JSON.parse(fetchMock.mock.calls[1][1].body as string) as Record<string, unknown>
    expect(body.alias).toBe('assessment')
    expect(JSON.stringify(body)).not.toContain('::')
    expect(body.draft).toMatchObject({
      metadata: {
        authorIds: ['author-1', 'author-2'],
        costumersListIds: ['customer-1', 'customer-2'],
      },
    })
  })

  it('publishes with expected version and reuses the idempotency key for retries', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(Response.json(versionPayload()))
      .mockResolvedValueOnce(Response.json(versionPayload()))
    vi.stubGlobal('fetch', fetchMock)

    await publishDocumentVersion('document-1', 'version-1', 'retry-key', '"document-1"')
    await publishDocumentVersion('document-1', 'version-1', 'retry-key', '"document-1"')

    for (const call of fetchMock.mock.calls) {
      expect(call[0]).toBe(`${SETTINGS_DOCUMENTS_PATH}/document-1/versions`)
      expect(call[1].headers).toMatchObject({
        'Idempotency-Key': 'retry-key',
        'If-Match': '"document-1"',
      })
      expect(JSON.parse(call[1].body as string)).toEqual({
        expectedCurrentVersionId: 'version-1',
      })
    }
  })

  it('restores as a new version and requires explicit pending-draft handling', async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json(versionPayload('version-3')))
    vi.stubGlobal('fetch', fetchMock)

    await restoreDocumentVersion(
      'document-1',
      'version-1',
      'version-2',
      'restore-key',
      true,
      '"document-2"',
    )

    expect(fetchMock.mock.calls[0][0]).toBe(
      `${SETTINGS_DOCUMENTS_PATH}/document-1/versions/version-1/restore`,
    )
    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string)).toEqual({
      expectedCurrentVersionId: 'version-2',
      discardPendingDraft: true,
    })
    expect(fetchMock.mock.calls[0][1].headers).toMatchObject({
      'Idempotency-Key': 'restore-key',
      'If-Match': '"document-2"',
    })
  })

  it('exports an archive by immutable document and version IDs', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(new Blob(['zip'])))
    vi.stubGlobal('fetch', fetchMock)

    await expect(fetchVersionArchive('document-1', 'version-1')).resolves.toBeInstanceOf(Blob)

    expect(fetchMock).toHaveBeenCalledWith(
      `${SETTINGS_DOCUMENTS_PATH}/document-1/versions/version-1/archive`,
      expect.objectContaining({ method: 'GET' }),
    )
  })

  it('exports a PDF by immutable document and version IDs', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(new Blob(['pdf'])))
    vi.stubGlobal('fetch', fetchMock)

    await expect(fetchReportPdf('document-1', 'version-1')).resolves.toBeInstanceOf(Blob)

    expect(fetchMock).toHaveBeenCalledWith(
      `${SETTINGS_DOCUMENTS_PATH}/document-1/versions/version-1/pdf`,
      expect.objectContaining({ method: 'GET' }),
    )
  })

  it('exports the stored report through the reporter service', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(new Blob(['pdf'])))
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      fetchStoredReportPdf('ml-applications-lab-2.md'),
    ).resolves.toBeInstanceOf(Blob)

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/reporter/report/ml-applications-lab-2.md/pdf',
      expect.objectContaining({ method: 'GET' }),
    )
  })
})
