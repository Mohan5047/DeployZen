# Development Environment Terraform Wrapper
module "deployzen" {
  source = "../.."

  aws_region                = "us-east-1"
  environment               = "dev"
  project_name              = "deployzen-sample"
  vpc_cidr                  = "10.21.0.0/16"
  enable_nat_gateway        = false # Cost-saving default: no hourly NAT Gateway in dev
  fargate_cpu               = 256   # 0.25 vCPU
  fargate_memory            = 512   # 512 MiB
  desired_count             = 1
  log_retention_days        = 7
  enable_container_insights = false
}

output "dev_alb_dns" { value = module.deployzen.alb_dns_name }
output "dev_ecr_url" { value = module.deployzen.ecr_repository_url }
