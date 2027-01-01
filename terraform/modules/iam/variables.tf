variable "name_prefix" { type = string }
variable "aws_region" { type = string }
variable "ecr_repository_arn" { type = string }
variable "log_group_arn" { type = string }
variable "enable_github_oidc" { type = bool }
variable "github_repository" { type = string }
