terraform {
  required_version = ">= 1.5.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.60"
    }
  }

  # Production remote state backend (uncomment & customize bucket/table after provisioning S3 + DynamoDB):
  # backend "s3" {
  #   bucket         = "your-deployzen-terraform-state"
  #   key            = "deployzen/infra/terraform.tfstate"
  #   region         = "us-east-1"
  #   dynamodb_table = "deployzen-terraform-locks"
  #   encrypt        = true
  # }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Platform    = "DeployZen"
      Environment = var.environment
      Project     = var.project_name
      ManagedBy   = "Terraform"
    }
  }
}
