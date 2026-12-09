variable "region" {
  type    = string
  default = "ap-northeast-1"
}

variable "env" {
  description = "Environment name, used in resource names"
  type        = string
  default     = "prod"
}

variable "vpc_cidr" {
  type    = string
  default = "10.40.0.0/16"
}

variable "database_enabled" {
  description = "false removes the database to stop its cost (a final snapshot is kept); the API then answers 503"
  type        = bool
  default     = false
}

variable "db_engine_version" {
  description = "Aurora PostgreSQL version (must support Serverless v2 at 0 ACU, and be >= the snapshot's version when restoring)"
  type        = string
  default     = "17.9"
}

variable "db_max_acu" {
  description = "Upper limit of Aurora Serverless v2 capacity (1 ACU = about 2 GiB memory; 0.15 USD/hour in Tokyo)"
  type        = number
  default     = 1
}

variable "db_auto_pause_seconds" {
  description = "Idle seconds before the database pauses (300 to 86400)"
  type        = number
  default     = 300
}

variable "db_restore_snapshot_identifier" {
  description = "Snapshot to create the database from when turning it back on (an RDS or Aurora snapshot ARN); empty = start empty"
  type        = string
  default     = ""
}

variable "db_backup_retention_days" {
  type    = number
  default = 7
}

variable "db_deletion_protection" {
  description = "Set to false before `terraform destroy`"
  type        = bool
  default     = true
}

variable "lambda_memory_mb" {
  type    = number
  default = 512
}

variable "lambda_runtime" {
  type    = string
  default = "nodejs22.x"
}

variable "lambda_zip_source_dir" {
  description = "Output of `npm run build:lambda -w @himitsu/api`"
  type        = string
  default     = "../../apps/api/dist/lambda"
}

variable "retention_after_close_days" {
  description = "Days after a room's latest close before its data (members, answers, result) is deleted"
  type        = number
  default     = 30
  validation {
    condition     = var.retention_after_close_days >= 1 && var.retention_after_close_days <= 3650
    error_message = "retention_after_close_days must be between 1 and 3650."
  }
}

variable "retention_unclosed_days" {
  description = "Days after creation before a room that is never closed is deleted"
  type        = number
  default     = 365
  validation {
    condition     = var.retention_unclosed_days >= 1 && var.retention_unclosed_days <= 3650
    error_message = "retention_unclosed_days must be between 1 and 3650."
  }
}

variable "log_retention_days" {
  type    = number
  default = 14
}

variable "budget_alert_email" {
  description = "If set, a monthly AWS Budget with email alerts is created"
  type        = string
  default     = ""
}

variable "monthly_budget_usd" {
  type    = number
  default = 40
}

variable "budget_alert_threshold_percent" {
  description = "Notify when forecast / actual spend exceeds this percentage of the budget"
  type        = number
  default     = 100
}

variable "github_repository" {
  description = "owner/name of the GitHub repository allowed to deploy the frontend"
  type        = string
  default     = "ShunsukeT15/join-if"
}

variable "github_oidc_repository" {
  description = "Repository as it appears in GitHub's OIDC subject: owner@ownerId/repo@repoId (see CloudTrail AssumeRoleWithWebIdentity events)"
  type        = string
  default     = "ShunsukeT15@84225335/join-if@1458620122"
}

variable "github_deploy_branch" {
  type    = string
  default = "main"
}

variable "create_github_oidc_provider" {
  description = "false if the account already has the GitHub OIDC provider (created by another project)"
  type        = bool
  default     = true
}
