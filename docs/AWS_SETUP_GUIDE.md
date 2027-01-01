# DeployZen Phase 5: Beginner-Friendly AWS Cloud Infrastructure Guide

This guide explains every AWS service integrated into DeployZen: **what it does**, **why DeployZen needs it**, **how to configure it safely for beginners**, **required least-privilege IAM permissions**, **how to test it**, and **what resources may incur charges**.

> **Important Billing & Safety Principles**
> - **Never use AWS Root Account credentials.** DeployZen explicitly blocks `:root` caller identities.
> - **Never hardcode AWS secret keys or store them in PostgreSQL.** Use IAM Roles (`STS AssumeRole`), GitHub Actions OIDC, ECS Task Roles, or local AWS SSO profiles.
> - **Preview before provisioning.** Use DeployZen's **Dry Run** button and `terraform plan` to review billable resources before creating them. Stop idle ECS Fargate tasks (`desiredCount = 0`) and destroy temporary dev stacks when finished.

---

## 1. AWS Identity & Access Management (IAM) & AWS STS

- **What it does**: IAM defines identities (roles & least-privilege permissions policies), and STS (`Security Token Service`) verifies your caller identity (`GetCallerIdentity`) and issues short-lived temporary credentials (`AssumeRole`).
- **Why DeployZen needs it**: Allows DeployZen to authenticate securely without long-lived IAM user access keys and separate deployment rights from container runtime rights.
- **How to configure**:
  1. Open AWS Console -> **IAM** -> **Roles** -> **Create role**.
  2. Never attach `AdministratorAccess` (`*:*`). Attach only scoped policies for ECR push/pull, ECS Fargate deploy, ALB read/target registration, ACM/Route 53 domain verification, and CloudWatch Logs.
  3. Paste the Role ARN (`arn:aws:iam::<account-id>:role/deployzen-deployer`) on DeployZen's **AWS Cloud** page (or run DeployZen on AWS using an ECS Task Role / EC2 Instance Profile).
- **Required IAM Permissions**: `sts:GetCallerIdentity`, `iam:PassRole` (scoped to ECS execution & task roles only), and optional `iam:SimulatePrincipalPolicy` for live preflight permission checks.
- **How to test**: Call `POST /api/aws/connect` or click **Connect AWS** on `/aws`; verify `accountIdentifier` matches your 12-digit AWS Account ID and `connectionStatus` reports `Connected`.
- **Charges**: IAM Roles, Policies, and STS `AssumeRole` calls are **free** ($0).

---

## 2. Amazon ECR (Elastic Container Registry)

- **What it does**: Private managed Docker container image registry inside AWS.
- **Why DeployZen needs it**: ECS Fargate pulls your application's container image from ECR after Phase 3/4 Docker builds complete.
- **How to configure**:
  1. Create a repository per app (`deployzen/<project-slug>`) via Terraform (`terraform/modules/ecr`) or `POST /api/aws/ecr/repositories`.
  2. DeployZen requests a temporary 12-hour authorization token via `ecr:GetAuthorizationToken` and passes it securely to `docker login --password-stdin` (never exposed in CLI arguments or build logs).
- **Required IAM Permissions**: `ecr:GetAuthorizationToken`, `ecr:CreateRepository`, `ecr:DescribeRepositories`, `ecr:DescribeImages`, and scoped push/pull actions (`ecr:PutImage`, `ecr:InitiateLayerUpload`, `ecr:UploadLayerPart`, `ecr:CompleteLayerUpload`, `ecr:BatchCheckLayerAvailability`, `ecr:GetDownloadUrlForLayer`, `ecr:BatchGetImage`).
- **How to test**: Push an image via `POST /api/aws/ecr/push` or GitHub Actions `.github/workflows/deployzen-aws-ecs.yml`, then verify image tags & digest in **AWS Overview & ECR** (`GET /api/aws/ecr/images`).
- **Charges**: Private ECR includes **500 MB/month Free Tier** for the first 12 months (new AWS accounts); storage beyond free tier costs ~$0.10/GB-month plus cross-region data transfer. DeployZen's Terraform ECR module automatically expires untagged layers after 7 days.

---

## 3. Amazon ECS (Elastic Container Service) with AWS Fargate

- **What it does**: Serverless container orchestrator running Docker containers without SSHing into or patching EC2 instances.
- **Why DeployZen needs it**: Executes your production applications across availability zones with automatic rolling updates, circuit breakers, and zero-downtime rollbacks.
- **How to configure**:
  1. Provision a cluster, VPC subnets, security groups, and least-privilege execution/task roles with `terraform/environments/dev` or `prod`.
  2. Set `AWS_ECS_CLUSTER`, `AWS_VPC_ID`, `AWS_SUBNET_IDS`, `AWS_SECURITY_GROUP_IDS`, and `AWS_EXECUTION_ROLE_ARN` in `server/.env`.
  3. On `/aws`, run **Dry Run / Preview Plan**, review Fargate CPU (`256` = 0.25 vCPU) & Memory (`512` MiB), then explicitly confirm charges to deploy.
- **Required IAM Permissions**: `ecs:CreateCluster`, `ecs:DescribeClusters`, `ecs:RegisterTaskDefinition`, `ecs:CreateService`, `ecs:UpdateService`, `ecs:DescribeServices`, `ecs:ListTasks`, `ecs:DescribeTasks`, `iam:PassRole` (for execution/task roles).
- **How to test**: Trigger deployment (`POST /api/aws/ecs/deploy` with `confirmBillableCharges: true`), verify running tasks reach `RUNNING` & `Healthy`, and verify rollback via `POST /api/aws/deployments/:id/rollback` and scale-to-zero via `/stop`.
- **Charges**: **Billable per second** for vCPU and GB memory while `desiredCount > 0`. NAT Gateways (enabled only in `terraform/environments/prod`) also incur hourly + GB charges (~$32+/mo). Scale `desiredCount = 0` or run `terraform destroy` when idle.

