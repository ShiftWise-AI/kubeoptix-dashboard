import { afterEach, describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import { chmodSync, copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const temporaryDirectories = []

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true })
  }
})

describe('OpenShift installer', () => {
  it('updates the workload client-side and deploys the verified digest', () => {
    const directory = mkdtempSync(join(tmpdir(), 'kubeoptix-install-test-'))
    temporaryDirectories.push(directory)
    const log = join(directory, 'helm-args')
    copyFileSync(resolve('install.sh'), join(directory, 'install.sh'))
    writeFileSync(join(directory, 'cleanup.sh'), '#!/usr/bin/env bash\n')
    chmodSync(join(directory, 'cleanup.sh'), 0o755)
    writeFileSync(join(directory, 'helm'), `#!/usr/bin/env bash
if [[ "$1" == template ]]; then
  echo mock-manifest
else
  printf '%s\\n' "$@" > "$HELM_ARGS_LOG"
  [[ " $* " == *" --server-side=false "* ]]
fi
`)
    writeFileSync(join(directory, 'oc'), `#!/usr/bin/env bash
if [[ "$1" == "apply" ]]; then
  cat >/dev/null
  exit 0
fi
case "$1 $2" in
  "get buildconfig/"*)
    if [[ "$*" == *lastVersion* ]]; then echo 1; else echo kubeoptix-dashboard:1.0.0; fi ;;
  "get build/"*) echo sha256:verified ;;
  "get imagestreamtag/"*)
    if [[ "$*" == *dockerImageReference* ]]; then echo registry/dashboard@sha256:verified; else echo sha256:verified; fi ;;
  "get pods") echo registry/dashboard@sha256:verified ;;
esac
`)
    chmodSync(join(directory, 'helm'), 0o755)
    chmodSync(join(directory, 'oc'), 0o755)

    execFileSync('bash', [join(directory, 'install.sh')], {
      env: { ...process.env, PATH: `${directory}:${process.env.PATH}`, HELM_ARGS_LOG: log },
      encoding: 'utf8',
    })

    const args = readFileSync(log, 'utf8').trim().split('\n')
    expect(args).toContain('--server-side=false')
    expect(args).toContain('--rollback-on-failure')
    expect(args).toContain('dashboard.image=registry/dashboard@sha256:verified')
    expect(args).not.toContain('--force-conflicts')
  })
})
