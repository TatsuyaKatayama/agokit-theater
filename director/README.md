# Director の導入と上演

同梱デモはこの設定を必要としない。次の構成は agokit b816a75 系の公開 CLI と、管理側 Node.js 24、KAS 側 Python 3.11 以降を想定した雛形。管理PCとWSLで同じ案件領域を読み書きできる構成に限る。実運用の認証・配布・課金を伴う検証は別途行う。

## 観測と生成

1. agokit init で演出用の別組織を作り、[定義](../organizations/director/)の agents、skills、teams、deployments、workflows を配置する。既存の保守組織を上書きしない。環境に合わせて kiro-wsl ランタイムを別途登録し、モデルとツール権限を確認する。配置は agokit update、受付は agokit start で行う。あらかじめ演出先の案件 screening を用意する。
2. theater.example.json を演出組織直下の theater.local.json にコピー。source は閲覧許可を得た観測先の組織ルート、theater はこのリポジトリのルート、cli と node は管理側の実行ファイルの絶対パス。設定ファイルは信頼する管理者だけが編集する。公開やリポジトリへの追加は禁止。
3. 許可された org、project、job、jobs を記入する。jobs はジョブIDから工程番号（0起点）への明示的な対応表。親と対象の子を列挙する。別の演出は異なるキーと director ID、別のエージェント定義を使う。自組織と対象外のジョブを混ぜない。
4. request.json を演出組織に置き、内容を確認して agokit --json service submit request.json で1件だけ委託する。別の実行には一意の依頼IDを使う。保留・未確認案件の再投入はしない。
5. 出力は workspaces/screening/library。シナリオを閲覧できる利用者にだけ読取を許可する。プレーヤーの起動時に THEATER_LIBRARY にこの専用フォルダの絶対パスを指定する。案件ワークスペース全体を指定しない。フォルダ内の全シナリオをローカルの同一PC上で閲覧できる。

## 何が送られるか

監視WFは対象組織で session history を --project、--after、--limit 40 付きで実行する。本文を要求しない。選択範囲の記録からイベントID、ジョブ、種別、時刻、担当、状態などを取り出す。識別子とメタデータもモデルへの送信対象なので、利用許可のあるデータだけを使う。生成できる要約は記録された状態と工程に限られ、業務の詳細な意味は復元できない。

ジョブIDのないWF開始・終了記録は既定で除外する。対応を確認済みの実行に限り、初回設定時に任意の `"runs": {"review-1": 102}` のように run を jobs 内のジョブIDに対応付けると、`jobLink` が `run` の記録として取り込む。監査判定は review の終了記録の branch が pass または revise の場合のみ表示する。実行者は記録の actor、訪問者は演出の visitor として別に保持する。差分間の引き継ぎには前版末尾4場面のID・担当・工程・種別を使い、本文やセリフを再送しない。

- WF は対象がなければモデルを呼ばない。対象があれば標準指示を1回実行。入力は brief.json と作成ツール script.py、提出先は script.json。監視のたびに同じ記録を再送しない。
- Director が脚本を作り、シェルから Python ツールで提出する。ツール本体はWFが案件ディレクトリに用意する。agokit update がプログラムを配布することは前提にしない。
- 管理側の publish.mjs は信頼した取得記録から事実と時間を埋め、契約に合う新しい版だけを公開する。担当の自己申告で事実を置換しない。演出上の人物と記録上の担当は異なり得る。選ばれた場面は最大3,000、登場人物は最大4人、工程は最大20。記録順を優先し同秒の場面は1秒以上離す。
- 同じ director の新しい版では前の場面を保持する。工程・配役の変更時は別の演出キーと director ID を使う。既存の版は上書きしない。
- 観測先は信頼できる環境に限定する。エージェントへの指示だけでOSのアクセスを制限することはできない。

## 定期監視と停止

生成済みの新しい版をWebSocketで通知してHTTPで読み込む。ライブ追従は最新の脚本まで。生のACPを購読しない。再生位置は手動で戻せる。

定期監視には同じ workflow/direct を使う。次の形式で任意の開始時刻と一意な request.id を設定し、利用者の承認範囲で agokit service schedule create 予定ID 予定.json を使う。初期状態では未登録。

```json
{
  "rule": {"kind":"interval","seconds":300,"at":"2030-01-01T00:00:00Z","missed":"skip"},
  "request": {"schema":1,"id":"monitor-001","project":"screening",
    "procedure":"workflow/direct","inputs":{"team":"theater","task":"first-show"}}
}
```

本体がPython WFの正常終了を approval として扱う構成ではサービスが held になり、同じ予定の後続実行は承認まで進まない。無人での連続生成は未検証。会話単位のトリガーを仮定しない。停止・障害時は .theater/ のチェックポイントと pending、ジョブ、出力を照合し、秘書へ報告する。自動復旧・再実行は禁止。
