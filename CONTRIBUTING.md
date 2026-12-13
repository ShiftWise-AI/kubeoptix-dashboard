# Contributing

This repository is one component of the KubeOptix platform.

## Branches

- Keep only `develop` and `main`.
- Start changes from `develop`; `main` is the production/release branch.
- Local `feature/*` and `fix/*` branches may target `develop`; local `develop`, `fix/*`, and `copilot/fix-*` branches may target `main`.
- Describe the change, impact, and validation when proposing a merge from `develop` to `main`.

## Validation and releases

Run the checks documented in the component README manually. Releases from `main` are published by GitHub Actions; deployment remains a maintainer-managed manual operation.

The `quay-release` environment requires `QUAY_USERNAME`, `QUAY_PASSWORD`, and an `OPERATOR_TOKEN` with access to `ShiftWise-AI/kubeoptix-operator`. For a fine-grained personal access token, grant **Contents: read and write** and **Pull requests: read and write**, and obtain any required organization approval. Rotate or reauthorize the secret if the release credential check fails.

To resume a partially completed release, run the **Publish image to Quay** workflow on `main` with `source` set to the original full main merge commit SHA. The workflow reuses the reserved version and published image.

## Commands

```bash
git fetch origin
git switch develop
git pull --ff-only origin develop
```