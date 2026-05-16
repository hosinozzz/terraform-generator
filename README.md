# AWS Terraform コードジェネレーター

チェックボックスで AWS 構成を選択すると、Terraform コード・コスト概算・構成説明・実行手順を自動生成する静的サイトです。

## 使い方

`index.html` をブラウザで開くだけで動作します。サーバー不要。

```bash
# ローカルで開く
open index.html      # macOS
start index.html     # Windows
```

## 選択できる構成

| 項目 | 選択肢 |
|------|--------|
| Multi-AZ | なし / あり (Private Subnet + NAT) |
| EC2 | t3.micro (Free Tier) / t3.small / t3.medium |
| RDS | なし / MySQL シングル / MySQL Multi-AZ / PostgreSQL シングル / PostgreSQL Multi-AZ |
| IAM User | あり / なし |
| Security Group | SSH のみ / Web (80/443) のみ / 両方 |

## 生成されるコード

- **Terraform コード** (`main.tf`): `terraform fmt` 通過済みフォーマット、全リソースにタグ付き
- **コスト概算**: Free Tier 表示、NAT Gateway 警告、$50 超え警告
- **構成説明**: テキスト構成図 + アーキテクチャ詳細 (日本語)
- **実行手順**: init → plan → apply → destroy (destroy 警告付き)

## コード規約

- リージョン: `ap-northeast-1` (東京) 固定
- 全リソースに `Project` / `Environment` / `ManagedBy = "Terraform"` タグ
- Free Tier 対象リソースにコメント付き
- provider version: `~> 5.0`、Terraform: `>= 1.0`

## ファイル構成

```
terraform-generator/
├── index.html
├── css/
│   └── style.css
├── js/
│   ├── main.js              # UI制御・コスト計算・構成図・実行手順
│   └── templates/
│       ├── vpc.js           # VPC / サブネット / IGW / NAT
│       ├── ec2.js           # EC2 インスタンス
│       ├── rds.js           # RDS データベース
│       ├── iam.js           # IAM ユーザー
│       └── sg.js            # セキュリティグループ
└── README.md
```

## 注意事項

- 生成されるコードは学習・プロトタイプ用途を想定しています
- 本番環境では `skip_final_snapshot = false`、`deletion_protection = true` を設定してください
- SSH セキュリティグループの `cidr_blocks` は本番では特定 IP に制限してください
- **テスト後は必ず `terraform destroy` を実行して課金を止めてください**
