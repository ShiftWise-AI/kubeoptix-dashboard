import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent, FormEvent, ReactNode } from 'react'
import {
  Alert,
  Button,
  Card,
  CardBody,
  CardFooter,
  CardHeader,
  CardTitle,
  Content,
  DescriptionList,
  DescriptionListDescription,
  DescriptionListGroup,
  DescriptionListTerm,
  Divider,
  Flex,
  FlexItem,
  Form,
  FormGroup,
  FormHelperText,
  FormSelect,
  FormSelectOption,
  Grid,
  GridItem,
  HelperText,
  HelperTextItem,
  Label,
  List,
  ListItem,
  MenuToggle,
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalVariant,
  PageSection,
  Select,
  SelectList,
  SelectOption,
  Switch,
  TextInput,
  Title,
  Tooltip,
} from '@patternfly/react-core'
import {
  createSystemSettings,
  deleteSystemLogo,
  discoverLlmModels,
  fetchSystemLogoUrl,
  getActiveAiProvider,
  isUsableCredential,
  updateSystemSettings,
  uploadSystemLogo,
  validateLlmConnection,
  validateLogoFile,
  type AiProvider,
  type CredentialAction,
  type Language,
  type LlmModelOption,
  type SettingsStatus,
  type SystemSettings,
  type SystemSettingsInput,
} from './services/settingsService'
import {
  BanIcon,
  CheckCircleIcon,
  CogIcon,
  PencilAltIcon,
  UploadIcon,
} from '@patternfly/react-icons'
import { useDateTimeFormatter, useI18n, type TranslationKey } from './i18n'
import { formatUiMessage, toUiMessage, type UiMessage } from './utils/uiMessage'

type ConfigurationsPageProps = {
  settings: SystemSettings | null
  isSaving: boolean
  isSavingLanguage: boolean
  onSavingChange: (isSaving: boolean) => void
  onSettingsChange: (settings: SystemSettings) => void
}

const LANGUAGE_OPTION_KEYS: { value: Language; labelKey: TranslationKey }[] = [
  { value: 'pt-BR', labelKey: 'settings.languagePt' },
  { value: 'en-US', labelKey: 'settings.languageEn' },
  { value: 'es-ES', labelKey: 'settings.languageEs' },
  { value: 'it-IT', labelKey: 'settings.languageIt' },
]

const STATUS_OPTION_KEYS: { value: SettingsStatus; labelKey: TranslationKey }[] = [
  { value: 'active', labelKey: 'settings.statusActive' },
  { value: 'inactive', labelKey: 'settings.statusInactive' },
]

const AI_PROVIDER_OPTION_KEYS: { value: AiProvider; labelKey: TranslationKey }[] = [
  { value: 'openai', labelKey: 'settings.providerOpenAi' },
  { value: 'gemini', labelKey: 'settings.providerGemini' },
  { value: 'anthropic', labelKey: 'settings.providerAnthropic' },
  { value: 'xai', labelKey: 'settings.providerXai' },
]

function createEmptyFormState(language: Language): SystemSettingsInput {
  return {
    language,
    cursorApiKey: '',
    cursorModel: '',
    llmApiKey: '',
    llmModel: '',
    llmProvider: 'openai',
    status: 'active',
    defaultExtractionMethod: 'ml',
    anonymizeApplicationLogs: false,
  }
}

function toFormState(settings: SystemSettings): SystemSettingsInput {
  return {
    language: settings.language,
    cursorApiKey: '',
    cursorModel: settings.cursorModel ?? '',
    llmApiKey: '',
    llmModel: settings.llmModel ?? '',
    llmProvider: getActiveAiProvider(settings),
    status: settings.status,
    defaultExtractionMethod: settings.defaultExtractionMethod,
    anonymizeApplicationLogs: settings.anonymizeApplicationLogs,
  }
}

function languageLabelKey(language: Language): TranslationKey {
  switch (language) {
    case 'pt-BR':
      return 'settings.languagePt'
    case 'en-US':
      return 'settings.languageEn'
    case 'es-ES':
      return 'settings.languageEs'
    case 'it-IT':
      return 'settings.languageIt'
  }
}

function statusLabelKey(status: SettingsStatus): TranslationKey {
  return status === 'active' ? 'settings.statusActive' : 'settings.statusInactive'
}

