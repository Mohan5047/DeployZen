# DeployZen — Cloud Deployment & Automated CI/CD Platform (Phase 1–4)

A full-stack Docker-powered cloud deployment and automated GitHub CI/CD platform built with:

- **Frontend (`src/`)**: React, TypeScript, Vite, Tailwind CSS v4, Framer Motion, Recharts, Lucide Icons, React Router DOM
- **Backend & Deployment Engine (`server/`)**: Node.js, Express.js, TypeScript, PostgreSQL, Prisma ORM, JWT Authentication, bcrypt, Zod, AES-256-GCM Encryption, Server-Sent Events (SSE)
- **DevOps, Docker & CI/CD**: GitHub OAuth & REST API, HMAC-SHA256 GitHub Webhooks, GitHub Actions workflows (`.github/workflows/deployzen-ci.yml`), 11-stage CI/CD pipeline runner, Docker & Docker Compose, Nginx reverse proxy, multi-stage builds, HTTP health monitoring

---

## Architecture Overview

```text
e:\DeployZen\
├── .github/workflows/deployzen-ci.yml    # Automated GitHub Actions CI/CD workflow
├── Dockerfile                            # Multi-stage frontend production build (Nginx unprivileged)
├── docker-compose.yml                    # Full stack: Postgres + Backend Engine + Frontend + Nginx Proxy
├── infra/nginx/
│   ├── default.conf                      # Reverse proxy (/ -> frontend, /api -> backend + SSE, /apps -> containers)
│   └── frontend.conf                     # SPA fallback config
├── src/                                  # React Frontend (Auth, Dashboard, Projects, Deployments, Pipelines, GitHub, SSE Logs, Env, Settings)
└── server/
    ├── Dockerfile                        # Multi-stage Backend + Prisma + Git + Docker CLI
    ├── prisma/
    │   ├── schema.prisma                 # Users, Projects, DockerImages, Deployments, Containers, GitHubConnections, Repositories, Pipelines, Executions, Stages, Logs, WebhookEvents
    │   ├── migrations/
    │   │   ├── 202612280001_phase3_docker_engine/migration.sql
    │   │   └── 202612290001_phase4_github_cicd/migration.sql
    │   └── seed.ts
    ├── src/
    │   ├── services/
    │   │   ├── docker.service.ts         # Safe execFile/spawn Docker CLI driver (no shell injection, resource caps)
    │   │   ├── repository.service.ts     # Git URL/ref validation, ls-remote inspection, isolated clone & cleanup
    │   │   ├── framework.service.ts      # Auto-detect Vite, React, Next.js, Express, Static, Dockerfile + multi-stage generator
    │   │   ├── deploymentEngine.service.ts # Queued -> SourceRetrieval -> Configuration -> DockerBuild -> ImageValidation -> ContainerStartup -> HealthCheck -> Success
    │   │   ├── github.service.ts         # Signed OAuth state, encrypted tokens, repo search, branches/commits, auto-import
    │   │   ├── webhook.service.ts        # HMAC-SHA256 signature verification, duplicate X-GitHub-Delivery prevention, push/PR dispatch
    │   │   ├── actions.service.ts        # Secure GitHub Actions YAML generator (.github/workflows/deployzen-ci.yml)
    │   │   ├── pipelineEngine.service.ts # 11-stage CI/CD pipeline runner reusing Docker engine & secret scrubbing
    │   │   ├── pipeline.service.ts       # Pipeline CRUD, trigger, retry, cancel, execution logs & SSE stream
    │   │   ├── pipelineLogStream.service.ts # Real-time pipeline SSE bus + PostgreSQL log persistence
    │   │   ├── container.service.ts      # User-isolated container start/stop/restart/logs/remove
    │   │   ├── portManager.service.ts    # Collision-free internal host port allocation
    │   │   ├── health.service.ts         # Startup HTTP probe verification
    │   │   ├── proxy.service.ts          # Internal reverse proxy (/apps/:slug)
    │   │   └── logStream.service.ts      # Deployment SSE live stream bus + secret redaction
    │   └── ...
    └── tests/
        ├── api.test.ts                   # Phase 2 Auth, CRUD, Encryption, Authorization, Analytics tests
        ├── phase3.test.ts                # Phase 3 Docker, Git clone, Framework detection, Engine, Health, Proxy, SSE tests
        └── phase4.test.ts                # Phase 4 GitHub OAuth, HMAC webhooks, 11-stage CI/CD pipeline, SSE & RBAC tests
```

---

## Deployment Lifecycle (Phase 3)

```text
Queued ──▶ SourceRetrieval ──▶ Configuration ──▶ DockerBuild ──▶ ImageValidation ──▶ ContainerStartup ──▶ HealthCheck ──▶ Success
                                                                                                              │
                                                  (Any failure records failingStage, cleans up resources) ◀───┘
```

### Security Controls
- Repository URLs and branch/commit refs are strictly validated against allowlists (`execFile` without shells; SSRF hosts blocked).
- Containers run without `--privileged`, with `--cap-drop=ALL`, `--security-opt=no-new-privileges:true`, `--pids-limit=128`, `--memory=512m`, `--cpus=0.5`.
- Host ports are bound strictly on `127.0.0.1` and exposed to users only via the reverse proxy (`/apps/:slug`).
- Decrypted environment variables are injected via `0600` temp env-files (deleted immediately after container startup) and automatically scrubbed (`[REDACTED_SECRET]`) from all build logs.
- All project, container, image, deployment, and SSE log routes enforce user ownership.

---

## Local Setup & Commands

