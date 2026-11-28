# 臨床計算ツール（スマートフォン版）

Excelブック「臨床計算ツール_ver20261128」の11シート（一般・栄養・尿化学・血液ガス・L-dopa換算・薬剤投与日・ALSFRS-R・SARA・薬剤流量・脳梗塞・力価換算）を、ホーム画面に追加して使えるWebアプリ（PWA）にしたものです。一度開けば圏外でも動きます。入力内容は端末外へ送信されません。

## 公開手順（GitHub Pages）
1. GitHub で新しいリポジトリを作成（例：`clinical-calc`、Public）
2. 「Add file → Upload files」で、このフォルダのファイルをすべてアップロードして Commit
3. Settings → Pages → Source を「Deploy from a branch」、Branch を `main` / `(root)` にして Save
4. 数分後に `https://<ユーザー名>.github.io/clinical-calc/` で開ける
5. iPhone は Safari の共有ボタン →「ホーム画面に追加」、Android は Chrome のメニュー →「ホーム画面に追加」

## ファイル
- `data.js`：製剤・薬剤・レジメンなどのマスタ（Excelの設定欄と同じ。ここを編集すればリストが変わる）
- `calc.js`：計算式（Excelの数式を移植）
- `app.js`：画面
- `style.css`：配色（パステル形式）
- `sw.js`：オフライン用。**ファイルを更新したら `VERSION` の文字列を変える**（変えないと古い版が残ることがある）

## 注意
- 係数・判定基準は各画面下の「⚙ 設定」で変更でき、その端末に保存されます。
- ALSFRS-R・SARA の評価はその端末（ブラウザ）内にのみ保存されます。患者さんを切り替えるときは「すべて消去」。
- 計算結果は臨床判断の補助です。