function ConfigurationsPage({ settings, isSaving, isSavingLanguage, onSavingChange, onSettingsChange }: ConfigurationsPageProps) {
  const { t, language } = useI18n()
  const { getFormattedDateTime } = useDateTimeFormatter()
  const [formState, setFormState] = useState<SystemSettingsInput>(() => (
    settings ? toFormState(settings) : createEmptyFormState(language)
  ))
  const [saveError, setSaveError] = useState<UiMessage | null>(null)
  const [saveSuccess, setSaveSuccess] = useState(false)
  const [isAnonymizationConfirmationOpen, setIsAnonymizationConfirmationOpen] = useState(false)
  const [llmCredentialAction, setLlmCredentialAction] = useState<CredentialAction>('unchanged')
  const [discoveredModels, setDiscoveredModels] = useState<LlmModelOption[]>([])
  const [isDiscoveringModels, setIsDiscoveringModels] = useState(false)
  const [discoveryError, setDiscoveryError] = useState<UiMessage | null>(null)
  const [discoveryAttempt, setDiscoveryAttempt] = useState(0)
  const [isModelMenuOpen, setIsModelMenuOpen] = useState(false)
  const [isValidatingConnection, setIsValidatingConnection] = useState(false)
  const [validationMessage, setValidationMessage] = useState<UiMessage | null>(null)
  const [isValidationSuccess, setIsValidationSuccess] = useState(false)
  const [validationLatency, setValidationLatency] = useState<number | null>(null)
  const validationRequestRef = useRef(0)
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [storedLogoUrl, setStoredLogoUrl] = useState<string | null>(null)
  const [logoRevision, setLogoRevision] = useState(0)
  const [pendingLogoFile, setPendingLogoFile] = useState<File | null>(null)
  const [pendingLogoUrl, setPendingLogoUrl] = useState<string | null>(null)
  const [logoError, setLogoError] = useState<UiMessage | null>(null)
  const [isRemovingLogo, setIsRemovingLogo] = useState(false)
  const logoInputRef = useRef<HTMLInputElement | null>(null)
  const hasStoredLogo = settings?.hasLogo ?? false
  const hasStoredCredential = Boolean(
    settings
    && getActiveAiProvider(settings) === formState.llmProvider
    && (settings.llmCredential?.configured || settings.llmApiKeyConfigured || settings.llmCredentialConfigured),
  )

  useEffect(() => {
    validationRequestRef.current += 1
    setValidationMessage(null)
    setIsValidationSuccess(false)
    setValidationLatency(null)
    setIsValidatingConnection(false)
  }, [formState.llmProvider, formState.llmModel, formState.llmApiKey, llmCredentialAction, isEditModalOpen, settings])

  useEffect(() => () => { validationRequestRef.current += 1 }, [])

  useEffect(() => {
    let active = true
    setDiscoveredModels([])
    setDiscoveryError(null)
    setIsDiscoveringModels(false)
    setIsModelMenuOpen(false)

    const provider = formState.llmProvider
    const credential = llmCredentialAction === 'replace' ? formState.llmApiKey?.trim() : undefined
    if (llmCredentialAction === 'replace' && (!credential || !isUsableCredential(credential))) {
      setDiscoveryError({ key: 'settings.credentialRequiredPlaceholder' })
      return
    }
    const canDiscover = provider && (llmCredentialAction === 'replace' ? credential : llmCredentialAction !== 'clear' && hasStoredCredential)
    if ((!isEditModalOpen && settings) || !canDiscover) return

    setIsDiscoveringModels(true)
    const timeoutId = window.setTimeout(() => {
      void (async () => {
        try {
          const { models, inconclusive } = await discoverLlmModels(provider, credential)
          if (!active) return
          setDiscoveredModels(models)
          if (inconclusive > 0) setDiscoveryError({ key: 'settings.modelDiscoveryIncomplete', params: { count: inconclusive } })
          else if (models.length === 0) setDiscoveryError({ key: 'settings.modelDiscoveryEmpty' })
        } catch (error) {
          if (active) setDiscoveryError(toUiMessage(error, 'settings.modelDiscoveryFailed'))
        } finally {
          if (active) setIsDiscoveringModels(false)
        }
      })()
    }, credential ? 600 : 0)

    return () => {
      active = false
      window.clearTimeout(timeoutId)
    }
  }, [discoveryAttempt, formState.llmApiKey, formState.llmProvider, hasStoredCredential, isEditModalOpen, llmCredentialAction, settings])

  useEffect(() => {
    setStoredLogoUrl(null)
    if (!hasStoredLogo) return

    let active = true
    void fetchSystemLogoUrl().then((url) => {
      if (active) setStoredLogoUrl(url)
      else if (url) URL.revokeObjectURL(url)
    }, (error: unknown) => {
      if (active) setLogoError(toUiMessage(error, 'settings.couldNotLoadLogo'))
    })
    return () => { active = false }
  }, [hasStoredLogo, logoRevision])

  useEffect(() => {
    setFormState((previous) => previous.language === language ? previous : { ...previous, language })
  }, [language])

  // Object URLs must be revoked to avoid leaking the decoded image in memory.
  useEffect(() => {
    return () => {
      if (pendingLogoUrl) {
        URL.revokeObjectURL(pendingLogoUrl)
      }
    }
  }, [pendingLogoUrl])

  useEffect(() => {
    return () => {
      if (storedLogoUrl) {
        URL.revokeObjectURL(storedLogoUrl)
      }
    }
  }, [storedLogoUrl])

  function clearPendingLogo() {
    setPendingLogoUrl((previousUrl) => {
      if (previousUrl) {
        URL.revokeObjectURL(previousUrl)
      }
      return null
    })
    setPendingLogoFile(null)
    setLogoError(null)

    if (logoInputRef.current) {
      logoInputRef.current.value = ''
    }
  }

  function handleLogoSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]

    if (!file) {
      clearPendingLogo()
      return
    }

    const validationError = validateLogoFile(file)

    if (validationError) {
      clearPendingLogo()
      setLogoError({ key: validationError === 'unsupportedType' ? 'settings.logoUnsupportedType' : 'settings.logoTooLarge' })
      return
    }

    setLogoError(null)
    setPendingLogoFile(file)
    setPendingLogoUrl((previousUrl) => {
      if (previousUrl) {
        URL.revokeObjectURL(previousUrl)
      }
      return URL.createObjectURL(file)
    })
  }

  // The logo endpoint requires an existing settings record, so it runs after the record is saved.
  async function persistPendingLogo(savedSettings: SystemSettings): Promise<SystemSettings> {
    if (!pendingLogoFile) {
      return savedSettings
    }

    const updated = await uploadSystemLogo(pendingLogoFile)
    clearPendingLogo()
    setLogoRevision((revision) => revision + 1)
    return updated
  }

  async function handleRemoveStoredLogo() {
    if (!settings) return
    setIsRemovingLogo(true)
    setLogoError(null)

    try {
      await deleteSystemLogo()
      onSettingsChange({ ...settings, hasLogo: false })
    } catch (error) {
      setLogoError(toUiMessage(error, 'settings.couldNotRemoveLogo'))
    } finally {
      setIsRemovingLogo(false)
    }
  }

  function updateFormField<Field extends keyof SystemSettingsInput>(field: Field, value: SystemSettingsInput[Field]) {
    setFormState((previousState) => ({ ...previousState, [field]: value }))
  }

  function buildProviderInput(): SystemSettingsInput {
    const input: SystemSettingsInput = {
      ...formState,
    }
    if (llmCredentialAction === 'replace') {
      input.llmApiKeyAction = 'replace'
    } else if (llmCredentialAction === 'clear') {
      input.llmApiKeyAction = 'clear'
      input.llmApiKey = ''
    } else {
      delete input.llmApiKey
      delete input.llmApiKeyAction
    }
    delete input.cursorApiKey
    return input
  }

  async function handleValidateConnection() {
    if (!formState.llmProvider || !formState.llmModel.trim()) {
      setValidationMessage({ key: 'settings.validationMissingModel' })
      setIsValidationSuccess(false)
      return
    }
    const requestId = ++validationRequestRef.current
    const startedAt = performance.now()
    setIsValidatingConnection(true)
    setValidationMessage(null)
    setValidationLatency(null)

    try {
      const result = await validateLlmConnection(
        formState.llmProvider,
        formState.llmModel.trim(),
        llmCredentialAction === 'replace' ? formState.llmApiKey : undefined,
      )
      if (requestId !== validationRequestRef.current) return
      setValidationLatency(performance.now() - startedAt)
      setValidationMessage(result.valid
        ? { key: 'settings.validationSuccess' }
        : { key: result.inconclusive ? 'settings.validationInconclusive' : 'settings.validationFailed' })
      setIsValidationSuccess(result.valid)
    } catch (error) {
      if (requestId !== validationRequestRef.current) return
      setValidationLatency(performance.now() - startedAt)
      setValidationMessage(classifyValidationError(error))
      setIsValidationSuccess(false)
    } finally {
      if (requestId === validationRequestRef.current) setIsValidatingConnection(false)
    }
  }

  function classifyValidationError(error: unknown): UiMessage {
    if (typeof error === 'object' && error !== null && 'statusCode' in error) {
      const statusCode = (error as { statusCode: number }).statusCode
      if (statusCode === 401 || statusCode === 403) return { key: 'settings.validationAuthentication' }
      if (statusCode === 404) return { key: 'settings.validationServiceUnavailable' }
      if (statusCode === 422) return { key: 'settings.validationUnsupportedModel' }
      if (statusCode === 429) return { key: 'settings.validationQuota' }
    }
    if (typeof error === 'object' && error !== null && 'failureKind' in error) {
      const failureKind = (error as { failureKind?: string }).failureKind
      if (failureKind === 'network') return { key: 'settings.validationNetwork' }
      if (failureKind === 'timeout') return { key: 'settings.validationTimeout' }
    }
    return toUiMessage(error, 'settings.validationFailed')
  }

  async function handleCreateSubmit(event: FormEvent) {
    event.preventDefault()
    if (isSaving || isAnonymizationConfirmationOpen) return
    if (llmCredentialAction === 'replace' && !formState.llmModel.trim()) {
      setSaveError({ key: 'settings.validationMissingModel' })
      return
    }
    onSavingChange(true)
    setSaveError(null)
    setSaveSuccess(false)

    try {
      const saved = await createSystemSettings(buildProviderInput())
      onSettingsChange(saved)
      const created = await persistPendingLogo(saved)
      setFormState(toFormState(created))
      onSettingsChange(created)
      setSaveSuccess(true)
    } catch {
      setSaveError({ key: 'settings.couldNotSaveDetail' })
    } finally {
      onSavingChange(false)
    }
  }

  async function handleUpdateSubmit(event: FormEvent) {
    event.preventDefault()
    if (isSaving || isSavingLanguage || isRemovingLogo || isAnonymizationConfirmationOpen) return
    if ((llmCredentialAction === 'replace' || formState.llmProvider !== (settings && getActiveAiProvider(settings)))
      && !formState.llmModel.trim()) {
      setSaveError({ key: 'settings.validationMissingModel' })
      return
    }
    onSavingChange(true)
    setSaveError(null)
    setSaveSuccess(false)

    try {
      const input: Partial<SystemSettingsInput> = buildProviderInput()
      if (settings && input.anonymizeApplicationLogs === settings.anonymizeApplicationLogs) {
        delete input.anonymizeApplicationLogs
      }
      const saved = await updateSystemSettings(input)
      onSettingsChange(saved)
      const updated = await persistPendingLogo(saved)
      setFormState(toFormState(updated))
      onSettingsChange(updated)
      setIsEditModalOpen(false)
      setSaveSuccess(true)
    } catch {
      setSaveError({ key: 'settings.couldNotUpdateDetail' })
    } finally {
      onSavingChange(false)
    }
  }

  function openEditModal() {
    if (!settings) {
      return
    }
    setFormState(toFormState(settings))
    setLlmCredentialAction('unchanged')
    setDiscoveredModels([])
    setDiscoveryError(null)
    setValidationMessage(null)
    setIsValidationSuccess(false)
    setSaveError(null)
    setSaveSuccess(false)
    setIsAnonymizationConfirmationOpen(false)
    clearPendingLogo()
    setIsEditModalOpen(true)
  }

  function renderLogoField() {
    const previewUrl = pendingLogoUrl ?? storedLogoUrl

    return (
      <FormGroup label={t('settings.logo')} fieldId="settings-logo">
        <input
          id="settings-logo"
          ref={logoInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/svg+xml"
          onChange={handleLogoSelected}
          className="settings-logo-input"
        />
        <Flex alignItems={{ default: 'alignItemsCenter' }} gap={{ default: 'gapMd' }}>
          <Button
            variant="secondary"
            icon={<UploadIcon />}
            onClick={() => logoInputRef.current?.click()}
            isDisabled={isSaving}
            aria-describedby="settings-logo-file-name"
          >
            {t('settings.logoChoose')}
          </Button>
          <span id="settings-logo-file-name" className="settings-muted-text">
            {pendingLogoFile?.name ?? t('settings.logoNoFile')}
          </span>
        </Flex>
        <FormHelperText>
          <HelperText>
            <HelperTextItem variant={logoError ? 'error' : 'default'}>
              {formatUiMessage(logoError, t) ?? t('settings.logoHelp')}
            </HelperTextItem>
          </HelperText>
        </FormHelperText>
        {previewUrl ? (
          <div className="settings-logo-preview">
            <img src={previewUrl} alt={t('settings.logoPreviewAlt')} className="settings-logo-preview-image" />
            <div className="settings-logo-preview-actions">
              <span className="settings-logo-preview-caption">
                {pendingLogoUrl
                  ? t('settings.logoPreviewPending', { name: pendingLogoFile?.name ?? '' })
                  : t('settings.logoCurrent')}
              </span>
              {pendingLogoUrl ? (
                <Button variant="link" isInline onClick={clearPendingLogo} isDisabled={isSaving}>
                  {t('settings.logoDiscard')}
                </Button>
              ) : (
                <Button
                  variant="link"
                  isInline
                  isDanger
                  onClick={() => void handleRemoveStoredLogo()}
                  isLoading={isRemovingLogo}
                  isDisabled={isRemovingLogo || isSaving}
                >
                  {t('settings.logoRemove')}
                </Button>
              )}
            </div>
          </div>
        ) : null}
      </FormGroup>
    )
  }

  function renderSetupChecklist() {
    return (
      <section className="settings-checklist" aria-labelledby="settings-checklist-title">
        <Title headingLevel="h3" size="md" id="settings-checklist-title">
          {t('settings.initialChecklistTitle')}
        </Title>
        <List>
          <ListItem>{t('settings.initialChecklistLanguage')}</ListItem>
          <ListItem>{t('settings.initialChecklistIntegrations')}</ListItem>
          <ListItem>{t('settings.initialChecklistWorkflow')}</ListItem>
          <ListItem>{t('settings.initialChecklistBranding')}</ListItem>
        </List>
      </section>
    )
  }

  function renderFormFields() {
    const selectedModel = discoveredModels.find((model) => model.id === formState.llmModel)
    const selectedModelLabel = selectedModel?.name && selectedModel.name !== selectedModel.id
      ? `${selectedModel.name} (${selectedModel.id})`
      : formState.llmModel

    return (
      <Grid hasGutter md={6}>
        <GridItem md={12}>
          <FormGroup label={t('settings.anonymizeLogs')} fieldId="settings-anonymize-logs">
            <Switch
              id="settings-anonymize-logs"
              label={t(formState.anonymizeApplicationLogs ? 'settings.anonymizationOn' : 'settings.anonymizationOff')}
              aria-label={t('settings.anonymizeLogs')}
              isChecked={formState.anonymizeApplicationLogs}
              onChange={(_event, checked) => {
                if (checked) setIsAnonymizationConfirmationOpen(true)
                else updateFormField('anonymizeApplicationLogs', false)
              }}
              aria-describedby="settings-anonymization-warning"
            />
            <div className="settings-anonymization-notice" aria-live="polite">
              <Alert id="settings-anonymization-warning" isInline variant="warning" title={t('settings.anonymizeLogs')}>
                {t(isAnonymizationConfirmationOpen || formState.anonymizeApplicationLogs
                  ? 'settings.anonymizationEnabledWarning' : 'settings.anonymizationDisabledWarning')}
                {' '}{t('settings.anonymizationNextCollection')}
                {isAnonymizationConfirmationOpen ? (
                  <Flex className="settings-anonymization-actions" gap={{ default: 'gapSm' }}>
                    <Button type="button" variant="primary" onClick={() => {
                      updateFormField('anonymizeApplicationLogs', true)
                      setIsAnonymizationConfirmationOpen(false)
                    }}>
                      {t('settings.anonymizationAgree')}
                    </Button>
                    <Button type="button" variant="secondary" onClick={() => setIsAnonymizationConfirmationOpen(false)}>
                      {t('common.cancel')}
                    </Button>
                  </Flex>
                ) : null}
              </Alert>
            </div>
          </FormGroup>
        </GridItem>
        <GridItem>
          <FormGroup label={t('settings.language')} isRequired fieldId="settings-language">
            <FormSelect
              id="settings-language"
              value={formState.language}
              onChange={(_event, value) => updateFormField('language', value as Language)}
            >
              {LANGUAGE_OPTION_KEYS.map((option) => (
                <FormSelectOption key={option.value} value={option.value} label={t(option.labelKey)} />
              ))}
            </FormSelect>
          </FormGroup>
        </GridItem>
        <GridItem>
          <FormGroup label={t('settings.status')} isRequired fieldId="settings-status">
            <FormSelect
              id="settings-status"
              value={formState.status}
              onChange={(_event, value) => updateFormField('status', value as SettingsStatus)}
            >
              {STATUS_OPTION_KEYS.map((option) => (
                <FormSelectOption key={option.value} value={option.value} label={t(option.labelKey)} />
              ))}
            </FormSelect>
          </FormGroup>
        </GridItem>
        <GridItem>
          <FormGroup label={t('settings.llmProvider')} isRequired fieldId="settings-llm-provider">
            <FormSelect
              id="settings-llm-provider"
              value={formState.llmProvider ?? ''}
              onChange={(_event, value) => {
                setFormState((previous) => ({
                  ...previous,
                  llmProvider: value ? value as AiProvider : undefined,
                  llmApiKey: '',
                  llmModel: '',
                }))
                setLlmCredentialAction('unchanged')
                setDiscoveredModels([])
                setDiscoveryError(null)
                setValidationMessage(null)
              }}
            >
              <FormSelectOption value="" label={t('settings.providerSelectPlaceholder')} isDisabled />
              {AI_PROVIDER_OPTION_KEYS.map((option) => (
                <FormSelectOption key={option.value} value={option.value} label={t(option.labelKey)} />
              ))}
            </FormSelect>
            <FormHelperText>
              <HelperText>
                <HelperTextItem>{t('settings.externalProviderWarning')}</HelperTextItem>
              </HelperText>
            </FormHelperText>
          </FormGroup>
        </GridItem>
        <GridItem>
          <FormGroup label={t('settings.llmApiKey')} fieldId="settings-llm-api-key">
            <TextInput
              id="settings-llm-api-key"
              type="password"
              value={formState.llmApiKey ?? ''}
              onChange={(_event, value) => {
                setLlmCredentialAction(value ? 'replace' : 'unchanged')
                setFormState((previous) => ({
                  ...previous,
                  llmApiKey: value,
                  llmModel: !value && hasStoredCredential ? settings?.llmModel ?? '' : '',
                }))
                setDiscoveredModels([])
                setValidationMessage(null)
              }}
              placeholder={hasStoredCredential
                ? t('settings.credentialConfiguredPlaceholder')
                : t('settings.credentialRequiredPlaceholder')}
            />
            <FormHelperText>
              <HelperText>
                <HelperTextItem>
                  {llmCredentialAction === 'clear'
                    ? t('settings.credentialWillBeCleared')
                    : llmCredentialAction === 'replace'
                      ? t('settings.credentialWillBeReplaced')
                      : hasStoredCredential
                        ? t('settings.credentialConfigured')
                        : t('settings.credentialMissing')}
                </HelperTextItem>
              </HelperText>
            </FormHelperText>
            {hasStoredCredential ? (
              <Button
                variant="link"
                isInline
                isDanger
                type="button"
                onClick={() => {
                  setLlmCredentialAction('clear')
                  updateFormField('llmApiKey', '')
                  setValidationMessage(null)
                }}
                isDisabled={llmCredentialAction === 'clear'}
              >
                {t('settings.credentialClear')}
              </Button>
            ) : null}
          </FormGroup>
        </GridItem>
        <GridItem md={12}>
          <FormGroup label={t('settings.llmModel')} fieldId="settings-llm-model">
            <Select
              isOpen={isModelMenuOpen}
              selected={formState.llmModel}
              onOpenChange={setIsModelMenuOpen}
              onSelect={(_event, value) => {
                if (typeof value === 'string') {
                  updateFormField('llmModel', value)
                  setValidationMessage(null)
                }
                setIsModelMenuOpen(false)
              }}
              shouldFocusToggleOnSelect
              maxMenuHeight="min(16rem, 40vh)"
              className="settings-model-menu"
              popperProps={{
                appendTo: () => document.querySelector<HTMLElement>('.settings-edit-modal') ?? document.body,
                width: 'trigger',
                enableFlip: true,
                preventOverflow: true,
              }}
              toggle={(toggleRef) => (
                <MenuToggle
                  id="settings-llm-model"
                  ref={toggleRef}
                  type="button"
                  isFullWidth
                  isExpanded={isModelMenuOpen}
                  isDisabled={isDiscoveringModels || discoveredModels.length === 0}
                  isPlaceholder={!formState.llmModel}
                  aria-busy={isDiscoveringModels}
                  onClick={() => setIsModelMenuOpen((isOpen) => !isOpen)}
                >
                  {selectedModelLabel || t('settings.modelSelectPlaceholder')}
                </MenuToggle>
              )}
            >
              <SelectList aria-label={t('settings.llmModel')}>
                {discoveredModels.map((model) => (
                  <SelectOption key={model.id} value={model.id}>
                    {model.name && model.name !== model.id ? `${model.name} (${model.id})` : model.id}
                  </SelectOption>
                ))}
              </SelectList>
            </Select>
            <FormHelperText>
              <HelperText>
                <HelperTextItem>{t('settings.modelCompatibilityHelp')}</HelperTextItem>
                {formState.llmProvider === 'openai' ? (
                  <HelperTextItem>{t('settings.openAiValidationNotice')}</HelperTextItem>
                ) : null}
                {formState.llmProvider === 'gemini' ? (
                  <HelperTextItem>{t('settings.geminiValidationNotice')}</HelperTextItem>
                ) : null}
                {formState.llmProvider === 'anthropic' ? (
                  <HelperTextItem>{t('settings.anthropicValidationNotice')}</HelperTextItem>
                ) : null}
                {formState.llmProvider === 'xai' ? (
                  <HelperTextItem>{t('settings.xaiValidationNotice')}</HelperTextItem>
                ) : null}
                {discoveredModels.length > 0 && formState.llmModel && !selectedModel ? (
                  <HelperTextItem variant="warning">{t('settings.openAiSavedModelUnverified')}</HelperTextItem>
                ) : null}
              </HelperText>
            </FormHelperText>
            <div role="status">
              {isDiscoveringModels ? (
                <FormHelperText><HelperText><HelperTextItem>{t('settings.modelDiscoveryLoading')}</HelperTextItem></HelperText></FormHelperText>
              ) : !hasStoredCredential && !formState.llmApiKey?.trim() ? (
                <FormHelperText><HelperText><HelperTextItem>{t('settings.credentialRequiredPlaceholder')}</HelperTextItem></HelperText></FormHelperText>
              ) : null}
            </div>
            <Flex gap={{ default: 'gapSm' }}>
              <FlexItem>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => void handleValidateConnection()}
                  isLoading={isValidatingConnection}
                  isDisabled={!formState.llmProvider || !selectedModel || isDiscoveringModels || isValidatingConnection || llmCredentialAction === 'clear'}
                >
                  {t('settings.validateConnection')}
                </Button>
              </FlexItem>
            </Flex>
            {discoveryError ? (
              <Alert isInline variant="warning" title={t('settings.modelDiscoveryTitle')}>
                <p>{formatUiMessage(discoveryError, t)}</p>
                <Button variant="link" isInline type="button" onClick={() => setDiscoveryAttempt((attempt) => attempt + 1)}>
                  {t('settings.modelDiscoveryRetry')}
                </Button>
              </Alert>
            ) : null}
            <div aria-live="polite">
              {validationMessage ? (
                <Alert
                  isInline
                  variant={isValidationSuccess ? 'success' : 'danger'}
                  title={t('settings.validationTitle')}
                >
                  {formatUiMessage(validationMessage, t)}
                  {validationLatency !== null ? (
                    <p>{t('settings.validationLatency', { latency: new Intl.NumberFormat(language, { maximumFractionDigits: 0 }).format(validationLatency) })}</p>
                  ) : null}
                </Alert>
              ) : null}
            </div>
          </FormGroup>
        </GridItem>
        <GridItem md={12}>{renderLogoField()}</GridItem>
      </Grid>
    )
  }

  function renderCardTitle(headingId: string) {
    return (
      <Flex alignItems={{ default: 'alignItemsCenter' }} gap={{ default: 'gapMd' }} flexWrap={{ default: 'nowrap' }}>
        <FlexItem className="settings-card-icon" aria-hidden="true">
          <CogIcon />
        </FlexItem>
        <FlexItem>
          <CardTitle>
            <Title headingLevel="h2" size="xl" id={headingId}>
              {t('settings.systemSettings')}
            </Title>
          </CardTitle>
          <Content component="p" className="settings-muted-text">
            {t('settings.subtitle')}
          </Content>
        </FlexItem>
      </Flex>
    )
  }

  function renderOptionalText(value: string, className?: string) {
    const trimmed = value.trim()
    if (!trimmed) {
      return <em className="settings-muted-text">{t('common.notConfigured')}</em>
    }
    return <code className={className ?? 'settings-model-value'}>{trimmed}</code>
  }

  function renderStatus(status: SettingsStatus) {
    return status === 'active' ? (
      <Label color="green" icon={<CheckCircleIcon />}>{t(statusLabelKey(status))}</Label>
    ) : (
      <Label color="grey" icon={<BanIcon />}>{t(statusLabelKey(status))}</Label>
    )
  }

  function renderCreatedAt(value: string) {
    const formatted = getFormattedDateTime(value)
    if (!formatted) {
      return value.trim() ? value : <em className="settings-muted-text">{t('common.notAvailable')}</em>
    }
    return (
      <Tooltip content={formatted.raw}>
        <time dateTime={formatted.iso} tabIndex={0} className="settings-timestamp">
          {formatted.label}
        </time>
      </Tooltip>
    )
  }

  function renderDetailsGroup(id: string, titleKey: TranslationKey, items: { term: string; value: ReactNode }[]) {
    return (
      <section className="settings-details-group" aria-labelledby={id}>
        <Title headingLevel="h3" size="md" id={id} className="settings-details-group-title">
          {t(titleKey)}
        </Title>
        <DescriptionList columnModifier={{ default: '1Col', md: '2Col', lg: '3Col' }} isHorizontal={false}>
          {items.map((item) => (
            <DescriptionListGroup key={item.term}>
              <DescriptionListTerm>{item.term}</DescriptionListTerm>
              <DescriptionListDescription>{item.value}</DescriptionListDescription>
            </DescriptionListGroup>
          ))}
        </DescriptionList>
      </section>
    )
  }

  function renderSettingsDetails(current: SystemSettings) {
    return (
      <>
        {renderDetailsGroup('settings-group-ai', 'settings.groupAiEngine', [
          { term: t('settings.llmProvider'), value: t(AI_PROVIDER_OPTION_KEYS.find((option) => option.value === getActiveAiProvider(current))?.labelKey ?? 'settings.providerSelectPlaceholder') },
          { term: t('settings.llmModel'), value: renderOptionalText(current.llmModel ?? '') },
          {
            term: t('settings.credentialStatus'),
            value: current.llmCredential?.configured || current.llmApiKeyConfigured || current.llmCredentialConfigured
              ? t('settings.credentialConfigured')
              : t('settings.credentialMissing'),
          },
        ])}
        <Divider />
        {renderDetailsGroup('settings-group-identity', 'settings.groupIdentity', [
          { term: t('settings.language'), value: t(languageLabelKey(language)) },
          { term: t('settings.status'), value: renderStatus(current.status) },
          {
            term: t('settings.logo'),
            value: storedLogoUrl ? (
              <img src={storedLogoUrl} alt={t('settings.logoAlt')} className="settings-logo-thumbnail" />
            ) : (
              <Label isCompact variant="outline">{t('settings.logoNone')}</Label>
            ),
          },
        ])}
        <Divider />
        {renderDetailsGroup('settings-group-audit', 'settings.groupAudit', [
          { term: t('settings.createdAt'), value: renderCreatedAt(current.createdAt) },
          { term: t('settings.anonymizeLogs'), value: t(current.anonymizeApplicationLogs ? 'settings.anonymizationOn' : 'settings.anonymizationOff') },
        ])}
        <Alert isInline variant="warning" title={t('settings.anonymizeLogs')}>
          {t(current.anonymizeApplicationLogs ? 'settings.anonymizationEnabledWarning' : 'settings.anonymizationDisabledWarning')}
          {' '}{t('settings.anonymizationNextCollection')}
        </Alert>
      </>
    )
  }

  return (
    <PageSection>
      {saveSuccess ? <Alert isInline variant="success" title={t('settings.saved')} /> : null}
      {settings && !isEditModalOpen && saveError ? (
        <Alert isInline variant="danger" title={t('settings.couldNotSave')}>
          {formatUiMessage(saveError, t)}
        </Alert>
      ) : null}
      {!settings ? (
        <Card aria-labelledby="settings-setup-title" className="settings-card">
          <CardHeader>{renderCardTitle('settings-setup-title')}</CardHeader>
          <CardBody>
            <Alert isInline variant="info" title={t('settings.initialRequired')}>
              {t('settings.initialRequiredBody')}
            </Alert>
            {renderSetupChecklist()}
            {saveError ? (
              <Alert isInline variant="danger" title={t('settings.couldNotSave')}>
                {formatUiMessage(saveError, t)}
              </Alert>
            ) : null}
            <Form onSubmit={(event) => void handleCreateSubmit(event)}>
              {renderFormFields()}
              <div className="form-actions-right">
                <Button type="submit" variant="primary" isLoading={isSaving} isDisabled={isSaving || isAnonymizationConfirmationOpen}>
                  {t('settings.saveSettings')}
                </Button>
              </div>
            </Form>
          </CardBody>
        </Card>
      ) : (
        <Card aria-labelledby="settings-details-title" className="settings-card">
          <CardHeader
            actions={{
              actions: (
                <Button
                  type="button"
                  variant="primary"
                  icon={<PencilAltIcon />}
                  isDisabled={isSavingLanguage || isSaving}
                  onClick={openEditModal}
                >
                  {t('settings.editSettings')}
                </Button>
              ),
              hasNoOffset: true,
            }}
          >
            {renderCardTitle('settings-details-title')}
          </CardHeader>
          <CardBody className="settings-details">{renderSettingsDetails(settings)}</CardBody>
          <CardFooter>
            <Alert variant="info" isInline isPlain title={t('settings.globalScopeNote')} />
          </CardFooter>
        </Card>
      )}
      <Modal
        className="settings-edit-modal"
        variant={ModalVariant.medium}
        aria-labelledby="edit-settings-modal-title"
        isOpen={isEditModalOpen}
        onClose={() => {
          if (!isSaving && !isRemovingLogo) {
            setIsAnonymizationConfirmationOpen(false)
            setIsEditModalOpen(false)
          }
        }}
        onEscapePress={() => {
          if (isModelMenuOpen) setIsModelMenuOpen(false)
          else if (isAnonymizationConfirmationOpen) setIsAnonymizationConfirmationOpen(false)
          else if (!isSaving && !isRemovingLogo) setIsEditModalOpen(false)
        }}
      >
        <ModalHeader title={t('settings.editModalTitle')} labelId="edit-settings-modal-title" />
        <ModalBody id="edit-settings-modal-description">
          {saveError ? (
            <Alert isInline variant="danger" title={t('settings.couldNotUpdate')}>
              {formatUiMessage(saveError, t)}
            </Alert>
          ) : null}
          <Form id="edit-settings-form" onSubmit={(event) => void handleUpdateSubmit(event)}>
            {renderFormFields()}
          </Form>
        </ModalBody>
        <ModalFooter>
          <Button
            type="submit"
            form="edit-settings-form"
            variant="primary"
            isLoading={isSaving}
            isDisabled={isSaving || isRemovingLogo || isAnonymizationConfirmationOpen}
          >
            {t('settings.saveChanges')}
          </Button>
          <Button variant="secondary" onClick={() => {
            setIsAnonymizationConfirmationOpen(false)
            setIsEditModalOpen(false)
          }} isDisabled={isSaving || isRemovingLogo}>
            {t('common.cancel')}
          </Button>
        </ModalFooter>
      </Modal>
    </PageSection>
  )
}

export default ConfigurationsPage
