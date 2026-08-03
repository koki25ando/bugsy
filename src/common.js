/* Bugsy — 設定のデフォルトと共通ユーティリティ。
   background / content / options / popup の全コンテキストから読める
   クラシックスクリプトとして書いてある（self に生やすだけ）。 */
(function (root) {
  'use strict';

  /* manifest の host_permissions と 1 対 1 で対応するサービス一覧。
     ここに無いドメインでは content script がそもそも動かないので、
     設定画面はこの一覧からのチェックボックスにしてある。 */
  var SUPPORTED = [
    { id: 'x', label: 'X (Twitter)', domains: ['x.com', 'twitter.com'] },
    { id: 'youtube', label: 'YouTube', domains: ['youtube.com'] },
    { id: 'instagram', label: 'Instagram', domains: ['instagram.com'] },
    { id: 'tiktok', label: 'TikTok', domains: ['tiktok.com'] },
    { id: 'facebook', label: 'Facebook', domains: ['facebook.com'] },
    { id: 'reddit', label: 'Reddit', domains: ['reddit.com'] },
    { id: 'threads', label: 'Threads', domains: ['threads.com', 'threads.net'] },
    { id: 'linkedin', label: 'LinkedIn', domains: ['linkedin.com'] }
  ];

  var ALL_DOMAINS = SUPPORTED.reduce(function (acc, s) {
    return acc.concat(s.domains);
  }, []);

  /* Pro の売り方。値段を変えるときはここだけ直せば設定画面の表示も揃う。
     BUY_URL が空のあいだは購入ボタンを出さない（リンク先が無いボタンを
     押させないため）。Stripe の Payment Link を作ったらここに貼る。 */
  var PRO_PRICE = '$9';
  var PRO_TAGLINE = 'one-off, yours forever';
  var BUY_URL = 'https://buy.stripe.com/7sY5kF1OF57EcE7cScdIA00';

  var PRO_FEATURES = [
    'Watch sites of your own, beyond the eight built in',
    'Recolour the swarm',
    'See where your time actually went, per site and per day'
  ];

  var DEFAULTS = {
    enabled: true,

    // 有効にしている組み込みドメイン。サブドメインは自動でマッチする
    sites: ALL_DOMAINS.slice(),

    // ユーザーが自分で足したドメイン。追加時に optional_host_permissions を
    // 個別に要求し、content script を動的登録する（Pro 機能）
    customSites: [],

    // 虫の色（Pro）。無料版は常にこの既定値
    bugColor: '#17171b',

    // Pro ライセンスキー。空なら無料版。検証は src/license.js
    licenseKey: '',

    theme: 'bugs', // 'bugs' | 'grayscale' | 'both'

    rampSeconds: 300, // 1 匹から最大匹数に達するまでの秒数。これが「増える速さ」
    maxBugs: 100,
    awayResetSeconds: 30, // このサイトから離れてこの秒数で滞在時間がリセット

    squashable: true, // クリックで潰せる
    squashSpawns: 2, // 1匹潰すと湧く数
    fleeFromCursor: true, // カーソルから逃げる

    visitBoost: true, // 同日の再訪でスタート地点が前倒しになる
    visitBoostSeconds: 60, // 再訪1回あたりの前倒し秒数（最大 grace + ramp/3）

    respectReducedMotion: true
  };

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  /* エスカレーションのカーブ。content / popup / options の 3 箇所から
     同じ答えが要るので、定義はここ 1 つに寄せてある。
     滞在 0 秒でいきなり 1 匹。そこから rampSeconds かけて maxBugs まで。
     指数を 1 より大きくしているのは、最初はゆっくり、後半で一気に増やすため。 */
  var CURVE_EXP = 1.8;

  function progressAt(seconds, settings) {
    return clamp(seconds / settings.rampSeconds, 0, 1);
  }

  function bugsAt(seconds, settings) {
    var u = progressAt(seconds, settings);
    return Math.max(1, Math.round(1 + (settings.maxBugs - 1) * Math.pow(u, CURVE_EXP)));
  }

  /** 'www.youtube.com' が 'youtube.com' にマッチするか（ラベル境界で判定） */
  function hostMatches(hostname, pattern) {
    if (!hostname || !pattern) return false;
    var h = String(hostname).toLowerCase().replace(/\.$/, '');
    var p = String(pattern).toLowerCase().trim().replace(/^\*\./, '').replace(/\/.*$/, '');
    if (!p) return false;
    return h === p || h.endsWith('.' + p);
  }

  function matchesAny(hostname, patterns) {
    if (!patterns) return false;
    for (var i = 0; i < patterns.length; i++) {
      if (hostMatches(hostname, patterns[i])) return patterns[i];
    }
    return false;
  }

  /* ---- 虫の色 -----------------------------------------------------------
     指定されるのは胴体の色 1 つだけ。甲羅のハイライトと脚はそこから導き、
     フチの色は明度で白黒を切り替える。白い虫に白フチを描いても
     暗いページで見えないため。 */

  var HEX = /^#[0-9a-f]{6}$/i;

  function parseHex(hex) {
    var h = String(hex || '').trim();
    if (!HEX.test(h)) return null;
    return [
      parseInt(h.slice(1, 3), 16),
      parseInt(h.slice(3, 5), 16),
      parseInt(h.slice(5, 7), 16)
    ];
  }

  function toHex(rgb) {
    return '#' + rgb.map(function (v) {
      return ('0' + clamp(Math.round(v), 0, 255).toString(16)).slice(-2);
    }).join('');
  }

  function shift(rgb, target, amount) {
    return rgb.map(function (v) {
      return v + (target - v) * amount;
    });
  }

  function bugPalette(hex) {
    var rgb = parseHex(hex) || parseHex(DEFAULTS.bugColor);
    // ITU-R BT.601 の輝度。フチを白にするか黒にするかの判断だけに使う
    var lum = (rgb[0] * 299 + rgb[1] * 587 + rgb[2] * 114) / 255000;
    return {
      body: toHex(rgb),
      hi: toHex(shift(rgb, lum < 0.5 ? 255 : 0, 0.22)),
      leg: toHex(shift(rgb, 0, 0.25)),
      rim: lum < 0.55 ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.42)'
    };
  }

  /** 'https://News.YCombinator.com/news' → 'news.ycombinator.com' */
  function cleanDomain(s) {
    return String(s == null ? '' : s)
      .toLowerCase()
      .trim()
      .replace(/^https?:\/\//, '')
      .replace(/^\*\./, '')
      .replace(/^www\./, '')
      .replace(/[/?#].*$/, '')
      .replace(/:\d+$/, '')
      .replace(/\.$/, '');
  }

  function isDomain(s) {
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(s) && s.length <= 253;
  }

  /** そのドメインを対象にするための optional_host_permissions のパターン */
  function originFor(domain) {
    return '*://*.' + domain + '/*';
  }

  /** 今 Bugsy が見ているドメイン。自前サイトは Pro でだけ効く */
  function activeDomains(settings, pro) {
    var out = (settings.sites || []).slice();
    if (pro) out = out.concat(settings.customSites || []);
    return out;
  }

  function normalizeSettings(raw) {
    var out = {};
    for (var k in DEFAULTS) out[k] = DEFAULTS[k];
    if (raw) {
      for (var j in DEFAULTS) {
        if (raw[j] !== undefined && raw[j] !== null) out[j] = raw[j];
      }
    }
    // 権限を持っていないドメインが混ざっても意味がないので、対応表で濾す
    out.sites = (out.sites || []).map(cleanDomain).filter(function (s) {
      return ALL_DOMAINS.indexOf(s) >= 0;
    });

    out.customSites = (out.customSites || []).map(cleanDomain).filter(function (s, i, a) {
      return isDomain(s) && ALL_DOMAINS.indexOf(s) < 0 && a.indexOf(s) === i;
    });
    out.rampSeconds = clamp(Number(out.rampSeconds) || 60, 30, 300);
    out.maxBugs = clamp(Math.round(Number(out.maxBugs) || 1), 1, 1000);
    out.awayResetSeconds = clamp(Number(out.awayResetSeconds) || 0, 3, 600);
    out.squashSpawns = clamp(Math.round(Number(out.squashSpawns) || 0), 0, 6);
    out.visitBoostSeconds = clamp(Number(out.visitBoostSeconds) || 0, 0, 600);
    out.licenseKey = String(out.licenseKey || '').trim();
    if (!HEX.test(String(out.bugColor || ''))) out.bugColor = DEFAULTS.bugColor;
    return out;
  }

  /* 設定は storage.local だが、ライセンスキーだけは storage.sync にも置く。
     同じ Chrome プロフィールの他の端末でも貼り直さずに Pro になるように。
     sync 側を正とし、取れなければ local の値にフォールバックする。 */

  function syncGet() {
    try {
      return chrome.storage.sync.get('licenseKey').catch(function () { return {}; });
    } catch (e) {
      return Promise.resolve({});
    }
  }

  function syncSet(key) {
    try {
      return chrome.storage.sync.set({ licenseKey: key }).catch(function () {});
    } catch (e) {
      return Promise.resolve();
    }
  }

  function loadSettings() {
    return Promise.all([
      chrome.storage.local.get('settings'),
      syncGet()
    ]).then(function (r) {
      var out = normalizeSettings(r[0] && r[0].settings);
      var synced = r[1] && r[1].licenseKey;
      if (typeof synced === 'string') out.licenseKey = synced.trim();
      return out;
    });
  }

  function saveSettings(patch) {
    return loadSettings().then(function (cur) {
      var next = normalizeSettings(Object.assign({}, cur, patch));
      return Promise.all([
        chrome.storage.local.set({ settings: next }),
        syncSet(next.licenseKey)
      ]).then(function () {
        return next;
      });
    });
  }

  function formatDuration(sec) {
    sec = Math.max(0, Math.round(sec));
    var m = Math.floor(sec / 60);
    var s = sec % 60;
    if (m === 0) return s + 's';
    // 統計は何時間にもなるので、60 分を超えたら秒は落として時間で見せる
    if (m >= 60) return Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'm';
    return m + 'm ' + String(s).padStart(2, '0') + 's';
  }

  /** hostname が対応サービスのどれかなら、そのサービス定義を返す */
  function serviceFor(hostname) {
    for (var i = 0; i < SUPPORTED.length; i++) {
      if (matchesAny(hostname, SUPPORTED[i].domains)) return SUPPORTED[i];
    }
    return null;
  }

  /** ローカル時間の 'YYYY-MM-DD'。UTC にすると日付の変わり目が体感とずれる */
  function dateKey(d) {
    d = d || new Date();
    return d.getFullYear() + '-' +
      String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }

  function todayKey() {
    return dateKey(new Date());
  }

  root.BUGSY = {
    DEFAULTS: DEFAULTS,
    SUPPORTED: SUPPORTED,
    ALL_DOMAINS: ALL_DOMAINS,
    PRO_PRICE: PRO_PRICE,
    PRO_TAGLINE: PRO_TAGLINE,
    PRO_FEATURES: PRO_FEATURES,
    BUY_URL: BUY_URL,
    serviceFor: serviceFor,
    cleanDomain: cleanDomain,
    isDomain: isDomain,
    originFor: originFor,
    activeDomains: activeDomains,
    bugPalette: bugPalette,
    clamp: clamp,
    bugsAt: bugsAt,
    progressAt: progressAt,
    hostMatches: hostMatches,
    matchesAny: matchesAny,
    normalizeSettings: normalizeSettings,
    loadSettings: loadSettings,
    saveSettings: saveSettings,
    formatDuration: formatDuration,
    dateKey: dateKey,
    todayKey: todayKey
  };
})(typeof self !== 'undefined' ? self : this);
