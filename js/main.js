// js/main.js
// メインロジック: フォーム読み取り・コード生成・UI制御

let activePreset = null; // 'nlb-nacl' | 'cw-flowlogs' | 'multiaz-alb' | null

document.addEventListener('DOMContentLoaded', () => {
  generateAll();

  // プリセットボタン
  document.querySelectorAll('.preset-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.preset;
      if (activePreset === preset) {
        activePreset = null;
        btn.classList.remove('active');
        document.getElementById('preset-active-note').classList.remove('visible');
      } else {
        activePreset = preset;
        document.querySelectorAll('.preset-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById('preset-active-note').classList.add('visible');
        applyPresetDefaults(preset);
      }
      generateAll();
    });
  });

  // 設定変更を検知して即時再生成 (プリセット中は解除)
  document.querySelectorAll('input, select').forEach(el => {
    el.addEventListener('change', () => {
      if (activePreset !== null) {
        activePreset = null;
        document.querySelectorAll('.preset-btn').forEach(b => b.classList.remove('active'));
        document.getElementById('preset-active-note').classList.remove('visible');
      }
      generateAll();
    });
  });

  // タブ切り替え
  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tabId = btn.dataset.tab;
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(tabId).classList.add('active');
    });
  });

  // コピーボタン
  document.getElementById('copy-btn').addEventListener('click', () => {
    const code = document.getElementById('terraform-code').textContent;
    navigator.clipboard.writeText(code).then(() => {
      const btn = document.getElementById('copy-btn');
      const original = btn.textContent;
      btn.textContent = 'コピー完了!';
      btn.classList.add('copied');
      setTimeout(() => {
        btn.textContent = original;
        btn.classList.remove('copied');
      }, 2000);
    }).catch(() => {
      // フォールバック: execCommand
      const ta = document.createElement('textarea');
      ta.value = code;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    });
  });
});

// ─────────────────────────────────────────────────────
// プリセットのデフォルト値を適用 (change イベントは発火しない)
// ─────────────────────────────────────────────────────
function applyPresetDefaults(preset) {
  if (preset === 'nlb-nacl') {
    document.querySelector('input[name="multiaz"][value="false"]').checked = true;
    document.querySelector('input[name="ec2type"][value="t3.micro"]').checked = true;
    document.getElementById('rds-select').value = 'none';
    document.getElementById('iam-user').checked = false;
    document.querySelector('input[name="sg"][value="ssh"]').checked = true;
  } else if (preset === 'cw-flowlogs') {
    document.querySelector('input[name="multiaz"][value="false"]').checked = true;
    document.querySelector('input[name="ec2type"][value="t3.micro"]').checked = true;
    document.getElementById('rds-select').value = 'none';
    document.getElementById('iam-user').checked = false;
    document.querySelector('input[name="sg"][value="ssh"]').checked = true;
  } else if (preset === 'multiaz-alb') {
    document.querySelector('input[name="multiaz"][value="true"]').checked = true;
    document.querySelector('input[name="ec2type"][value="t3.micro"]').checked = true;
    document.getElementById('rds-select').value = 'none';
    document.getElementById('iam-user').checked = false;
    document.querySelector('input[name="sg"][value="web"]').checked = true;
  }
}

// ─────────────────────────────────────────────────────
// 設定値を読み取る
// ─────────────────────────────────────────────────────
function getConfig() {
  return {
    multiAZ:         document.querySelector('input[name="multiaz"]:checked').value === 'true',
    ec2InstanceType: document.querySelector('input[name="ec2type"]:checked').value,
    rds:             document.getElementById('rds-select').value,
    iamUser:         document.getElementById('iam-user').checked,
    securityGroup:   document.querySelector('input[name="sg"]:checked').value,
  };
}

// ─────────────────────────────────────────────────────
// 全タブを再生成
// ─────────────────────────────────────────────────────
function generateAll() {
  const config = getConfig();
  renderTerraformCode(config);
  renderCostEstimate(config);
  renderArchitecture(config);
  renderExecutionSteps(config);
}

