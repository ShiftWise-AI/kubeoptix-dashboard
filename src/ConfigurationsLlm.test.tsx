// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ConfigurationsPage from './ConfigurationsPage'
import { I18nProvider } from './i18n/I18nProvider'
import { discoverLlmModels, validateLlmConnection, type LlmDiscoveryResult } from './services/settingsService'

vi.mock('./services/settingsService', async (importOriginal) => {
  const original = await importOriginal()
  if (typeof original !== 'object' || original === null) {
    throw new TypeError('Invalid settings service module.')
  }

  return {
    ...original,
    discoverLlmModels: vi.fn(),
    validateLlmConnection: vi.fn(),
  }
})

vi.mock('@patternfly/react-core', async () => {
  const React = await import('react')
  type Children = { children?: React.ReactNode }
  const wrapper = ({ children }: Children) => React.createElement('div', null, children)
  const names = ['Card', 'CardBody', 'CardFooter', 'CardHeader', 'CardTitle', 'Content',
    'DescriptionList', 'DescriptionListDescription', 'DescriptionListGroup', 'DescriptionListTerm', 'Divider',
    'Flex', 'FlexItem', 'FormGroup', 'FormHelperText', 'Grid', 'GridItem', 'HelperText', 'HelperTextItem',
    'Label', 'List', 'ListItem', 'ModalBody', 'ModalFooter', 'ModalHeader', 'PageSection', 'SelectList', 'Title', 'Tooltip']
  const SelectContext = React.createContext<(value: string) => void>(() => undefined)
  return {
    ...Object.fromEntries(names.map((name) => [name, wrapper])),
    ModalVariant: { medium: 'medium' },
    Modal: ({ isOpen, children }: Children & { isOpen: boolean }) => isOpen ? React.createElement('div', null, children) : null,
    Form: ({ children }: Children) => React.createElement('form', null, children),
    Alert: ({ children, title, variant }: Children & { title: string; variant: string }) =>
      React.createElement('div', { role: 'alert', 'data-variant': variant }, title, children),
    Button: ({ children, onClick, isDisabled, type }: Children & { onClick?: () => void; isDisabled?: boolean; type?: 'button' | 'submit' }) =>
      React.createElement('button', { type: type ?? 'button', onClick, disabled: isDisabled }, children),
    FormSelect: ({ children, id, value, onChange }: Children & { id: string; value: string; onChange: (event: React.ChangeEvent<HTMLSelectElement>, value: string) => void }) =>
      React.createElement('select', { id, value, onChange: (event: React.ChangeEvent<HTMLSelectElement>) => onChange(event, event.target.value) }, children),
    FormSelectOption: ({ value, label, isDisabled }: { value: string; label: string; isDisabled?: boolean }) =>
      React.createElement('option', { value, disabled: isDisabled }, label),
    TextInput: ({ id, type, value, onChange }: { id: string; type: string; value: string; onChange: (event: React.ChangeEvent<HTMLInputElement>, value: string) => void }) =>
      React.createElement('input', { id, type, value, onChange: (event: React.ChangeEvent<HTMLInputElement>) => onChange(event, event.target.value) }),
    Switch: ({ id, isChecked }: { id: string; isChecked: boolean }) => React.createElement('input', { id, type: 'checkbox', checked: isChecked, readOnly: true }),
    Select: ({ children, isOpen, toggle, onSelect }: Children & { isOpen: boolean; toggle: (ref: null) => React.ReactNode; onSelect: (event: null, value: string) => void }) =>
      React.createElement(SelectContext.Provider, { value: (value: string) => onSelect(null, value) }, toggle(null), isOpen && children),
    MenuToggle: ({ children, id, onClick, isDisabled }: Children & { id: string; onClick: () => void; isDisabled: boolean }) =>
      React.createElement('button', { id, type: 'button', onClick, disabled: isDisabled }, children),
    SelectOption: ({ children, value }: Children & { value: string }) => {
      const onSelect = React.useContext(SelectContext)
      return React.createElement('button', { type: 'button', onClick: () => onSelect(value) }, children)
    },
  }
})

vi.mock('@patternfly/react-icons', async () => {
  const React = await import('react')
  const icon = () => React.createElement('span')
  return { BanIcon: icon, CheckCircleIcon: icon, CogIcon: icon, PencilAltIcon: icon, UploadIcon: icon }
})

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

