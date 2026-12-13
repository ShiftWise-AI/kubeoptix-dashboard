import { Fragment, useState, type ReactNode } from 'react'
import {
  Divider,
  Dropdown,
  DropdownGroup,
  DropdownItem,
  DropdownList,
  Masthead,
  MastheadBrand,
  MastheadContent,
  MastheadLogo,
  MastheadMain,
  MastheadToggle,
  MenuToggle,
  PageToggleButton,
  Select,
  SelectList,
  SelectOption,
  ToggleGroup,
  ToggleGroupItem,
  Toolbar,
  ToolbarContent,
  ToolbarGroup,
  ToolbarItem,
  Tooltip,
} from '@patternfly/react-core'
import {
  BarsIcon,
  DesktopIcon,
  GlobeIcon,
  MoonIcon,
  SignOutAltIcon,
  SunIcon,
  UserIcon,
} from '@patternfly/react-icons'
import { isValidLanguage, useI18n, type TranslationKey } from '../../i18n'
import type { Language } from '../../services/settingsService'
import type { AuthSession } from '../../services/authService'
import type { ColorScheme } from '../../theme/colorScheme'

const LANGUAGE_OPTIONS: ReadonlyArray<{ value: Language; short: string; labelKey: TranslationKey }> = [
  { value: 'pt-BR', short: 'PT', labelKey: 'settings.languagePt' },
  { value: 'en-US', short: 'EN', labelKey: 'settings.languageEn' },
  { value: 'es-ES', short: 'ES', labelKey: 'settings.languageEs' },
  { value: 'it-IT', short: 'IT', labelKey: 'settings.languageIt' },
]

const THEME_OPTIONS: ReadonlyArray<{ value: ColorScheme; icon: ReactNode; labelKey: TranslationKey }> = [
  { value: 'light', icon: <SunIcon />, labelKey: 'theme.light' },
  { value: 'dark', icon: <MoonIcon />, labelKey: 'theme.dark' },
  { value: 'system', icon: <DesktopIcon />, labelKey: 'theme.system' },
]

export interface AppMastheadProps {
  logoSrc: string
  authSession: AuthSession | null
  isUserMenuDisabled: boolean
  isLanguageSelectorDisabled: boolean
  onLanguageChange: (language: Language) => void
  colorScheme: ColorScheme
  onColorSchemeChange: (colorScheme: ColorScheme) => void
  onLogout: () => void
}

function LanguageSelector({ isDisabled, onChange }: { isDisabled: boolean; onChange: (value: Language) => void }) {
  const { t, language } = useI18n()
  const [isOpen, setIsOpen] = useState(false)
  const current = LANGUAGE_OPTIONS.find((option) => option.value === language) ?? LANGUAGE_OPTIONS[0]
  const currentLabel = t(current.labelKey)

  return (
    <Select
      isOpen={isOpen}
      selected={language}
      onOpenChange={setIsOpen}
      onSelect={(_event, value) => {
        if (isValidLanguage(value)) {
          onChange(value)
        }
        setIsOpen(false)
      }}
      popperProps={{ position: 'right' }}
      toggle={(toggleRef) => (
        <MenuToggle
          ref={toggleRef}
          variant="plainText"
          icon={<GlobeIcon />}
          isDisabled={isDisabled}
          isExpanded={isOpen}
          onClick={() => setIsOpen((previousValue) => !previousValue)}
          aria-label={`${t('language.switcherLabel')}. ${t('language.current', { language: currentLabel })}`}
        >
          <span lang={current.value}>{current.short}</span>
        </MenuToggle>
      )}
    >
      <SelectList aria-label={t('language.title')}>
        {LANGUAGE_OPTIONS.map((option) => (
          <SelectOption key={option.value} value={option.value} lang={option.value}>
            {t(option.labelKey)}
          </SelectOption>
        ))}
      </SelectList>
    </Select>
  )
}

