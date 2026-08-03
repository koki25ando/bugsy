/* Bugsy — content script。
   ページの上に closed shadow DOM の canvas を 1 枚だけ被せて、
   そこに全部の虫を描く（DOM 要素は虫の数だけ増やさない）。 */
(function () {
  'use strict';

  if (window.top !== window) return;
  if (!/^https?:$/.test(location.protocol)) return;
  if (!document.documentElement) return;

  var B = self.BUGSY;
  var HOST_TAG = 'bugsy-layer-x7k';
  var Z = '2147483647';

  var cfg = null;
  var active = false;
  var localSeconds = 0;
  var progress = 0;

  var host = null;
  var shadow = null;
  var canvas = null;
  var ctx = null;
  var veil = null;

  var W = 0, H = 0, dpr = 1;
  var bugs = [];
  var splats = [];
  var bonus = 0;
  var rafId = 0;
  var lastFrame = 0;
  var mouse = { x: -9999, y: -9999, at: 0 };
  var squashLock = 0;
  var dead = false;
  var reduced = false;

  var PIXEL_SIZES = [2, 2.5, 3, 3.5];
  var PHASES = 4;
  var sprites = null; // sprites[sizeIdx][phase]
  var splatSprites = null;
  var spriteMeta = [];
  var spriteKey = null; // 焼き込んだ色。変わったらスプライトを作り直す
  var pro = false;

  /* ---------------------------------------------------------------- sprite */

  var BODY = [
    '..111..',
    '.11111.',
    '1112111',
    '1122211',
    '1122211',
    '1122211',
    '1112111',
    '.11111.',
    '.11111.',
    '..111..'
  ];
  var COLS = 7, ROWS = 10;

  function paintBug(c, p, phase, pal) {
    var col, row, x, y;

    // 脚（体の左右に3対、位相でパタパタする）
    c.fillStyle = pal.leg;
    for (var i = 0; i < 3; i++) {
      var ry = (2 + i - 5) * p;
      var lift = [0, -1, 0, 1][(phase + i) % PHASES] * p;
      c.fillRect(-5.2 * p, ry + lift, 1.9 * p, p * 0.9);
      c.fillRect(-6.0 * p, ry + lift - p, p * 0.9, p * 1.6);
      c.fillRect(3.3 * p, ry - lift, 1.9 * p, p * 0.9);
      c.fillRect(5.1 * p, ry - lift - p, p * 0.9, p * 1.6);
    }

    // 触角
    c.fillRect(-2.6 * p, -6.1 * p, p * 0.9, p * 1.2);
    c.fillRect(-3.5 * p, -7.1 * p, p * 0.9, p * 1.2);
    c.fillRect(1.7 * p, -6.1 * p, p * 0.9, p * 1.2);
    c.fillRect(2.6 * p, -7.1 * p, p * 0.9, p * 1.2);

    // 胴体
    for (row = 0; row < ROWS; row++) {
      var line = BODY[row];
      for (col = 0; col < COLS; col++) {
        var ch = line[col];
        if (ch === '.') continue;
        c.fillStyle = ch === '2' ? pal.hi : pal.body;
        x = (col - 3.5) * p;
        y = (row - 5) * p;
        c.fillRect(x, y, p + 0.35, p + 0.35);
      }
    }
  }

  function makeBugSprite(p, phase, pal) {
    var w = Math.ceil(15 * p) + 6;
    var h = Math.ceil(17 * p) + 6;
    var cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    var c = cv.getContext('2d');
    c.translate(w / 2, h / 2 + p);

    // 明るいページでも暗いページでも見えるようにリムで縁取る。
    // リムの明暗は虫の色から決まる（common.js の bugPalette）
    var rim = pal.rim;
    var offs = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [1, -1], [-1, 1]];
    for (var i = 0; i < offs.length; i++) {
      c.save();
      c.translate(offs[i][0], offs[i][1]);
      paintBug(c, p, phase, { body: rim, hi: rim, leg: rim });
      c.restore();
    }
    paintBug(c, p, phase, pal);
    return cv;
  }

  function makeSplatSprite(p, pal) {
    var w = Math.ceil(14 * p);
    var h = Math.ceil(14 * p);
    var cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    var c = cv.getContext('2d');
    c.translate(w / 2, h / 2);
    var cells = [
      [-1, -2], [0, -2], [1, -2],
      [-2, -1], [-1, -1], [0, -1], [1, -1], [2, -1],
      [-3, 0], [-2, 0], [-1, 0], [0, 0], [1, 0], [2, 0], [3, 0],
      [-2, 1], [-1, 1], [0, 1], [1, 1], [2, 1],
      [-1, 2], [0, 2], [1, 2],
      [4, 1], [-4, -1], [3, 2], [-3, -2], [0, 3], [-1, -3], [2, 3], [-2, 3],
      [5, 0], [-5, 1], [4, -2], [-4, 2], [1, 4], [-1, 4]
    ];
    c.fillStyle = pal.rim;
    for (var k = 0; k < cells.length; k++) {
      c.fillRect(cells[k][0] * p - 1, cells[k][1] * p - 1, p + 2, p + 2);
    }
    c.fillStyle = pal.body;
    for (var j = 0; j < cells.length; j++) {
      c.fillRect(cells[j][0] * p - 0.5, cells[j][1] * p - 0.5, p + 1, p + 1);
    }
    return cv;
  }

  /* スプライトは色を焼き込んだ canvas なので、色が変わったら焼き直す。
     毎フレーム呼ばれるが、実際に走るのは色が変わった時だけ。 */
  function buildSprites(pal) {
    var key = pal.body + '|' + pal.hi + '|' + pal.leg + '|' + pal.rim;
    if (spriteKey === key) return;
    spriteKey = key;

    sprites = [];
    splatSprites = [];
    spriteMeta = [];
    for (var s = 0; s < PIXEL_SIZES.length; s++) {
      var p = PIXEL_SIZES[s];
      var row = [];
      for (var ph = 0; ph < PHASES; ph++) row.push(makeBugSprite(p, ph, pal));
      sprites.push(row);
      splatSprites.push(makeSplatSprite(p, pal));
      spriteMeta.push({ p: p, hit: Math.max(15, 7 * p) });
    }
  }

  /** 虫の色は Pro 機能。無料版は常に既定色 */
  function currentPalette() {
    return B.bugPalette(pro && cfg ? cfg.bugColor : B.DEFAULTS.bugColor);
  }

  /* ----------------------------------------------------------------- layer */

  function pickParent() {
    var fs = document.fullscreenElement;
    if (fs && fs.tagName !== 'VIDEO' && fs.tagName !== 'IMG' && fs.tagName !== 'CANVAS') return fs;
    return document.documentElement;
  }

  function ensureLayer() {
    if (!host) {
      host = document.createElement(HOST_TAG);
      host.style.cssText = [
        'position:fixed!important',
        'inset:0!important',
        'top:0!important',
        'left:0!important',
        'width:100vw!important',
        'height:100vh!important',
        'margin:0!important',
        'padding:0!important',
        'border:0!important',
        'pointer-events:none!important',
        'z-index:' + Z + '!important',
        'display:block!important',
        'visibility:visible!important',
        'opacity:1!important',
        'transform:none!important',
        'filter:none!important'
      ].join(';');
      shadow = host.attachShadow({ mode: 'closed' });

      var style = document.createElement('style');
      style.textContent =
        ':host{all:initial;position:fixed;inset:0;pointer-events:none}' +
        'canvas,div{position:fixed;top:0;left:0;width:100%;height:100%;pointer-events:none;margin:0;padding:0;border:0}' +
        'div{backdrop-filter:none;-webkit-backdrop-filter:none;transition:none}';
      shadow.appendChild(style);

      veil = document.createElement('div');
      shadow.appendChild(veil);

      canvas = document.createElement('canvas');
      shadow.appendChild(canvas);
      ctx = canvas.getContext('2d');
      resize();
    }
    var parent = pickParent();
    if (host.parentNode !== parent) {
      parent.appendChild(host);
      resize();
    }
  }

  function removeLayer() {
    if (host && host.parentNode) host.parentNode.removeChild(host);
    bugs.length = 0;
    splats.length = 0;
    bonus = 0;
  }

  /* バックグラウンドで開かれたタブでは document_idle の時点で
     innerWidth が 0 のことがある。0 のまま走らせると虫が左上に固まるので、
     フォールバックを噛ませたうえで毎フレーム変化を見る。 */
  function viewport() {
    var d = document.documentElement;
    return [
      window.innerWidth || (d && d.clientWidth) || 0,
      window.innerHeight || (d && d.clientHeight) || 0
    ];
  }

  function resize() {
    if (!canvas) return;
    var vp = viewport();
    if (!vp[0] || !vp[1]) return;
    W = vp[0];
    H = vp[1];
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
  }

  /* ------------------------------------------------------------------- sim */

  function spawnAtEdge() {
    var e = Math.floor(Math.random() * 4), x, y;
    var m = 30;
    if (e === 0) { x = Math.random() * W; y = -m; }
    else if (e === 1) { x = W + m; y = Math.random() * H; }
    else if (e === 2) { x = Math.random() * W; y = H + m; }
    else { x = -m; y = Math.random() * H; }
    return makeBug(x, y, Math.atan2(H * 0.5 - y, W * 0.5 - x) + (Math.random() - 0.5) * 0.8);
  }

  /* 目的地を画面内にランダムに持たせる。これがないと、へりで生まれた虫が
     ランダムウォークのまま端に溜まり、肝心の中央が空いてしまう。 */
  function newGoal(b) {
    b.gx = (0.06 + Math.random() * 0.88) * W;
    b.gy = (0.06 + Math.random() * 0.88) * H;
    b.goalT = 4 + Math.random() * 7;
    return b;
  }

  function makeBug(x, y, a) {
    return newGoal({
      x: x,
      y: y,
      a: a,
      v: 16 + Math.random() * 26,
      size: Math.floor(Math.random() * PIXEL_SIZES.length),
      phase: Math.floor(Math.random() * PHASES),
      phaseT: Math.random(),
      pauseT: Math.random() * 0.8,
      life: 0,
      flee: 0,
      dying: 0,
      gx: 0,
      gy: 0,
      goalT: 0
    });
  }

  function targetCount() {
    if (!cfg) return 0;
    progress = B.progressAt(localSeconds, cfg);
    return B.bugsAt(localSeconds, cfg);
  }

  /* 潰して増えたぶんの上限。max の 2 倍まで許すと、max=1000 のとき
     2000 匹になって上限設定の意味がなくなる。 */
  function bonusCap() {
    return Math.max(20, Math.round(cfg.maxBugs * 0.3));
  }

  /* 少ないうちは端から歩いて入ってくるのが一番それらしい。
     ただし匹数が多い設定だと、端から歩かせている間ずっと画面のふちだけが
     真っ黒で中央が空くので、ある程度溜まったら画面内で湧かせる。 */
  function spawnBug(alive) {
    if (alive < 40) return spawnAtEdge();
    return makeBug(
      (0.03 + Math.random() * 0.94) * W,
      (0.03 + Math.random() * 0.94) * H,
      Math.random() * Math.PI * 2
    );
  }

  function reconcile() {
    var desired = targetCount() + bonus;
    var alive = 0;
    for (var i = 0; i < bugs.length; i++) if (!bugs[i].dying) alive++;

    while (alive < desired) {
      bugs.push(spawnBug(alive));
      alive++;
    }
    if (alive > desired) {
      for (var j = bugs.length - 1; j >= 0 && alive > desired; j--) {
        if (!bugs[j].dying) {
          bugs[j].dying = 1;
          alive--;
        }
      }
    }
    if (desired === 0) bonus = 0;
  }

  function squash(b) {
    var meta = spriteMeta[b.size];
    splats.push({ x: b.x, y: b.y, size: b.size, t: 0, a: Math.random() * Math.PI * 2 });
    var idx = bugs.indexOf(b);
    if (idx >= 0) bugs.splice(idx, 1);

    var n = cfg.squashSpawns;
    for (var i = 0; i < n; i++) {
      var ang = Math.random() * Math.PI * 2;
      var nb = makeBug(b.x + Math.cos(ang) * 6, b.y + Math.sin(ang) * 6, ang);
      nb.v = 70 + Math.random() * 50;
      nb.flee = 0.6;
      bugs.push(nb);
    }
    bonus = Math.min(bonus + Math.max(0, n - 1), bonusCap());
    void meta;
  }

  function hitTest(px, py) {
    for (var i = bugs.length - 1; i >= 0; i--) {
      var b = bugs[i];
      if (b.dying) continue;
      var r = spriteMeta[b.size].hit;
      var dx = b.x - px, dy = b.y - py;
      if (dx * dx + dy * dy <= r * r) return b;
    }
    return null;
  }

  function step(dt) {
    var speedK = 0.55 + progress * 1.15;
    if (reduced) speedK *= 0.3;

    var mouseFresh = cfg.fleeFromCursor && !reduced && performance.now() - mouse.at < 2500;
    var FLEE_R = 110;

    for (var i = bugs.length - 1; i >= 0; i--) {
      var b = bugs[i];
      b.life += dt;

      if (b.dying) {
        b.dying += dt * 1.6;
        b.x += Math.cos(b.a) * b.v * 0.4 * dt;
        b.y += Math.sin(b.a) * b.v * 0.4 * dt;
        if (b.dying > 1.8) bugs.splice(i, 1);
        continue;
      }

      if (mouseFresh) {
        var mdx = b.x - mouse.x, mdy = b.y - mouse.y;
        var d2 = mdx * mdx + mdy * mdy;
        if (d2 < FLEE_R * FLEE_R) {
          var away = Math.atan2(mdy, mdx);
          var diff = ((away - b.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          b.a += diff * Math.min(1, dt * 9);
          b.flee = 0.7;
          b.pauseT = 0;
        }
      }

      if (b.flee > 0) {
        b.flee -= dt;
        b.x += Math.cos(b.a) * b.v * 3.2 * dt;
        b.y += Math.sin(b.a) * b.v * 3.2 * dt;
        b.phaseT += dt * 22;
      } else if (b.pauseT > 0) {
        b.pauseT -= dt;
      } else {
        var gdx = b.gx - b.x, gdy = b.gy - b.y;
        var gdist = Math.sqrt(gdx * gdx + gdy * gdy);
        b.goalT -= dt;
        if (b.goalT <= 0 || gdist < 34) newGoal(b);

        var want = Math.atan2(gdy, gdx);
        var turn = ((want - b.a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        b.a += turn * Math.min(1, dt * 0.9) + (Math.random() - 0.5) * 1.8 * dt;

        b.x += Math.cos(b.a) * b.v * speedK * dt;
        b.y += Math.sin(b.a) * b.v * speedK * dt;
        b.phaseT += dt * (reduced ? 0 : 9);
        if (Math.random() < 0.22 * dt) b.pauseT = 0.25 + Math.random() * 1.4;
      }

      while (b.phaseT >= 1) {
        b.phaseT -= 1;
        b.phase = (b.phase + 1) % PHASES;
      }

      var m = 46;
      if (b.x < -m || b.x > W + m || b.y < -m || b.y > H + m) {
        newGoal(b);
        b.a = Math.atan2(b.gy - b.y, b.gx - b.x);
        b.x = B.clamp(b.x, -m, W + m);
        b.y = B.clamp(b.y, -m, H + m);
        b.flee = 0;
      }
    }

    for (var s = splats.length - 1; s >= 0; s--) {
      splats[s].t += dt;
      if (splats[s].t > 6) splats.splice(s, 1);
    }
  }

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    for (var s = 0; s < splats.length; s++) {
      var sp = splats[s];
      var img = splatSprites[sp.size];
      var alpha = sp.t > 4 ? B.clamp(1 - (sp.t - 4) / 2, 0, 1) : 1;
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      ctx.translate(sp.x, sp.y);
      ctx.rotate(sp.a);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      ctx.restore();
    }

    // 虫は最大 1000 匹まで行くので、1 匹ごとの save/restore はやめて
    // 変換行列を直接差し替える（実測でおよそ 1.8 倍速い）
    for (var i = 0; i < bugs.length; i++) {
      var b = bugs[i];
      var a = Math.min(1, b.life / 0.6);
      if (b.dying) a *= B.clamp(1 - b.dying, 0, 1);
      if (a <= 0.01) continue;

      var sprite = sprites[b.size][b.phase];
      var ang = b.a + Math.PI / 2;
      var co = Math.cos(ang) * dpr;
      var si = Math.sin(ang) * dpr;
      ctx.globalAlpha = a;
      ctx.setTransform(co, si, -si, co, b.x * dpr, b.y * dpr);
      ctx.drawImage(sprite, -sprite.width / 2, -sprite.height / 2);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
  }

  function applyVeil() {
    if (!veil) return;
    var wantGray = cfg && (cfg.theme === 'grayscale' || cfg.theme === 'both');
    if (!wantGray || progress <= 0) {
      veil.style.backdropFilter = 'none';
      veil.style.webkitBackdropFilter = 'none';
      return;
    }
    var g = (progress * 0.9).toFixed(3);
    veil.style.backdropFilter = 'grayscale(' + g + ')';
    veil.style.webkitBackdropFilter = 'grayscale(' + g + ')';
  }

  function loop(now) {
    rafId = requestAnimationFrame(loop);
    if (!active || dead) return;
    var dt = Math.min(0.05, (now - lastFrame) / 1000);
    lastFrame = now;
    if (dt <= 0) return;

    if (document.visibilityState === 'visible') localSeconds += dt;

    ensureLayer();

    var vp = viewport();
    if (!vp[0] || !vp[1]) return; // まだ寸法が取れないタブでは何もしない
    if (vp[0] !== W || vp[1] !== H) resize();

    targetCount();

    if (cfg.theme === 'bugs' || cfg.theme === 'both') {
      buildSprites(currentPalette());
      reconcile();
      step(dt);
      draw();
    } else if (bugs.length || splats.length) {
      bugs.length = 0;
      splats.length = 0;
      bonus = 0;
      ctx.clearRect(0, 0, W, H);
    }
    applyVeil();
  }

  /* -------------------------------------------------------------- messages */

  function send(msg) {
    return new Promise(function (resolve) {
      try {
        chrome.runtime.sendMessage(Object.assign({ host: location.hostname }, msg), function (res) {
          if (chrome.runtime.lastError) {
            resolve(null);
            return;
          }
          resolve(res);
        });
      } catch (e) {
        dead = true;
        resolve(null);
      }
    });
  }

  function applyState(state) {
    if (!state) return;
    cfg = state.settings;
    pro = !!state.pro;
    localSeconds = state.effectiveSeconds;
    var wasActive = active;
    active = !!state.active;
    if (active && !wasActive) {
      buildSprites(currentPalette());
      ensureLayer();
    }
    if (!active && wasActive) removeLayer();
  }

  var lastTickAt = Date.now();
  function tick() {
    if (dead) return;
    if (document.visibilityState !== 'visible' || !document.hasFocus()) {
      lastTickAt = Date.now();
      return;
    }
    var now = Date.now();
    var delta = B.clamp((now - lastTickAt) / 1000, 0, 5);
    lastTickAt = now;
    send({ type: 'tick', delta: delta }).then(applyState);
  }

  /* --------------------------------------------------------------- squash */

  function onPointerDown(e) {
    if (!active || !cfg || !cfg.squashable || !e.isTrusted) return;
    var b = hitTest(e.clientX, e.clientY);
    if (!b) return;
    squash(b);
    squashLock = performance.now() + 600;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  }

  function suppress(e) {
    if (performance.now() > squashLock) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    if (e.type === 'click') squashLock = 0;
  }

  /* ------------------------------------------------------------------ boot */

  function boot() {
    reduced = false;
    try {
      reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch (e) { /* noop */ }

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pointermove', function (e) {
      mouse.x = e.clientX;
      mouse.y = e.clientY;
      mouse.at = performance.now();
    }, { passive: true, capture: true });

    window.addEventListener('pointerdown', onPointerDown, true);
    ['mousedown', 'mouseup', 'pointerup', 'click', 'auxclick'].forEach(function (t) {
      window.addEventListener(t, suppress, true);
    });

    document.addEventListener('fullscreenchange', function () {
      if (active) ensureLayer();
    });

    // サイト側の JS にレイヤーを消されても復帰する
    var mo = new MutationObserver(function () {
      if (active && host && !host.isConnected) ensureLayer();
    });
    mo.observe(document.documentElement, { childList: true });

    chrome.storage.onChanged.addListener(function (changes, area) {
      var touched = (area === 'local' && changes.settings) ||
        (area === 'sync' && changes.licenseKey); // 他の端末での Pro 有効化
      if (touched) send({ type: 'hello' }).then(applyState);
    });

    send({ type: 'hello' }).then(function (state) {
      applyState(state);
      if (!cfg) return;
      if (cfg.respectReducedMotion === false) reduced = false;
      lastFrame = performance.now();
      rafId = requestAnimationFrame(loop);
      setInterval(tick, 1000);
    });
  }

  // dev/preview.html 用の覗き窓。拡張として動く時は isolated world なので
  // ページ側から BUGSY_PREVIEW を立てることはできず、常に無効。
  if (self.BUGSY_PREVIEW) {
    self.__bugsy = function () {
      return {
        active: active, dead: dead, localSeconds: localSeconds, progress: progress,
        bugs: bugs.length, bonus: bonus, W: W, H: H, theme: cfg && cfg.theme,
        target: cfg ? targetCount() : null,
        sample: bugs.slice(0, 5).map(function (b) {
          return [Math.round(b.x), Math.round(b.y)];
        })
      };
    };
  }

  boot();
})();
