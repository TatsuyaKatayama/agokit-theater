# 3Dオフィスの保守

- [stage.ts](stage.ts) は台本と再生位置から人物の位置、向き、発話、移動を計算する。シークしても同じ時刻に同じ姿勢を再現する。
- [Office.tsx](Office.tsx) は人物・カメラ・名前・吹き出しと2D代替表示を扱う。専用スタイルは [office.css](office.css) に置く。
- [world.ts](world.ts) が部屋とアバターを組み立て、[Effects.tsx](Effects.tsx) が人物の周囲の演出を描く。

新しい演出IDは [カタログ](../../catalog/README.md) と [台本型](../../contracts/scenario.ts) にも関係する。移動先の決定は [Director開発](../../director/actions.py)、再生時計は [Frontend](../playback.ts) の担当。

ルートで `node --test tests/3d/stage.test.mjs` を実行する。描画変更時は `pnpm build` の後に `pnpm smoke` で表示を確認する。
