// js/presets/nlb-nacl.js
// SOA-C03 試験対策プリセット 1: NLB + NACL 正しい設定

function generatePresetNlbNacl() {
  return `# =====================================================
# SOA-C03 試験対策: NLB + NACL 正しい設定
# ポイント: NACL はステートレス → エフェメラルポートを明示許可
# ⚠️ NLB 約$0.024/時間 ≈ 約$17.5/月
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
  default     = "soa-nlb-nacl"
}

variable "environment" {
  description = "環境名"
  type        = string
  default     = "dev"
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
# NACL (Network Access Control List) - SOA-C03 試験ポイント
# NACL はステートレス: インバウンド/アウトバウンド両方の設定が必要
# セキュリティグループ (ステートフル) とは異なる点に注意
# =====================================================

resource "aws_network_acl" "public" {
  vpc_id     = aws_vpc.main.id
  subnet_ids = [aws_subnet.public_a.id]

  # インバウンド: クライアントからNLB経由でポート8080
  ingress {
    protocol   = "tcp"
    rule_no    = 100
    action     = "allow"
    cidr_block = "0.0.0.0/0"
    from_port  = 8080
    to_port    = 8080
  }

  # アウトバウンド: ポート8080への送信
  egress {
    protocol   = "tcp"
    rule_no    = 100
    action     = "allow"
    cidr_block = "0.0.0.0/0"
    from_port  = 8080
    to_port    = 8080
  }

  # ★ アウトバウンド: エフェメラルポート (1024-65535) を許可
  # NACLはステートレスのため、クライアントへの応答パケットが
  # エフェメラルポート宛になる → 明示的に許可が必要
  # この設定がないと応答が遮断されて通信不可 (SOA-C03 頻出ポイント)
  egress {
    protocol   = "tcp"
    rule_no    = 200
    action     = "allow"
    cidr_block = "0.0.0.0/0"
    from_port  = 1024
    to_port    = 65535
  }

  tags = {
    Name      = "\${var.project_name}-public-nacl"
    ManagedBy = "Terraform"
  }
}

# =====================================================
# セキュリティグループ (EC2用)
# SGはステートフル: アウトバウンドのエフェメラルポートは自動許可
# =====================================================

resource "aws_security_group" "ec2" {
  name        = "\${var.project_name}-ec2-sg"
  description = "EC2 security group for NLB"
  vpc_id      = aws_vpc.main.id

  ingress {
    from_port   = 8080
    to_port     = 8080
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
    description = "NLBからのトラフィックを許可"
  }

  ingress {
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
    description = "SSH管理アクセス (本番環境では制限してください)"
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
# NLB (Network Load Balancer)
# ⚠️ $0.024/時間 ≈ $17.5/月 の固定料金 + LCU料金
# =====================================================

resource "aws_lb" "nlb" {
  name               = "\${var.project_name}-nlb"
  internal           = false
  load_balancer_type = "network"
  subnets            = [aws_subnet.public_a.id]

  enable_deletion_protection = false

  tags = {
    Name      = "\${var.project_name}-nlb"
    ManagedBy = "Terraform"
  }
}

resource "aws_lb_target_group" "tg" {
  name     = "\${var.project_name}-tg-8080"
  port     = 8080
  protocol = "TCP"
  vpc_id   = aws_vpc.main.id

  health_check {
    protocol            = "TCP"
    port                = "traffic-port"
    healthy_threshold   = 3
    unhealthy_threshold = 3
  }

  tags = {
    Name      = "\${var.project_name}-tg"
    ManagedBy = "Terraform"
  }
}

resource "aws_lb_listener" "tcp_8080" {
  load_balancer_arn = aws_lb.nlb.arn
  port              = 8080
  protocol          = "TCP"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.tg.arn
  }
}

# =====================================================
# Launch Template + Auto Scaling Group (ASG)
# =====================================================

resource "aws_launch_template" "main" {
  name_prefix   = "\${var.project_name}-lt-"
  image_id      = "ami-0d52744d6551d851e" # Amazon Linux 2023 (ap-northeast-1)
  instance_type = "t3.micro"              # Free Tier 対象

  network_interfaces {
    associate_public_ip_address = true
    security_groups             = [aws_security_group.ec2.id]
  }

  user_data = base64encode(<<-EOF
    #!/bin/bash
    yum update -y
    # アプリケーションをポート8080で起動してください
    # 例: python3 -m http.server 8080
  EOF
  )

  tag_specifications {
    resource_type = "instance"
    tags = {
      Name      = "\${var.project_name}-asg-instance"
      ManagedBy = "Terraform"
    }
  }
}

resource "aws_autoscaling_group" "main" {
  name                = "\${var.project_name}-asg"
  vpc_zone_identifier = [aws_subnet.public_a.id]
  target_group_arns   = [aws_lb_target_group.tg.arn]
  desired_capacity    = 1
  min_size            = 1
  max_size            = 3

  launch_template {
    id      = aws_launch_template.main.id
    version = "$Latest"
  }

  health_check_type         = "ELB"
  health_check_grace_period = 60

  tag {
    key                 = "Name"
    value               = "\${var.project_name}-asg-instance"
    propagate_at_launch = true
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
# Outputs
# =====================================================

output "nlb_dns_name" {
  description = "NLBのDNS名"
  value       = aws_lb.nlb.dns_name
}

output "nlb_endpoint" {
  description = "NLBエンドポイント (ポート8080)"
  value       = "http://\${aws_lb.nlb.dns_name}:8080"
}

output "flow_log_group" {
  description = "VPC Flow LogsのCloudWatch Logsグループ"
  value       = aws_cloudwatch_log_group.flow_logs.name
}`;
}