---

## 4. Application Load Balancer (ALB) & Target Groups

- **What it does**: Layer 7 HTTP/HTTPS load balancer distributing incoming traffic strictly to healthy ECS container targets.
- **Why DeployZen needs it**: Provides stable public DNS endpoints, routes multiple projects safely, terminates TLS HTTPS, and blocks traffic to unhealthy containers.
- **How to configure**: Provision via `terraform/modules/alb`, configuring the health check path (e.g. `/health`) expecting HTTP `200-399`. Attach the resulting `targetGroupArn` and `loadBalancerArn` when deploying to ECS.
- **Required IAM Permissions**: `elasticloadbalancing:DescribeLoadBalancers`, `elasticloadbalancing:DescribeTargetGroups`, `elasticloadbalancing:DescribeListeners`, `elasticloadbalancing:DescribeTargetHealth`, and optional `CreateTargetGroup` / `CreateListener`.
- **How to test**: Query `GET /api/aws/alb` and `GET /api/aws/alb/target-health?targetGroupArn=...`; confirm `healthyCount >= 1` and `unhealthyCount == 0`.
- **Charges**: **Billable hourly** base fee (~$0.0225/hr in `us-east-1` depending on region) plus Load Balancer Capacity Units (LCU). Free Tier includes limited hours/LCUs for eligible 12-month new accounts — always verify before leaving ALBs running.

---

## 5. AWS Certificate Manager (ACM) & HTTPS Security

- **What it does**: Issues and auto-renews free public SSL/TLS certificates for your load balancers.
- **Why DeployZen needs it**: Enforces encrypted HTTPS traffic and ensures **no production deployment is marked production-ready until an ISSUED ACM certificate and `:443` HTTPS ALB listener are verified**.
- **How to configure**:
  1. In `/aws` -> **ALB, Domains & HTTPS**, request a public certificate for your authorized domain (e.g. `app.yourdomain.com`).
  2. Add the displayed CNAME validation record in DNS (or Route 53).
  3. Wait for certificate status to change from `PENDING_VALIDATION` to `ISSUED`, then attach an HTTPS `:443` listener to your ALB (`ELBSecurityPolicy-TLS13-1-2-2021-06`).
  4. Click **Verify HTTPS** (`POST /api/aws/deployments/:id/verify-https`).
- **Required IAM Permissions**: `acm:RequestCertificate`, `acm:DescribeCertificate`, `acm:ListCertificates`.
- **How to test**: Inspect certificate status via `GET /api/aws/domains` and run `Verify HTTPS` on your cloud deployment; verify `httpsVerified === true`.
- **Charges**: Public ACM certificates used with ALB are **free** ($0).

---

## 6. Amazon Route 53

- **What it does**: Managed authoritative DNS service routing custom domains (`app.yourdomain.com`) to your Application Load Balancer.
- **Why DeployZen needs it**: Automates CNAME validation records for ACM certificates and A-Alias records pointing custom subdomains cleanly to your ALB.
- **How to configure**: Only configure domains you own and have registered a Hosted Zone for. Pass `hostedZoneId`, `domainName`, `albDnsName`, and `albHostedZoneId` cleanly via `POST /api/aws/domains/attach`.
- **Required IAM Permissions**: `route53:ListHostedZones`, `route53:ChangeResourceRecordSets`.
- **How to test**: Query `GET /api/aws/domains` to inspect Hosted Zones; after attaching an ALIAS record, run `dig app.yourdomain.com` or `nslookup` to verify DNS resolution.
- **Charges**: **Billable**: ~$0.50/month per Hosted Zone plus DNS query charges (first 1B queries/month priced per million).

---

## 7. Amazon CloudWatch (Logs & Metrics) & AWS Budgets

- **What it does**: Collects centralized container logs (`/ecs/<project>`), service CPU/Memory utilization metrics, and ALB target health metrics, while AWS Budgets tracks spending thresholds.
- **Why DeployZen needs it**: Connects production ECS container logs directly into DeployZen's Build Logs interface (`AWS CloudWatch` mode) and visualizes live task CPU/Memory telemetry without exposing AWS Console access to every developer.
- **How to configure**: Terraform creates `/ecs/<project>/<env>` with configurable `log_retention_days` (default `14` days in backend / `7` days in dev Terraform).
- **Required IAM Permissions**: `logs:CreateLogGroup`, `logs:PutRetentionPolicy`, `logs:DescribeLogStreams`, `logs:FilterLogEvents`, `cloudwatch:GetMetricStatistics`, `budgets:ViewBudget` (optional for budget alerts).
- **How to test**: Open **Build Logs -> AWS CloudWatch** or **AWS Cloud -> CloudWatch Monitoring** (`GET /api/aws/monitoring/logs`, `GET /api/aws/monitoring/metrics/:id`, `GET /api/aws/costs/summary`).
- **Charges**: CloudWatch includes **5 GB/month** log ingestion/archival Free Tier and basic ECS CPU/Memory metrics; exceeding ingestion/retention limits or enabling Container Insights (`enable_container_insights = true`) incurs storage/custom metric charges.
