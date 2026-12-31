# agokit Theater 開発入口

必要な行だけを選び、関連する契約と変更対象から読む。Phase と到達点は docs/roadmap.md、原要求と現行仕様の差は ARCHITECTURE.md で確認する。

|領域と入口|変更範囲|試験|
|---|---|---|
|[Director開発](director/README.md)|director/、organizations/director/、catalog/|tests/director_tests/|
|[Backend](backend/README.md)|backend/|tests/backend/|
|[Frontend](frontend/README.md)|frontend/ 直下の画面・再生・配色|tests/frontend/|
|[3D](frontend/3d/README.md)|frontend/3d/ の人物・空間・移動・吹き出し|tests/3d/|
|[アーキテクト](contracts/README.md)|contracts/、共通設定、全体設計、統合|tests/contracts/、tests/fixtures.mjs、tests/integration/|

- アーキテクトが変更対象と依存関係を決める。共通仕様の変更は先に共有し、領域ごとにブランチと作業ツリーを分ける。担当外ファイルの変更が必要なら分担を調整する。
- 各担当が設計・実装・試験を行い、領域別の監査で指摘された箇所を修正する。アーキテクトが合格した変更を統合し、統合監査担当が原要求・差分・契約・試験結果を照合する。
- 統合時は `pnpm test`、`python -B -m unittest discover -s tests`、`pnpm build` を行う。UI変更ではビルド後に `pnpm smoke` も実施。手順は [結合試験](tests/integration/smoke.mjs) を参照。
- 認証情報、実記録、稼働中の組織・台帳、個人設定をコミットしない。テストには合成記録を使う。WFの異常時は再実行・復旧せず報告する。
