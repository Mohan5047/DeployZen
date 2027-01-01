variable "aws_region" {
  description = "Target AWS region for DeployZen cloud infrastructure"
  type        = string
  default     = "us-east-1"
}

variable "environment" {
  description = "Deployment environment (dev, staging, prod)"
  type        = string
  default     = "dev"

  validation {
    condition     = contains(["dev", "staging", "prod"], var.environment)
    error_message = "environment must be one of: dev, staging, prod."
  }
}

variable "project_name" {
  description = "Normalized DeployZen project slug (lowercase alphanumeric and hyphens)"
  type        = string
  default     = "deployzen-app"
}

variable "vpc_cidr" {
  description = "CIDR block for the dedicated DeployZen VPC"
  type        = string
  default     = "10.20.0.0/16"
}

variable "enable_nat_gateway" {
  description = "Create a NAT Gateway for private subnets (~$32+/mo). Keep false in dev unless private egress is required."
  type        = bool
  default     = false
}

variable "container_port" {
  description = "Port exposed by the application container (3000 for Node/Express, 8080 for Nginx/Vite)"
  type        = number
  default     = 3000
}

variable "container_image" {
  description = "Full ECR image URI (registry/repo:tag) to run in the initial ECS task definition"
  type        = string
  default     = ""
}

variable "fargate_cpu" {
  description = "CPU units for Fargate task (256 = 0.25 vCPU, 512 = 0.5 vCPU, 1024 = 1 vCPU)"
  type        = number
  default     = 256
}

variable "fargate_memory" {
  description = "Memory in MiB for Fargate task (512, 1024, 2048)"
  type        = number
  default     = 512
}

variable "desired_count" {
  description = "Desired count of running ECS Fargate tasks (set 0 when idle to pause compute charges)"
  type        = number
  default     = 1
}

variable "health_check_path" {
  description = "HTTP path probed by ALB target group health checks"
  type        = string
  default     = "/health"
}

variable "log_retention_days" {
  description = "CloudWatch Logs retention period in days"
  type        = number
  default     = 14
}

variable "enable_container_insights" {
  description = "Enable ECS CloudWatch Container Insights (additional custom metrics charges apply)"
  type        = bool
  default     = false
}

variable "acm_certificate_arn" {
  description = "Issued ACM TLS Certificate ARN for HTTPS listener (:443). Leave empty for HTTP-only dev testing."
  type        = string
  default     = ""
}

variable "github_repository" {
  description = "GitHub owner/repo allowed to assume the OIDC CI/CD deployer role (e.g. Mohan5047/DeployZen)"
  type        = string
  default     = ""
}

variable "enable_github_oidc" {
  description = "Create IAM OIDC provider & least-privilege GitHub Actions deployer role"
  type        = bool
  default     = false
}
