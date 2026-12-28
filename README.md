# DeployZen — Cloud Deployment Platform (Phase 1 + 2 + 3)

A full-stack Docker-powered cloud deployment & CI/CD management platform built with:

- **Frontend (`src/`)**: React, TypeScript, Vite, Tailwind CSS v4, Framer Motion, Recharts, Lucide Icons, React Router DOM
- **Backend & Deployment Engine (`server/`)**: Node.js, Express.js, TypeScript, PostgreSQL, Prisma ORM, JWT Authentication, bcrypt, Zod, AES-256-GCM Encryption, Server-Sent Events (SSE)
- **DevOps & Containerization**: Docker, Docker Compose, Nginx reverse proxy, Git repository cloning, automatic framework detection, multi-stage Docker builds, HTTP health monitoring

---

## Architecture Overview

```text
e:\DeployZen\
├── Dockerfile                            # Multi-stage frontend production build (Nginx unprivileged)
├── docker-compose.yml                    # Full stack: Postgres + Backend Engine + Frontend + Nginx Proxy
├── infra/nginx/
│   ├── default.conf                      # Reverse proxy (/ -> frontend, /api -> backend + SSE, /apps -> containers)
│   └── frontend.conf                     # SPA fallback config
├── src/                                  # React Frontend (Auth, Dashboard, Projects, Deployments, SSE Logs, Env, Settings)
└── server/
    ├── Dockerfile                        # Multi-stage Backend + Prisma + Git + Docker CLI
    ├── prisma/
    │   ├── schema.prisma                 # User, Project, DockerImage, Deployment, DeploymentLog, Container, EnvironmentVariable, Activity
    │   ├── migrations/202612280001_phase3_docker_engine/migration.sql
    │   └── seed.ts
    ├── src/
    │   ├── services/
    │   │   ├── docker.service.ts         # Safe execFile/spawn Docker CLI driver (no shell injection, resource caps)
    │   │   ├── repository.service.ts     # Git URL/ref validation, ls-remote inspection, isolated clone & cleanup
    │   │   ├── framework.service.ts      # Auto-detect Vite, React, Next.js, Express, Static, Dockerfile + multi-stage generator
    │   │   ├── deploymentEngine.service.ts # Queued -> SourceRetrieval -> Configuration -> DockerBuild -> ImageValidation -> ContainerStartup -> HealthCheck -> Success
    │   │   ├── container.service.ts      # User-isolated container start/stop/restart/logs/remove
    │   │   ├── portManager.service.ts    # Collision-free internal host port allocation
    │   │   ├── health.service.ts         # Startup HTTP probe verification
    │   │   ├── proxy.service.ts          # Internal reverse proxy (/apps/:slug)
    │   │   └── logStream.service.ts      # SSE live stream bus + PostgreSQL log persistence + secret redaction
    │   └── ...
    └── tests/
        ├── api.test.ts                   # Phase 2 Auth, CRUD, Encryption, Authorization, Analytics tests
        └── phase3.test.ts                # Phase 3 Docker, Git clone, Framework detection, Engine, Health, Proxy, SSE tests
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

## Phase 3 REST & SSE Endpoints

- **Docker Engine**: `GET /api/docker/status`, `GET /api/docker/info`
- **Repository Inspector**: `POST /api/repositories/inspect`
- **Deployments & SSE**: `POST /api/deployments/:id/cancel`, `GET /api/deployments/:id/logs`, `GET /api/deployments/:id/logs/stream`
- **Docker Images**: `GET /api/projects/:id/images`
- **Containers**: `GET /api/containers`, `GET /api/containers/:id`, `POST /api/containers/:id/start`, `POST /api/containers/:id/stop`, `POST /api/containers/:id/restart`, `GET /api/containers/:id/logs`, `DELETE /api/containers/:id`
- **Reverse Proxy**: `ALL /apps/:slug` and `/apps/:slug/*`

---

## Testing Commands

```bash
# Run Phase 2 + Phase 3 automated test suites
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
