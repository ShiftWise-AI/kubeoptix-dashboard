export type MenuKey = 'harvester' | 'analyzer' | 'reports' | 'configurations'

export type WorkflowStepId = Exclude<MenuKey, 'configurations'>
