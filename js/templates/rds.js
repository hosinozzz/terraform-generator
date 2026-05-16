// js/templates/rds.js
// RDS インスタンスを生成

function generateRDS(config) {
  const { rds, multiAZ } = config;
  if (rds === 'none') return '';

  const isMySQL     = rds.startsWith('mysql');
  const isRDSMultiAZ = rds.endsWith('multi');
  const engine       = isMySQL ? 'mysql'    : 'postgres';
  const engineVer    = isMySQL ? '8.0'      : '15';
  const port         = isMySQL ? 3306       : 5432;
  const dbName       = isMySQL ? 'appdb'    : 'appdb';
  const engineLabel  = isMySQL ? 'MySQL 8.0' : 'PostgreSQL 15';
  const isFree       = !isRDSMultiAZ;

  // Multi-AZ VPC の場合はプライベートサブネットに配置、それ以外はパブリックサブネット
  const subnetA = multiAZ ? 'aws_subnet.private_a.id' : 'aws_subnet.public_a.id';
  const subnetC = multiAZ ? 'aws_subnet.private_c.id' : 'aws_subnet.public_c.id';

  return `

# =====================================================
# RDS データベース (${engineLabel})
# Free Tier: db.t3.micro シングルAZ 月750時間まで無料 (初年度)${isFree ? ' ✅' : ''}
# Free Tier: ストレージ 20GB gp2 まで無料 (初年度) ✅
# =====================================================

# DB サブネットグループ (2AZ 以上が必須)
resource "aws_db_subnet_group" "main" {
  name        = "\${var.project_name}-db-subnet-group"
  description = "DB subnet group for \${var.project_name}"
  subnet_ids  = [${subnetA}, ${subnetC}]

  tags = {
    Name        = "\${var.project_name}-db-subnet-group"
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}

# RDS 専用セキュリティグループ (EC2 からのみアクセス許可)
resource "aws_security_group" "rds" {
  name        = "\${var.project_name}-rds-sg"
  description = "Security group for RDS - allow access from EC2 only"
  vpc_id      = aws_vpc.main.id

  ingress {
    description     = "${isMySQL ? 'MySQL' : 'PostgreSQL'} from EC2"
    from_port       = ${port}
    to_port         = ${port}
    protocol        = "tcp"
    security_groups = [aws_security_group.main.id]
  }

  tags = {
    Name        = "\${var.project_name}-rds-sg"
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}

# DB パスワードは環境変数 TF_VAR_db_password で渡すことを推奨
# export TF_VAR_db_password="your-secure-password"
variable "db_password" {
  description = "RDS データベースのパスワード (8文字以上)"
  type        = string
  sensitive   = true
}

resource "aws_db_instance" "main" {
  identifier        = "\${var.project_name}-db"
  engine            = "${engine}"
  engine_version    = "${engineVer}"
  instance_class    = "db.t3.micro" # Free Tier 対象 (シングルAZ のみ)${isFree ? ' ✅' : ''}
  allocated_storage = 20            # Free Tier: 20GB gp2 まで無料 ✅
  storage_type      = "gp2"

  db_name  = "${dbName}"
  username = "dbadmin"
  password = var.db_password

  db_subnet_group_name   = aws_db_subnet_group.main.name
  vpc_security_group_ids = [aws_security_group.rds.id]

  multi_az            = ${isRDSMultiAZ} # Multi-AZ: スタンバイインスタンスを別AZに作成
  publicly_accessible = false           # パブリックアクセス禁止 (VPC 内からのみ)
  skip_final_snapshot = true            # 本番環境では false を推奨
  deletion_protection = false           # 本番環境では true を推奨

  tags = {
    Name        = "\${var.project_name}-rds"
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}

output "rds_endpoint" {
  description = "RDS エンドポイント (ホスト:ポート)"
  value       = aws_db_instance.main.endpoint
}

output "rds_port" {
  description = "RDS ポート番号"
  value       = aws_db_instance.main.port
}`;
}
