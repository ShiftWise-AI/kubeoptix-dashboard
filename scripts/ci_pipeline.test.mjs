import { afterEach, describe, expect, it, vi } from 'vitest'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  allowedPR,
  nextVersion,
  replaceDashboardImage,
  replacePackageLockVersion,
  replacePackageVersion,
  updateOperator,
} from './ci_pipeline.mjs'

vi.mock('node:child_process', () => ({ execFileSync: vi.fn() }))
afterEach(() => vi.resetAllMocks())

describe('release pipeline helpers', () => {
  it('fetches full Operator history for grouped update merge-base comparisons', () => {
    const workflow = readFileSync(new URL('../.github/workflows/publish-quay.yml', import.meta.url), 'utf8')
    const checkout = workflow.split('      - name: Check out Operator develop for the grouped update PR\n')[1]
      ?.split('      - name: Set up Go for Operator validation\n')[0]
    expect(checkout).toBeTruthy()
    expect(checkout).toContain('          repository: ShiftWise-AI/kubeoptix-operator\n')
    expect(checkout).toContain('          ref: develop\n')
    expect(checkout).toContain('          fetch-depth: 0\n')
  })

  it('delegates grouped image updates and does not hide updater failures', () => {
    const digest = 'sha256:' + 'a'.repeat(64)
    vi.mocked(execFileSync).mockReturnValue('')
    updateOperator('1.0.6', digest, 'operator')
    expect(execFileSync).toHaveBeenCalledWith('python3', [
      'hack/update-components.py', '--component', 'dashboard',
      '--version', '1.0.6', '--digest', digest,
    ], { cwd: resolve('operator'), encoding: 'utf8', input: undefined })
    vi.mocked(execFileSync).mockImplementation(() => { throw new Error('Updater failed') })
    expect(() => updateOperator('1.0.6', digest, 'operator')).toThrow('Updater failed')
    vi.mocked(execFileSync).mockClear()
    expect(() => updateOperator('1.0.6', 'latest', 'operator')).toThrow('Invalid registry digest')
    expect(execFileSync).not.toHaveBeenCalled()
  })

  it('runs governance once and skips only the redundant main validation build', () => {
    const workflow = readFileSync(new URL('../.github/workflows/publish-quay.yml', import.meta.url), 'utf8')
    expect(workflow).not.toContain('branch-flow:')
    expect(workflow).toContain('needs: [validate]')
    for (const name of ['Build validation image', 'Require non-root runtime', 'Scan validation image']) {
      expect(workflow).toContain(
        `- name: ${name}\n        if: github.event_name == 'pull_request' || github.event_name == 'merge_group'`,
      )
    }
    expect(workflow).toContain('Scan exact release image')
    const governance = readFileSync(new URL('../.github/workflows/branch-limits.yml', import.meta.url), 'utf8')
    expect(governance).toContain('  pull_request:')
  })

  it('allows only same-repository branches in the approved PR flow', async () => {
    const makePR = (base, head, fork = false) => ({
      base: { ref: base, repo: { full_name: 'ShiftWise-AI/kubeoptix-dashboard', id: 1 } },
      head: { ref: head, repo: { full_name: fork ? 'someone/fork' : 'ShiftWise-AI/kubeoptix-dashboard', id: fork ? 2 : 1 } },
    })

    const workflow = readFileSync(new URL('../.github/workflows/branch-limits.yml', import.meta.url), 'utf8')
    const script = workflow.match(/          script: \|\n((?: {12}.*\n?)*)/)?.[1].replace(/^ {12}/gm, '')
    expect(script).toBeTruthy()
    const runWorkflow = new (Object.getPrototypeOf(async function () {}).constructor)('github', 'context', 'core', script)
    const cases = [
      [makePR('develop', 'feature/ui'), true],
      [makePR('develop', 'fix/security'), true],
      [makePR('main', 'develop'), true],
      [makePR('main', 'fix/release'), true],
      [makePR('main', 'copilot/fix-release-job'), true],
      [makePR('main', 'copilot/fix-release-job with-space'), false],
      [makePR('main', 'copilot/fix-'), false],
      [makePR('main', 'copilot/feature-ui'), false],
      [makePR('develop', 'copilot/fix-release-job'), false],
      [makePR('main', 'copilot/fix-release-job', true), false],
      [makePR('main', 'feature/ui'), false],
      [makePR('develop', 'feature/ui', true), false],
    ]
    for (const [pr, expected] of cases) {
      expect(allowedPR(pr)).toBe(expected)
      let failed = false
      await runWorkflow(
        { rest: { pulls: { get: async () => ({ data: pr }) } } },
        { repo: { owner: 'ShiftWise-AI', repo: 'kubeoptix-dashboard' }, issue: { number: 1 } },
        { setFailed: () => { failed = true } },
      )
      expect(!failed).toBe(expected)
    }
  })

  it('selects the next patch using all published releases', () => {
    expect(nextVersion('1.0.0', ['1.0.2', '1.0.5'])).toBe('1.0.6')
    expect(nextVersion('1.4.7', [])).toBe('1.4.8')
    expect(() => nextVersion('1.2.9', ['1.10.0'])).toThrow()
    expect(() => nextVersion('1.0.0', ['2.0.0'])).toThrow()
  })

  it('updates only the root package version', () => {
    const source = '{\n  "name": "webui",\n  "version": "1.0.0",\n  "private": true\n}\n'
    expect(replacePackageVersion(source, '1.0.1')).toBe(source.replace('"1.0.0"', '"1.0.1"'))
  })

  it('keeps package-lock root versions in sync without changing dependency versions', () => {
    const source = JSON.stringify({
      name: 'webui',
      version: '1.0.0',
      lockfileVersion: 3,
      packages: {
        '': { name: 'webui', version: '1.0.0' },
        'node_modules/example': { version: '1.0.0' },
      },
    }, null, 2) + '\n'
    const updated = JSON.parse(replacePackageLockVersion(source, '1.0.0', '1.0.1'))
    expect(updated.version).toBe('1.0.1')
    expect(updated.packages[''].version).toBe('1.0.1')
    expect(updated.packages['node_modules/example'].version).toBe('1.0.0')
    expect(() => replacePackageLockVersion(source, '1.0.2', '1.0.3')).toThrow()
  })

  it('pins only DashboardImage and safely supports reruns', () => {
    const source = 'CoreAIImage: registryImage(constants.CoreAIName),\n' +
      'DashboardImage: registryImage(constants.DashboardName),\n'
    const reference = 'quay.io/parraes/kubeoptix-dashboard:1.0.1@sha256:' + 'a'.repeat(64)
    const updated = replaceDashboardImage(source, reference)
    expect(updated).toContain(`DashboardImage: "${reference}",`)
    expect(updated).toContain('CoreAIImage: registryImage(constants.CoreAIName),')
    expect(replaceDashboardImage(updated, reference)).toBe(updated)
    expect(() => replaceDashboardImage('unexpected contract', reference)).toThrow()
  })
})