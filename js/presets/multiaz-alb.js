// js/presets/multiaz-alb.js
// SOA-C03 試験対策プリセット 3: Multi-AZ + ALB 高可用性構成

function generatePresetMultiazAlb() {
  return `# =====================================================
# SOA-C03 試験対策: Multi-AZ + ALB 高可用性構成
# ポイント: NACLエフェメラルポート許可 (ステートレスのため必須)
# ⚠️ ALB 約$0.025/時間 ≈ 約$18/月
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
  default     = "soa-multiaz-alb"
}

variable "environment" {
  description = "環境名"
  type        = string
  default     = "dev"
}

# =====================================================
# VPC / ネットワーク設定 (2AZ構成)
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

# パブリックサブネット - AZ-a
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

# パブリックサブネット - AZ-c
resource "aws_subnet" "public_c" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "10.0.2.0/24"
  availability_zone       = "ap-northeast-1c"
  map_public_ip_on_launch = true

  tags = {
    Name      = "\${var.project_name}-public-c"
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

resource "aws_route_table_association" "public_c" {
  subnet_id      = aws_subnet.public_c.id
  route_table_id = aws_route_table.public.id
}

# =====================================================
# NACL (Network Access Control List) - SOA-C03 試験ポイント
# ALBはHTTP/HTTPSで通信。NACLはステートレスなので
# インバウンド/アウトバウンド両方のエフェメラルポートを許可必須
# =====================================================

resource "aws_network_acl" "public" {
  vpc_id     = aws_vpc.main.id
  subnet_ids = [aws_subnet.public_a.id, aws_subnet.public_c.id]

  # インバウンド: HTTP を許可
  ingress {
    protocol   = "tcp"
    rule_no    = 100
    action     = "allow"
    cidr_block = "0.0.0.0/0"
    from_port  = 80
    to_port    = 80
  }

  # インバウンド: HTTPS を許可
  ingress {
    protocol   = "tcp"
    rule_no    = 110
    action     = "allow"
    cidr_block = "0.0.0.0/0"
    from_port  = 443
    to_port    = 443
  }

  # インバウンド: エフェメラルポート (クライアント・ALBからの応答トラフィック)
  ingress {
    protocol   = "tcp"
    rule_no    = 200
    action     = "allow"
    cidr_block = "0.0.0.0/0"
    from_port  = 1024
    to_port    = 65535
  }

  # アウトバウンド: HTTP を許可
  egress {
    protocol   = "tcp"
    rule_no    = 100
    action     = "allow"
    cidr_block = "0.0.0.0/0"
    from_port  = 80
    to_port    = 80
  }

  # アウトバウンド: HTTPS を許可
  egress {
    protocol   = "tcp"
    rule_no    = 110
    action     = "allow"
    cidr_block = "0.0.0.0/0"
    from_port  = 443
    to_port    = 443
  }

  # ★ アウトバウンド: エフェメラルポート (1024-65535) を許可
  # NACLはステートレス: クライアントへの応答はエフェメラルポート宛になる
  # この設定がないとALBからクライアントへの応答が遮断される (SOA-C03 頻出ポイント)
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
# セキュリティグループ (ALB用)
# =====================================================

resource "aws_security_group" "alb" {
  name        = "\${var.project_name}-alb-sg"
  description = "ALB security group"
  vpc_id      = aws_vpc.main.id

  ingress {
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  ingress {
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    Name      = "\${var.project_name}-alb-sg"
    ManagedBy = "Terraform"
  }
}

# =====================================================
# セキュリティグループ (EC2用)
# SGはステートフル: エフェメラルポートの個別設定は不要
# =====================================================

resource "aws_security_group" "ec2" {
  name        = "\${var.project_name}-ec2-sg"
  description = "EC2 security group"
  vpc_id      = aws_vpc.main.id

  ingress {
    from_port       = 80
    to_port         = 80
    protocol        = "tcp"
    security_groups = [aws_security_group.alb.id]
    description     = "ALBからのHTTPトラフィックのみ許可"
  }

  ingress {
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
    description = "SSH管理アクセス"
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
# ALB (Application Load Balancer)
# ⚠️ $0.025/時間 ≈ $18/月 の固定料金 + LCU料金
# =====================================================

resource "aws_lb" "alb" {
  name               = "\${var.project_name}-alb"
  internal           = false
  load_balancer_type = "application"
  security_groups    = [aws_security_group.alb.id]
  subnets            = [aws_subnet.public_a.id, aws_subnet.public_c.id]

  enable_deletion_protection = false

  tags = {
    Name      = "\${var.project_name}-alb"
    ManagedBy = "Terraform"
  }
}

resource "aws_lb_target_group" "web" {
  name     = "\${var.project_name}-tg-web"
  port     = 80
  protocol = "HTTP"
  vpc_id   = aws_vpc.main.id

  health_check {
    path                = "/"
    protocol            = "HTTP"
    matcher             = "200"
    interval            = 30
    timeout             = 5
    healthy_threshold   = 2
    unhealthy_threshold = 2
  }

  tags = {
    Name      = "\${var.project_name}-tg"
    ManagedBy = "Terraform"
  }
}

resource "aws_lb_listener" "http" {
  load_balancer_arn = aws_lb.alb.arn
  port              = 80
  protocol          = "HTTP"

  default_action {
    type             = "forward"
    target_group_arn = aws_lb_target_group.web.arn
  }
}

# =====================================================
# EC2 インスタンス × 2 (各AZに1台)
# =====================================================

resource "aws_instance" "web_a" {
  ami                    = "ami-0d52744d6551d851e" # Amazon Linux 2023 (ap-northeast-1)
  instance_type          = "t3.micro"
  subnet_id              = aws_subnet.public_a.id
  vpc_security_group_ids = [aws_security_group.ec2.id]

  user_data = base64encode(<<-EOF
    #!/bin/bash
    yum update -y
    yum install -y httpd
    systemctl start httpd
    systemctl enable httpd
    echo "<h1>AZ-a: $(hostname -f)</h1>" > /var/www/html/index.html
  EOF
  )

  root_block_device {
    volume_type = "gp3"
    volume_size = 20
  }

  tags = {
    Name        = "\${var.project_name}-web-az-a"
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}

resource "aws_instance" "web_c" {
  ami                    = "ami-0d52744d6551d851e" # Amazon Linux 2023 (ap-northeast-1)
  instance_type          = "t3.micro"
  subnet_id              = aws_subnet.public_c.id
  vpc_security_group_ids = [aws_security_group.ec2.id]

  user_data = base64encode(<<-EOF
    #!/bin/bash
    yum update -y
    yum install -y httpd
    systemctl start httpd
    systemctl enable httpd
    echo "<h1>AZ-c: $(hostname -f)</h1>" > /var/www/html/index.html
  EOF
  )

  root_block_device {
    volume_type = "gp3"
    volume_size = 20
  }

  tags = {
    Name        = "\${var.project_name}-web-az-c"
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}

resource "aws_lb_target_group_attachment" "web_a" {
  target_group_arn = aws_lb_target_group.web.arn
  target_id        = aws_instance.web_a.id
  port             = 80
}

resource "aws_lb_target_group_attachment" "web_c" {
  target_group_arn = aws_lb_target_group.web.arn
  target_id        = aws_instance.web_c.id
  port             = 80
}

# =====================================================
# Outputs
# =====================================================

output "alb_dns_name" {
  description = "ALBのDNS名"
  value       = aws_lb.alb.dns_name
}

output "alb_url" {
  description = "ALBのURL"
  value       = "http://\${aws_lb.alb.dns_name}"
}

output "ec2_az_a_public_ip" {
  description = "EC2 (AZ-a) パブリックIP"
  value       = aws_instance.web_a.public_ip
}

output "ec2_az_c_public_ip" {
  description = "EC2 (AZ-c) パブリックIP"
  value       = aws_instance.web_c.public_ip
}`;
}

