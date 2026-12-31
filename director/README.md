# Director の導入と上演

## 保守の入口

保守対象は [演出組織の定義とスキル](../organizations/director/)、[生成WF](../organizations/director/workflows/direct.py)、[演出候補](../catalog/README.md) とこのフォルダ。演出を実行するDirectorは別組織に所属する。

- [actions.py](actions.py) が記録を動作へ分解し、[script.py](script.py) が演出差分を検査する。[publish.mjs](publish.mjs) が前版・記録と合成して保存する。
- ルートで `python -B -m unittest discover -s tests/director_tests` と `node --test tests/director_tests/publish.test.mjs` を実行する。演出候補の変更時は [共通契約](../contracts/README.md) の試験も行う。

同梱デモはこの設定を必要としない。agokit 31058e3 以降の担当別セッション継続、管理側 Node.js 24、KAS 側 Python 3.11 以降を使用する。管理PCとWSLで同じ案件領域を読み書きできる構成に限る。

## 観測と生成

1. agokit init で演出用の別組織を作り、[定義](../organizations/director/)の agents、skills、teams、deployments、workflows を配置する。既存の保守組織を上書きしない。環境に合わせて kiro-wsl ランタイムを別途登録し、モデルとツール権限を確認する。配置は agokit update、受付は agokit start で行う。あらかじめ演出先の案件 screening を用意する。
2. theater.example.json を演出組織直下の theater.local.json にコピー。source は閲覧許可を得た観測先の組織ルート、theater はこのリポジトリのルート、cli と node は管理側の実行ファイルの絶対パス。設定ファイルは信頼する管理者だけが編集する。公開やリポジトリへの追加は禁止。
3. 許可された org、project、job、jobs を記入する。jobs はジョブIDから工程番号（0起点）への明示的な対応表。親と対象の子を列挙する。別の演出は異なるキーと director ID、別のエージェント定義を使う。自組織と対象外のジョブを混ぜない。
4. request.json を演出組織に置き、内容を確認して agokit --json service submit request.json で1件だけ委託する。別の実行には一意の依頼IDを使う。保留・未確認案件の再投入はしない。委託後は下記の決裁手順に従う。
5. 出力は workspaces/screening/library。シナリオを閲覧できる利用者にだけ読取を許可する。プレーヤーの起動時に THEATER_LIBRARY にこの専用フォルダの絶対パスを指定する。案件ワークスペース全体を指定しない。フォルダ内の全シナリオをローカルの同一PC上で閲覧できる。

## 何が送られるか

監視WFは session history を --project、--after、--limit 付きで実行する。初期位置 after と終端 until はイベントID。batchSize は1〜40で既定40。1回の生成で対象を含む1ページを扱う。本文は既定で取得しない。excerpts にイベント番号別の確認済み要旨を指定できる。bodyEvents に明示した許可済みイベントに限り、必要時に --body で1件ずつ読み、冒頭を最大220字に絞る。抜粋はモデルと案件領域に渡るため、機密を含む記録は指定しない。protected の本文は扱わない。

ジョブIDのないWF開始・終了記録は既定で除外する。確認済みの実行だけ `"runs": {"review-1": 102}` のように jobs 内のジョブに対応付ける。監査判定は review 終了記録の branch が pass または revise のときのみ表示する。実行者は記録の actor、訪問者は演出の visitor として別に保持する。

## 標準台本と差分演出