// ─────────────────────────────────────────────────────
// タブ1: Terraform コード
// ─────────────────────────────────────────────────────
function renderTerraformCode(config) {
  let code;
  if (activePreset === 'nlb-nacl') {
    code = generatePresetNlbNacl();
  } else if (activePreset === 'cw-flowlogs') {
    code = generatePresetCwFlowlogs();
  } else if (activePreset === 'multiaz-alb') {
    code = generatePresetMultiazAlb();
  } else {
    const parts = [
      generateVPC(config),
      generateSG(config),
      generateEC2(config),
      generateRDS(config),
      generateIAM(config),
    ];
    code = parts.filter(Boolean).join('\n');
  }
  document.getElementById('terraform-code').textContent = code;
}

// ─────────────────────────────────────────────────────
// タブ2: コスト概算
// ─────────────────────────────────────────────────────
function renderCostEstimate(config) {
  if (activePreset === 'nlb-nacl') {
    document.getElementById('cost-estimate').innerHTML = getPresetNlbNaclCost();
    return;
  }
  if (activePreset === 'cw-flowlogs') {
    document.getElementById('cost-estimate').innerHTML = getPresetCwFlowlogsCost();
    return;
  }
  if (activePreset === 'multiaz-alb') {
    document.getElementById('cost-estimate').innerHTML = getPresetMultiazAlbCost();
    return;
  }
  const { multiAZ, ec2InstanceType, rds, iamUser } = config;
  const hasRDS = rds !== 'none';

  const items = [];

  // VPC / ネットワーク (無料)
  items.push({ label: 'VPC / サブネット / IGW / ルートテーブル', monthly: 0, free: true, note: '完全無料' });

  // セキュリティグループ
  items.push({ label: 'セキュリティグループ', monthly: 0, free: true, note: '完全無料' });

  // EC2
  const ec2Prices = { 't3.micro': 9.93, 't3.small': 19.86, 't3.medium': 39.71 };
  const ec2Free   = ec2InstanceType === 't3.micro';
  items.push({
    label:   `EC2 (${ec2InstanceType}) × 1台`,
    monthly: ec2Free ? 0 : ec2Prices[ec2InstanceType],
    display: ec2Free ? '無料*' : `$${ec2Prices[ec2InstanceType].toFixed(2)}`,
    free:    ec2Free,
    note:    ec2Free ? '750時間/月まで無料 (初年度のみ)' : `$${(ec2Prices[ec2InstanceType] / 730).toFixed(4)}/時間 × 730時間`,
  });

  // EBS
  items.push({ label: 'EBS gp3 20GB (EC2 ルートボリューム)', monthly: 0, free: true, note: '30GB まで無料 (初年度のみ)' });

  // NAT Gateway
  if (multiAZ) {
    items.push({
      label:   'NAT Gateway',
      monthly: 45.26,
      display: '$45.26+',
      free:    false,
      warn:    true,
      note:    '$0.062/時間 × 730h + データ転送料 $0.062/GB (別途)',
    });
    items.push({ label: 'Elastic IP (NAT 用)', monthly: 0, free: false, note: 'NAT Gateway に紐付け中は無料' });
  }

  // RDS
  if (hasRDS) {
    const isRDSMultiAZ = rds.endsWith('multi');
    const engine       = rds.startsWith('mysql') ? 'MySQL' : 'PostgreSQL';
    const rdsMonthly   = isRDSMultiAZ ? 37.96 : 18.98;
    const rdsFree      = !isRDSMultiAZ;

    items.push({
      label:   `RDS ${engine} db.t3.micro (${isRDSMultiAZ ? 'Multi-AZ' : 'シングルAZ'})`,
      monthly: rdsFree ? 0 : rdsMonthly,
      display: rdsFree ? '無料*' : `$${rdsMonthly.toFixed(2)}`,
      free:    rdsFree,
      note:    rdsFree ? '750時間/月まで無料 (初年度のみ)' : `$${(rdsMonthly / 730).toFixed(4)}/時間 × 730時間 (スタンバイ含む)`,
    });
    items.push({ label: 'RDS ストレージ 20GB gp2', monthly: 0, free: true, note: '20GB まで無料 (初年度のみ)' });
  }

  // IAM
  if (iamUser) {
    items.push({ label: 'IAM ユーザー', monthly: 0, free: true, note: '完全無料' });
  }

  const totalMonthly = items.reduce((sum, i) => sum + (i.monthly || 0), 0);
  const isHighCost   = totalMonthly >= 50;

  // HTML 生成
  let html = '';

  // NAT 警告
  if (multiAZ) {
    html += `<div class="alert alert-caution">
  ⚠️ <strong>NAT Gateway コスト警告</strong><br>
  Multi-AZ を有効にすると NAT Gateway が作成されます。NAT Gateway は <strong>$0.062/時間 (≈ $45/月)</strong> の固定料金に加え、データ転送ごとに課金されます。使用しない場合は <code>terraform destroy</code> を実行してください。
</div>`;
  }

  // 合計コスト警告
  if (isHighCost) {
    html += `<div class="alert alert-warning">
  ⚠️ <strong>月額概算 $${totalMonthly.toFixed(2)} 以上</strong> — $50 を超えています。不要なリソースがないか確認してください。
</div>`;
  }

  // Free Tier 注記
  html += `<div class="alert alert-info">
  ✅ <strong>Free Tier について</strong>: 「無料*」は AWS 無料利用枠 (初年度のみ) の対象です。12ヶ月経過後は通常料金が適用されます。料金は東京リージョン (ap-northeast-1) の概算です。
</div>`;

  // コスト表
  html += `<div class="cost-summary">
  <h3>月額コスト概算 (東京リージョン)</h3>
  <table class="cost-table">
    <thead>
      <tr>
        <th>リソース</th>
        <th>月額概算</th>
        <th>備考</th>
      </tr>
    </thead>
    <tbody>`;

  for (const item of items) {
    const display = item.display || (item.free ? '無料*' : `$${(item.monthly || 0).toFixed(2)}`);
    const cls     = item.warn ? 'cost-high' : item.free ? 'cost-free' : 'cost-paid';
    const icon    = item.warn ? '⚠️ ' : item.free ? '✅ ' : '';
    html += `
      <tr>
        <td>${item.label}</td>
        <td class="${cls}">${icon}${display}</td>
        <td><span class="cost-note">${item.note || ''}</span></td>
      </tr>`;
  }

  const totalCls = isHighCost ? 'cost-high' : totalMonthly === 0 ? 'cost-free' : 'cost-paid';
  html += `
    </tbody>
    <tfoot>
      <tr class="cost-total-row">
        <td><strong>月額合計 (概算)</strong></td>
        <td class="${totalCls}"><strong>${totalMonthly === 0 ? '無料*' : '$' + totalMonthly.toFixed(2) + '+'}</strong></td>
        <td><span class="cost-note">※ 初年度 Free Tier 適用時の概算。実際の料金は AWS 請求ダッシュボードで確認してください。</span></td>
      </tr>
    </tfoot>
  </table>
</div>`;

  document.getElementById('cost-estimate').innerHTML = html;
}

