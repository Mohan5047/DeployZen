output "vpc_id" {
  description = "Provisioned VPC identifier"
  value       = module.networking.vpc_id
}

output "ecr_repository_url" {
  description = "Amazon ECR registry/repository URI for docker push"
  value       = module.ecr.repository_url
}

output "ecs_cluster_name" {
  description = "Amazon ECS cluster name"
  value       = module.ecs.cluster_name
}

output "ecs_service_name" {
  description = "Amazon ECS Fargate service name"
  value       = module.ecs.service_name
}

output "alb_dns_name" {
  description = "Application Load Balancer public DNS name"
  value       = module.alb.alb_dns_name
}

output "target_group_arn" {
  description = "ALB target group ARN attached to the ECS service"
  value       = module.alb.target_group_arn
}

output "cloudwatch_log_group" {
  description = "CloudWatch Log Group receiving ECS container logs"
  value       = module.cloudwatch.log_group_name
}

output "ecs_execution_role_arn" {
  description = "Least-privilege ECS Task Execution Role ARN"
  value       = module.iam.ecs_execution_role_arn
}

output "github_deployer_role_arn" {
  description = "GitHub Actions OIDC Deployer Role ARN (when enabled)"
  value       = module.iam.github_deployer_role_arn
}
