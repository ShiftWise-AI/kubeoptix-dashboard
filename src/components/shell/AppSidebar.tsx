import type { ReactNode } from 'react'
import { Nav, NavItem, NavList, PageSidebar, PageSidebarBody } from '@patternfly/react-core'
import { ChartLineIcon, CogIcon, CubesIcon, FileAltIcon } from '@patternfly/react-icons'
import { useI18n, type TranslationKey } from '../../i18n'
import type { MenuKey } from './types'

const NAV_ITEMS: ReadonlyArray<{ id: MenuKey; labelKey: TranslationKey; icon: ReactNode }> = [
  { id: 'harvester', labelKey: 'nav.harvester', icon: <CubesIcon /> },
  { id: 'analyzer', labelKey: 'nav.analyzer', icon: <ChartLineIcon /> },
  { id: 'reports', labelKey: 'nav.reports', icon: <FileAltIcon /> },
  { id: 'configurations', labelKey: 'nav.configurations', icon: <CogIcon /> },
]

export interface AppSidebarProps {
  activeMenu: MenuKey
  disabledItems: Partial<Record<MenuKey, boolean>>
  onSelect: (menu: MenuKey) => void
}

export function AppSidebar({ activeMenu, disabledItems, onSelect }: AppSidebarProps) {
  const { t } = useI18n()

  return (
    <PageSidebar>
      <PageSidebarBody>
        <Nav aria-label={t('nav.serviceSections')}>
          <NavList>
            {NAV_ITEMS.map((item) => (
              <NavItem
                key={item.id}
                itemId={item.id}
                icon={item.icon}
                isActive={activeMenu === item.id}
                disabled={disabledItems[item.id] ?? false}
                onClick={() => onSelect(item.id)}
              >
                {t(item.labelKey)}
              </NavItem>
            ))}
          </NavList>
        </Nav>
      </PageSidebarBody>
    </PageSidebar>
  )
}
