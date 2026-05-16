// js/templates/ec2.js
// EC2 インスタンスを生成

function generateEC2(config) {
  const { ec2InstanceType } = config;
  const isFree = ec2InstanceType === 't3.micro';

  return `

# =====================================================
# EC2 インスタンス
# Free Tier: t3.micro は月750時間まで無料 (初年度のみ)${isFree ? ' ✅' : ''}
# EBS gp3 30GB まで無料 (初年度のみ) ✅
# =====================================================

# Amazon Linux 2023 AMI (最新版を自動取得)
data "aws_ami" "amazon_linux_2023" {
  most_recent = true
  owners      = ["amazon"]

  filter {
    name   = "name"
    values = ["al2023-ami-*-x86_64"]
  }

  filter {
    name   = "virtualization-type"
    values = ["hvm"]
  }
}

resource "aws_instance" "main" {
  ami                    = data.aws_ami.amazon_linux_2023.id
  instance_type          = "${ec2InstanceType}"
  subnet_id              = aws_subnet.public_a.id
  vpc_security_group_ids = [aws_security_group.main.id]

  # キーペアは事前に AWS CLI または コンソールで作成し、名前を指定してください
  # key_name = "your-key-pair-name"

  root_block_device {
    volume_type           = "gp3"
    volume_size           = 20 # Free Tier: 30GB まで無料 ✅
    delete_on_termination = true
  }

  tags = {
    Name        = "\${var.project_name}-ec2"
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}

output "ec2_public_ip" {
  description = "EC2 インスタンスのパブリック IP アドレス"
  value       = aws_instance.main.public_ip
}

output "ec2_public_dns" {
  description = "EC2 インスタンスのパブリック DNS"
  value       = aws_instance.main.public_dns
}`;
}
