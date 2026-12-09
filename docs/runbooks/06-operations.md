# 06. 運用

## ログを見る

アプリはルート名とエラー種別だけを出力し、回答内容・トークンはログに出しません。

```bash
aws logs tail /aws/lambda/himitsu-prod-api --follow           # リアルタイム
aws logs tail /aws/lambda/himitsu-prod-api --since 1h --filter-pattern '"failed"'
```

| ログ | 意味 |
| --- | --- |
| `[api] POST /api/rooms failed: ...` | 想定外のエラー（利用者には 500）。原因調査が必要 |
| `[purge] {"rooms":N,"rateLimits":M}` | 日次の自動削除の結果 |
| `Task timed out after 28.00 seconds` | DB 接続不可などで応答できない。DB（Aurora）の状態を確認 |

## 状態の確認

```bash
aws rds describe-db-clusters --db-cluster-identifier himitsu-prod-aurora \
  --query 'DBClusters[0].Status' --output text                     # available（停止中は存在しない）
aws lambda get-function --function-name himitsu-prod-api \
  --query 'Configuration.[State,LastUpdateStatus]' --output text   # Active Successful
```

## 定期処理

| 処理 | タイミング | 手動実行 |
| --- | --- | --- |
| 期限切れルームの削除（最後の締切から30日後 / 未締切1年後。日数は設定可能）と回数制限カウンタの掃除 | 毎日 03:17 JST（EventBridge） | 下記 |
| 自動締め切り（締切日時を過ぎたルームを締め切って集計） | 毎日 03:15 JST（EventBridge）。画面を開いたときにも実行（DB を一時停止させるため、頻繁には動かさない） | `aws lambda invoke --function-name himitsu-prod-api --cli-binary-format raw-in-base64-out --payload '{"action":"close-due"}' /dev/stdout` |
| DB の自動バックアップ（7日保持） | 毎日 03:00〜03:30 JST | — |
| DB のマイナーバージョン更新 | 日曜 04:00〜04:30 JST | — |

停止中（`database_enabled = false`）は、上の定期処理はすべて無効になります。

```bash
aws lambda invoke --function-name himitsu-prod-api --cli-binary-format raw-in-base64-out \
  --payload '{"action":"purge"}' /dev/stdout
```

## データベースへのアクセス

DB はプライベートサブネットにあり、インターネットからは接続できません（設計どおり）。
運用者は仕様 9.1 のとおり**障害対応以外では本番データを開きません**。

どうしても SQL を実行する必要がある場合の選択肢（いずれも一時的に用意して、終わったら削除する）:

- AWS CloudShell の VPC 環境を `himitsu-prod-vpc` に作成し、`himitsu-prod-lambda` セキュリティグループを付けて `psql` で接続
- 接続情報は `terraform -chdir=infra/terraform state show aws_db_instance.main` と Lambda の環境変数 `DATABASE_URL`

## データの保持期間

| 設定（Terraform 変数） | 既定値 | 内容 |
| --- | --- | --- |
| `retention_after_close_days` | 30 | 最後に締め切ってから、この日数でルーム・メンバー・回答・結果・操作記録を削除 |
| `retention_unclosed_days` | 365 | 締め切られないルームは、作成からこの日数で削除 |

変更は `infra/terraform/terraform.tfvars` に書いて `npm run release`。**毎日の自動削除のたびに今の設定で判定する**ので、日数を短くすると既存のルームにもすぐ適用されます（次の自動削除で消える）。
画面のプライバシーポリシーの日数も自動で変わります。保持期間は費用にはほぼ影響しません（[AWS_COST_ESTIMATE.md](../AWS_COST_ESTIMATE.md)）。

## データの削除

### 幹事が画面から削除する

管理画面の一番下の「このルーム（コミュニティ／イベント）を削除」。誤操作を防ぐため、名前の入力が必要です。削除するとすぐにデータが消え、すべての URL が使えなくなります。

### 運用者がコマンドで削除する（AWS の権限が必要）

```bash
npm run ops -- stats                      # データ件数（イベント・ルーム・メンバー・回答）
npm run ops -- delete-test-data           # タイトルが [smoke] で始まるルーム・イベントを削除（スモークテストのデータ）
npm run ops -- delete-test-data "[test]"  # 別の接頭辞を指定
npm run ops -- delete-room <roomId>       # ルーム（コミュニティ）を1つ削除。roomId は URL の /r/<roomId>/ の部分
npm run ops -- delete-event <eventId>     # イベントと配下のコミュニティを削除。eventId は URL の /e/<eventId>/ の部分
npm run ops -- reset-all                  # 全データを削除（公開前の初期化用）。DELETE ALL DATA と入力が必要
```

- 削除系は実行前に確認を求めます（`--yes` で省略。`reset-all` の合言葉は省略できません）。
- これらは Lambda を直接呼び出す運用者専用の操作で、インターネット（CloudFront）からは呼べません。
- 削除したデータは戻せません。RDS の自動バックアップ（7日）からの復元は、DB 全体を過去の時点に戻す操作になります（下記「DB の復元」）。

## 秘密情報

