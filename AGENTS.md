# agokit Theater 開発入口

必要な行だけを選び、関連する契約と変更対象から読む。Phase と到達点は docs/roadmap.md、原要求と現行仕様の差は ARCHITECTURE.md で確認する。

|領域|入口|責務|
|---|---|---|
|Director|director/README.md、organizations/director/|抽出、生成WF、脚本作成と検収|
|Backend|backend/server.mjs|ローカル配信と更新検出|
|Frontend|frontend/App.tsx|案件選択、再生時計、履歴、ワークフロー|
|3D|frontend/Office.tsx|オフィス・人物・移動と状態表現|
|共通|contracts/|スキーマと参照整合検査|

- 各領域が設計・実装・試験を担当。初版は Codex が単独担当。独立監査時は原要求、対象差分、契約、試験結果を照合する。
- pnpm test と pnpm build を行う。UI変更では pnpm smoke も実施。手順は tests/smoke.mjs を参照。
- 認証情報、実記録、稼働中の組織・台帳、個人設定をコミットしない。テストには合成記録を使う。WFの異常時は再実行・復旧せず報告する。
