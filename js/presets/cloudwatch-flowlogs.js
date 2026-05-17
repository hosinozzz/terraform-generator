// js/presets/cloudwatch-flowlogs.js
// SOA-C03 試験対策プリセット 2: CloudWatch + Flow Logs 監視構成

function generatePresetCwFlowlogs() {
  return `# =====================================================
# SOA-C03 試験対策: CloudWatch + Flow Logs 監視構成
# コスト: ほぼ無料 ✅ (CloudWatch基本モニタリングは無料)
# =====================================================

terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"
    }
  }
  required_version = ">= 1.0"
}

provider "aws" {
  region = "ap-northeast-1"
}

variable "project_name" {
  description = "プロジェクト名 (タグ・リソース名に使用)"
  type        = string
  default     = "soa-cw-monitor"
}

variable "environment" {
  description = "環境名"
  type        = string
  default     = "dev"
}

variable "alert_email" {
  description = "アラート通知先メールアドレス"
  type        = string
  default     = "your-email@example.com"
}

# =====================================================
# VPC / ネットワーク設定
# =====================================================

resource "aws_vpc" "main" {
  cidr_block           = "10.0.0.0/16"
  enable_dns_hostnames = true
  enable_dns_support   = true

  tags = {
    Name        = "\${var.project_name}-vpc"
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}

resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id

  tags = {
    Name      = "\${var.project_name}-igw"
    ManagedBy = "Terraform"
  }
}

resource "aws_subnet" "public_a" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "10.0.1.0/24"
  availability_zone       = "ap-northeast-1a"
  map_public_ip_on_launch = true

  tags = {
    Name      = "\${var.project_name}-public-a"
    ManagedBy = "Terraform"
  }
}

resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.main.id
  }

  tags = {
    Name      = "\${var.project_name}-public-rt"
    ManagedBy = "Terraform"
  }
}

resource "aws_route_table_association" "public_a" {
  subnet_id      = aws_subnet.public_a.id
  route_table_id = aws_route_table.public.id
}

# =====================================================
# セキュリティグループ
# =====================================================

resource "aws_security_group" "ec2" {
  name        = "\${var.project_name}-ec2-sg"
  description = "EC2 security group"
  vpc_id      = aws_vpc.main.id

  ingress {
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
    description = "SSH (本番環境では自分のIPに制限してください)"
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    Name      = "\${var.project_name}-ec2-sg"
    ManagedBy = "Terraform"
  }
}

# =====================================================
# EC2 インスタンス (t3.micro - Free Tier)
# =====================================================

resource "aws_instance" "main" {
  ami                    = "ami-0d52744d6551d851e" # Amazon Linux 2023 (ap-northeast-1)
  instance_type          = "t3.micro"
  subnet_id              = aws_subnet.public_a.id
  vpc_security_group_ids = [aws_security_group.ec2.id]

  root_block_device {
    volume_type = "gp3"
    volume_size = 20
  }

  tags = {
    Name        = "\${var.project_name}-ec2"
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}

# =====================================================
# VPC Flow Logs → CloudWatch Logs
# =====================================================

resource "aws_cloudwatch_log_group" "flow_logs" {
  name              = "/aws/vpc/\${var.project_name}-flow-logs"
  retention_in_days = 7

  tags = {
    Name      = "\${var.project_name}-flow-logs"
    ManagedBy = "Terraform"
  }
}

resource "aws_iam_role" "flow_logs" {
  name = "\${var.project_name}-flow-logs-role"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action    = "sts:AssumeRole"
      Effect    = "Allow"
      Principal = { Service = "vpc-flow-logs.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy" "flow_logs" {
  name = "\${var.project_name}-flow-logs-policy"
  role = aws_iam_role.flow_logs.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect = "Allow"
      Action = [
        "logs:CreateLogStream",
        "logs:PutLogEvents",
        "logs:DescribeLogGroups",
        "logs:DescribeLogStreams"
      ]
      Resource = "*"
    }]
  })
}

resource "aws_flow_log" "main" {
  vpc_id          = aws_vpc.main.id
  traffic_type    = "ALL"
  iam_role_arn    = aws_iam_role.flow_logs.arn
  log_destination = aws_cloudwatch_log_group.flow_logs.arn

  tags = {
    Name      = "\${var.project_name}-flow-log"
    ManagedBy = "Terraform"
  }
}

# =====================================================
# SNS トピック (アラート通知)
# =====================================================

resource "aws_sns_topic" "alerts" {
  name = "\${var.project_name}-alerts"

  tags = {
    Name      = "\${var.project_name}-alerts"
    ManagedBy = "Terraform"
  }
}

resource "aws_sns_topic_subscription" "email" {
  topic_arn = aws_sns_topic.alerts.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

# =====================================================
# CloudWatch アラーム (CPU使用率 > 80%)
# =====================================================

resource "aws_cloudwatch_metric_alarm" "cpu_high" {
  alarm_name          = "\${var.project_name}-cpu-high"
  comparison_operator = "GreaterThanThreshold"
  evaluation_periods  = 2
  metric_name         = "CPUUtilization"
  namespace           = "AWS/EC2"
  period              = 300
  statistic           = "Average"
  threshold           = 80
  alarm_description   = "CPU使用率が80%を5分間超過"
  treat_missing_data  = "notBreaching"

  dimensions = {
    InstanceId = aws_instance.main.id
  }

  alarm_actions = [aws_sns_topic.alerts.arn]
  ok_actions    = [aws_sns_topic.alerts.arn]

  tags = {
    Name      = "\${var.project_name}-cpu-alarm"
    ManagedBy = "Terraform"
  }
}

# =====================================================
# Outputs
# =====================================================

output "ec2_public_ip" {
  description = "EC2パブリックIPアドレス"
  value       = aws_instance.main.public_ip
}

output "flow_log_group" {
  description = "VPC Flow LogsのCloudWatch Logsグループ"
  value       = aws_cloudwatch_log_group.flow_logs.name
}

output "sns_topic_arn" {
  description = "SNSトピックARN"
  value       = aws_sns_topic.alerts.arn
}`;
}

