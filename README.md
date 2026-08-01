# Bugsy

SNS に長居するほど、ドット絵の虫が画面に湧いてくる Chrome 拡張（Manifest V3）。

- サイトを開いた瞬間から 1 匹いる
- そこから指数カーブで増え、5 分で最大 100 匹に達する
  （速さは 30 秒〜5 分、上限は 5〜1000 匹の範囲で設定できる）
- 虫はクリックで潰せる。ただし 1 匹潰すと 2 匹湧く
- カーソルが近づくと逃げる（周辺視野で動くものが一番気になる）
- タブを離れて 30 秒で滞在時間がリセットされる。これが唯一の報酬
- 同じ日に再訪すると、虫が出てくるのが前倒しになる
- 虫が苦手な人向けに「彩度が落ちるだけ」のテーマも用意

UI は英語。組み込みの対象サイトは以下の 8 サービス:

X (Twitter) / YouTube / Instagram / TikTok / Facebook / Reddit / Threads / LinkedIn

manifest の `host_permissions` もこの 8 サービスだけに絞ってあるので、
インストール時に「すべてのサイトのデータを読み取り、変更する」という警告は出ない。

それ以外のサイトは設定ページの「Your own sites」から自由に追加できる。
追加時に `optional_host_permissions` からそのドメインぶんだけ Chrome の許可ダイアログが出て、
許可されたら `chrome.scripting.registerContentScripts` で content script を動的登録する。
Remove すると `chrome.permissions.remove` で権限も返す。

## 開発用インストール

1. Chrome で `chrome://extensions` を開く
2. 右上の「デベロッパーモード」をオンにする
3. 「パッケージ化されていない拡張機能を読み込む」でこのフォルダを選ぶ

## ストアへの提出

```bash
./scripts/build.sh
```

`dist/bugsy-<version>.zip` ができる。`dev/` や `store/` は入らない。
提出時に貼るテキスト（説明文、権限の理由、プライバシー宣言）は
[store/listing.md](store/listing.md) に全部そろえてある。

版を上げるたびに `manifest.json` の `version` を必ず上げること。
同じバージョン番号は再アップロードできない。

## 構成

| ファイル | 役割 |
|---|---|
| `manifest.json` | MV3 の定義。対象サイトはここと `common.js` の両方にある |
| `src/common.js` | 対応サービス一覧、設定のデフォルト、共通処理 |
| `src/background.js` | service worker。サイトごとの連続滞在秒数を管理する唯一の場所 |
| `src/content.js` | closed shadow DOM の canvas 1 枚に虫を全部描く |
| `src/options.html` / `options.js` | 設定ページ |
| `src/popup.html` / `popup.js` | ツールバーのポップアップ |
| `dev/preview.html` | 拡張を読み込まずに虫の挙動だけ確認する |
| `dev/ui.html` | 拡張を読み込まずに設定 / ポップアップの見た目を確認する |
| `scripts/build.sh` | ストア提出用 zip を作る |

**組み込みの**対象サイトを増やすときは **`manifest.json` の 2 箇所（`host_permissions` と
`content_scripts.matches`）と `src/common.js` の `SUPPORTED`** の 3 箇所を揃える。
片方だけだと、設定画面には出るのに動かない、という状態になる。
（ユーザーが自分で足すぶんには、この作業は不要）

## 設計上のポイント

**エスカレーションのカーブ** — content / popup / options の 3 箇所から同じ答えが要るので、
`common.js` の `bugsAt()` 1 つに寄せてある。ここを直せば 3 画面とも揃う。

**時間の数え方** — MV3 の service worker は数十秒で寝るので `setInterval` では数えられない。
content script が 1 秒ごとに tick を送り、background がそれを積算して
`chrome.storage.session` に書き戻す。SW が寝ても復元できる。

**描画** — 虫の数だけ DOM 要素を作らない。スプライトを起動時に
オフスクリーン canvas へ 4 サイズ × 4 脚位相ぶん焼いておき、
毎フレームは `drawImage` を回すだけ。1 匹ごとの `save`/`restore` もやめて
変換行列を直接差し替えている（実測で約 1.8 倍速い）。
1000 匹でも 1 フレーム 1ms 前後で、60fps の予算 16.7ms に対して十分余裕がある。

**湧かせ方** — 少ないうちは画面の端から歩いて入ってくる。ただし匹数の多い設定だと
端から歩かせている間ずっとふちだけ真っ黒で中央が空くので、40 匹を超えたら
画面内に直接湧かせるように切り替えている。

**クリックの扱い** — オーバーレイは `pointer-events: none` なのでページ操作は妨げない。
代わりに window のキャプチャフェーズで `pointerdown` を見て、
虫に当たった時だけ潰してイベントを止める。当たらなければページにそのまま流れる。

**虫の散らばり** — へりで生まれた虫をランダムウォークさせると端に溜まって
中央が空く。各虫に画面内のランダムな目的地を持たせて弱く引っ張っている。

**背景タブ対策** — バックグラウンドで開かれたタブでは `document_idle` の時点で
`innerWidth` が 0 のことがある。0 のまま走らせると虫が左上に固まるので、
寸法が取れるまでフレームをスキップし、毎フレーム変化を見て resize する。

**全画面** — `fullscreenchange` を拾ってオーバーレイを全画面要素の中へ移す。
ただし `<video>` を直接全画面にするサイトでは子要素を持てないので諦める。

## 開発

拡張を読み込まずに挙動だけ見たいとき:

```bash
python3 -m http.server 8765
```

- `http://localhost:8765/dev/preview.html` — 虫の挙動。スライダーで滞在時間を前後させられる
- `http://localhost:8765/dev/ui.html` — 設定ページ
- `http://localhost:8765/dev/ui.html?popup` — ポップアップ

`preview.html` はコンソールから設定を差し替えられる:

```js
OVERRIDES = { fleeFromCursor: false, maxBugs: 120, rampSeconds: 60 }
seconds = 300
__bugsy()   // 内部状態を覗く
```

`__bugsy()` はプレビューページが `BUGSY_PREVIEW` を立てた時だけ生える。
拡張として動くときは isolated world なのでページ側からは立てられない。
