# Bugsy

![Bugsy: SNS をブロックはしない。ただ、居続けるのを不快にするだけ](store/cover.png)

[English](README.md) | 日本語

SNS に長く居座るほど、ページがじわじわとピクセルアートの虫で埋まっていく Chrome 拡張機能（Manifest V3）で、[Chrome ウェブストアで公開中](https://chromewebstore.google.com/detail/gbnomkgomelchbkogcidafkkehonhmlo)です。

![X をスクロールして 5 分経ったところ](store/screenshots/01-feed.png)

何もブロックはしません。ただ、居続けるのを不快にするだけです。

- 監視対象のサイトを開いた瞬間から、もう 1 匹いる
- 群れは加速度的に増え、5 分で 100 匹に達する
  （増える速さは 30 秒〜5 分、上限は 5〜1000 匹の範囲で調整できる）
- 虫は潰せる。ただし死骸 1 つから 2 匹が孵る
- カーソルから逃げる。視界の端で動くものこそ、いちばん無視しにくいから
- タブを 30 秒離れるとタイマーがリセットされる。そのリセットだけが唯一のご褒美
- 同じ日のうちに戻ってきてもリセットされない。再訪するほど途中から始まる
- 虫を見たくない人向けに、代わりにページの色を抜いていく静かなモードもある
- 組み込みの 8 サイト以外に自分のサイトを追加したり、虫の色を変えたり、どのサイトに時間を使ったかをサイト別に見たりできる

すべての機能が無料です。有料プランもアカウントも追跡もありません。Bugsy で時間を取り戻せたと思ったら、[Ko-fi で応援](https://ko-fi.com/koki25ando)してもらえると嬉しいです。

UI は英語です。標準で対応しているのは次の 8 サービスです。

X (Twitter) / YouTube / Instagram / TikTok / Facebook / Reddit / Threads / LinkedIn

manifest の `host_permissions` はこれらに限定しているので、Bugsy をインストールしても「すべてのウェブサイト上にある自分のデータの読み取りと変更」という警告は出ません。

それ以外のサイトは、設定ページの「Your own sites」から追加できます。追加すると `optional_host_permissions` 経由でそのオリジン 1 つだけについて Chrome 自身の権限ダイアログが表示され、許可されると `chrome.scripting.registerContentScripts` で content script が登録されます。サイトを削除すると `chrome.permissions.remove` を呼び、権限をそのまま返却します。

## インストール

[Chrome ウェブストア](https://chromewebstore.google.com/detail/gbnomkgomelchbkogcidafkkehonhmlo)からインストールできます。

## 開発用にインストールする

1. `chrome://extensions` を開く
2. 「デベロッパー モード」をオンにする
3. 「パッケージ化されていない拡張機能を読み込む」を選び、このフォルダを選択する

## Chrome ウェブストアに公開する

```bash
./scripts/build.sh
```

`dev/` と `store/` を除いた `dist/bugsy-<version>.zip` が生成されます。デベロッパー ダッシュボードで求められる文言（説明文、権限の正当性の説明、プライバシーに関する申告）はすべて [store/listing.md](store/listing.md) にまとめてあります。

アップロードのたびに `manifest.json` の `version` を上げてください。ストアは同じバージョン番号を 2 回受け付けません。

スクリーンショットは、ぴったり 1280x800 か 640x400 でないとアップロード時に弾かれます。Retina で撮ったものはその 2 倍のサイズなので、そのままでは通りません。

```bash
python3 scripts/make-screenshot.py raw.png store/screenshots/01-feed.png \
  --crop-top 46 --mask 88,735,135,58
```

`--crop-top` は上部のブラウザのクロームを切り落とし、`--mask` はアカウント名などの領域をモザイクにします。マスクは縮小のあとに適用するので、元の文字が縮小を生き延びて再び読めてしまうことはありません。

## 構成

| ファイル | 役割 |
|---|---|
| `manifest.json` | MV3 の定義。組み込みサイトはここ *と* `common.js` の両方にある |
| `src/common.js` | 対応サービス、デフォルト設定、共通ヘルパー |
| `src/background.js` | Service Worker。サイトごとの経過時間を管理する唯一の場所 |
| `src/content.js` | closed shadow root 内の 1 枚の canvas にすべての虫を描く |
| `src/options.html` / `options.js` | 設定ページ |
| `src/popup.html` / `popup.js` | ツールバーのポップアップ |
| `dev/preview.html` | 拡張機能を読み込まずに虫のシミュレーションを動かす |
| `dev/ui.html` | 拡張機能を読み込まずに設定ページとポップアップを表示する |
| `dev/store-shot.html` | ストア用スクリーンショットを撮る架空のフィード |
| `scripts/build.sh` | ストア用 zip をビルドする |
| `scripts/make-screenshot.py` | 撮影した画像をストア用の 1280x800 に変換する |
| `scripts/store-screenshots.sh` | ストア用スクリーンショットを撮り直す（`scripts/cdp-shot.js` を使う） |
| `store/listing.md` | ストアのダッシュボードに貼り付ける文言一式 |
| `store/kofi-gallery/` | Ko-fi のギャラリーに載せている 1200x1200 の画像6枚 |

**組み込み**サイトを追加するときは、`manifest.json` の `host_permissions` と `content_scripts.matches`、そして `src/common.js` の `SUPPORTED` の 3 箇所を揃えて編集します。1 つでも漏れると、設定ページには表示されるのにそのサイトでは何も起きない、という状態になります。（ユーザーが自分で追加するサイトには、この作業は不要です。）

## 設計メモ

**スプライトは色を持っている** — 虫のスプライトはパレットを焼き込んだ canvas なので、色を変えるには 16 枚すべてを焼き直す必要があります。`buildSprites()` は毎フレーム呼ばれますが、最初にパレットのキーを比較し、色が実際に変わったときだけ処理します。

**エスカレーションのカーブ** — content script、ポップアップ、設定ページのすべてが同じ答えを必要とするので、`common.js` の `bugsAt()` 1 箇所にだけ置いています。そこを変えれば 3 つとも揃います。

**時間の数え方** — MV3 の Service Worker は数十秒で眠るので、`setInterval` では数えられません。content script が毎秒 tick を送り、Service Worker がそれを積算して `chrome.storage.session` に書き戻します。こちらは Worker が眠っても消えません。

**統計の書き込みはバッファする** — 1 秒ごとの tick のたびにストレージへ書くのはさすがに多すぎるので、日ごとの合計はメモリに溜めて 10 秒ごとに書き出します。読み込み中の promise は共有しています。2 つの tick が同時に空のストアを読みにいくと、それぞれが相手の加算を上書きしてしまうためです。

**描画** — 虫 1 匹ごとの DOM 要素はありません。スプライトは起動時に 4 サイズ × 4 つの脚の位相でオフスクリーン canvas に焼き込み、各フレームは `drawImage` 呼び出しだけで済みます。虫ごとの `save`/`restore` は避け、変換行列を直接設定しています。計測すると約 1.8 倍速くなりました。1000 匹いても 1 フレームあたり約 1ms で、60fps の予算 16.7ms に対して十分に収まります。

**虫の出現位置** — 数が少ないうちは画面の端から歩いて入ってくるのがいちばん自然に見えます。ただ上限が大きいと、歩いて入ってくるまでのあいだ縁だけが真っ黒で中央が空っぽになるので、40 匹を超えたらビューポートの中に直接出現させています。

**クリックの扱い** — オーバーレイは `pointer-events: none` なので、ページの邪魔はしません。代わりに window にキャプチャフェーズの `pointerdown` リスナーを置いて当たり判定をし、カーソルの下に虫が実際にいたときだけイベントを握りつぶします。それ以外はそのまま通します。

**虫を散らばらせる** — 端で生まれた虫が純粋なランダムウォークをすると、縁に溜まって中央が空になります。そこで 1 匹ずつビューポート内のランダムな目的地を持たせ、そちらへ弱く誘導しています。

**バックグラウンドのタブ** — バックグラウンドで開かれたタブは、`document_idle` の時点でも `innerWidth` が 0 のことがあります。その値のまま動かすとすべての虫が左上の隅に固まるので、実際のサイズが取れるまでフレームをスキップし、変化はフレームごとに拾っています。

**フルスクリーン** — `fullscreenchange` でオーバーレイをフルスクリーン要素の中に移します。素の `<video>` をフルスクリーンにするサイトはどうにもなりません。video 要素は子要素を持てないためです。

## 開発

拡張機能を読み込まずに挙動を試すには:

```bash
python3 -m http.server 8765
```

- `http://localhost:8765/dev/preview.html` — 虫のシミュレーション。経過時間を前後にスクラブできるスライダー付き
- `http://localhost:8765/dev/ui.html` — 設定ページ
- `http://localhost:8765/dev/ui.html?popup` — ポップアップ

`preview.html` はコンソールから操作できます。

```js
OVERRIDES = { fleeFromCursor: false, maxBugs: 120, rampSeconds: 60 }
seconds = 300
__bugsy()   // 内部状態を確認する
```

`__bugsy()` が存在するのは、プレビューページが `BUGSY_PREVIEW` を立てたときだけです。本物の拡張機能として動いているときは content script が isolated world にいるので、どのページもこのフラグを立てられません。

## 応援

Bugsy は無料で、これからも無料です。続けていくのを応援してもらえる場合は:

- [Ko-fi](https://ko-fi.com/koki25ando) — 1 回きりのコーヒー代。アカウントは不要です
- [GitHub Sponsors](https://github.com/sponsors/koki25ando) — GitHub アカウントがあれば、1 回きりでも毎月でも

## ライセンス

MIT