function getPresetCwFlowlogsCost() {
  return `
<div class="alert alert-info">
  ✅ <strong>このプリセットはほぼ無料で構築できます。</strong><br>
  EC2 t3.micro + CloudWatch 基本モニタリング + SNS が Free Tier の対象です。VPC Flow Logs のデータ量により若干のコストが発生する場合があります。
</div>
<div class="cost-summary">
  <h3>月額コスト概算 (東京リージョン)</h3>
  <table class="cost-table">
    <thead><tr><th>リソース</th><th>月額概算</th><th>備考</th></tr></thead>
    <tbody>
      <tr><td>VPC / サブネット / IGW / ルートテーブル</td><td class="cost-free">✅ 無料</td><td><span class="cost-note">完全無料</span></td></tr>
      <tr><td>EC2 t3.micro × 1台</td><td class="cost-free">✅ 無料*</td><td><span class="cost-note">750時間/月まで無料 (初年度のみ)</span></td></tr>
      <tr><td>EBS gp3 20GB</td><td class="cost-free">✅ 無料*</td><td><span class="cost-note">30GB まで無料 (初年度のみ)</span></td></tr>
      <tr><td>VPC Flow Logs → CloudWatch Logs</td><td class="cost-paid">~$0.50+</td><td><span class="cost-note">$0.76/GB (取り込み)。テスト環境では微量</span></td></tr>
      <tr><td>CloudWatch アラーム</td><td class="cost-paid">$0.10</td><td><span class="cost-note">$0.10/アラーム/月 (10個まで無料)</span></td></tr>
      <tr><td>SNS 通知</td><td class="cost-free">✅ 無料*</td><td><span class="cost-note">メール通知は月100万件まで無料</span></td></tr>
    </tbody>
    <tfoot>
      <tr class="cost-total-row">
        <td><strong>月額合計 (概算)</strong></td>
        <td class="cost-free"><strong>✅ ほぼ無料</strong></td>
        <td><span class="cost-note">Free Tier 適用時。Flow Logs のデータ量による変動あり。</span></td>
      </tr>
    </tfoot>
  </table>
</div>`;
}

function getPresetCwFlowlogsArch() {
  const diagram = [
    'Internet',
    '    |',
    'Internet Gateway (IGW)',
    '    |',
    '+----------------------------------------------------+',
    '|  VPC  10.0.0.0/16                                 |',
    '|                                                    |',
    '|  パブリックサブネット 10.0.1.0/24 (AZ-a)          |',
    '|  +----------------------------------------------+ |',
    '|  |  EC2 (t3.micro)  Amazon Linux 2023           | |',
    '|  |  SG: TCP 22 IN (SSH)                        | |',
    '|  +----------------------------------------------+ |',
    '|         |                                          |',
    '|  VPC Flow Logs (ALL traffic: ACCEPT + REJECT)      |',
    '|         |                                          |',
    '|  CloudWatch Logs (/aws/vpc/...-flow-logs)          |',
    '|                                                    |',
    '|  CloudWatch Alarm (CPUUtilization > 80%, 5min)     |',
    '|         |                                          |',
    '|  SNS Topic → Email 通知                            |',
    '+----------------------------------------------------+',
  ].join('\n');

  return `
    <div class="arch-section">
      <h3>構成図</h3>
      <pre class="arch-diagram">${diagram}</pre>
    </div>
    <div class="arch-section">
      <h3>SOA-C03 試験ポイント</h3>
      <ul class="arch-detail">
        <li><strong>VPC Flow Logs:</strong> VPC内のネットワークトラフィックをキャプチャ。ACCEPT/REJECTどちらのトラフィックも記録可能</li>
        <li><strong>送信先:</strong> CloudWatch Logs / S3 / Kinesis Data Firehose を選択可能</li>
        <li><strong>CloudWatch アラーム:</strong> メトリクスが閾値を超えた場合にアクションを実行</li>
        <li><strong>evaluation_periods = 2:</strong> 2回連続で閾値超過した場合にアラームを発火 (誤検知を防ぐ)</li>
        <li><strong>SNS サブスクリプション:</strong> メール送信後に確認メールのリンクをクリックするまでアクティブにならない</li>
        <li><strong>CloudWatch 基本モニタリング:</strong> 5分間隔で無料。詳細モニタリング (1分間隔) は有料</li>
      </ul>
    </div>
    <div class="arch-section">
      <h3>構成詳細</h3>
      <ul class="arch-detail">
        <li><strong>リージョン:</strong> ap-northeast-1 (東京)</li>
        <li><strong>EC2:</strong> t3.micro, Amazon Linux 2023, gp3 20GB</li>
        <li><strong>VPC Flow Logs:</strong> ALL (ACCEPT + REJECT) / CloudWatch Logs / 保持期間7日</li>
        <li><strong>CloudWatch アラーム:</strong> CPU > 80% / 評価期間 2回 × 5分</li>
        <li><strong>SNS:</strong> メール通知 (apply後に確認メールへの応答が必要)</li>
      </ul>
    </div>
    <div class="arch-section">
      <h3>注意事項</h3>
      <ul class="arch-detail">
        <li>SNS のメール通知は <code>terraform apply</code> 後にサブスクリプション確認メールが届きます。リンクをクリックするまで通知は届きません。</li>
        <li><code>var.alert_email</code> を実際のメールアドレスに変更してから apply してください。</li>
      </ul>
    </div>`;
}
