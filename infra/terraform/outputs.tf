output "site_url" {
  value = "https://${aws_cloudfront_distribution.main.domain_name}"
}

output "cloudfront_distribution_id" {
  value = aws_cloudfront_distribution.main.id
}

output "web_bucket" {
  value = aws_s3_bucket.web.bucket
}

output "api_function_name" {
  value = aws_lambda_function.api.function_name
}

output "database_enabled" {
  value = var.database_enabled
}

output "db_endpoint" {
  value = try(aws_rds_cluster.main[0].endpoint, "")
}

output "github_web_deploy_role_arn" {
  description = "Role assumed by .github/workflows/deploy-web.yml"
  value       = aws_iam_role.github_web_deploy.arn
}
