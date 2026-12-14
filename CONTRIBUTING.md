# Contributing

This repository is one component of the KubeOptix platform.

## Branches

- Keep only `develop` and `main`.
- Start changes from `develop`; `main` is the production/release branch.
- Describe the change, impact, and validation when proposing a merge from `develop` to `main`.

## Validation and releases

Open same-repository `feature/*` or `fix/*` PRs to `develop`, then promote to `main`; `fix/*` may also target `main`. The separate governance workflow runs `check-flow` once. Both branches require it and `ci-required`; PRs run lint, tests, build, source scans and a non-root validation image build and scan.

After a valid merge to `main`, release automation reserves or resumes a patch version, tests the versioned source, and publishes the scanned immutable image to Quay. The redundant validation-image build is skipped on `main`, not the release-image checks.

Only the current, highest release updates `latest` and calls the Operator's shared updater. All services contribute to `fix/components` → `main`; concurrent writes retry without force-push and existing image pins are retained. Merge the Operator updater into `main` **before** enabling the service changes. Resume failures using `workflow_dispatch` with the original full merge SHA.

`pedroarraes` reviews and merges PRs manually on `develop` and `main`, including his own, once the required checks pass and the branch is up to date. No separate approval, check bypass, or publication environment approval is used. The bot never approves or merges the shared PR, nor closes existing individual update PRs. Cluster delivery is separate and may follow an automatic OLM subscription.

## Commands

```bash
git fetch origin
git switch develop
git pull --ff-only origin develop
```