// ─────────────────────────────────────────────────────
// タブ3: 構成説明 + テキスト構成図
// ─────────────────────────────────────────────────────
function renderArchitecture(config) {
  if (activePreset === 'nlb-nacl') {
    document.getElementById('arch-description').innerHTML = getPresetNlbNaclArch();
    return;
  }
  if (activePreset === 'cw-flowlogs') {
    document.getElementById('arch-description').innerHTML = getPresetCwFlowlogsArch();
    return;
  }
  if (activePreset === 'multiaz-alb') {
    document.getElementById('arch-description').innerHTML = getPresetMultiazAlbArch();
    return;
  }
  const { multiAZ, ec2InstanceType, rds, iamUser, securityGroup } = config;
  const hasRDS       = rds !== 'none';
  const isRDSMultiAZ = rds.endsWith('multi');
  const engine       = rds.startsWith('mysql') ? 'MySQL' : 'PostgreSQL';

  // ── 構成図生成 ────────────────────────────────────────────────────
  // 枠内はすべて半角文字のみ使用。各行を固定幅 W に揃えて描画する。
  const W    = 62; // 外枠含む全体幅
  const IW   = W - 2; // 内側コンテンツ幅 (外枠 | 抜き)
  const bdr  = '+' + '-'.repeat(IW) + '+'; // 上下ボーダー
  const L    = (s) => '|' + (' ' + s).padEnd(IW) + '|'; // 1行生成
  const sep  = (label) => L(' --- ' + label + ' ' + '-'.repeat(Math.max(0, IW - label.length - 8)));
  const empty = L('');

  const lines = [];
  lines.push('ap-northeast-1  [Tokyo Region]');
  lines.push(bdr);
  lines.push(L('  VPC  10.0.0.0/16'));
  lines.push(empty);

  if (multiAZ) {
    lines.push(sep('PUBLIC SUBNETS'));
    lines.push(L('  AZ-a  10.0.1.0/24:'));
    lines.push(L(`    EC2 (${ec2InstanceType})  Amazon Linux 2023`));
    lines.push(L('    NAT Gateway  [~$45/month -- see Cost tab]'));
    lines.push(L('  AZ-c  10.0.2.0/24:  (NAT/IGW HA failover)'));
    lines.push(empty);
    lines.push(L('         |  NAT outbound -> Internet'));
    lines.push(empty);
    lines.push(sep('PRIVATE SUBNETS'));
    if (hasRDS) {
      lines.push(L('  AZ-a  10.0.11.0/24:'));
      lines.push(L(`    RDS ${engine}  db.t3.micro  [Primary]`));
      lines.push(L('  AZ-c  10.0.12.0/24:'));
      lines.push(L(`    RDS ${engine}  db.t3.micro  [Standby / Multi-AZ]`));
    } else {
      lines.push(L('  AZ-a  10.0.11.0/24:  (available for future services)'));
      lines.push(L('  AZ-c  10.0.12.0/24:  (available for future services)'));
    }
  } else {
    lines.push(sep('PUBLIC SUBNET'));
    lines.push(L('  AZ-a  10.0.1.0/24:'));
    lines.push(L(`    EC2 (${ec2InstanceType})  Amazon Linux 2023`));
    if (hasRDS) {
      lines.push(L('  AZ-c  10.0.2.0/24:  (for RDS DB subnet group - 2 AZs required)'));
      lines.push(empty);
      lines.push(sep('DATABASE'));
      lines.push(L(`  RDS ${engine}  db.t3.micro`));
      lines.push(L(`  multi_az = ${isRDSMultiAZ}    publicly_accessible = false`));
    }
  }

  lines.push(empty);
  lines.push(bdr);
  lines.push(L('  Internet Gateway (IGW)'));
  lines.push(bdr);
  lines.push(L('  Internet'));
  lines.push(bdr);

  const diagram = lines.join('\n');

  // ── SG 説明 ───────────────────────────────────────────
  const sgDesc = {
    ssh:  'SSH (ポート22) のみ許可',
    web:  'HTTP (ポート80) / HTTPS (ポート443) 許可',
    both: 'SSH (ポート22) + HTTP (ポート80) / HTTPS (ポート443) 許可',
  }[securityGroup];

  // ── 構成詳細リスト ─────────────────────────────────────
  const details = [];
  details.push(`<li><strong>リージョン:</strong> ap-northeast-1 (東京)</li>`);
  details.push(`<li><strong>VPC CIDR:</strong> 10.0.0.0/16</li>`);
  details.push(`<li><strong>可用性:</strong> ${multiAZ ? '高可用性構成 (2AZ)' : 'シングルAZ構成'}</li>`);

  if (multiAZ) {
    details.push(`<li><strong>パブリックサブネット:</strong> 10.0.1.0/24 (AZ-a) / 10.0.2.0/24 (AZ-c)</li>`);
    details.push(`<li><strong>プライベートサブネット:</strong> 10.0.11.0/24 (AZ-a) / 10.0.12.0/24 (AZ-c)</li>`);
    details.push(`<li><strong>NAT Gateway:</strong> パブリックサブネット AZ-a に配置 — ⚠️ 有料 (~$45/月)</li>`);
  } else {
    details.push(`<li><strong>パブリックサブネット:</strong> 10.0.1.0/24 (AZ-a)${hasRDS ? ' / 10.0.2.0/24 (AZ-c・RDS用)' : ''}</li>`);
  }

  details.push(`<li><strong>EC2:</strong> ${ec2InstanceType}, Amazon Linux 2023, gp3 20GB EBS</li>`);
  details.push(`<li><strong>セキュリティグループ:</strong> ${sgDesc}</li>`);

  if (hasRDS) {
    details.push(`<li><strong>RDS:</strong> ${engine}, db.t3.micro, 20GB gp2, Multi-AZ: ${isRDSMultiAZ ? 'あり' : 'なし'}, パブリックアクセス: 不可</li>`);
  }

  if (iamUser) {
    details.push(`<li><strong>IAM ユーザー:</strong> プログラムアクセス用 (アクセスキー発行)</li>`);
  }

  // ── 考慮事項 ──────────────────────────────────────────
  const notes = [];
  if (securityGroup === 'ssh' || securityGroup === 'both') {
    notes.push('SSH の cidr_blocks は <code>0.0.0.0/0</code> (全許可) に設定されています。本番環境では自分のIPアドレスに制限してください。');
  }
  if (!multiAZ && hasRDS) {
    notes.push('RDS はパブリックサブネットに配置されていますが、<code>publicly_accessible = false</code> のため VPC 外からはアクセスできません。');
  }
  if (hasRDS) {
    notes.push('RDS パスワードは <code>TF_VAR_db_password</code> 環境変数で渡してください。コード内にハードコードしないでください。');
  }
  if (iamUser) {
    notes.push('IAM シークレットアクセスキーは apply 後に <code>terraform output -raw iam_secret_access_key</code> で取得できます。以降は再表示できません。');
  }

  const notesHtml = notes.length
    ? `<div class="arch-section"><h3>注意事項</h3><ul class="arch-detail">${notes.map(n => `<li>${n}</li>`).join('')}</ul></div>`
    : '';

  document.getElementById('arch-description').innerHTML = `
    <div class="arch-section">
      <h3>構成図</h3>
      <pre class="arch-diagram">${diagram}</pre>
    </div>
    <div class="arch-section">
      <h3>構成詳細</h3>
      <ul class="arch-detail">${details.join('')}</ul>
    </div>
    ${notesHtml}
  `;
}

