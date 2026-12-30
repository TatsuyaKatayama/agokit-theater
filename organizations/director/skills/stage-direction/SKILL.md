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

移動の演出は各場面の cue に記す。IDは cast から選ぶ。相談・指示は {"kind":"visit","visitor":"secretary","target":"architect"} のように訪問者と相手を指定。回答時も訪問者を変えず actor だけを切り替える。会議は {"kind":"meeting","participants":["architect","engineer"]} に発言者を含めた該当者だけを指定。秘書がオーナーへ報告する場面は actor が secretary のとき {"kind":"owner"}。移動先や参加者の根拠がなければ cue を省略する。承認待ちを承認済みとして演出しない。

- 前工程の成果を使うときは前担当が「監査、よろしくお願いします」と直接依頼する演出にできる。visit に sourceEvent を追加し、採用済みの先行場面か previous_events の成果イベントIDを指定。visitor はその agent（cast にない場合は演出上の actor）。返答時も同じ cue を使う。時系列だけで関連付けない。
- 監査担当の判定は {"kind":"review"}。合格・差戻しは記録の branch が pass・revise の場合だけ。判定を cue に書かない。
- 並列分担は {"kind":"distribute","assignments":[{"actor":"architect","task":"設計確認"},{"actor":"engineer","task":"入力試験"}]}。依頼者以外の異なる2〜3人、各12文字以内。
- 振り返りは {"kind":"retrospective","participants":["architect","engineer"],"keep":"並列試験","problem":"確認が遅い","try":"設計時に確認"}。発言者を含め各項目18文字以内。記録に根拠のない担当や改善内容は補わず cue を省略。
