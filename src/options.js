/* Bugsy — options page */
(function () {
  'use strict';

  var B = self.BUGSY;
  var el = function (id) { return document.getElementById(id); };

  var RANGES = [
    ['ramp', 'rampV', function (v) { return B.formatDuration(v); }],
    ['maxBugs', 'maxBugsV', function (v) { return v + ' bugs'; }],
    ['away', 'awayV', function (v) { return v + ' s'; }],
    ['spawns', 'spawnsV', function (v) { return v + ''; }],
    ['boostSec', 'boostSecV', function (v) { return v + ' s'; }]
  ];

  /* ---- ユーザーが自分で足すサイト -------------------------------------- */

  var customSites = [];

  function renderCustom() {
    if (!customSites.length) {
      el('customList').innerHTML = '<p class="empty">No extra sites yet.</p>';
      return;
    }
    var html = '';
    for (var i = 0; i < customSites.length; i++) {
      html += '<div class="custom"><span>' + customSites[i] + '</span>' +
        '<button type="button" data-remove="' + customSites[i] + '">Remove</button></div>';
    }
    el('customList').innerHTML = html;
  }

  function showErr(msg) {
    el('customErr').textContent = msg || '';
  }

  function persistCustom() {
    return B.saveSettings({ customSites: customSites }).then(function (saved) {
      customSites = saved.customSites.slice();
      renderCustom();
    });
  }

  function onAddSite() {
    var raw = el('customInput').value;
    var d = B.cleanDomain(raw);
    showErr('');

    if (!d) return;
    if (!B.isDomain(d)) {
      showErr('That does not look like a domain. Try something like news.ycombinator.com');
      return;
    }
    if (B.serviceFor(d)) {
      showErr(d + ' is already one of the built-in sites above.');
      return;
    }
    if (customSites.indexOf(d) >= 0) {
      showErr(d + ' is already on the list.');
      return;
    }

    // permissions.request はユーザー操作の直後でないと拒否される。
    // await を挟まずここで呼ぶこと。
    chrome.permissions.request({ origins: [B.originFor(d)] }, function (granted) {
      if (chrome.runtime.lastError || !granted) {
        showErr('Chrome did not grant access to ' + d + '.');
        return;
      }
      customSites.push(d);
      el('customInput').value = '';
      persistCustom();
    });
  }

  function onRemoveSite(domain) {
    chrome.permissions.remove({ origins: [B.originFor(domain)] }, function () {
      void chrome.runtime.lastError;
      customSites = customSites.filter(function (s) { return s !== domain; });
      persistCustom();
    });
  }

  el('addSite').addEventListener('click', onAddSite);
  el('customInput').addEventListener('keydown', function (e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      onAddSite();
    }
  });
  el('customList').addEventListener('click', function (e) {
    var d = e.target && e.target.getAttribute && e.target.getAttribute('data-remove');
    if (d) onRemoveSite(d);
  });

  /* ---------------------------------------------------------------------- */

  function buildSiteList() {
    var html = '';
    for (var i = 0; i < B.SUPPORTED.length; i++) {
      var s = B.SUPPORTED[i];
      html += '<label><input type="checkbox" data-svc="' + s.id + '" />' +
        '<span>' + s.label + '</span>' +
        '<span class="dom">' + s.domains.join(', ') + '</span></label>';
    }
    el('sites').innerHTML = html;
  }

  function readSites() {
    var out = [];
    var boxes = el('sites').querySelectorAll('input[data-svc]');
    for (var i = 0; i < boxes.length; i++) {
      if (!boxes[i].checked) continue;
      var svc = B.SUPPORTED.filter(function (s) {
        return s.id === boxes[i].getAttribute('data-svc');
      })[0];
      if (svc) out = out.concat(svc.domains);
    }
    return out;
  }

  function writeSites(sites) {
    var boxes = el('sites').querySelectorAll('input[data-svc]');
    for (var i = 0; i < boxes.length; i++) {
      var id = boxes[i].getAttribute('data-svc');
      var svc = B.SUPPORTED.filter(function (s) { return s.id === id; })[0];
      boxes[i].checked = !!(svc && svc.domains.some(function (d) {
        return sites.indexOf(d) >= 0;
      }));
    }
  }

  function readForm() {
    return {
      enabled: el('enabled').checked,
      theme: el('theme').value,
      sites: readSites(),
      customSites: customSites.slice(),
      rampSeconds: Number(el('ramp').value),
      maxBugs: Number(el('maxBugs').value),
      awayResetSeconds: Number(el('away').value),
      squashable: el('squashable').checked,
      squashSpawns: Number(el('spawns').value),
      fleeFromCursor: el('flee').checked,
      visitBoost: el('visitBoost').checked,
      visitBoostSeconds: Number(el('boostSec').value),
      respectReducedMotion: el('reduced').checked
    };
  }

  function writeForm(s) {
    el('enabled').checked = s.enabled;
    el('theme').value = s.theme;
    writeSites(s.sites);
    customSites = (s.customSites || []).slice();
    renderCustom();
    el('ramp').value = s.rampSeconds;
    el('maxBugs').value = s.maxBugs;
    el('away').value = s.awayResetSeconds;
    el('squashable').checked = s.squashable;
    el('spawns').value = s.squashSpawns;
    el('flee').checked = s.fleeFromCursor;
    el('visitBoost').checked = s.visitBoost;
    el('boostSec').value = s.visitBoostSeconds;
    el('reduced').checked = s.respectReducedMotion;
    refresh();
  }

  function refresh() {
    RANGES.forEach(function (r) {
      el(r[1]).textContent = r[2](Number(el(r[0]).value));
    });
    drawCurve();
  }

  function drawCurve() {
    var s = readForm();
    // 目盛りは ramp からの相対にしておく。絶対分で刻むと、ramp を短くした
    // 途端に「全部 max」の表になって何も読み取れなくなる。
    var fractions = [0, 0.1, 0.25, 0.5, 0.75, 1, 1.5];
    var rows = '';
    for (var i = 0; i < fractions.length; i++) {
      var sec = Math.round(s.rampSeconds * fractions[i]);
      var n = B.bugsAt(sec, s);
      var w = Math.round((n / Math.max(1, s.maxBugs)) * 130);
      rows += '<tr><td>at ' + B.formatDuration(sec) + '</td><td>' +
        (w > 0 ? '<span class="bar" style="width:' + Math.max(2, w) + 'px"></span>' : '') +
        n + '</td></tr>';
    }
    el('curve').innerHTML = rows;
  }

  document.addEventListener('input', refresh);

  el('save').addEventListener('click', function () {
    B.saveSettings(readForm()).then(function (saved) {
      writeForm(saved);
      el('saved').classList.add('show');
      setTimeout(function () { el('saved').classList.remove('show'); }, 1600);
    });
  });

  el('restore').addEventListener('click', function () {
    writeForm(B.normalizeSettings(null));
  });

  buildSiteList();
  B.loadSettings().then(writeForm);
})();
