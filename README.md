# DeployZen — Cloud Deployment, CI/CD & AWS Production Platform (Phase 1–5)

A full-stack Docker-powered cloud deployment, automated GitHub CI/CD, and AWS Cloud infrastructure platform built with:

- **Frontend (`src/`)**: React, TypeScript, Vite, Tailwind CSS v4, Framer Motion, Recharts, Lucide Icons, React Router DOM
- **Backend & Deployment Engine (`server/`)**: Node.js, Express.js, TypeScript, PostgreSQL, Prisma ORM, JWT Authentication, bcrypt, Zod, AES-256-GCM Encryption, Server-Sent Events (SSE), AWS SDK v3
- **DevOps, Docker, CI/CD & AWS Infrastructure**: GitHub OAuth & HMAC-SHA256 Webhooks, GitHub Actions (`.github/workflows/deployzen-ci.yml` & `.github/workflows/deployzen-aws-ecs.yml`), Modular Terraform (`terraform/`), Amazon ECR, Amazon ECS Fargate, Application Load Balancer (ALB), AWS IAM/STS OIDC, AWS Certificate Manager (ACM), Route 53, CloudWatch Logs/Metrics, and AWS Budgets awareness

---

## Architecture Overview

```text
e:\DeployZen\
├── .github/workflows/
│   ├── deployzen-ci.yml                  # Automated build, test & webhook CI workflow
│   └── deployzen-aws-ecs.yml             # Passwordless AWS OIDC -> ECR push -> ECS Fargate deploy workflow
├── docs/
│   └── AWS_SETUP_GUIDE.md                # Beginner-friendly AWS service-by-service guide (IAM, ECR, ECS, ALB, ACM, Route 53, CloudWatch, Costs)
├── terraform/                            # Modular AWS Infrastructure as Code (never auto-applies destructive/billable changes)
│   ├── modules/                          # networking, security, iam, ecr, cloudwatch, alb, ecs
│   ├── environments/{dev,prod}/          # Environment-specific configurations & tfvars examples
│   └── README.md                         # Remote S3+DynamoDB state, plan workflow & cost controls
├── Dockerfile                            # Multi-stage frontend production build (Nginx unprivileged)
├── docker-compose.yml                    # Full stack: Postgres + Backend Engine + Frontend + Nginx Proxy
├── infra/nginx/
│   ├── default.conf                      # Reverse proxy (/ -> frontend, /api -> backend + SSE, /apps -> containers)
│   └── frontend.conf                     # SPA fallback config
├── src/                                  # React Frontend (Auth, Dashboard, Projects, Deployments, Pipelines, GitHub, AWS Cloud, SSE/CloudWatch Logs, Env, Settings)
└── server/
    ├── Dockerfile                        # Multi-stage Backend + Prisma + Git + Docker CLI
    ├── prisma/
    │   ├── schema.prisma                 # Phase 2-5 Models (+ AWSConnection, CloudResource, CloudDeployment, CloudMetric)
    │   ├── migrations/
    │   │   ├── 202612280001_phase3_docker_engine/migration.sql
    │   │   ├── 202612290001_phase4_github_cicd/migration.sql
    │   │   └── 202701010001_phase5_aws_cloud/migration.sql
    │   └── seed.ts
    ├── src/
    │   ├── services/
    │   │   ├── docker.service.ts         # Safe execFile/spawn Docker CLI driver (+ ECR --password-stdin login/push/pull)
    │   │   ├── awsDriver.service.ts      # Real AWS SDK v3 driver (STS, IAM, ECR, ECS, ELBv2, ACM, Route 53, CloudWatch, Budgets)
    │   │   ├── awsAuth.service.ts        # STS Role connection, root blocking, IAM validation, cost governance & Terraform inspection
    │   │   ├── awsDeployment.service.ts  # ECR push/pull, ECS Fargate deploy/rollback/stop & Dry Run billable confirmation
    │   │   ├── awsNetworkAndMonitoring.service.ts # ALB target health, ACM SSL/HTTPS verification gate, Route 53 & CloudWatch Logs/Metrics
    │   │   ├── repository.service.ts     # Git URL/ref validation, ls-remote inspection, isolated clone & cleanup
    │   │   ├── framework.service.ts      # Auto-detect Vite, React, Next.js, Express, Static, Dockerfile + multi-stage generator
    │   │   ├── deploymentEngine.service.ts # Phase 3 Docker build/container lifecycle
    │   │   ├── github.service.ts         # Signed OAuth state, encrypted tokens, repo search, branches/commits, auto-import
    │   │   ├── webhook.service.ts        # HMAC-SHA256 signature verification & replay protection
    │   │   ├── actions.service.ts        # GitHub Actions & AWS OIDC workflow generator
    │   │   ├── pipelineEngine.service.ts # 11-stage CI/CD pipeline runner
    │   │   └── ...
    └── tests/
        ├── api.test.ts                   # Phase 2 Auth, CRUD, Encryption, Authorization, Analytics tests
        ├── phase3.test.ts                # Phase 3 Docker, Git clone, Framework detection, Engine, Health, Proxy, SSE tests
        ├── phase4.test.ts                # Phase 4 GitHub OAuth, HMAC webhooks, 11-stage CI/CD pipeline, SSE & RBAC tests
        └── phase5.test.ts                # Phase 5 AWS STS/IAM, ECR, ECS Fargate, ALB, ACM HTTPS gate, CloudWatch & Cost Governance tests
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

## Phase 3, 4 & 5 REST & SSE Endpoints

- **AWS Cloud Infrastructure (Phase 5)**:
  - Auth & Status: `GET /api/aws/status`, `POST /api/aws/connect`, `DELETE /api/aws/disconnect`
  - Amazon ECR: `GET /api/aws/ecr/repositories`, `POST /api/aws/ecr/repositories`, `GET /api/aws/ecr/images`, `POST /api/aws/ecr/push`, `POST /api/aws/ecr/pull`
  - Amazon ECS Fargate: `GET /api/aws/ecs/overview`, `POST /api/aws/ecs/deploy`, `GET /api/aws/deployments`, `GET /api/aws/deployments/:id`, `POST /api/aws/deployments/:id/rollback`, `POST /api/aws/deployments/:id/stop`
  - ALB, ACM & Route 53: `GET /api/aws/alb`, `GET /api/aws/alb/target-health`, `GET /api/aws/domains`, `POST /api/aws/domains/certificate`, `POST /api/aws/domains/attach`, `POST /api/aws/deployments/:id/verify-https`
  - CloudWatch, Governance & IaC: `GET /api/aws/monitoring/logs`, `GET /api/aws/monitoring/metrics/:id`, `GET /api/aws/resources`, `GET /api/aws/costs/summary`, `GET /api/aws/terraform/overview`
- **GitHub Integration**: `GET /api/github/status`, `GET /api/github/oauth/url`, `GET /api/github/oauth/callback`, `POST /api/github/oauth/exchange`, `DELETE /api/github/disconnect`, `GET /api/github/repos`, `GET /api/github/repositories`, `GET /api/github/repositories/:id`, `POST /api/github/repositories/import`
- **CI/CD Pipelines**: `GET /api/pipelines`, `POST /api/pipelines`, `GET /api/pipelines/:id`, `PUT /api/pipelines/:id`, `GET /api/pipelines/:id/workflow`, `POST /api/pipelines/:id/trigger`, `GET /api/pipelines/executions`, `GET /api/pipelines/executions/:executionId`, `GET /api/pipelines/executions/:executionId/logs`, `GET /api/pipelines/executions/:executionId/logs/stream` (SSE), `POST /api/pipelines/executions/:executionId/retry`, `POST /api/pipelines/executions/:executionId/cancel`
- **GitHub Webhooks**: `POST /api/webhooks/github` (`X-Hub-Signature-256` HMAC-SHA256 verified), `GET /api/webhooks/events`
- **Docker Engine**: `GET /api/docker/status`, `GET /api/docker/info`, `POST /api/repositories/inspect`, `POST /api/deployments/:id/cancel`, `GET /api/deployments/:id/logs/stream`
- **Docker Images & Containers**: `GET /api/projects/:id/images`, `GET /api/containers`, `POST /api/containers/:id/{start,stop,restart}`, `DELETE /api/containers/:id`, `ALL /apps/:slug`

---

## AWS Cloud Infrastructure & Beginner Setup (Phase 5)

See [docs/AWS_SETUP_GUIDE.md](./docs/AWS_SETUP_GUIDE.md) and [terraform/README.md](./terraform/README.md) for a step-by-step beginner walkthrough covering **what each AWS service does, why DeployZen needs it, least-privilege IAM permissions, Terraform `plan`/`apply` workflow, HTTPS/ACM verification, and cost warnings**.

Quick AWS safety summary:
- Never use root AWS credentials (`:root` is rejected by `/api/aws/connect`) and never store raw AWS secret keys in PostgreSQL.
- Use `dryRun: true` or `terraform plan` first to review billable resources (ECS Fargate tasks, ALBs, Route 53 hosted zones, NAT Gateways) before confirming (`confirmBillableCharges: true`).
- Production deployments remain in `VerifyingHttps` until an **ISSUED** ACM TLS certificate and ALB `:443` HTTPS listener are verified.

---

## Testing Commands

```bash
# Run Phase 2 + Phase 3 + Phase 4 + Phase 5 automated test suites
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
- **GitHub Webhook Returns 401**: Ensure `GITHUB_WEBHOOK_SECRET` matches your GitHub webhook secret and raw JSON request bodies are preserved before signature validation.
- **AWS Connect Rejects Root Credentials or Fails STS**: Create a scoped IAM Role (`arn:aws:iam::<account>:role/...`) or configure AWS SSO / ECS Task Role credentials; root identities are blocked.
- **ECS Production Deployment Stuck at `VerifyingHttps`**: Request & validate a domain TLS certificate in AWS Certificate Manager until status becomes `ISSUED`, attach an ALB `:443` HTTPS listener, then run **Verify HTTPS** on `/aws`.
- **Preventing Unexpected AWS Charges**: Always scale unused non-production ECS services to `desiredCount = 0` (`Scale to 0`) and run `terraform destroy` when finished with test environments.