function getPresetNlbNaclCost() {
  return `
<div class="alert alert-caution">
  ⚠️ <strong>NLB コスト警告</strong><br>
  Network Load Balancer は <strong>$0.024/時間 (≈ $17.5/月)</strong> の固定料金に加え、LCU (Load Balancer Capacity Unit) ごとに課金されます。テスト後は必ず <code>terraform destroy</code> を実行してください。
</div>
<div class="cost-summary">
  <h3>月額コスト概算 (東京リージョン)</h3>
  <table class="cost-table">
    <thead><tr><th>リソース</th><th>月額概算</th><th>備考</th></tr></thead>
    <tbody>
      <tr><td>VPC / サブネット / IGW / ルートテーブル</td><td class="cost-free">✅ 無料</td><td><span class="cost-note">完全無料</span></td></tr>
      <tr><td>NACL</td><td class="cost-free">✅ 無料</td><td><span class="cost-note">完全無料</span></td></tr>
      <tr><td>NLB (Network Load Balancer)</td><td class="cost-high">⚠️ $17.52+</td><td><span class="cost-note">$0.024/時間 × 730h + LCU料金 (別途)</span></td></tr>
      <tr><td>EC2 t3.micro × 1台 (ASG)</td><td class="cost-free">✅ 無料*</td><td><span class="cost-note">750時間/月まで無料 (初年度のみ)</span></td></tr>
      <tr><td>EBS gp3 20GB</td><td class="cost-free">✅ 無料*</td><td><span class="cost-note">30GB まで無料 (初年度のみ)</span></td></tr>
      <tr><td>VPC Flow Logs → CloudWatch Logs</td><td class="cost-paid">~$0.50+</td><td><span class="cost-note">$0.76/GB (取り込み) + $0.033/GB (保存)</span></td></tr>
    </tbody>
    <tfoot>
      <tr class="cost-total-row">
        <td><strong>月額合計 (概算)</strong></td>
        <td class="cost-high"><strong>$18.00+</strong></td>
        <td><span class="cost-note">NLBの固定料金が主なコスト。テスト後は destroy を忘れずに。</span></td>
      </tr>
    </tfoot>
  </table>
</div>`;
}

function getPresetNlbNaclArch() {
  const diagram = [
    'Internet',
    '    |',
    'Internet Gateway (IGW)',
    '    |',
    '+--------------------------------------------------------+',
    '|  VPC  10.0.0.0/16                                     |',
    '|                                                        |',
    '|  NACL (ステートレス)                                   |',
    '|    IN:  TCP 8080          ALLOW (クライアント→EC2)     |',
    '|    OUT: TCP 8080          ALLOW                        |',
    '|    OUT: TCP 1024-65535    ALLOW  ← ★ SOA-C03 ポイント |',
    '|                                                        |',
    '|  +------ パブリックサブネット 10.0.1.0/24 (AZ-a) ----+|',
    '|  |  NLB  [TCP:8080]                                  ||',
    '|  |    |                                              ||',
    '|  |  ASG → EC2 (t3.micro)  [SG: TCP 8080 IN]        ||',
    '|  +---------------------------------------------------+|',
    '|                                                        |',
    '|  CloudWatch Logs (/aws/vpc/...-flow-logs)              |',
    '|      ↑ VPC Flow Logs (ALL traffic)                    |',
    '+--------------------------------------------------------+',
  ].join('\n');

  return `
    <div class="arch-section">
      <h3>構成図</h3>
      <pre class="arch-diagram">${diagram}</pre>
    </div>
    <div class="arch-section">
      <h3>SOA-C03 試験ポイント</h3>
      <ul class="arch-detail">
        <li><strong>NACLはステートレス:</strong> インバウンドとアウトバウンドの両方を明示的に設定する必要があります</li>
        <li><strong>エフェメラルポート (1024-65535):</strong> クライアントはランダムな高ポートを送信元に使用します。NACLのアウトバウンドでこのポート範囲を許可しないと、応答パケットが遮断されます</li>
        <li><strong>SGはステートフル:</strong> セキュリティグループはインバウンドを許可すれば応答は自動的に許可されます (エフェメラルポートの個別設定は不要)</li>
        <li><strong>NLB (Layer 4):</strong> クライアントIPを保持してEC2に転送します</li>
        <li><strong>VPC Flow Logs:</strong> ACCEPT / REJECT されたトラフィックを記録。NACLの動作確認に有用です</li>
      </ul>
    </div>
    <div class="arch-section">
      <h3>構成詳細</h3>
      <ul class="arch-detail">
        <li><strong>リージョン:</strong> ap-northeast-1 (東京)</li>
        <li><strong>VPC CIDR:</strong> 10.0.0.0/16</li>
        <li><strong>NLB:</strong> ポート8080 / TCP / シングルAZ</li>
        <li><strong>ASG:</strong> 希望数1、最小1、最大3 / t3.micro</li>
        <li><strong>NACL アウトバウンド:</strong> TCP 8080 + TCP 1024-65535 (エフェメラル)</li>
        <li><strong>VPC Flow Logs:</strong> CloudWatch Logs に送信 / 保持期間7日</li>
      </ul>
    </div>`;
}