// ─────────────────────────────────────────────────────
// タブ4: 実行手順
// ─────────────────────────────────────────────────────
function renderExecutionSteps(config) {
  if (activePreset) {
    document.getElementById('exec-steps').innerHTML = getPresetSteps(activePreset);
    return;
  }
  const { rds, iamUser } = config;
  const hasRDS    = rds !== 'none';
  const hasSecret = hasRDS || iamUser;

  const prerequisiteNote = hasRDS
    ? `# RDS パスワードを環境変数にセット (コード内に書かない)
export TF_VAR_db_password="YourSecurePassword123!"`
    : '';

  const destroyNote = hasRDS
    ? '※ RDS を destroy すると <strong>データベースのデータが完全に削除</strong>されます。<code>skip_final_snapshot = false</code> にしてスナップショットを取得しておくことを強く推奨します。'
    : '※ destroy を実行すると作成したすべてのリソースが削除されます。本番環境では必ずバックアップを取得してから実行してください。';

  const iamNote = iamUser
    ? `\n\n# シークレットアクセスキーを取得 (apply 直後のみ)
terraform output -raw iam_secret_access_key`
    : '';

  document.getElementById('exec-steps').innerHTML = `
    <div class="steps-container">
      <h3>Terraform 実行手順</h3>

      <div class="step">
        <div class="step-number">0</div>
        <div class="step-content">
          <h4>前提条件の確認</h4>
          <p>以下のツールがインストール・設定済みであることを確認してください。</p>
          <pre class="step-code"># Terraform のバージョン確認 (1.0 以上が必要)
terraform version

# AWS CLI の設定確認
aws configure list
aws sts get-caller-identity${prerequisiteNote ? '\n\n' + prerequisiteNote : ''}</pre>
        </div>
      </div>

      <div class="step">
        <div class="step-number">1</div>
        <div class="step-content">
          <h4>terraform init — 初期化</h4>
          <p>AWS Provider をダウンロードし、作業ディレクトリを初期化します。</p>
          <pre class="step-code"># main.tf を保存したディレクトリに移動
cd /path/to/your/terraform

# 初期化 (初回 + provider バージョン変更時に実行)
terraform init</pre>
        </div>
      </div>

      <div class="step">
        <div class="step-number">2</div>
        <div class="step-content">
          <h4>terraform plan — 実行計画の確認</h4>
          <p>実際にリソースを作成する前に、変更内容を確認します。<strong>必ず plan を確認してから apply してください。</strong></p>
          <pre class="step-code"># 実行計画を表示 (何が作成・変更・削除されるか確認)
terraform plan

# plan をファイルに保存して apply で使う (推奨)
terraform plan -out=tfplan</pre>
        </div>
      </div>

      <div class="step">
        <div class="step-number">3</div>
        <div class="step-content">
          <h4>terraform apply — リソースの作成</h4>
          <p>plan で確認した内容を実際に AWS へ適用します。<strong>課金が開始されます。</strong></p>
          <pre class="step-code"># plan ファイルを使って apply (承認プロンプトをスキップ)
terraform apply tfplan

# または対話的に apply (yes を入力して承認)
terraform apply${iamNote}</pre>
        </div>
      </div>

      <div class="step">
        <div class="step-number">4</div>
        <div class="step-content">
          <h4>terraform output — 出力値の確認</h4>
          <p>作成されたリソースのエンドポイントや IP アドレスを確認します。</p>
          <pre class="step-code"># 全出力値を表示
terraform output

# EC2 のパブリック IP を取得
terraform output ec2_public_ip${hasRDS ? '\n\n# RDS エンドポイントを取得\nterraform output rds_endpoint' : ''}</pre>
        </div>
      </div>

      <div class="destroy-warning">
        <h4>⚠️ terraform destroy — リソースの削除 (必ず実行!)</h4>
        <p>${destroyNote}</p>
        <p><strong>テスト後は必ず destroy を実行して、意図しない課金を防いでください。</strong></p>
        <pre class="step-code"># 全リソースを削除 (確認プロンプトあり)
terraform destroy

# 確認をスキップして削除 (注意: 取り消せません)
terraform destroy -auto-approve</pre>
      </div>

      <div class="alert alert-info" style="margin-top:1.5rem">
        <strong>Terraform State について</strong><br>
        <code>terraform.tfstate</code> ファイルはリソースの状態を管理する重要なファイルです。チームで利用する場合は S3 + DynamoDB を使った Remote State の設定を検討してください。
      </div>
    </div>
  `;
}

