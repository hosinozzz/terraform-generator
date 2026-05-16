// js/templates/vpc.js
// VPC・サブネット・IGW・NAT Gateway・ルートテーブルを生成

function generateVPC(config) {
  const { multiAZ } = config;
  const hasRDS = config.rds !== 'none';
  const needSecondSubnet = multiAZ || hasRDS;

  let code = `# =====================================================
# プロバイダー / 変数設定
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

# リージョン固定: 東京 (ap-northeast-1)
provider "aws" {
  region = "ap-northeast-1"
}

variable "project_name" {
  description = "プロジェクト名 (タグ・リソース名に使用)"
  type        = string
  default     = "my-project"
}

variable "environment" {
  description = "環境名 (dev / stg / prod)"
  type        = string
  default     = "dev"
}

# =====================================================
# VPC / ネットワーク設定
# Free Tier: VPC・サブネット・IGW・ルートテーブルは無料 ✅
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

# インターネットゲートウェイ (無料)
resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id

  tags = {
    Name        = "\${var.project_name}-igw"
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}

# パブリックサブネット - AZ: ap-northeast-1a
resource "aws_subnet" "public_a" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "10.0.1.0/24"
  availability_zone       = "ap-northeast-1a"
  map_public_ip_on_launch = true

  tags = {
    Name        = "\${var.project_name}-public-subnet-a"
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}`;

  if (needSecondSubnet) {
    const comment = hasRDS && !multiAZ ? ' # RDS DBサブネットグループ用 (2AZ必須)' : '';
    code += `

# パブリックサブネット - AZ: ap-northeast-1c${comment}
resource "aws_subnet" "public_c" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "10.0.2.0/24"
  availability_zone       = "ap-northeast-1c"
  map_public_ip_on_launch = ${multiAZ ? 'true' : 'false'}

  tags = {
    Name        = "\${var.project_name}-public-subnet-c"
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}`;
  }

  if (multiAZ) {
    code += `

# プライベートサブネット - AZ: ap-northeast-1a (Multi-AZ)
resource "aws_subnet" "private_a" {
  vpc_id            = aws_vpc.main.id
  cidr_block        = "10.0.11.0/24"
  availability_zone = "ap-northeast-1a"

  tags = {
    Name        = "\${var.project_name}-private-subnet-a"
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}

# プライベートサブネット - AZ: ap-northeast-1c (Multi-AZ)
resource "aws_subnet" "private_c" {
  vpc_id            = aws_vpc.main.id
  cidr_block        = "10.0.12.0/24"
  availability_zone = "ap-northeast-1c"

  tags = {
    Name        = "\${var.project_name}-private-subnet-c"
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}

# =====================================================
# NAT Gateway (有料リソース)
# ⚠️  $0.062/時間 ≈ 約$45/月 + データ転送料 $0.062/GB
#     不要な場合は destroy を忘れずに実行してください
# =====================================================

# NAT Gateway 用 Elastic IP (NAT使用中は無料)
resource "aws_eip" "nat" {
  domain = "vpc"

  depends_on = [aws_internet_gateway.main]

  tags = {
    Name        = "\${var.project_name}-nat-eip"
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}

# NAT Gateway (パブリックサブネットに配置)
resource "aws_nat_gateway" "main" {
  allocation_id = aws_eip.nat.id
  subnet_id     = aws_subnet.public_a.id

  depends_on = [aws_internet_gateway.main]

  tags = {
    Name        = "\${var.project_name}-nat-gw"
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}`;
  }

  code += `

# パブリックルートテーブル (IGW 経由でインターネットへ)
resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id

  route {
    cidr_block = "0.0.0.0/0"
    gateway_id = aws_internet_gateway.main.id
  }

  tags = {
    Name        = "\${var.project_name}-public-rt"
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}

resource "aws_route_table_association" "public_a" {
  subnet_id      = aws_subnet.public_a.id
  route_table_id = aws_route_table.public.id
}`;

  if (needSecondSubnet) {
    code += `

resource "aws_route_table_association" "public_c" {
  subnet_id      = aws_subnet.public_c.id
  route_table_id = aws_route_table.public.id
}`;
  }

  if (multiAZ) {
    code += `

# プライベートルートテーブル (NAT Gateway 経由でインターネットへ)
resource "aws_route_table" "private" {
  vpc_id = aws_vpc.main.id

  route {
    cidr_block     = "0.0.0.0/0"
    nat_gateway_id = aws_nat_gateway.main.id
  }

  tags = {
    Name        = "\${var.project_name}-private-rt"
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}

resource "aws_route_table_association" "private_a" {
  subnet_id      = aws_subnet.private_a.id
  route_table_id = aws_route_table.private.id
}

resource "aws_route_table_association" "private_c" {
  subnet_id      = aws_subnet.private_c.id
  route_table_id = aws_route_table.private.id
}`;
  }

  return code;
}
