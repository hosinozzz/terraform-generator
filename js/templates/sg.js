// js/templates/sg.js
// セキュリティグループを生成

function generateSG(config) {
  const { securityGroup } = config;

  const sshRule = `
  ingress {
    description = "SSH"
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"] # 本番環境では特定のIPアドレスに制限することを強く推奨
  }`;

  const httpRule = `
  ingress {
    description = "HTTP"
    from_port   = 80
    to_port     = 80
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  ingress {
    description = "HTTPS"
    from_port   = 443
    to_port     = 443
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }`;

  let ingressRules = '';
  if (securityGroup === 'ssh') ingressRules = sshRule;
  else if (securityGroup === 'web') ingressRules = httpRule;
  else if (securityGroup === 'both') ingressRules = sshRule + '\n' + httpRule;

  return `

# =====================================================
# セキュリティグループ
# Free Tier: セキュリティグループは無料 ✅
# =====================================================

resource "aws_security_group" "main" {
  name        = "\${var.project_name}-sg"
  description = "Main security group for EC2"
  vpc_id      = aws_vpc.main.id
${ingressRules}

  egress {
    description = "Allow all outbound traffic"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    Name        = "\${var.project_name}-sg"
    Project     = var.project_name
    Environment = var.environment
    ManagedBy   = "Terraform"
  }
}`;
}
