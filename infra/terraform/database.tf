# Database: Aurora PostgreSQL Serverless v2 that pauses itself (0 ACU) when idle.
#
# Cost model (Tokyo, 2026-12): 0.15 USD per ACU-hour while running (0.5 ACU minimum),
# nothing for compute while paused; storage 0.12 USD per GB-month of data actually stored.
# The first request after a pause waits about 15 seconds while the database resumes.
#
# `database_enabled = false` removes the cluster (a final snapshot is kept) and the API
# answers 503 until it is turned back on. See docs/runbooks/06-operations.md.

locals {
  db_enabled = var.database_enabled
  db_major   = split(".", var.db_engine_version)[0]
}

resource "random_password" "db" {
  length           = 32
  special          = true
  override_special = "-_"
}

resource "aws_db_subnet_group" "main" {
  name       = "${local.name}-db"
  subnet_ids = aws_subnet.private[*].id
}

resource "aws_rds_cluster_parameter_group" "main" {
  count  = local.db_enabled ? 1 : 0
  name   = "${local.name}-aurora-pg${local.db_major}"
  family = "aurora-postgresql${local.db_major}"

  parameter {
    name         = "rds.force_ssl"
    value        = "1"
    apply_method = "pending-reboot"
  }
  # Never log statement text (it could contain answers).
  parameter {
    name  = "log_statement"
    value = "none"
  }
}

resource "aws_rds_cluster" "main" {
  count              = local.db_enabled ? 1 : 0
  cluster_identifier = "${local.name}-aurora"
  engine             = "aurora-postgresql"
  engine_mode        = "provisioned"
  engine_version     = var.db_engine_version

  # When restoring, the name and the data come from the snapshot.
  snapshot_identifier = var.db_restore_snapshot_identifier != "" ? var.db_restore_snapshot_identifier : null
  database_name       = var.db_restore_snapshot_identifier != "" ? null : "himitsu"
  master_username     = "himitsu_admin"
  master_password     = random_password.db.result
  port                = 5432

  db_subnet_group_name            = aws_db_subnet_group.main.name
  vpc_security_group_ids          = [aws_security_group.db.id]
  db_cluster_parameter_group_name = aws_rds_cluster_parameter_group.main[0].name
  storage_encrypted               = true

  serverlessv2_scaling_configuration {
    min_capacity             = 0 # pause when idle
    max_capacity             = var.db_max_acu
    seconds_until_auto_pause = var.db_auto_pause_seconds
  }

  backup_retention_period      = var.db_backup_retention_days
  preferred_backup_window      = "18:00-18:30" # 03:00 JST
  preferred_maintenance_window = "sun:19:00-sun:19:30"
  copy_tags_to_snapshot        = true

  deletion_protection       = var.db_deletion_protection
  skip_final_snapshot       = false
  final_snapshot_identifier = "${local.name}-aurora-final"
  apply_immediately         = true

  lifecycle {
    # Only used when the cluster is created; changing it later must not replace the cluster.
    ignore_changes = [snapshot_identifier, database_name]
  }
}

resource "aws_rds_cluster_instance" "main" {
  count                        = local.db_enabled ? 1 : 0
  identifier                   = "${local.name}-aurora-1"
  cluster_identifier           = aws_rds_cluster.main[0].id
  instance_class               = "db.serverless"
  engine                       = aws_rds_cluster.main[0].engine
  engine_version               = aws_rds_cluster.main[0].engine_version
  publicly_accessible          = false
  auto_minor_version_upgrade   = true
  performance_insights_enabled = false
  apply_immediately            = true
}
