locals {
  name_prefix = "${var.project_name}-${var.environment}"
  effective_image = (
    var.container_image != ""
    ? var.container_image
    : "${module.ecr.repository_url}:latest"
  )
}

module "networking" {
  source = "./modules/networking"

  name_prefix        = local.name_prefix
  vpc_cidr           = var.vpc_cidr
  enable_nat_gateway = var.enable_nat_gateway
}

module "security" {
  source = "./modules/security"

  name_prefix    = local.name_prefix
  vpc_id         = module.networking.vpc_id
  container_port = var.container_port
}

module "cloudwatch" {
  source = "./modules/cloudwatch"

  name_prefix        = local.name_prefix
  project_name       = var.project_name
  environment        = var.environment
  log_retention_days = var.log_retention_days
}

module "ecr" {
  source = "./modules/ecr"

  repository_name = "deployzen/${var.project_name}"
  environment     = var.environment
}

module "iam" {
  source = "./modules/iam"

  name_prefix         = local.name_prefix
  aws_region          = var.aws_region
  ecr_repository_arn  = module.ecr.repository_arn
  log_group_arn       = module.cloudwatch.log_group_arn
  enable_github_oidc  = var.enable_github_oidc
  github_repository   = var.github_repository
}

module "alb" {
  source = "./modules/alb"

  name_prefix         = local.name_prefix
  vpc_id              = module.networking.vpc_id
  public_subnet_ids   = module.networking.public_subnet_ids
  alb_security_group  = module.security.alb_security_group_id
  container_port      = var.container_port
  health_check_path   = var.health_check_path
  acm_certificate_arn = var.acm_certificate_arn
}

module "ecs" {
  source = "./modules/ecs"

  name_prefix               = local.name_prefix
  aws_region                = var.aws_region
  environment               = var.environment
  project_name              = var.project_name
  subnet_ids                = var.enable_nat_gateway ? module.networking.private_subnet_ids : module.networking.public_subnet_ids
  assign_public_ip          = !var.enable_nat_gateway
  ecs_security_group_id     = module.security.ecs_security_group_id
  target_group_arn          = module.alb.target_group_arn
  execution_role_arn        = module.iam.ecs_execution_role_arn
  task_role_arn             = module.iam.ecs_task_role_arn
  container_image           = local.effective_image
  container_port            = var.container_port
  fargate_cpu               = var.fargate_cpu
  fargate_memory            = var.fargate_memory
  desired_count             = var.desired_count
  log_group_name            = module.cloudwatch.log_group_name
  enable_container_insights = var.enable_container_insights
}
