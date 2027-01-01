# DeployZen Terraform Infrastructure Modules

Modular AWS Infrastructure as Code (IaC) provisioning least-privilege IAM, Amazon ECR, ECS Fargate, Application Load Balancer (HTTPS), Security Groups, CloudWatch Logs, and VPC networking.

## Remote State Management (Recommended Before Production Apply)

Never commit `terraform.tfstate` to Git (it may contain sensitive outputs). Store state encrypted in Amazon S3 with DynamoDB locking:

1. Create an encrypted S3 bucket with Versioning enabled (`aws s3api create-bucket ...`) and public access blocked.
2. Create a DynamoDB table with partition key `LockID` (`PAY_PER_REQUEST`).
3. Uncomment the `backend "s3"` block in `versions.tf` and run `terraform init -migrate-state`.

## Beginner Safe Workflow (Review Before Applying)

```bash
cd terraform/environments/dev
cp terraform.tfvars.example terraform.tfvars

# 1. Initialize providers & modules
terraform init

# 2. Format & validate syntax statically (free)
terraform fmt -check -recursive
terraform validate

# 3. Preview EVERY resource to be created/modified before spending money
terraform plan -out=tfplan
```

Only run `terraform apply tfplan` after carefully reviewing the plan and understanding which AWS resources incur hourly or data charges.

## Cost Awareness Notes

| Resource | Billing Behavior | Dev Cost Control |
|---|---|---|
| **ECS Fargate Tasks** | Billed per vCPU + Memory per second while `desired_count > 0` | Scale `desired_count = 0` when idle |
| **Application Load Balancer** | Hourly base fee + LCU capacity units | Delete idle dev ALBs when finished testing |
| **NAT Gateway (`enable_nat_gateway`)** | Hourly fee + per-GB data processing (~$32+/mo) | `false` by default in `environments/dev` |
| **Amazon ECR** | 500 MB/mo free (first 12 mo private repo), ~$0.10/GB-mo above | Auto-expires untagged images after 7 days |
| **CloudWatch Logs** | 5 GB ingestion free tier; storage charged past retention | `log_retention_days = 7` in dev |

## Cleanup (Prevent Unexpected Bills)

```bash
terraform plan -destroy
# Verify the destruction list first, then:
terraform destroy
```
