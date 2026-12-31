# Frontend の保守

- [App.tsx](App.tsx) が案件と版の選択、履歴、人物設定、ワークフロー、画面操作を受け持つ。[style.css](style.css) は画面全体とHUDのスタイルを管理する。
- [playback.ts](playback.ts) は版の索引、再生位置、早送りと空白スキップを扱う。再生操作から生成WFを起動しない。
- [palette.ts](palette.ts) の配役色を画面と [3D](3d/README.md) で共有する。配役や台本の型は [共通契約](../contracts/README.md) を参照する。

ルートで `node --test tests/frontend/playback.test.mjs` を実行する。画面を変更した場合は `pnpm build` の後に `pnpm smoke` でPC・スマホ幅の操作も確認する。
