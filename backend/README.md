# Backend の保守

[server.mjs](server.mjs) は台本保管庫を読み取り、検証済みの版をブラウザーへ配信する。台本の生成・保存は [Director開発](../director/README.md) が担当する。

- `scanLibrary` は変更された版を [共通契約](../contracts/README.md) で検証する。検査に失敗したら直前の正常な一覧を維持する。
- `GET /api/shows` は一覧用の Entry、`GET /api/shows/<id>` は選択した Show を返す。`/updates` は WebSocket で一覧の更新を通知する。
- 標準サーバーはループバック限定。保管庫外のファイル、会話本文、管理DBを配信対象に含めない。

ルートで `node --test tests/backend/server.test.mjs` を実行する。一時保管庫で公開通知、読み取り制限、版の追加・置換・削除を確認できる。