- Theater直下で `python -B -m director.render 設定ファイル 演出キー 出力先` を実行すると、指定範囲をモデル抜きで処理し出力先の library に保存する。演出版とは異なる director ID または別の出力先を使う。
- routes は工程番号に対する設定。inputStep は依存先の1工程を指定し、そこに完了応答があるときだけ担当者から手渡す。inputStep と from の指定がなく依存先が1つなら、その工程を使用する。依存先が複数なら引き継ぎ元を推測しない。artifact は資料名。分担の assignments、会議の participants・chair、振り返りの notes は確認できた値のみを設定する。未確認の参加者や分岐は補わない。
- 指示・相談の完了時は、担当者が同じ工程・実行・セッションの依頼元へ報告する。続く依頼がその成果を渡す場合、別の相手なら報告先から次の席に直行し、同じ相手ならその場で依頼する。時間経過の字幕や別場面を挟む場合は一度自席に戻る。監査は合格・差戻しの判定が記録された時点で監査担当が依頼元へ伝える。移動は元のイベントと対応付け、架空の履歴は追加しない。
- 初回のみ目的、配役、人物設定の希望、工程を渡す。workflowFile は対象組織の workflows 直下の Python ファイル名。callLines に工程番号から ctx 呼び出し行への対応を明示すると、その箇所を最大200文字で渡す。ファイルのコードは実行しない。
- 新規の演出版では、Director が初回の提出時に全配役の設定書を作る。任意の設定項目 characters は配役IDごとの希望で、初回入力の characterHints に入る。Director はそれを踏まえ characters に性格 (personality)、口調 (voice)、仕草 (gesture)、セリフ例 (example) を各64文字以内で書く。台本の cast[].profile に保存する。演出上の人格は実際のエージェント定義に影響しない。
- 同じ演出版の更新時は設定書を再提出しない。管理側で前版から継承する。Director は必要なときだけ `python3 script.py --characters 配役ID` で参照できる。別の設定で演出する場合は演出キーと director ID を分ける。設定書のない過去の台本と標準台本も引き続き再生できる。
- [演出カタログ](../catalog/README.md)は初回と変更時に brief.json に含める。通常の継続時は同じセッションの情報を使い、必要時にだけ参照する。
- 台本を更新する場合は同じキーで別の依頼を直列に実行する。前回の内部セッションIDを source に指定し追加アクションだけ渡す。必要時は script.py の --history と --script で前版末尾8場面のメタデータやセリフを選択参照できる。--actions で現在の雛形、--catalog で演出候補、--check で差分の構造を確認する。
- Directorが変更できるのは speech、cut、direction、全体の summary。管理側で元の雛形に差分を適用し、公開前にスキーマと配役を検査する。継続不能・未提出・検査失敗時は pending を残して停止する。

- WF は対象がなければモデルを呼ばない。対象があれば標準指示を1回実行。入力は brief.json と作成ツール script.py、提出先は script.json。監視のたびに同じ記録を再送しない。
- `script.py` は保存前に `--check` と同じ検査を実行する。検査専用の `--check` はファイルを作らない。管理側は依頼前に保持した制約と配役で提出物を再検査し、公開側は事実・前版と合成した台本全体を検査する。
- 項目の制約違反は提出先フォルダの `validation-error.json`、管理側の再検査・公開エラーは `.theater/<演出キー>-<ジョブID>.error.json` を確認する。特定できる場合はイベント番号・項目・指定値または文字数・制約が残る。異常時は pending と前版を保全し、再投入しない。
- Director が脚本を作り、シェルから Python ツールで提出する。ツール本体はWFが案件ディレクトリに用意する。agokit update がプログラムを配布することは前提にしない。
- 管理側の publish.mjs は信頼した取得記録から事実と時間を埋め、契約に合う新しい版だけを公開する。担当の自己申告で事実を置換しない。演出上の人物と記録上の担当は異なり得る。選ばれた場面は最大3,000、登場人物は最大4人、工程は最大20。記録順を優先し同秒の場面は1秒以上離す。
- 同じ director の新しい版では前の場面を保持する。工程・配役の変更時は別の演出キーと director ID を使う。既存の版は上書きしない。
- 観測先は信頼できる環境に限定する。エージェントへの指示だけでOSのアクセスを制限することはできない。

## 台本の検収と決裁

1. 秘書が起案する direct WF は、Director の指示結果・提出先・内容を照合し、前版と合成した台本全体を保存せずに検査する。合格時に限り `ctx.review()` で今回の指示の子ジョブを採用する。判定範囲は演出用の提出物に限る。観測元の案件には決裁を記録しない。
2. 子の決裁が completed になってから台本を保存し、取得位置を更新する。決裁未完了・異常時は pending を残し停止する。決裁済みでも保存に失敗した場合は公開状況と台帳を個別に照合し、再投入しない。
3. 親の採否は秘書が決める。`agokit --json service show <依頼ID>` で親IDを取得し、`agokit --json job show <親ID>` の decision_guidance.next_jobs、blockers を確認する。候補の decision_policy・votes と台本、取得位置、pending の有無を照合する。子が未決裁の場合は理由を調べる。候補が空なら決裁を繰り返さない。
4. 親が候補で受入条件を満たしたら `agokit workflow decide <親ID> accept --by secretary --reason "検収結果"` を実行し、親を再照会する。サービスに held が残っている場合も、完了済みジョブの再開や再委託は行わない。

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