### Option A: Local Development (Frontend + Backend)

1. **Install dependencies**:
   ```bash
   npm install
   npm --prefix server install
   ```

2. **Configure `server/.env`**:
   ```bash
   cp server/.env.example server/.env
   node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"   # JWT_SECRET
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"   # ENCRYPTION_KEY (64 hex chars)
   ```
   Set `DATABASE_URL` in `server/.env`:
   ```env
   DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/deployzen?schema=public"
   ```

3. **Run PostgreSQL migrations & optional demo seed**:
   ```bash
   cd server
   npm run prisma:generate
   npm run prisma:migrate:deploy
   npm run prisma:seed
   ```
   *(If initializing from a fresh database in dev, you can also run `npm run prisma:migrate -- --name phase3_docker_engine`.)*

4. **Start Backend & Frontend**:
   ```bash
   # Terminal 1 (http://localhost:4000)
   npm --prefix server run dev

   # Terminal 2 (http://localhost:5173, proxies /api and /apps -> :4000)
   npm run dev
   ```

### Option B: Full Docker Compose Stack

```bash
# Start PostgreSQL, Backend Deployment Engine, Frontend, and Nginx Reverse Proxy on port 8080
docker compose up --build -d

# View logs
docker compose logs -f backend proxy
```
Open `http://localhost:8080` in your browser.

---

## Phase 3 & 4 REST & SSE Endpoints

- **GitHub Integration**: `GET /api/github/status`, `GET /api/github/oauth/url`, `GET /api/github/oauth/callback`, `POST /api/github/oauth/exchange`, `DELETE /api/github/disconnect`, `GET /api/github/repos`, `GET /api/github/repositories`, `GET /api/github/repositories/:id`, `POST /api/github/repositories/import`
- **CI/CD Pipelines**: `GET /api/pipelines`, `POST /api/pipelines`, `GET /api/pipelines/:id`, `PUT /api/pipelines/:id`, `GET /api/pipelines/:id/workflow`, `POST /api/pipelines/:id/trigger`, `GET /api/pipelines/executions`, `GET /api/pipelines/executions/:executionId`, `GET /api/pipelines/executions/:executionId/logs`, `GET /api/pipelines/executions/:executionId/logs/stream` (SSE), `POST /api/pipelines/executions/:executionId/retry`, `POST /api/pipelines/executions/:executionId/cancel`
- **GitHub Webhooks**: `POST /api/webhooks/github` (`X-Hub-Signature-256` HMAC-SHA256 verified), `GET /api/webhooks/events`
- **Docker Engine**: `GET /api/docker/status`, `GET /api/docker/info`
- **Repository Inspector**: `POST /api/repositories/inspect`
- **Deployments & SSE**: `POST /api/deployments/:id/cancel`, `GET /api/deployments/:id/logs`, `GET /api/deployments/:id/logs/stream`
- **Docker Images & Containers**: `GET /api/projects/:id/images`, `GET /api/containers`, `POST /api/containers/:id/start`, `POST /api/containers/:id/stop`, `POST /api/containers/:id/restart`, `GET /api/containers/:id/logs`, `DELETE /api/containers/:id`
- **Reverse Proxy**: `ALL /apps/:slug` and `/apps/:slug/*`

---

## GitHub OAuth & Webhook Setup (Phase 4)

1. In GitHub **Settings -> Developer settings -> OAuth Apps**, create an app:
   - Homepage URL: `http://localhost:5173`
   - Authorization callback URL: `http://localhost:4000/api/github/oauth/callback`
2. Add `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, and a random `GITHUB_WEBHOOK_SECRET` to `server/.env`.
3. In your GitHub repository **Settings -> Webhooks**, add:
   - Payload URL: `<your-public-deployzen-url>/api/webhooks/github`
   - Content type: `application/json`
   - Secret: matching `GITHUB_WEBHOOK_SECRET` (or per-pipeline webhook secret)
   - Events: `Just the push event` (or Push + Pull Requests)

### 11-Stage Automated CI/CD Lifecycle
`Pipeline Created` -> `Source Checkout` -> `Dependency Installation` -> `Code Validation` -> `Automated Testing` -> `Application Build` -> `Docker Image Build` -> `Image Validation` -> `Deployment` -> `Health Check` -> `Deployment Success`

---

## Testing Commands

```bash
# Run Phase 2 + Phase 3 + Phase 4 automated test suites
npm --prefix server test

# Type-check & build backend
npm --prefix server run build

# Type-check & build frontend
npm run build
```

---

## Troubleshooting

- **Docker Offline Warning in Dashboard**: Ensure Docker Desktop (Windows/macOS) or `dockerd` (Linux) is running and your user has permission to access the Docker socket (`docker info`).
- **Port Conflicts on Host**: Adjust `PORT_RANGE_START` and `PORT_RANGE_END` in `server/.env` (default `31000-39999`).
- **Repository Clone Failures**: Ensure `git` is installed on PATH and HTTPS repositories are reachable (or set `ALLOW_LOCAL_REPOS=true` in `server/.env` for local test repos).
- **503 Service Unavailable on `/apps/:slug`**: The project's container is stopped or failed its health check. Start or restart the container from the Project Details page.
- **GitHub Webhook Returns 401**: Ensure `GITHUB_WEBHOOK_SECRET` (or the repository's registered webhook secret) matches the GitHub webhook secret and raw JSON request bodies are preserved before signature validation.
- **GitHub OAuth Button Shows Configuration Warning**: Fill `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` in `server/.env` and restart the backend; alternatively use **Import Repository URL** on `/github` directly.
