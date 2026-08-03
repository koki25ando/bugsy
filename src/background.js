/* Bugsy — service worker。
   サイトごとの「連続滞在秒数」の唯一の管理者。
   MV3 の SW は数十秒で寝るので setInterval では数えられない。
   代わりに content script から 1 秒ごとに届く tick を積算し、
   storage.session に書き戻して寝ても復元できるようにしている。 */
importScripts('./common.js', './license.js');

var B = self.BUGSY;
var LICENSE = self.BUGSY_LICENSE;

var STREAK_KEY = 'streaks'; // { host: { seconds, lastAt, counted } }
var SNOOZE_KEY = 'snooze'; // { host: untilEpochMs }
var VISITS_KEY = 'visits'; // { date: 'YYYY-MM-DD', counts: { host: n } }

var mem = null; // { streaks, snooze }
var lastPersist = 0;

function hydrate() {
  if (mem) return Promise.resolve(mem);
  return chrome.storage.session.get([STREAK_KEY, SNOOZE_KEY]).then(function (r) {
    mem = {
      streaks: (r && r[STREAK_KEY]) || {},
      snooze: (r && r[SNOOZE_KEY]) || {}
    };
    return mem;
  });
}

function persist(force) {
  var now = Date.now();
  if (!force && now - lastPersist < 5000) return;
  lastPersist = now;
  chrome.storage.session.set({
    streaks: mem.streaks,
    snooze: mem.snooze
  });
}

function getVisits() {
  return chrome.storage.local.get(VISITS_KEY).then(function (r) {
    var v = r && r[VISITS_KEY];
    var today = B.todayKey();
    if (!v || v.date !== today) v = { date: today, counts: {} };
    return v;
  });
}

function bumpVisit(host) {
  return getVisits().then(function (v) {
    v.counts[host] = (v.counts[host] || 0) + 1;
    var patch = {};
    patch[VISITS_KEY] = v;
    return chrome.storage.local.set(patch).then(function () {
      return v.counts[host];
    });
  });
}

/** その host の状態を進めて返す。delta 秒ぶん加算する（delta=0 なら参照のみ） */
function advance(host, delta, settings) {
  var now = Date.now();
  var s = mem.streaks[host];
  var fresh = false;

  if (!s) {
    s = { seconds: 0, lastAt: now, counted: false };
    fresh = true;
  } else if (now - s.lastAt > settings.awayResetSeconds * 1000) {
    // 離れていた ＝ 報酬としてリセット
    s = { seconds: 0, lastAt: now, counted: false };
    fresh = true;
  }

  if (delta > 0) s.seconds += delta;
  s.lastAt = now;
  mem.streaks[host] = s;
  persist(false);

  return { streak: s, fresh: fresh };
}

/* ---- ユーザーが自分で足したサイトへの content script 動的登録 ---------- */

var CUSTOM_SCRIPT_ID = 'bugsy-custom';

/** 実際に権限が下りている origin だけに絞る（設定に残っていても権限は剥がせる） */
function grantedOrigins(domains) {
  return Promise.all(domains.map(function (d) {
    var o = B.originFor(d);
    return chrome.permissions.contains({ origins: [o] }).then(function (ok) {
      return ok ? o : null;
    }, function () {
      return null;
    });
  })).then(function (arr) {
    return arr.filter(Boolean);
  });
}

function syncCustomScripts() {
  return B.loadSettings().then(function (settings) {
    // 自前サイトは Pro 機能。ライセンスが切れたら登録も外す
    return LICENSE.verify(settings.licenseKey).then(function (lic) {
      return grantedOrigins(lic.valid ? (settings.customSites || []) : []);
    });
  }).then(function (origins) {
    return chrome.scripting.getRegisteredContentScripts({ ids: [CUSTOM_SCRIPT_ID] })
      .catch(function () { return []; })
      .then(function (existing) {
        var registered = existing && existing.length > 0;

        if (!origins.length) {
          return registered
            ? chrome.scripting.unregisterContentScripts({ ids: [CUSTOM_SCRIPT_ID] })
            : null;
        }

        var spec = {
          id: CUSTOM_SCRIPT_ID,
          matches: origins,
          js: ['src/common.js', 'src/content.js'],
          runAt: 'document_idle',
          allFrames: false,
          persistAcrossSessions: true
        };
        return registered
          ? chrome.scripting.updateContentScripts([spec])
          : chrome.scripting.registerContentScripts([spec]);
      });
  }).catch(function (e) {
    console.warn('[bugsy] failed to sync dynamic content scripts', e);
  });
}

