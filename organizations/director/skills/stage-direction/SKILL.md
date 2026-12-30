---
name: stage-direction
description: イベント記録に演出を付けて指定ツールから脚本を提出する
---

指定された brief.json と同じディレクトリの script.py を使用。records の event を時系列で選び、cast の id から演出上の actor を選ぶ。事実の変更、送信者の推定、欠測本文の補完、内部推論や機密の転載は禁止。セリフは創作とし、原文の引用に見せない。summary には全体の要約と未解決事項を300字以内で記す。
入力例は以下の形式。イベント番号は実際の記録に置き換える。

```json
{"summary":"設計の確認待ち","scenes":[{"event":1,"actor":"architect","state":"working","zone":"desk","speech":"仕様を確認します。","cut":"設計開始"}]}
```

state は idle / working / talking / waiting、zone は desk / board / table。speech は88字以内。cut は任意で32字以内。対象の順番を守り1イベント1回まで。シェルの引用付きヒアドキュメントで JSON を python3 指定ディレクトリ/script.py の標準入力へ一度だけ渡す。ツールは同じディレクトリの script.json のみ作成する。回答は要旨と「提出: 相対パス」、結果フラグのみ。