function getPresetMultiazAlbCost() {
  return `
<div class="alert alert-caution">
  ⚠️ <strong>ALB コスト警告</strong><br>
  Application Load Balancer は <strong>$0.025/時間 (≈ $18/月)</strong> の固定料金に加え、LCU (Load Balancer Capacity Unit) ごとに課金されます。テスト後は必ず <code>terraform destroy</code> を実行してください。
</div>
<div class="cost-summary">
  <h3>月額コスト概算 (東京リージョン)</h3>
  <table class="cost-table">
    <thead><tr><th>リソース</th><th>月額概算</th><th>備考</th></tr></thead>
    <tbody>
      <tr><td>VPC / サブネット × 2 / IGW / ルートテーブル</td><td class="cost-free">✅ 無料</td><td><span class="cost-note">完全無料</span></td></tr>
      <tr><td>NACL</td><td class="cost-free">✅ 無料</td><td><span class="cost-note">完全無料</span></td></tr>
      <tr><td>ALB (Application Load Balancer)</td><td class="cost-high">⚠️ $18.25+</td><td><span class="cost-note">$0.025/時間 × 730h + LCU料金 (別途)</span></td></tr>
      <tr><td>EC2 t3.micro × 2台 (AZ-a + AZ-c)</td><td class="cost-free">✅ 無料*</td><td><span class="cost-note">750時間/月まで無料 (初年度のみ、1台分のみ適用)</span></td></tr>
      <tr><td>EBS gp3 20GB × 2</td><td class="cost-free">✅ 無料*</td><td><span class="cost-note">30GB まで無料 (初年度のみ)</span></td></tr>
    </tbody>
    <tfoot>
      <tr class="cost-total-row">
        <td><strong>月額合計 (概算)</strong></td>
        <td class="cost-high"><strong>$18.25+</strong></td>
        <td><span class="cost-note">ALBの固定料金が主なコスト。テスト後は destroy を忘れずに。</span></td>
      </tr>
    </tfoot>
  </table>
</div>`;
}

