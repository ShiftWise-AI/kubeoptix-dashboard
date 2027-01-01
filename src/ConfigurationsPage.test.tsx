import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import ConfigurationsPage from './ConfigurationsPage'
import { I18nProvider } from './i18n/I18nProvider'
import { translate } from './i18n/translate'
import type { LocaleCode, TranslationKey } from './i18n/types'
import type { SystemSettings } from './services/settingsService'

vi.mock('@patternfly/react-core', async () => {
  const React = await import('react')
  const wrapper = ({ children }: { children?: React.ReactNode }) => React.createElement('div', null, children)
  const Switch = ({ id, isChecked, label }: { id: string; isChecked: boolean; label: string }) =>
    React.createElement('label', null, React.createElement('input', { id, type: 'checkbox', checked: isChecked, readOnly: true }), label)
  const names = ['Alert', 'Button', 'Card', 'CardBody', 'CardFooter', 'CardHeader', 'CardTitle', 'Content',
    'DescriptionList', 'DescriptionListDescription', 'DescriptionListGroup', 'DescriptionListTerm', 'Divider',
    'Flex', 'FlexItem', 'Form', 'FormGroup', 'FormHelperText', 'FormSelect', 'FormSelectOption', 'Grid', 'GridItem',
    'HelperText', 'HelperTextItem', 'Label', 'List', 'ListItem', 'MenuToggle', 'Modal', 'ModalBody', 'ModalFooter',
    'ModalHeader', 'PageSection', 'Select', 'SelectList', 'SelectOption', 'TextInput', 'Title', 'Tooltip']
  return { ...Object.fromEntries(names.map((name) => [name, wrapper])), Switch, ModalVariant: { medium: 'medium' } }
})

vi.mock('@patternfly/react-icons', async () => {
  const React = await import('react')
  const icon = () => React.createElement('span')
  return { BanIcon: icon, CheckCircleIcon: icon, CogIcon: icon, PencilAltIcon: icon, UploadIcon: icon }
})

const settings: SystemSettings = {
  id: '1',
  language: 'pt-BR',
  cursorApiKey: '',
  cursorModel: '',
  llmApiKey: '',
  llmModel: '',
  status: 'active',
  defaultExtractionMethod: 'ml',
  anonymizeApplicationLogs: false,
  hasLogo: false,
  createdAt: '',
}

function renderSettings(value: SystemSettings | null) {
  return renderToStaticMarkup(
    <I18nProvider initialLanguage="pt-BR">
      <ConfigurationsPage settings={value} isSaving={false} isSavingLanguage={false}
        onSavingChange={vi.fn()} onSettingsChange={vi.fn()} />
    </I18nProvider>,
  )
}

describe('application log anonymization form', () => {
  it('starts new settings disabled and explains the impact', () => {
    const markup = renderSettings(null)
    expect(markup).toContain('id="settings-anonymize-logs"')
    expect(markup).not.toContain('checked=""')
    expect(markup).toContain(translate('pt-BR', 'settings.anonymizationDisabledWarning'))
  })

  it.each([true, false])('displays the saved value and warning for %s', (value) => {
    const markup = renderSettings({ ...settings, anonymizeApplicationLogs: value })
    expect(markup).toContain(translate('pt-BR', value ? 'settings.anonymizationOn' : 'settings.anonymizationOff'))
    expect(markup).toContain(translate('pt-BR', value ? 'settings.anonymizationEnabledWarning' : 'settings.anonymizationDisabledWarning'))
  })

  it.each<LocaleCode>(['pt-BR', 'en-US', 'es-ES', 'it-IT'])('includes all messages in %s', (locale) => {
    const keys: TranslationKey[] = [
      'settings.anonymizeLogs', 'settings.anonymizationOn', 'settings.anonymizationOff',
      'settings.anonymizationAgree',
      'settings.anonymizationEnabledWarning', 'settings.anonymizationDisabledWarning',
      'settings.anonymizationNextCollection', 'settings.saved', 'harvester.settingsUnavailable',
      'harvester.anonymizationFailed', 'harvester.collectionFailed',
    ]
    for (const key of keys) {
      expect(translate(locale, key)).not.toBe(key)
      if (locale !== 'pt-BR') expect(translate(locale, key)).not.toBe(translate('pt-BR', key))
    }
  })

  it.each<LocaleCode>(['pt-BR', 'en-US', 'es-ES', 'it-IT'])('interpolates incomplete model count in %s', (locale) => {
    const message = translate(locale, 'settings.modelDiscoveryIncomplete', { count: 3 })
    expect(message).toContain('3')
    expect(message).not.toContain('count')
  })

  it.each<LocaleCode>(['pt-BR', 'en-US', 'es-ES', 'it-IT'])('localizes connection latency in %s', (locale) => {
    const message = translate(locale, 'settings.validationLatency', { latency: '123' })
    expect(message).toContain('123 ms')
    expect(message).not.toContain('latency')
  })
})
