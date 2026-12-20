/* Bugsy — toolbar popup */
(function () {
  'use strict';

  var B = self.BUGSY;
  var el = function (id) { return document.getElementById(id); };
  var currentHost = '';

  function ordinal(n) {
    var s = ['th', 'st', 'nd', 'rd'];
    var v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  function bugCount(state) {
    return B.bugsAt(state.effectiveSeconds, state.settings);
  }

  function unsupported(label) {
    el('badge').textContent = label;
    el('badge').className = 'badge off';
    el('toggle').disabled = true;
    el('snooze').disabled = true;
    el('reset').disabled = true;
    el('toggle').textContent = 'Not a watched site';
    el('note').textContent = 'Bugsy only has access to the social sites listed in its settings.';
  }

  function render(state) {
    if (!state) {
      el('badge').textContent = 'Unavailable';
      return;
    }
    var s = state.settings;
    el('host').textContent = state.host;

    if (!state.supported) {
      unsupported('Not supported');
      return;
    }

    var badge = el('badge');
    if (!s.enabled) {
      badge.textContent = 'Bugsy is off';
      badge.className = 'badge off';
    } else if (state.snoozedUntil) {
      var mins = Math.ceil((state.snoozedUntil - Date.now()) / 60000);
      badge.textContent = 'Paused for ' + mins + ' more min';
      badge.className = 'badge off';
    } else if (state.targeted) {
      badge.textContent = 'Watching';
      badge.className = 'badge on';
    } else {
      badge.textContent = 'Not watched';
      badge.className = 'badge off';
    }

    el('streak').textContent = B.formatDuration(state.seconds);
    el('visits').textContent = String(state.visits);
    el('bugs').textContent = state.active ? String(bugCount(state)) : '—';

    var name = state.service || state.host;
    if (state.builtIn) {
      el('toggle').disabled = false;
      el('toggle').textContent = state.targeted ? 'Stop watching ' + name : 'Watch ' + name;
    } else {
      // 自分で足したサイトは権限とセットなので、外すのは設定ページ側でやる
      el('toggle').disabled = true;
      el('toggle').textContent = 'Added by you — remove in settings';
    }

    var note = '';
    if (state.targeted && state.boostSeconds > 0) {
      note = ordinal(state.visits) + ' visit today, so the swarm is ' +
        B.formatDuration(state.boostSeconds) + ' further along than it looks.';
    } else if (state.targeted && state.active) {
      note = 'Leave for ' + B.formatDuration(s.awayResetSeconds) + ' and they all go away.';
    }
    el('note').textContent = note;
  }

  function call(type, extra) {
    var msg = Object.assign({ type: type, host: currentHost }, extra || {});
    return new Promise(function (resolve) {
      chrome.runtime.sendMessage(msg, function (res) {
        void chrome.runtime.lastError;
        resolve(res);
      });
    });
  }

  chrome.tabs.query({ active: true, currentWindow: true }).then(function (tabs) {
    var url = tabs && tabs[0] && tabs[0].url;
    try {
      currentHost = new URL(url).hostname;
    } catch (e) {
      currentHost = '';
    }
    if (!currentHost) {
      el('host').textContent = url || '—';
      unsupported('Not a web page');
      return;
    }
    call('hello').then(render);
  });

  el('toggle').addEventListener('click', function () {
    call('toggleSite').then(render);
  });
  el('snooze').addEventListener('click', function () {
    call('snooze', { minutes: 10 }).then(render);
  });
  el('reset').addEventListener('click', function () {
    call('reset').then(render);
  });
  el('opts').addEventListener('click', function () {
    chrome.runtime.openOptionsPage();
  });
  el('donate').href = B.DONATE_URL;
})();