function getPresetMultiazAlbArch() {
  const diagram = [
    'Internet',
    '    |',
    'Internet Gateway (IGW)',
    '    |',
    'ALB [HTTP:80 / HTTPS:443]',
    '    |                 |',
    '+---+--- VPC 10.0.0.0/16 ---+---+',
    '|                           |   |',
    '|  NACL (両サブネット共通)   |   |',
    '|  IN:  TCP 80, 443 ALLOW   |   |',
    '|  IN:  TCP 1024-65535 ALLOW|   |',
    '|  OUT: TCP 80, 443 ALLOW   |   |',
    '|  OUT: TCP 1024-65535 ALLOW|   | ← ★ SOA-C03 ポイント',
    '|                           |   |',
    '| [AZ-a]  10.0.1.0/24       |   | [AZ-c]  10.0.2.0/24',
    '|  EC2 (t3.micro)           |   |  EC2 (t3.micro)',
    '|  SG: TCP 80 from ALB-SG   |   |  SG: TCP 80 from ALB-SG',
    '+---------------------------+---+',
  ].join('\n');

  return `
    <div class="arch-section">
      <h3>構成図</h3>
      <pre class="arch-diagram">${diagram}</pre>
    </div>
    <div class="arch-section">
      <h3>SOA-C03 試験ポイント</h3>
      <ul class="arch-detail">
        <li><strong>NACLはステートレス:</strong> ALBからクライアントへの応答はエフェメラルポート (1024-65535) 宛になります。アウトバウンドで許可しないと応答が遮断されます</li>
        <li><strong>ALB (Layer 7):</strong> HTTP/HTTPSヘッダーを解析してルーティング。コンテンツベースのルーティングが可能</li>
        <li><strong>高可用性:</strong> ALBは複数AZにまたがって配置。1つのAZに障害が発生してもトラフィックは別AZのEC2に転送されます</li>
        <li><strong>EC2のSG:</strong> ALBのSGからのトラフィックのみ許可することで、ALBを経由しない直接アクセスを遮断できます</li>
        <li><strong>ヘルスチェック:</strong> ALBが定期的にEC2のポート80にHTTP GETリクエストを送信。200応答でHealthy判定</li>
      </ul>
    </div>
    <div class="arch-section">
      <h3>構成詳細</h3>
      <ul class="arch-detail">
        <li><strong>リージョン:</strong> ap-northeast-1 (東京)</li>
        <li><strong>パブリックサブネット:</strong> 10.0.1.0/24 (AZ-a) / 10.0.2.0/24 (AZ-c)</li>
        <li><strong>ALB:</strong> ポート80 HTTP / application タイプ / 2AZ配置</li>
        <li><strong>EC2:</strong> t3.micro × 2台 / Apache httpd / Amazon Linux 2023</li>
        <li><strong>NACL:</strong> HTTP 80 + HTTPS 443 + エフェメラル 1024-65535 (IN/OUT両方)</li>
        <li><strong>SGの設定:</strong> EC2のSGはALBのSGを参照してHTTP 80のみ許可</li>
      </ul>
    </div>`;
}