chrome.permissions.onAdded.addListener(syncCustomScripts);
chrome.permissions.onRemoved.addListener(syncCustomScripts);
chrome.runtime.onStartup.addListener(syncCustomScripts);
chrome.storage.onChanged.addListener(function (changes, area) {
  // sync 側はライセンスキー。他の端末で Pro を有効にした / 外したときに届く
  if (area === 'local' && changes.settings) syncCustomScripts();
  if (area === 'sync' && changes.licenseKey) syncCustomScripts();
});

/* ---- 滞在時間の記録（Pro の統計画面が読む） ---------------------------
   1 秒ごとの tick で storage に書くと書き込みが多すぎるので、
   メモリに溜めて 10 秒ごとに流す。SW が落ちても失うのは最大 10 秒ぶん。 */

var STATS_KEY = 'stats'; // { 'YYYY-MM-DD': { host: seconds } }
var STATS_KEEP_DAYS = 60;

var statsMem = null;
var statsDirty = false;
var lastStatsWrite = 0;

var statsLoad = null;

function loadStats() {
  if (statsMem) return Promise.resolve(statsMem);
  // 読み込み中の promise を共有する。毎秒の tick が同時に走ると、
  // それぞれが空の統計を読んで互いの加算を踏み潰す
  if (!statsLoad) {
    statsLoad = chrome.storage.local.get(STATS_KEY).then(function (r) {
      statsMem = (r && r[STATS_KEY]) || {};
      statsLoad = null;
      return statsMem;
    });
  }
  return statsLoad;
}

function flushStats(force) {
  if (!statsMem || !statsDirty) return;
  var now = Date.now();
  if (!force && now - lastStatsWrite < 10000) return;
  lastStatsWrite = now;
  statsDirty = false;

  var days = Object.keys(statsMem).sort();
  while (days.length > STATS_KEEP_DAYS) delete statsMem[days.shift()];

  var patch = {};
  patch[STATS_KEY] = statsMem;
  chrome.storage.local.set(patch);
}

function bumpStats(host, delta) {
  if (!(delta > 0)) return Promise.resolve();
  return loadStats().then(function (st) {
    var day = B.todayKey();
    if (!st[day]) st[day] = {};
    st[day][host] = (st[day][host] || 0) + delta;
    statsDirty = true;
    flushStats(false);
  });
}

function statsSummary() {
  return loadStats().then(function (st) {
    flushStats(true);

    var siteWeek = {};
    var days = [];
    var now = new Date();

    for (var i = 6; i >= 0; i--) {
      var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      var key = B.dateKey(d);
      var row = st[key] || {};
      var sum = 0;
      for (var h in row) {
        sum += row[h];
        siteWeek[h] = (siteWeek[h] || 0) + row[h];
      }
      days.push({ date: key, seconds: Math.round(sum) });
    }

    var allTime = 0;
    for (var k in st) {
      for (var h2 in st[k]) allTime += st[k][h2];
    }

    var sites = Object.keys(siteWeek).map(function (host) {
      return { host: host, seconds: Math.round(siteWeek[host]) };
    }).sort(function (a, b) {
      return b.seconds - a.seconds;
    });

    return {
      days: days,
      sites: sites,
      todaySeconds: days[days.length - 1].seconds,
      weekSeconds: days.reduce(function (a, d) { return a + d.seconds; }, 0),
      allTimeSeconds: Math.round(allTime)
    };
  });
}

