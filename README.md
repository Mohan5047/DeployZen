# DeployZen — Cloud Deployment Platform (Phase 1 + Phase 2 Full-Stack)

A modern, full-stack cloud deployment & CI/CD management platform built with:

- **Frontend (`src/`)**: React, TypeScript, Vite, Tailwind CSS v4, Framer Motion, Recharts, Lucide Icons, React Router DOM
- **Backend (`server/`)**: Node.js, Express.js, TypeScript, PostgreSQL, Prisma ORM, JWT Authentication, bcrypt, Zod Validation, AES-256-GCM Secret Encryption

---

## Architecture Overview

```text
e:\DeployZen\
├── src/                                  # Phase 1 Frontend (now integrated with real APIs)
│   ├── components/auth/ProtectedRoute.tsx
│   ├── components/layout/                # AppShell, Sidebar (+ Sign Out), Topbar, CommandPalette
│   ├── components/modals/                # CreateProjectModal (API-backed)
│   ├── context/
│   │   ├── AuthContext.tsx               # JWT session, login/register/logout, 401 expiration handling
│   │   ├── AppContext.tsx                # Live API sync, polling for active deploys, CRUD actions
│   │   └── ToastContext.tsx
│   ├── services/
│   │   ├── apiClient.ts                  # Centralized Fetch client with Bearer token & error class
│   │   └── api.ts                        # Typed REST API wrappers
│   └── pages/                            # Landing, Login, Register, Dashboard, Projects, Deployments, Build Logs, Analytics, Env Vars, Settings
├── server/                               # Phase 2 Backend API
│   ├── prisma/
│   │   ├── schema.prisma                 # User, Project, Deployment, EnvironmentVariable, Activity
│   │   └── seed.ts                       # Demo workspace seed script
│   ├── src/
│   │   ├── config/                       # Zod-validated env config & Prisma singleton
│   │   ├── controllers/                  # auth, project, deployment, env, dashboard
│   │   ├── middleware/                   # requireAuth, Zod validate, rate limits, global error handler
│   │   ├── routes/                       # Express routers mounted under /api
│   │   ├── services/                     # Business logic + simulated deployment lifecycle
│   │   ├── validators/                   # Zod request schemas
│   │   ├── utils/                        # jwt, bcrypt password, AES-256-GCM crypto, safe logger, errors
│   │   ├── app.ts
│   │   └── server.ts
│   ├── tests/api.test.ts                 # Integration tests (auth, RBAC isolation, CRUD, encryption, stats)
│   ├── docs/DeployZen.postman_collection.json
│   ├── .env.example
│   ├── package.json
│   └── tsconfig.json
├── .env.example
└── vite.config.ts                        # Proxies /api -> http://localhost:4000 during dev
```

---

## Quick Start

### 1. Install Dependencies

```bash
# Frontend
npm install

# Backend
npm --prefix server install
```

### 2. Configure Environment Variables

Copy `server/.env.example` to `server/.env` and set your PostgreSQL credentials and strong secrets:

```bash
cp server/.env.example server/.env
```

Generate cryptographically strong secrets with Node:

```bash
# JWT_SECRET
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"

# ENCRYPTION_KEY (exact 64 hex chars / 32 bytes for AES-256-GCM)
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Example `server/.env`:

```env
NODE_ENV=development
PORT=4000
DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/deployzen?schema=public"
JWT_SECRET="your-generated-96-hex-char-secret"
ENCRYPTION_KEY="your-generated-64-hex-char-key"
CORS_ORIGIN="http://localhost:5173,http://127.0.0.1:5173"
COOKIE_SECURE=false
SIMULATE_DEPLOYMENTS=true
```

### 3. Set Up PostgreSQL & Run Prisma Migrations

Create the `deployzen` database in PostgreSQL (via pgAdmin or `psql`):

```sql
CREATE DATABASE deployzen;
```

Then generate the Prisma client, apply migrations, and optionally seed realistic demo data:

```bash
cd server
npm run prisma:generate
npm run prisma:migrate -- --name init
npm run prisma:seed
```

Seeded demo login (optional):
- **Email**: `mohan@deployzen.io`
- **Password**: `DeployZen!2026`

### 4. Run Backend & Frontend Together

Open two terminals from `e:\DeployZen`:

```bash
# Terminal 1 — Backend API (http://localhost:4000)
npm --prefix server run dev

# Terminal 2 — Frontend App (http://localhost:5173)
npm run dev
```

Vite automatically proxies `/api/*` requests to `http://localhost:4000`.

---

## REST API Endpoints

### Health
- `GET /api/health`

### Authentication (rate-limited)
- `POST /api/auth/register` — create account (`name`, `email`, `password`)
- `POST /api/auth/login` — authenticate and return JWT + HttpOnly cookie
- `POST /api/auth/logout` — clear auth cookie
- `GET /api/auth/me` — get current user profile *(protected)*
- `PUT /api/auth/me` — update profile fields *(protected)*

### Projects *(protected, user-isolated)*
- `GET /api/projects` — list with optional `?search=&framework=&region=&sort=`
- `POST /api/projects` — create project
- `GET /api/projects/:id` — get project details & stats
- `PUT /api/projects/:id` — update project
- `DELETE /api/projects/:id` — delete project (cascades deployments & env vars)

### Deployments *(protected, user-isolated)*
- `GET /api/deployments` — list with optional `?projectId=&status=&environment=&search=&limit=`
- `POST /api/deployments` — create deployment record (triggers simulated `Queued → Building → Deploying → Success` lifecycle when `SIMULATE_DEPLOYMENTS=true`)
- `GET /api/deployments/:id` — deployment details & logs
- `PATCH /api/deployments/:id/status` (and `PUT`) — update deployment lifecycle status

### Environment Variables *(protected, AES-256-GCM encrypted at rest)*
- `GET /api/projects/:id/env` — list variables (sensitive values masked)
- `POST /api/projects/:id/env` — add encrypted variable
- `PUT /api/projects/:id/env/:envId` — update variable
- `DELETE /api/projects/:id/env/:envId` — delete variable
- `GET /api/projects/:id/env/:envId/reveal` — explicitly decrypt a secret for its owner

### Dashboard & Activity *(protected)*
- `GET /api/dashboard/stats?days=14` — totals, success rate, avg build time, trend series, region & status breakdowns
- `GET /api/activity?limit=30` — recent user activity feed

---

## Testing

### Automated Backend Integration Tests
Runs against the real Express app (`createApp()`) with an isolated in-memory Prisma double so tests execute deterministically without mutating PostgreSQL:

```bash
npm --prefix server test
```

### Postman Collection
Import [server/docs/DeployZen.postman_collection.json](server/docs/DeployZen.postman_collection.json) into Postman. The `POST Register` / `POST Login` requests automatically store the returned JWT into the `{{token}}` collection variable for all subsequent requests.

---

## Production Build Commands

```bash
# Backend build
npm --prefix server run build

# Frontend build
npm run build
```

## Note on Original Placeholder Files
The repository initially included 0-byte placeholder files (`frontend`, `backend`, `Dockerfile`, `docker-compose.yml`, `.github/workflows`), which were left untouched. The frontend lives at the repository root and the backend lives in `server/`.