// ─────────────────────────────────────────────────────
// プリセット共通: 実行手順
// ─────────────────────────────────────────────────────
function getPresetSteps(preset) {
  const costNote = (preset === 'nlb-nacl')
    ? '⚠️ NLB が作成されます。<strong>約$0.024/時間</strong>の課金が発生します。'
    : (preset === 'multiaz-alb')
    ? '⚠️ ALB が作成されます。<strong>約$0.025/時間</strong>の課金が発生します。'
    : '✅ このプリセットはほぼ無料で構築できます。';

  const outputCmd = (preset === 'nlb-nacl')
    ? 'terraform output nlb_endpoint'
    : (preset === 'multiaz-alb')
    ? 'terraform output alb_url'
    : 'terraform output ec2_public_ip';

  return `
    <div class="steps-container">
      <h3>Terraform 実行手順</h3>

      <div class="alert alert-info" style="margin-bottom:1.2rem">
        ${costNote} テスト後は必ず <strong>terraform destroy</strong> を実行してください。
      </div>

      <div class="step">
        <div class="step-number">0</div>
        <div class="step-content">
          <h4>前提条件の確認</h4>
          <pre class="step-code"># Terraform のバージョン確認 (1.0 以上が必要)
terraform version

# AWS CLI の設定確認
aws configure list
aws sts get-caller-identity</pre>
        </div>
      </div>

      <div class="step">
        <div class="step-number">1</div>
        <div class="step-content">
          <h4>terraform init — 初期化</h4>
          <pre class="step-code">cd /path/to/your/terraform
terraform init</pre>
        </div>
      </div>

      <div class="step">
        <div class="step-number">2</div>
        <div class="step-content">
          <h4>terraform plan — 実行計画の確認</h4>
          <pre class="step-code">terraform plan -out=tfplan</pre>
        </div>
      </div>

      <div class="step">
        <div class="step-number">3</div>
        <div class="step-content">
          <h4>terraform apply — リソースの作成</h4>
          <pre class="step-code">terraform apply tfplan</pre>
        </div>
      </div>

      <div class="step">
        <div class="step-number">4</div>
        <div class="step-content">
          <h4>terraform output — 出力値の確認</h4>
          <pre class="step-code"># 全出力値を表示
terraform output

# エンドポイントを取得
${outputCmd}</pre>
        </div>
      </div>

      <div class="destroy-warning">
        <h4>⚠️ terraform destroy — リソースの削除 (必ず実行!)</h4>
        <p>※ destroy を実行すると作成したすべてのリソースが削除されます。</p>
        <p><strong>テスト後は必ず destroy を実行して、意図しない課金を防いでください。</strong></p>
        <pre class="step-code">terraform destroy</pre>
      </div>

      <div class="alert alert-info" style="margin-top:1.5rem">
        <strong>Terraform State について</strong><br>
        <code>terraform.tfstate</code> ファイルはリソースの状態を管理する重要なファイルです。チームで利用する場合は S3 + DynamoDB を使った Remote State の設定を検討してください。
      </div>
    </div>
  `;
}