describe('LLM configuration interface', () => {
  let container: HTMLDivElement
  let root: Root

  function button(text: string): HTMLButtonElement {
    const found = [...container.querySelectorAll('button')].find((item) => item.textContent?.includes(text))
    if (!found) throw new Error(`Button not found: ${text}`)
    return found
  }

  async function click(element: HTMLElement) {
    await act(async () => { element.click() })
  }

  async function changeInput(value: string) {
    const input = container.querySelector<HTMLInputElement>('#settings-llm-api-key')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  async function discover() {
    await act(async () => { await vi.advanceTimersByTimeAsync(600) })
  }

  beforeEach(async () => {
    vi.useFakeTimers()
    vi.mocked(discoverLlmModels).mockReset()
    vi.mocked(validateLlmConnection).mockReset()
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => {
      root.render(<I18nProvider initialLanguage="pt-BR"><ConfigurationsPage settings={null} isSaving={false}
        isSavingLanguage={false} onSavingChange={vi.fn()} onSettingsChange={vi.fn()} /></I18nProvider>)
    })
  })

  afterEach(async () => {
    await act(async () => { root.unmount() })
    container.remove()
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('discovers and selects only returned models, then displays success and latency', async () => {
    vi.mocked(discoverLlmModels).mockResolvedValue({ models: [{ id: 'model-a' }], inconclusive: 0 })
    const validation = deferred<{ valid: boolean }>()
    vi.mocked(validateLlmConnection).mockReturnValue(validation.promise)
    await changeInput('s')
    await act(async () => { await vi.advanceTimersByTimeAsync(599) })
    expect(discoverLlmModels).not.toHaveBeenCalled()
    await changeInput('secret')
    await discover()
    expect(discoverLlmModels).toHaveBeenCalledOnce()
    expect(container.querySelector<HTMLInputElement>('#settings-llm-model')).not.toBeInstanceOf(HTMLInputElement)
    await click(container.querySelector<HTMLElement>('#settings-llm-model')!)
    await click(button('model-a'))
    await click(button('Testar conexão'))
    expect(validateLlmConnection).toHaveBeenCalledWith('openai', 'model-a', 'secret')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(123)
      validation.resolve({ valid: true })
      await validation.promise
    })
    expect(container.querySelector('[data-variant="success"]')?.textContent).toContain('Latência: 123 ms')
  })

  it('shows empty and failed discovery states and a failed connection with latency', async () => {
    vi.mocked(discoverLlmModels).mockResolvedValueOnce({ models: [], inconclusive: 0 })
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ models: [{ id: 'model-b' }], inconclusive: 0 })
    await changeInput('secret')
    await discover()
    expect(container.textContent).toContain('Nenhum modelo utilizável')
    await click(button('Tentar novamente'))
    await discover()
    expect(container.textContent).toContain('offline')
    await click(button('Tentar novamente'))
    await discover()
    await click(container.querySelector<HTMLElement>('#settings-llm-model')!)
    await click(button('model-b'))
    vi.mocked(validateLlmConnection).mockRejectedValue(new Error('offline'))
    await click(button('Testar conexão'))
    expect(container.querySelector('[data-variant="danger"]')?.textContent).toMatch(/offline.*Latência: .* ms/)
  })

  it('ignores stale discovery and validation results after changing provider', async () => {
    const oldDiscovery = deferred<LlmDiscoveryResult>()
    vi.mocked(discoverLlmModels).mockReturnValueOnce(oldDiscovery.promise)
      .mockResolvedValueOnce({ models: [{ id: 'new-model' }], inconclusive: 0 })
    await changeInput('secret')
    await discover()
    const provider = container.querySelector<HTMLSelectElement>('#settings-llm-provider')!
    await act(async () => { provider.value = 'gemini'; provider.dispatchEvent(new Event('change', { bubbles: true })) })
    await changeInput('new-secret')
    await discover()
    await act(async () => { oldDiscovery.resolve({ models: [{ id: 'old-model' }], inconclusive: 0 }); await oldDiscovery.promise })
    await click(container.querySelector<HTMLElement>('#settings-llm-model')!)
    expect(container.textContent).not.toContain('old-model')
    await click(button('new-model'))
    const validation = deferred<{ valid: boolean }>()
    vi.mocked(validateLlmConnection).mockReturnValueOnce(validation.promise)
    await click(button('Testar conexão'))
    await act(async () => { provider.value = 'xai'; provider.dispatchEvent(new Event('change', { bubbles: true })) })
    await act(async () => { validation.resolve({ valid: true }); await validation.promise })
    expect(container.querySelector('[data-variant="success"]')).toBeNull()
    expect(container.textContent).not.toContain('Latência:')
  })
})