| 値 | 保管場所 | 変更してよいか |
| --- | --- | --- |
| トークン暗号鍵 `TOKEN_ENC_KEY` | Terraform state / Lambda 環境変数 | **変更しない**。変えると未使用の招待URLが管理画面に出せなくなる |
| DB パスワード | Terraform state / Lambda 環境変数 | 変更可（下記） |
| オリジン検証ヘッダーの値 | Terraform state / Lambda 環境変数 / CloudFront | 変更可（下記） |

```bash
cd infra/terraform
# DB パスワードの変更（RDS と Lambda の両方が更新される。数十秒エラーになり得る）
terraform apply -replace=random_password.db
# オリジン検証値の変更（CloudFront の反映まで数分 404 になり得る）
terraform apply -replace=random_password.origin_verify
```

## 障害対応の目安

| 症状 | 確認すること |
| --- | --- |
| 画面が開かない | CloudFront の状態、S3 に `index.html` があるか（`aws s3 ls s3://himitsu-prod-web-<ID>/`） |
| 画面は開くが「エラーが発生しました」 | Lambda のログ。`Task timed out` なら DB の状態 |
| 「Join if は現在停止しています」と出る | `database_enabled = false` で停止中（下記「停止と再開」） |
| しばらく使われた後の最初の表示が十数秒遅い | DB が一時停止から再開している（設計どおり） |
| 全員に 429 が出る | 回数制限。同じ接続元から大量アクセスがないかログを確認 |
| 「ページが見つかりません」と問い合わせ | 招待URLの再発行・メンバー削除・ルームの自動削除のいずれか。管理側で再発行してもらう |
| 費用が想定より高い | Cost Explorer でタグ `Project=himitsu-shukketsu` を絞り込み。RDS 以外が増えていないか |

## 停止と再開（費用を止める）

DB は Aurora PostgreSQL Serverless v2 で、使われていない状態が5分続くと自動で一時停止します（停止中は計算の料金がかからない）。
それでもデータの保存料などは残るので、長く使わない期間は DB ごと削除して止められます。

| 状態 | 画面 | API | 月額の目安 |
| --- | --- | --- | --- |
| 動作中（`database_enabled = true`） | 使える | 使える。一時停止後の最初のアクセスは十数秒待つ | 使った時間 × 0.075 USD/時間 ＋ データ量 × 0.12 USD/GB |
| 停止中（`database_enabled = false`、既定） | 開ける | 503「Join if は現在停止しています」 | ほぼ 0（最終スナップショットの保存料のみ） |

### 停止する

```bash
cd infra/terraform
terraform apply -var db_deletion_protection=false   # 1. 削除保護を外す（terraform.tfvars は database_enabled = true のまま）
# 2. terraform.tfvars の database_enabled を false に変える（または行を消す）
terraform apply                                     # 3. DB を削除（最終スナップショット himitsu-prod-aurora-final が残る）
```

同じ名前の最終スナップショットが既にあると削除に失敗します。古いものを消すか名前を変えてから実行してください。

### 再開する

`infra/terraform/terraform.tfvars` に次を書き、`npm run release` を実行します（DB の作成に10〜20分かかります）。

```hcl
database_enabled = true
# データを戻す場合だけ。空なら空の DB で始まる
db_restore_snapshot_identifier = "arn:aws:rds:ap-northeast-1:<アカウントID>:snapshot:himitsu-prod-db-final"
```

- 2026-12-09 に旧 RDS（db.t4g.micro）を削除した際のスナップショットは `himitsu-prod-db-final`（PostgreSQL 17.9）です。RDS のスナップショットから Aurora を作る手順は、まだ実際には試していません（未検証）。失敗した場合は空の DB で始め、必要なら RDS として一度復元してからデータを移してください。
- トークンの暗号化キー（`random_bytes.token_enc_key`）は停止中も残しているので、スナップショットから戻せば以前の招待URLもそのまま使えます。
- 再開後は `-var` を付けない `terraform apply` で既定値（停止）に戻らないよう、必ず `terraform.tfvars` に書いてください。

## DB の復元（障害時）

Aurora の自動バックアップ（7日）から、指定日時の状態を **別クラスターとして** 復元できます（元のクラスターはそのまま残ります）。

```bash
aws rds restore-db-cluster-to-point-in-time \
  --source-db-cluster-identifier himitsu-prod-aurora \
  --db-cluster-identifier himitsu-prod-aurora-restored \
  --restore-to-time 2026-11-20T03:00:00Z \
  --db-subnet-group-name himitsu-prod-db \
  --vpc-security-group-ids <himitsu-prod-db の SG ID> \
  --serverless-v2-scaling-configuration MinCapacity=0,MaxCapacity=1
```

復元したクラスターには別途インスタンス（`db.serverless`）の追加が必要です。切り替えは Terraform の管理対象の入れ替えを伴うため、実施前に手順を検証してください（未検証）。

## 環境の削除

```bash
cd infra/terraform
terraform apply   -var db_deletion_protection=false   # 削除保護を外す（DB がある場合）
terraform destroy -var db_deletion_protection=false   # 最終スナップショット himitsu-prod-aurora-final が残る
```

最終スナップショットにはデータ量に応じた保存料がかかります。不要なら RDS コンソールから削除してください。
`destroy` はトークンの暗号化キーも消すので、スナップショットから戻しても以前の招待URLは使えなくなります。費用を止めるだけなら上の「停止と再開」を使ってください。
Terraform で作成した全リソース（ロググループ・S3 の中身を含む）が削除されます。
