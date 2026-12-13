import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Alert, Button, FormGroup, Modal, ModalBody, ModalFooter, ModalHeader, TextArea } from '@patternfly/react-core'
import { EyeIcon } from '@patternfly/react-icons'
import { useI18n } from './i18n'

interface ReportMarkdownEditorProps {
  isOpen: boolean
  fileName: string
  content: string
  onChange: (content: string) => void
  saveContent: (fileName: string, content: string) => Promise<void>
  onPreview: () => void
  onClose: () => void
}

export default function ReportMarkdownEditor({
  isOpen, fileName, content, onChange, saveContent, onPreview, onClose,
}: ReportMarkdownEditorProps) {
  const { t } = useI18n()
  const [savedContent, setSavedContent] = useState(content)
  const saved = useRef(content)
  const latest = useRef({ content, saveContent, t })
  const pending = useRef<Promise<boolean> | null>(null)
  const closing = useRef(false)
  const [isSaving, setIsSaving] = useState(false)
  const [isClosing, setIsClosing] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useLayoutEffect(() => {
    latest.current = { content, saveContent, t }
  }, [content, saveContent, t])

  const persist = useCallback(async (): Promise<boolean> => {
    if (pending.current) return pending.current
    const snapshot = latest.current.content
    if (snapshot === saved.current) return true

    setIsSaving(true)
    setError(null)
    const request = (async () => {
      try {
        await Promise.resolve().then(() => latest.current.saveContent(fileName, snapshot))
        saved.current = snapshot
        setSavedContent(snapshot)
        return true
      } catch (saveError) {
        setError(saveError instanceof Error ? saveError.message : latest.current.t('reports.autosaveError'))
        return false
      } finally {
        setIsSaving(false)
        pending.current = null
      }
    })()
    pending.current = request
    return request
  }, [fileName])

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!closing.current) void persist()
    }, 5000)
    return () => window.clearInterval(timer)
  }, [persist])

  async function close() {
    if (closing.current) return
    closing.current = true
    setIsClosing(true)
    if (pending.current) await pending.current
    const success = await persist()
    if (success) {
      onClose()
    } else {
      closing.current = false
      setIsClosing(false)
    }
  }

  const status = isSaving ? t('reports.autosaveSaving')
    : content !== savedContent ? t('reports.autosavePending')
      : t('reports.autosaveSaved')

  return (
    <Modal width="min(76rem, 94vw)" isOpen={isOpen} onClose={() => void close()}>
      <ModalHeader title={`${t('reports.edit')} ${fileName}`} labelId="report-edit-title" />
      <ModalBody>
        <p role="status" aria-live="polite">{status}</p>
        {error ? <Alert isInline variant="danger" title={t('reports.autosaveError')}>{error}</Alert> : null}
        <FormGroup label={t('reports.markdownContent')} fieldId="report-edit-content">
          <TextArea
            id="report-edit-content"
            className="report-frame-editor"
            value={content}
            isDisabled={isClosing}
            resizeOrientation="vertical"
            onChange={(_event, value) => onChange(value)}
          />
        </FormGroup>
      </ModalBody>
      <ModalFooter>
        <Button variant="secondary" icon={<EyeIcon />} onClick={onPreview}>{t('reports.preview')}</Button>
        <Button variant="link" onClick={() => void close()} isLoading={isClosing} isDisabled={isClosing}>
          {t('common.close')}
        </Button>
      </ModalFooter>
    </Modal>
  )
}
