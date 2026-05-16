// js/templates/iam.js
// IAM ユーザーを生成

function generateIAM(config) {
  if (!config.iamUser) return '';

  return `

# =====================================================
# IAM ユーザー
# Free Tier: IAM は完全無料 ✅
# ⚠️  アクセスキーは安全に管理し、定期的にローテーションしてください
# =====================================================

resource "aws_iam_user" "app_user" {
  name = "\${var.project_name}-app-user"
  path = "/"

  tags = {
    Name        = "\${var.project_name}-iam-user"
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}

# プログラムアクセス用アクセスキー
# ⚠️  シークレットキーは terraform output -raw iam_secret_access_key で取得
resource "aws_iam_access_key" "app_user" {
  user = aws_iam_user.app_user.name
}

# 最小権限の原則: 必要なアクセス許可のみ付与してください
resource "aws_iam_user_policy" "app_user" {
  name = "\${var.project_name}-app-user-policy"
  user = aws_iam_user.app_user.name

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Sid    = "S3BucketAccess"
        Effect = "Allow"
        Action = [
          "s3:GetObject",
          "s3:PutObject",
          "s3:DeleteObject",
          "s3:ListBucket"
        ]
        Resource = "*" # 本番環境では特定のバケット ARN に絞ること
      }
    ]
  })
}

output "iam_user_arn" {
  description = "IAM ユーザーの ARN"
  value       = aws_iam_user.app_user.arn
}

output "iam_access_key_id" {
  description = "IAM アクセスキー ID"
  value       = aws_iam_access_key.app_user.id
}

output "iam_secret_access_key" {
  description = "IAM シークレットアクセスキー (機密情報 - 初回のみ取得可能)"
  value       = aws_iam_access_key.app_user.secret
  sensitive   = true
}`;
}
