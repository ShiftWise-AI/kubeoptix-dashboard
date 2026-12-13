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
  Modal,
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalVariant,
  PageSection,
  Spinner,
  TextInput,
  Title,
  Tooltip,
} from '@patternfly/react-core'
import {
  createSystemSettings,
  deleteSystemLogo,
  fetchSystemLogoUrl,
  fetchSystemSettings,
  updateSystemSettings,
  uploadSystemLogo,
  validateLogoFile,
  type ExtractionMethod,
  type Language,
  type SettingsStatus,
  type SystemSettings,
  type SystemSettingsInput,
} from './services/settingsService'
import {
  BanIcon,
  BrainIcon,
  CheckCircleIcon,
  CogIcon,
  CpuIcon,
  PencilAltIcon,
  UploadIcon,
} from '@patternfly/react-icons'
import { DEFAULT_LANGUAGE, useDateTimeFormatter, useI18n, type TranslationKey } from './i18n'

type ConfigurationsPageProps = {
  onSettingsChange: (settings: SystemSettings | null) => void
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

const EXTRACTION_METHOD_OPTION_KEYS: { value: ExtractionMethod; labelKey: TranslationKey }[] = [
  { value: 'ml', labelKey: 'settings.extractionMl' },
  { value: 'llm', labelKey: 'settings.extractionLlm' },
]

function createEmptyFormState(): SystemSettingsInput {
  return {
    language: DEFAULT_LANGUAGE,
    cursorApiKey: '',
    cursorModel: '',
    llmApiKey: '',
    llmModel: '',
    status: 'active',
    defaultExtractionMethod: 'ml',
  }
}

function toFormState(settings: SystemSettings): SystemSettingsInput {
  return {
    language: settings.language,
    cursorApiKey: settings.cursorApiKey,
    cursorModel: settings.cursorModel,
    llmApiKey: settings.llmApiKey,
    llmModel: settings.llmModel,
    status: settings.status,
    defaultExtractionMethod: settings.defaultExtractionMethod,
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

function extractionLabelKey(method: ExtractionMethod): TranslationKey {
  return method === 'ml' ? 'settings.extractionMl' : 'settings.extractionLlm'
}

function ConfigurationsPage({ onSettingsChange }: ConfigurationsPageProps) {
  const { t, setLanguage } = useI18n()
  const { getFormattedDateTime } = useDateTimeFormatter()
  const [settings, setSettings] = useState<SystemSettings | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [formState, setFormState] = useState<SystemSettingsInput>(createEmptyFormState)
  const [isSaving, setIsSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [isEditModalOpen, setIsEditModalOpen] = useState(false)
  const [storedLogoUrl, setStoredLogoUrl] = useState<string | null>(null)
  const [pendingLogoFile, setPendingLogoFile] = useState<File | null>(null)
  const [pendingLogoUrl, setPendingLogoUrl] = useState<string | null>(null)
  const [logoError, setLogoError] = useState<string | null>(null)
  const [isRemovingLogo, setIsRemovingLogo] = useState(false)
  const logoInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    void loadSettings()
  }, [])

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

  async function loadSettings() {
    setIsLoading(true)
    setLoadError(null)

    try {
      const result = await fetchSystemSettings()
      setSettings(result)
      setFormState(result ? toFormState(result) : createEmptyFormState())
      onSettingsChange(result)
      if (result) {
        setLanguage(result.language)
      }
      await refreshStoredLogo(result)
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : t('settings.couldNotLoadDetail'))
    } finally {
      setIsLoading(false)
    }
  }

  async function refreshStoredLogo(currentSettings: SystemSettings | null) {
    replaceStoredLogoUrl(null)

    if (!currentSettings?.hasLogo) {
      return
    }

    try {
      replaceStoredLogoUrl(await fetchSystemLogoUrl())
    } catch {
      setLogoError(t('settings.couldNotLoadLogo'))
    }
  }

  function replaceStoredLogoUrl(nextUrl: string | null) {
    setStoredLogoUrl((previousUrl) => {
      if (previousUrl) {
        URL.revokeObjectURL(previousUrl)
      }
      return nextUrl
    })
  }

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
      setLogoError(
        validationError === 'unsupportedType'
          ? t('settings.logoUnsupportedType')
          : t('settings.logoTooLarge'),
      )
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
    return updated
  }

  async function handleRemoveStoredLogo() {
    setIsRemovingLogo(true)
    setLogoError(null)

    try {
      await deleteSystemLogo()
      replaceStoredLogoUrl(null)
      setSettings((previousSettings) => {
        const next = previousSettings ? { ...previousSettings, hasLogo: false } : previousSettings
        onSettingsChange(next ?? null)
        return next
      })
    } catch (error) {
      setLogoError(error instanceof Error ? error.message : t('settings.couldNotRemoveLogo'))
    } finally {
      setIsRemovingLogo(false)
    }
  }

  function updateFormField<Field extends keyof SystemSettingsInput>(field: Field, value: SystemSettingsInput[Field]) {
    setFormState((previousState) => ({ ...previousState, [field]: value }))
  }

  async function handleCreateSubmit(event: FormEvent) {
    event.preventDefault()
    setIsSaving(true)
    setSaveError(null)

    try {
      const created = await persistPendingLogo(await createSystemSettings(formState))
      setSettings(created)
      setFormState(toFormState(created))
      setLanguage(created.language)
      onSettingsChange(created)
      await refreshStoredLogo(created)
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : t('settings.couldNotSaveDetail'))
    } finally {
      setIsSaving(false)
    }
  }

  async function handleUpdateSubmit(event: FormEvent) {
    event.preventDefault()
    setIsSaving(true)
    setSaveError(null)

    try {
      const updated = await persistPendingLogo(await updateSystemSettings(formState))
      setSettings(updated)
      setFormState(toFormState(updated))
      setLanguage(updated.language)
      onSettingsChange(updated)
      await refreshStoredLogo(updated)
      setIsEditModalOpen(false)
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : t('settings.couldNotUpdateDetail'))
    } finally {
      setIsSaving(false)
    }
  }

  function openEditModal() {
    if (!settings) {
      return
    }
    setFormState(toFormState(settings))
    setSaveError(null)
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
              {logoError ?? t('settings.logoHelp')}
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
    return (
      <Grid hasGutter md={6}>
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
        <GridItem md={12}>
          <FormGroup label={t('settings.defaultExtractionMethod')} isRequired fieldId="settings-extraction-method">
            <FormSelect
              id="settings-extraction-method"
              value={formState.defaultExtractionMethod}
              onChange={(_event, value) => updateFormField('defaultExtractionMethod', value as ExtractionMethod)}
            >
              {EXTRACTION_METHOD_OPTION_KEYS.map((option) => (
                <FormSelectOption key={option.value} value={option.value} label={t(option.labelKey)} />
              ))}
            </FormSelect>
          </FormGroup>
        </GridItem>
        <GridItem>
          <FormGroup label={t('settings.cursorModel')} fieldId="settings-cursor-model">
            <TextInput
              id="settings-cursor-model"
              value={formState.cursorModel}
              onChange={(_event, value) => updateFormField('cursorModel', value)}
            />
          </FormGroup>
        </GridItem>
        <GridItem>
          <FormGroup label={t('settings.cursorApiKey')} fieldId="settings-cursor-api-key">
            <TextInput
              id="settings-cursor-api-key"
              type="password"
              value={formState.cursorApiKey}
              onChange={(_event, value) => updateFormField('cursorApiKey', value)}
            />
          </FormGroup>
        </GridItem>
        <GridItem>
          <FormGroup label={t('settings.llmModel')} fieldId="settings-llm-model">
            <TextInput
              id="settings-llm-model"
              value={formState.llmModel}
              onChange={(_event, value) => updateFormField('llmModel', value)}
            />
          </FormGroup>
        </GridItem>
        <GridItem>
          <FormGroup label={t('settings.llmApiKey')} fieldId="settings-llm-api-key">
            <TextInput
              id="settings-llm-api-key"
              type="password"
              value={formState.llmApiKey}
              onChange={(_event, value) => updateFormField('llmApiKey', value)}
            />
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

  function renderExtractionMethod(method: ExtractionMethod) {
    return (
      <Label color="blue" icon={method === 'ml' ? <CpuIcon /> : <BrainIcon />}>
        {t(extractionLabelKey(method))}
      </Label>
    )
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
          { term: t('settings.defaultExtractionMethod'), value: renderExtractionMethod(current.defaultExtractionMethod) },
          { term: t('settings.llmModel'), value: renderOptionalText(current.llmModel) },
          { term: t('settings.cursorModel'), value: renderOptionalText(current.cursorModel) },
        ])}
        <Divider />
        {renderDetailsGroup('settings-group-identity', 'settings.groupIdentity', [
          { term: t('settings.language'), value: t(languageLabelKey(current.language)) },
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
        ])}
      </>
    )
  }

  if (isLoading) {
    return (
      <PageSection>
        <Spinner size="lg" aria-label={t('settings.loading')} />
      </PageSection>
    )
  }

  return (
    <PageSection>
      {loadError ? (
        <Alert isInline variant="danger" title={t('settings.couldNotLoad')}>
          {loadError}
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
                {saveError}
              </Alert>
            ) : null}
            <Form onSubmit={(event) => void handleCreateSubmit(event)}>
              {renderFormFields()}
              <div className="form-actions-right">
                <Button type="submit" variant="primary" isLoading={isSaving} isDisabled={isSaving}>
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
                <Button type="button" variant="primary" icon={<PencilAltIcon />} onClick={openEditModal}>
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
        onClose={() => setIsEditModalOpen(false)}
      >
        <ModalHeader title={t('settings.editModalTitle')} labelId="edit-settings-modal-title" />
        <ModalBody id="edit-settings-modal-description">
          {saveError ? (
            <Alert isInline variant="danger" title={t('settings.couldNotUpdate')}>
              {saveError}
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
            isDisabled={isSaving}
          >
            {t('settings.saveChanges')}
          </Button>
          <Button variant="secondary" onClick={() => setIsEditModalOpen(false)} isDisabled={isSaving}>
            {t('common.cancel')}
          </Button>
        </ModalFooter>
      </Modal>
    </PageSection>
  )
}

export default ConfigurationsPage
