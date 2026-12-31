# 共通契約と統合

アーキテクトが領域間の変更を調整する。台本の項目や上限を変えるときは、次の対応を確認する。

1. [scenario.schema.json](scenario.schema.json) で公開可能な構造と制約を定義する。演出候補は [カタログ](../catalog/README.md) を参照する。
2. [check.mjs](check.mjs) で配役、工程、時系列、引き継ぎ元の参照を検査する。公開と配信の両方がこの検査を使う。
3. [scenario.ts](scenario.ts) は画面と3Dが共有する型を定義する。新しい項目を導入するときは既存台本の読み込みと差分生成も確認する。

ルートで `node --test "tests/contracts/*.test.mjs"` と `pnpm build` を実行する。提出と公開の制約を変えた場合は [Directorの試験](../director/README.md) も行う。全領域の統合手順は [開発入口](../AGENTS.md) を参照する。