function isSnoozed(host) {
  var until = mem.snooze[host];
  if (!until) return 0;
  if (Date.now() > until) {
    delete mem.snooze[host];
    persist(true);
    return 0;
  }
  return until;
}

function buildState(host, delta) {
  var settings;
  return B.loadSettings().then(function (s) {
    settings = s;
    return LICENSE.verify(s.licenseKey);
  }).then(function (license) {
    var pro = !!license.valid;
    var targeted = !!B.matchesAny(host, B.activeDomains(settings, pro));
    var res = advance(host, targeted ? delta : 0, settings);
    if (targeted && delta > 0) bumpStats(host, delta);
    var snoozedUntil = isSnoozed(host);

    var visitsP = Promise.resolve(0);
    if (targeted && res.fresh && !res.streak.counted) {
      res.streak.counted = true;
      visitsP = bumpVisit(host);
    } else {
      visitsP = getVisits().then(function (v) {
        return v.counts[host] || 0;
      });
    }

    return visitsP.then(function (visits) {
      var boost = 0;
      if (settings.visitBoost && visits > 1) {
        // 再訪でどれだけ前倒しになっても、カーブの半分より先には飛ばさない
        var cap = settings.rampSeconds / 2;
        boost = Math.min((visits - 1) * settings.visitBoostSeconds, cap);
      }
      var svc = B.serviceFor(host);
      var custom = pro && B.matchesAny(host, settings.customSites);
      return {
        host: host,
        service: svc ? svc.label : (custom || null),
        builtIn: !!svc,
        supported: !!svc || !!custom,
        pro: pro,
        license: { valid: pro, subject: license.subject || null, reason: license.reason },
        targeted: targeted,
        active: settings.enabled && targeted && !snoozedUntil,
        snoozedUntil: snoozedUntil,
        seconds: res.streak.seconds,
        effectiveSeconds: res.streak.seconds + boost,
        boostSeconds: boost,
        visits: visits,
        settings: settings
      };
    });
  });
}

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  if (!msg || !msg.type) return;

  var host = msg.host;
  if (!host && sender && sender.tab && sender.tab.url) {
    try {
      host = new URL(sender.tab.url).hostname;
    } catch (e) {
      host = '';
    }
  }
  // 統計はサイトに紐づかないので、設定ページから host なしで飛んでくる
  var hostless = msg.type === 'stats' || msg.type === 'resetStats';
  if (!host && !hostless) {
    sendResponse({ active: false });
    return;
  }

  hydrate().then(function () {
    switch (msg.type) {
      case 'hello':
        return buildState(host, 0);

      case 'tick':
        return buildState(host, Math.max(0, Math.min(10, Number(msg.delta) || 0)));

      case 'snooze': {
        var mins = Math.max(1, Math.min(240, Number(msg.minutes) || 10));
        mem.snooze[host] = Date.now() + mins * 60000;
        mem.streaks[host] = { seconds: 0, lastAt: Date.now(), counted: true };
        persist(true);
        return buildState(host, 0);
      }

      case 'reset':
        delete mem.streaks[host];
        persist(true);
        return buildState(host, 0);

      case 'stats':
        return statsSummary();

      case 'resetStats':
        statsMem = {};
        statsDirty = true;
        flushStats(true);
        return statsSummary();

      case 'toggleSite': {
        var svc = B.serviceFor(host);
        if (!svc) return buildState(host, 0);
        return B.loadSettings().then(function (settings) {
          var on = !!B.matchesAny(host, settings.sites);
          var sites = settings.sites.filter(function (s) {
            return svc.domains.indexOf(s) < 0;
          });
          if (!on) sites = sites.concat(svc.domains);
          return B.saveSettings({ sites: sites });
        }).then(function () {
          return buildState(host, 0);
        });
      }

      default:
        return buildState(host, 0);
    }
  }).then(sendResponse, function (err) {
    sendResponse({ active: false, error: String(err) });
  });

  return true; // 非同期レスポンス
});

chrome.runtime.onInstalled.addListener(function () {
  B.loadSettings().then(function (s) {
    return chrome.storage.local.set({ settings: s });
  });
});
