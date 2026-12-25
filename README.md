# KubeOptix Dashboard

> **One-line elevator pitch:** Operate KubeOptix collection and assessment workflows, and review, edit, and version their reports through a React web interface.

[![CI](https://img.shields.io/github/actions/workflow/status/ShiftWise-AI/kubeoptix-dashboard/publish-quay.yml?branch=main&style=flat-square)](https://github.com/ShiftWise-AI/kubeoptix-dashboard/actions)
[![Release](https://img.shields.io/github/v/release/ShiftWise-AI/kubeoptix-dashboard?style=flat-square)](https://github.com/ShiftWise-AI/kubeoptix-dashboard/releases)
[![License](https://img.shields.io/github/license/ShiftWise-AI/kubeoptix-dashboard?style=flat-square)](LICENSE)
![React 19](https://img.shields.io/badge/React-19-149ECA?style=flat-square&logo=react&logoColor=white)

**Project status:** Active development.

---

## Table of Contents

- [Overview](#overview)
- [Key Features](#key-features)
- [Architecture & Ecosystem Role](#architecture--ecosystem-role)
- [Prerequisites](#prerequisites)
- [Quick Start](#quick-start)
- [Configuration](#configuration)
- [Usage & Examples](#usage--examples)
- [Development & Testing](#development--testing)
- [Contributing](#contributing)
- [Security](#security)
- [License](#license)

## Overview

The KubeOptix Dashboard is the web interface for the ShiftWise AI assessment workflow. It coordinates the Harvester, Analyzer, Core AI, Configurations, and Reporter services through server-side proxy routes; the browser does not call those services directly.

The language selector in the top bar updates the entire dashboard and saves the language in the global system settings. The saved language is loaded on startup. If saving fails, the dashboard restores the previous language and displays an error. Before the first setup is saved, the selector sets the language for the setup form without creating a settings record.

## Key Features

- Configure platform settings, language, analysis providers, and a supported logo.
- Collect cluster artifacts and monitor collection progress.
- Run LLM-assisted or local statistical analysis workflows.
- Review and edit Markdown reports, export them, and manage document versions.
- Protect the OpenShift deployment with the cluster OAuth proxy.

## Architecture & Ecosystem Role

The development proxy is provided by Vite; the production image runs `server.mjs`, which serves the built frontend and proxies service APIs. The OpenShift chart places the OAuth proxy in front of the dashboard.

```mermaid
flowchart LR
    Browser[Browser] --> Dashboard[React Dashboard]
    Dashboard --> Proxy[Vite dev proxy or server.mjs]
    Proxy --> Harvester[Harvester API]
    Proxy --> Analyzer[Analyzer API]
    Proxy --> CoreAI[Core AI API]
    Proxy --> Settings[Configurations API]
    Proxy --> Reporter[Reporter API]
    OAuth[OpenShift OAuth Proxy] --> Dashboard
```

### Backend services and proxy routes

The browser calls only the dashboard's local routes. During development, Vite proxies these requests. In production, `server.mjs` runs the same proxy at runtime:

| Dashboard route | Upstream responsibility |
| --- | --- |
| `/api/harvester/*` and collection paths | Namespace discovery, collection, status, and assessment data |
| `/api/analyzer/*` | Generative analysis, status, namespaces, and analyzer report listing |
| `/api/reporter/*` | Markdown read/write and PDF rendering |
| `/api/core-ai/*` | Predictive analysis and core AI operations |
| `/api/reports/*` | Core AI report status and file deletion |
| `/api/settings/*` | System settings, logo, authors, customers, documents, and versions |

The proxy keeps upstream service URLs out of the browser and provides a single entry point for the frontend.

The Harvester assessment files dialog has a **Download** button in its footer.
It calls `GET /assessment/download` through the same authenticated
proxy as collection requests, downloads an `application/zip` Blob, and uses
`Content-Disposition` for the filename (falling back to `assessment.zip`).
The button shows loading feedback and is disabled during collection, download,
deletion, or when the assessment tree has no files. A `409` starts polling
`/collect/status` until collection completes; `404` and `422` show unavailable/empty
assessment messages. Download failures allow retries, while invalid-path incidents
show a generic technical message and are logged to the browser console.

### Technology stack

- React 19
- TypeScript in strict mode
- Vite 8
- PatternFly 6.6.1
- Vitest for unit tests
- Node.js server for production and API proxying
- Deployment support with Podman, Helm, and OpenShift

Node.js 24 is used by CI. `package.json` does not declare a separate minimum runtime version.

### Project structure

```text
.
├── src/
│   ├── App.tsx
│   ├── ConfigurationsPage.tsx
│   ├── DocumentDependenciesPage.tsx
│   ├── config/
│   ├── services/
│   └── ...
├── helm/
│   └── kubeoptix-dashboard/
├── Containerfile
├── server.mjs
├── vite.config.ts
├── package.json
├── .env.development
├── .env.openshift
├── install.sh
├── README.md
└── ...
```

## Prerequisites

- Node.js 24 (the runtime version used by CI).
- npm
- Podman for container builds
- Helm and oc for OpenShift deployment

## Quick Start

Install dependencies:

```bash
npm install
```

Start the development server:

```bash
npm run dev
```

Vite automatically loads `.env.development`. Open the URL shown by Vite, usually `http://localhost:5173`.

Available commands:

```bash
npm run dev       # Start Vite in development mode
npm run build     # Run type-check and generate dist/
npm run preview   # Preview the production build
npm run start     # Serve dist/ through server.mjs on port 8080
npm run test      # Run the Vitest suite
npm run lint      # Run oxlint
```

During development, the browser uses local frontend routes and Vite proxies upstream services without exposing their URLs to the client.

The reports list shows report names without file extensions and associates appendices
and generated assets with their report. **Edit metadata** is the default view; the
preview includes an **Edit content** action. **Download** packages the selected report
with its associated files, while **Download all** packages all reports and associated
files as ZIP archives through the core-ai reports API.
The edit icon opens a separate Markdown editor with Preview and Close buttons.
It saves changed file content every five seconds without creating document
versions. Closing flushes pending changes; save failures keep the editor open
with an inline error and retry automatically. Document versioning remains a
separate action, and the existing preview is unchanged.

### Local dashboard with OpenShift APIs

With Bash, the OpenShift CLI (`oc`), installed npm dependencies, and an active
`oc login` session, run:

```bash
npm run dev:openshift
# Optional: use a different namespace
npm run dev:openshift -- my-namespace
```

This starts the local dashboard at `http://127.0.0.1:5173` with hot reload and
forwards the cluster APIs to loopback-only ports:

| Service | Local port |
| --- | --- |
| `harvester-api` | 18001 |
| `analyzer-api` | 18002 |
| `reporter-api` | 18003 |
| `core-ai-api` | 18004 |
| `configurations-api` | 18005 |

The default namespace is `shiftwise-ai`. The command overrides the API URLs only
for its Vite process; it does not modify environment files or cluster resources.
Press `Ctrl+C` to stop the dashboard and all its port-forwards. A failed
port-forward stops the session; restart the command after a pod restart.

Requests use the real cluster data: collection, analysis, saving and deletion
affect the cluster. The local development server bypasses dashboard OAuth;
keep it bound to loopback.

## Configuration

### Development variables

Set service URLs in `.env.development` for a local development environment. The following illustrates the variables without binding the documentation to a particular cluster domain:

```env
ENV=development
HARVESTER_API_URL=https://harvester-api.<cluster-domain>
ANALYZER_API_URL=https://analyzer-api.<cluster-domain>
REPORTER_API_URL=https://reporter-api.<cluster-domain>
CORE_AI_API_URL=https://core-ai-api.<cluster-domain>
SETTINGS_API_URL=http://localhost:8000
TZ=UTC-3
```

`SETTINGS_API_URL` is optional in the development file because Vite defaults to `http://localhost:8000`, but it can be set explicitly when the configuration service runs on another host.

### OpenShift variables

The production image is configured through `.env.openshift`:

```env
ENV=openshift
HARVESTER_API_URL=http://harvester-api:8000
ANALYZER_API_URL=http://analyzer-api:8000
REPORTER_API_URL=http://reporter-api:8000
CORE_AI_API_URL=http://core-ai-api:8000
SETTINGS_API_URL=http://configurations-api:8000
TZ=America/Sao_Paulo
```

Internal services use short DNS names because the dashboard and APIs are deployed
in the same namespace (`shiftwise-ai`). Before exposing the dashboard, confirm
that all of these Services already exist in the namespace.

In the production server, `HARVESTER_API_URL` and `ANALYZER_API_URL` must be present because `server.mjs` constructs these URLs at startup. The other upstream URLs have container-friendly defaults, but defining all five explicitly is recommended.

## Usage & Examples

### End-to-end workflow

The main workflow is sequential:

1. **Configuration:** create the single system-settings record, select the language and default extraction method, configure model/provider settings, and optionally upload a PNG, JPEG, WebP, or SVG logo (maximum 2 MB). After entering the provider API key, models load automatically; select one and save the settings. Known audio, image, video, embedding, and moderation models are hidden based on their identifiers. Provider model lists are not automatically tested, so compatibility and availability are not guaranteed. **Test connection** sends a potentially billable function-calling request for the selected OpenAI, Gemini, Anthropic, or xAI model and reports inconclusive results without declaring the model unsupported. The saved model remains unchanged until another is selected. Other operational workflows remain unavailable until this record exists.
2. **Collection:** select namespaces, start a Harvester collection, monitor progress, inspect collected files, download the assessment archive, or remove collected data.
3. **Analysis:** select namespaces and run generative (LLM-assisted) or predictive (Core AI) analysis. Long-running jobs are polled until completion.
4. **Reports:** review and edit Markdown, preview or download it, and save document versions with metadata.

The reports screen also manages author and customer lists. A document can have multiple authors and customers; each author/customer combination is represented as a document record while a single report remains visible in the list. Saved reports are marked with their version, while drafts remain unsaved.

When a document is saved, the Dashboard sends the edited Markdown to Reporter, creates document/version records in Configurations, and removes the raw file from the AI report repository. The saved document remains visible in the configuration database. PDF export rehydrates the file before requesting the Reporter PDF endpoint when the source is no longer available on disk.

The Light and Dark interfaces use the corporate PatternFly overrides in
`src/styles/shiftwise-pf6-overrides.css`, imported after the PatternFly base styles.
Controls use 6px corners and cards/modals use 8px corners. Connected workflow
steps distinguish completed and active stages; namespace tables scroll within
320px while the main page owns the operational scroll. System settings use a
responsive two-column form, with a single-column layout on smaller screens.

## Development & Testing

Run the frontend checks before submitting changes:

```bash
npm run lint
npm run test
npm run build
```

### Production execution

The production server is implemented in `server.mjs`, serves the frontend from `dist/`, proxies APIs at runtime, and listens on `0.0.0.0:8080`. It exposes `/healthz`, returning `{ "status": "ok" }`, for readiness and liveness probes.

Build the application:

```bash
npm run build
```

Run the compiled application with the production server:

```bash
npm run start
```

The server does not load `.env` files by itself. Provide values at runtime through the shell, an environment manager, or an OpenShift/container `ConfigMap`.

### Container image

Build the container image:

```bash
podman build -t kubeoptix-dashboard -f Containerfile .
```

Run it locally with an environment file:

```bash
podman run --env-file .env -p 8080:8080 kubeoptix-dashboard
```

The image uses a two-stage UBI 10 build, runs the application as the non-root `kubeoptix` user, exposes port `8080`, and uses a read-only filesystem in the OpenShift workload.

### OpenShift deployment

The project includes a Helm chart in `helm/kubeoptix-dashboard` that creates:

- an `ImageStream` and binary `BuildConfig` for the `Containerfile`;
- a `ConfigMap` generated from the OpenShift environment file;
- a single-replica `StatefulSet` with probes on `/healthz`;
- a `Service` and an HTTPS `Route` with HTTP-to-HTTPS redirection;
- a `ValidatingAdmissionPolicy` and binding that prevent scaling below one replica.

The chart requires `.Values.environmentFile`. The `install.sh` script provides `.env.openshift` with `--set-file`, installs the build resources first, starts a binary build with `oc start-build`, verifies the pushed image digest, and then installs the workload resources with the immutable image reference. Helm uses client-side updates for this installation to avoid server-side field ownership conflicts with OpenShift image updates. It explicitly restarts the StatefulSet (even when the image digest is unchanged), waits for the rollout, and checks the running image digest before cleanup. Optionally pass `-f <values.yaml>` to apply the same Helm values file in both phases; `.env.openshift` still supplies the environment configuration and the verified build image takes precedence. The cluster must allow `BuildConfig`, `ImageStream`, `Route`, and admission policy resources in the `shiftwise-ai` namespace.

### OpenShift authentication

The chart publishes the application behind `quay.io/openshift/origin-oauth-proxy`,
using the `openshift` provider. The proxy redirects unauthenticated users to the
cluster's native OAuth flow and forwards only identity headers to the dashboard.
The dashboard never receives or stores the user's password or token.
Because the Route uses `edge` TLS termination, the proxy serves HTTP internally on
port 4180 and keeps its HTTPS listener disabled.
The proxy and Route allow up to three minutes for upstream responses, including model discovery.
If the cluster version does not provide the default tag configured in the chart,
set `oauthProxy.image` to an `origin-oauth-proxy` image compatible with the
OpenShift version before deployment.

Configure the public Route host so that the OAuth callback can be validated:

```bash
helm upgrade --install kubeoptix-dashboard helm/kubeoptix-dashboard \
  --server-side=false \
  --set-file environmentFile=.env.openshift \
  --set oauthProxy.routeHost=kubeoptix-dashboard-shiftwise-ai.apps.example.com
```

The `ServiceAccount` used by the proxy receives only the `system:auth-delegator`
permission required to validate identity through OpenShift OAuth. The chart creates
and preserves one proxy cookie secret and a separate secret for signing the
application's opaque session. Do not replace these values with user credentials.
The same `ServiceAccount` registers the Route as an `OAuthRedirectReference`,
allowing OpenShift OAuth to validate the `/oauth2/callback` callback.
Inside the pod, the dashboard listens only on `127.0.0.1`; the `oauth-proxy` is
the only container exposed by the `Service`. This prevents direct access to the
dashboard process from presenting forged identity headers.

The `GET /api/auth/session` and `POST /api/auth/logout` routes are also protected
by the OAuth Proxy, ensuring that the identity header is validated and injected
before reaching the backend. The session endpoint returns only `authenticated`,
`username`, and, when available, `displayName`; backend APIs return `401` when the
proxy identity header or linked session is invalid. The frontend checks the session
periodically and redirects to `/oauth2/start` when OpenShift authentication
expires. Local logout also redirects to `/oauth2/sign_out`.

The dashboard's opaque session is kept in memory, and the chart pins the
StatefulSet to one replica. Restarts invalidate local sessions and require new
proxy authentication; the persistent secret prevents accidental signing-secret
changes between restarts.

Install the chart:

```bash
./install.sh
```

The script requires `helm` and `oc`, access to the target OpenShift cluster, permission to create resources in `shiftwise-ai`, and a working internal registry/build configuration. To render or install manually, pass the environment file explicitly:

```bash
helm upgrade --install kubeoptix-dashboard helm/kubeoptix-dashboard \
  --namespace shiftwise-ai \
  --create-namespace \
  --server-side=false \
  --set-file environmentFile=.env.openshift \
  --set buildOnly=false
```

Monitor the build and rollout:

```bash
oc logs -f bc/kubeoptix-dashboard -n shiftwise-ai
oc rollout status statefulset/kubeoptix-dashboard -n shiftwise-ai
```

Get the generated Route URL:

```bash
oc get route kubeoptix-dashboard -n shiftwise-ai \
  -o jsonpath='https://{.spec.host}{"\n"}'
```

### Validation

Run the automated checks:

```bash
npm run test
npm run build
npm run lint
```

These commands validate the frontend, service integration tests, build, and lint rules before deployment. For an OpenShift rollout, also verify readiness and the generated Route:

```bash
oc rollout status statefulset/kubeoptix-dashboard -n shiftwise-ai
oc get pods -n shiftwise-ai -l app.kubernetes.io/name=kubeoptix-dashboard
oc get route kubeoptix-dashboard -n shiftwise-ai \
  -o jsonpath='https://{.spec.host}{"\n"}'
```

## Contributing

Contributions are welcome. Read the repository's [CONTRIBUTING.md](CONTRIBUTING.md) before submitting a pull request.

## Security

The OpenShift deployment uses OAuth proxy authentication. Do not expose the local OpenShift development server beyond loopback: it bypasses dashboard OAuth and actions use real cluster data. Do not commit credentials or tokens. Do not report vulnerabilities through public issues; contact project maintainers through a private channel.

## License

This project is licensed under the [Apache License 2.0](LICENSE).
