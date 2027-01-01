# Production Environment Terraform Wrapper
variable "acm_certificate_arn" {
  description = "REQUIRED in production: Issued ACM Certificate ARN for HTTPS listener"
  type        = string
}

variable "github_repository" {
  description = "GitHub owner/repo permitted to assume the OIDC deployer role"
  type        = string
  default     = ""
}

module "deployzen" {
  source = "../.."

  aws_region                = "us-east-1"
  environment               = "prod"
  project_name              = "deployzen-app"
  vpc_cidr                  = "10.30.0.0/16"
  enable_nat_gateway        = true # Private subnets with outbound NAT egress (billed hourly)
  fargate_cpu               = 512
  fargate_memory            = 1024
  desired_count             = 2
  log_retention_days        = 30
  enable_container_insights = true
  acm_certificate_arn       = var.acm_certificate_arn
  enable_github_oidc        = var.github_repository != ""
  github_repository         = var.github_repository
}

output "prod_alb_dns" { value = module.deployzen.alb_dns_name }
output "prod_ecr_url" { value = module.deployzen.ecr_repository_url }
output "github_deployer_role_arn" { value = module.deployzen.github_deployer_role_arn }