function ThemeSwitcher({ colorScheme, onChange }: { colorScheme: ColorScheme; onChange: (value: ColorScheme) => void }) {
  const { t } = useI18n()

  return (
    <ToggleGroup isCompact aria-label={t('theme.switcherLabel')}>
      {THEME_OPTIONS.map((option) => {
        const buttonId = `masthead-theme-${option.value}`
        const label = t('theme.current', { theme: t(option.labelKey) })
        return (
          <Fragment key={option.value}>
            <ToggleGroupItem
              buttonId={buttonId}
              icon={option.icon}
              aria-label={label}
              isSelected={colorScheme === option.value}
              onChange={() => onChange(option.value)}
            />
            {/* triggerRef keeps the ToggleGroupItem as a direct child of the ToggleGroup (required by PF styles). */}
            <Tooltip content={label} triggerRef={() => document.getElementById(buttonId) as HTMLElement} />
          </Fragment>
        )
      })}
    </ToggleGroup>
  )
}

function UserMenu({ authSession, isDisabled, onLogout }: { authSession: AuthSession; isDisabled: boolean; onLogout: () => void }) {
  const { t } = useI18n()
  const [isOpen, setIsOpen] = useState(false)
  const displayName = authSession.displayName || authSession.username || 'User'

  return (
    <Dropdown
      isOpen={isOpen}
      onOpenChange={setIsOpen}
      popperProps={{ position: 'right' }}
      toggle={(toggleRef) => (
        <MenuToggle
          ref={toggleRef}
          variant="plainText"
          icon={<UserIcon />}
          isExpanded={isOpen}
          isDisabled={isDisabled}
          aria-label={t('auth.userMenu')}
          onClick={() => setIsOpen((previousValue) => !previousValue)}
        >
          <span className="masthead-user-name">{displayName}</span>
        </MenuToggle>
      )}
    >
      <DropdownList>
        <DropdownGroup>
          <DropdownItem isDisabled>
            <div className="user-menu-identity">
              <span className="user-menu-avatar">
                <UserIcon />
              </span>
              <div className="user-menu-text">
                <span className="user-menu-name">{displayName}</span>
                {authSession.username ? (
                  <small className="user-menu-username">{authSession.username}</small>
                ) : null}
              </div>
            </div>
          </DropdownItem>
        </DropdownGroup>
        <Divider component="li" />
        <DropdownItem
          icon={<SignOutAltIcon />}
          onClick={() => {
            setIsOpen(false)
            onLogout()
          }}
        >
          {t('auth.logout')}
        </DropdownItem>
      </DropdownList>
    </Dropdown>
  )
}

export function AppMasthead({
  logoSrc,
  authSession,
  isUserMenuDisabled,
  isLanguageSelectorDisabled,
  onLanguageChange,
  colorScheme,
  onColorSchemeChange,
  onLogout,
}: AppMastheadProps) {
  const { t } = useI18n()

  return (
    <Masthead>
      <MastheadMain>
        <MastheadToggle>
          <PageToggleButton isHamburgerButton aria-label={t('nav.toggleSidebar')}>
            <BarsIcon />
          </PageToggleButton>
        </MastheadToggle>
        <MastheadBrand>
          <MastheadLogo component="div" className="app-brand">
            <img className="app-logo" src={logoSrc} alt={t('app.logoAlt')} />
            <span className="app-brand-name">ShiftWise AI</span>
          </MastheadLogo>
        </MastheadBrand>
      </MastheadMain>
      <MastheadContent>
        <Toolbar id="masthead-toolbar" isFullHeight isStatic>
          <ToolbarContent>
            <ToolbarItem className="app-description-item">
              <Divider orientation={{ default: 'vertical' }} className="app-brand-divider" />
              <span className="app-description" title={t('app.description')}>
                {t('app.description')}
              </span>
            </ToolbarItem>
            <ToolbarGroup
              variant="action-group-plain"
              align={{ default: 'alignEnd' }}
              gap={{ default: 'gapSm', md: 'gapMd' }}
            >
              <ToolbarItem>
                <LanguageSelector isDisabled={isLanguageSelectorDisabled} onChange={onLanguageChange} />
              </ToolbarItem>
              <ToolbarItem>
                <ThemeSwitcher colorScheme={colorScheme} onChange={onColorSchemeChange} />
              </ToolbarItem>
              {authSession?.authenticated ? (
                <ToolbarItem>
                  <UserMenu authSession={authSession} isDisabled={isUserMenuDisabled} onLogout={onLogout} />
                </ToolbarItem>
              ) : null}
            </ToolbarGroup>
          </ToolbarContent>
        </Toolbar>
      </MastheadContent>
    </Masthead>
  )
}
