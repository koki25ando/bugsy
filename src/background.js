/* Bugsy — service worker。
   サイトごとの「連続滞在秒数」の唯一の管理者。
   MV3 の SW は数十秒で寝るので setInterval では数えられない。
   代わりに content script から 1 秒ごとに届く tick を積算し、
   storage.session に書き戻して寝ても復元できるようにしている。 */
importScripts('./common.js');

var B = self.BUGSY;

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
    return grantedOrigins(settings.customSites || []);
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
  if (area === 'local' && changes.settings) syncCustomScripts();
});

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
  return B.loadSettings().then(function (settings) {
    var targeted = !!B.matchesAny(host, B.activeDomains(settings));
    var res = advance(host, targeted ? delta : 0, settings);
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
      var custom = B.matchesAny(host, settings.customSites);
      return {
        host: host,
        service: svc ? svc.label : (custom || null),
        builtIn: !!svc,
        supported: !!svc || !!custom,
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
  if (!host) {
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
