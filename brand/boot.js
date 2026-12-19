/*!
 * SDAM Lab brand kit — boot.js v1.0.1  ·  window.SDAMBoot
 * "Device boot" intro: the mark assembles, the green LED powers on, a progress
 * bar tracks real readiness, the horizontal lockup forms and flies (FLIP) onto
 * the header lockup while the overlay dissolves.
 *
 *   SDAMBoot.run({ theme: 'light' | 'dark', target: '#site-header .sdam-lockup' }) -> Promise
 *
 * Needs brand.css + boot.css and the inline <head> gate (see BRAND.md).
 * Only transform / opacity / filter / clip-path are animated (Web Animations API).
 */
(function (w, d) {
  'use strict';
  if (w.SDAMBoot) return;

  var html = d.documentElement;

  /* ---------------------------------------------------------------- timing */
  /* Milliseconds. Change SDAMBoot.timing.* before calling run() (BRAND.md lists them). */
  var T = {
    assemble: 900,  // a) the two frames glide in and interlock
    fill: 600,      // b) L-fills sweep in, green LED powers on (overlaps the end of a)
    load: 760,      // c) progress bar, minimum (it also waits for fonts + window load)
    form: 600,      // d) mark glides left, wordmark reveals to its right
    fly: 600,       // e) lockup flies onto the header lockup, overlay dissolves
    handoff: 120,   //    the flying copy fades off the real header lockup
    cap: 4000,      // whole intro never longer than this (waiting included)
    skip: 350,      // click / tap / key / wheel -> landed and gone within this
    reduced: 700,   // prefers-reduced-motion version (fade in, hold, fade out)
    late: 2500      // run() later than this after navigation -> short version
  };
  /* After a skip the rest plays compressed: the running step finishes in `now`, then
     form + fly + handoff. Shares of T.skip: 40 + 60 + 120 + 30 ms at T.skip = 350
     (measured: landed 160-300 ms, overlay gone 200-330 ms after the input). */
  function sk(step) { return { now: 40, form: 60, fly: 120, handoff: 30 }[step] * T.skip / 350; }

  /* ----------------------------------------------------------- utilities */
  var noop = function () {};
  var now = function () { return w.performance && performance.now ? performance.now() : Date.now(); };
  var raf = w.requestAnimationFrame ? w.requestAnimationFrame.bind(w) : function (f) { return setTimeout(f, 16); };
  var wait = function (ms) { return new Promise(function (r) { setTimeout(r, Math.max(0, ms)); }); };
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var sub = function (u, a, b) { return clamp((u - a) / (b - a), 0, 1); };
  var px = function (v) { return (Math.round(v * 100) / 100) + 'px'; };
  var LINEAR_OK = !!(w.CSS && CSS.supports && CSS.supports('animation-timing-function', 'linear(0, 1)'));

  function bezier(x1, y1, x2, y2) {
    function a(p1, p2) { return 1 - 3 * p2 + 3 * p1; }
    function b(p1, p2) { return 3 * p2 - 6 * p1; }
    function c(p1) { return 3 * p1; }
    function at(t, p1, p2) { return ((a(p1, p2) * t + b(p1, p2)) * t + c(p1)) * t; }
    function slope(t, p1, p2) { return 3 * a(p1, p2) * t * t + 2 * b(p1, p2) * t + c(p1); }
    return function (x) {
      if (x <= 0) return 0;
      if (x >= 1) return 1;
      var t = x, i, s;
      for (i = 0; i < 8; i++) {
        s = slope(t, x1, x2);
        if (Math.abs(s) < 1e-6) break;
        t -= (at(t, x1, x2) - x) / s;
      }
      if (t < 0 || t > 1 || Math.abs(at(t, x1, x2) - x) > 1e-4) {   // bisection fallback
        var lo = 0, hi = 1;
        for (i = 0; i < 30; i++) { t = (lo + hi) / 2; if (at(t, x1, x2) < x) lo = t; else hi = t; }
      }
      return at(t, y1, y2);
    };
  }
  // ease-out approach that overshoots to 1+os at tp, then a soft cosine settle back to 1
  function approach(tp, os) {
    var out = bezier(.25, .8, .3, 1);
    return function (t) {
      if (t <= 0) return 0;
      if (t >= 1) return 1;
      if (t < tp) return (1 + os) * out(t / tp);
      return 1 + os * (1 + Math.cos(Math.PI * (t - tp) / (1 - tp))) / 2;
    };
  }
  function linearEasing(f, fallback) {
    if (!LINEAR_OK) return fallback;
    var p = [];
    for (var i = 0; i <= 48; i++) p.push(i === 48 ? 1 : Math.round(f(i / 48) * 10000) / 10000);
    return 'linear(' + p.join(',') + ')';
  }
  var E = {
    glide: bezier(.62, 0, .18, 1),    // mark slides into the lockup
    reveal: bezier(.22, .7, .2, 1)    // wordmark wipe
  };
  var EASE = {
    frame: linearEasing(approach(.62, .055), 'cubic-bezier(.25,1.18,.4,1)'),   // glide in, tiny overshoot, settle
    led: linearEasing(approach(.42, .1), 'cubic-bezier(.3,1.4,.5,1)'),          // LED pops on (never dips below 1)
    sharpen: 'cubic-bezier(.2,.75,.25,1)',
    sweep: 'cubic-bezier(.55,.06,.3,1)',
    out: 'cubic-bezier(.16,1,.3,1)',
    inOut: 'cubic-bezier(.65,0,.35,1)',
    fly: 'cubic-bezier(.55,0,.1,1)',
    dissolve: 'cubic-bezier(.4,0,.2,1)'
  };
  function sample(n, f) {
    var k = [];
    for (var i = 0; i <= n; i++) { var o = f(i / n); o.offset = i / n; k.push(o); }
    return k;
  }

  /* ------------------------------------------------------------- artwork */
  /* viewBox 0 0 327 327. The fills are drawn 3 units bigger UNDER the frames so the
     split layers never show seams; once assembled the original artwork is swapped in. */
  var ART = {
    full: '<path class="sdam-boot__frame" d="M90 0H327V237H237V327H0V90H90Z"/>' +
          '<path fill="#EFB435" d="M126 36H291V201H237V90H126Z"/>' +
          '<path fill="#891539" d="M36 126H90V237H201V291H36Z"/>' +
          '<rect fill="#007A34" x="126" y="126" width="75" height="75"/>',
    yellow: '<path fill="#EFB435" d="M123 33H294V204H234V93H123Z"/>',
    maroon: '<path fill="#891539" d="M33 123H93V234H204V294H33Z"/>',
    green: '<rect fill="#007A34" x="123" y="123" width="81" height="81"/>',
    tr: '<path class="sdam-boot__frame" fill-rule="evenodd" d="M90 0H327V237H90ZM126 36V201H291V36Z"/>',
    bl: '<path class="sdam-boot__frame" fill-rule="evenodd" d="M0 90H237V327H0ZM36 126V291H201V126Z"/>'
  };
  function svg(cls, inner) {
    return '<svg class="' + cls + '" viewBox="0 0 327 327" aria-hidden="true" focusable="false">' + inner + '</svg>';
  }
  var TEMPLATE =
    '<div class="sdam-boot__bg"></div>' +
    '<div class="sdam-boot__fly">' +
      '<div class="sdam-lockup sdam-boot__lockup">' +
        '<span class="sdam-lockup__mark sdam-boot__slot"></span>' +
        '<span class="sdam-lockup__text sdam-boot__text">' +
          '<span class="sdam-lockup__name">SDAM Lab</span>' +
          '<span class="sdam-lockup__tag">Struct Des &amp; Manuf Lab</span>' +
        '</span>' +
      '</div>' +
      '<div class="sdam-boot__mark">' +
        svg('sdam-boot__part sdam-boot__y', ART.yellow) +
        svg('sdam-boot__part sdam-boot__m', ART.maroon) +
        svg('sdam-boot__part sdam-boot__g', ART.green) +
        svg('sdam-boot__part sdam-boot__tr', ART.tr) +
        svg('sdam-boot__part sdam-boot__bl', ART.bl) +
        svg('sdam-boot__full', ART.full) +
        '<i class="sdam-boot__led"></i>' +
      '</div>' +
    '</div>' +
    '<div class="sdam-boot__bar"><i></i></div>';

  /* L-sweep clip paths (6-vertex polygons, in artwork units -> %).
     Maroon: the head runs down the left arm, then right along the bottom arm.
     Yellow is the same path rotated 180deg (up the right arm, then left along the top),
     so the two fills sweep in like a pinwheel. All clip edges end up under the frames. */
  var XA = 93, YT = 225, Y0 = 112;   // Y0: the head starts clear of the shape (no AA hairline)
  var MAROON_PATH = [
    [[0, 0], [XA, 0], [XA, Y0], [XA, Y0], [XA, Y0], [0, Y0]],
    [[0, 0], [XA, 0], [XA, YT], [XA, YT], [XA, YT], [0, YT]],
    [[0, 0], [XA, 0], [XA, YT], [XA, YT], [XA, 294], [0, 294]],
    [[0, 0], [XA, 0], [XA, YT], [204, YT], [204, 294], [0, 294]]
  ];
  var SWEEP_OFFSETS = [0, (YT - Y0) / (294 - Y0 + 111), (294 - Y0) / (294 - Y0 + 111), 1];
  function poly(pts, flip) {
    return 'polygon(' + pts.map(function (p) {
      var x = flip ? 327 - p[0] : p[0], y = flip ? 327 - p[1] : p[1];
      return (x / 3.27).toFixed(3) + '% ' + (y / 3.27).toFixed(3) + '%';
    }).join(',') + ')';
  }
  function sweepFrames(flip) {
    return MAROON_PATH.map(function (pts, i) { return { opacity: 1, clipPath: poly(pts, flip), offset: SWEEP_OFFSETS[i] }; });
  }

  /* --------------------------------------------------------------- state */
  var S = null;

  function fire(name, detail) {
    try { d.dispatchEvent(new CustomEvent(name, { detail: detail || {} })); } catch (e) { /* very old browsers */ }
  }
  function anim(el, frames, o) {
    var a = el.animate(frames, {
      duration: Math.max(1, o.duration),
      delay: o.delay || 0,
      easing: o.easing || 'linear',
      fill: o.fill || 'both'
    });
    if (S) S.anims.push(a);
    return a;
  }
  // NB: a cancelled animation gets a brand-new *pending* finished promise, so never wait on those
  function settled(list) {
    return Promise.all(list.filter(function (a) { return a && a.playState !== 'idle'; })
      .map(function (a) { return a.finished.catch(noop); }));
  }
  function drop(a) {
    if (!a) return;
    try { a.cancel(); } catch (e) { /* ignore */ }
    if (S) { var i = S.anims.indexOf(a); if (i >= 0) S.anims.splice(i, 1); }
  }
  function speedUp(a, ms) {
    try {
      if (a.playState === 'finished' || a.playState === 'idle') return;
      var ct = a.effect.getComputedTiming();
      var rem = ct.endTime - (ct.localTime == null ? 0 : ct.localTime);
      if (rem <= 0) return;
      var rate = Math.max(a.playbackRate || 1, rem / ms);
      if (a.updatePlaybackRate) a.updatePlaybackRate(rate); else a.playbackRate = rate;
    } catch (e) { /* ignore */ }
  }
  function rect(el) { return el.getBoundingClientRect(); }
  function phase(name) {
    S.phase = name;
    S.marks[name] = Math.round(now() - S.t0);
    fire('sdam:boot-phase', { phase: name, t: S.marks[name] });
  }
  function q(sel) { return S.root.querySelector(sel); }

  /* ----------------------------------------------------------- public API */
  function run(opts) {
    if (S) return S.promise;
    opts = opts || {};
    var resolveFn;
    S = {
      opts: opts,
      anims: [],
      skipping: false,
      done: false,
      revealed: false,
      phase: 'idle',
      marks: {},
      t0: now(),
      promise: new Promise(function (r) { resolveFn = r; })
    };
    S.resolve = resolveFn;
    S.skipP = new Promise(function (r) { S.wake = r; });

    var booting = html.classList.contains('sdam-booting');
    if (!booting || !d.body || !Element.prototype.animate || d.visibilityState === 'hidden') {
      html.classList.remove('sdam-booting');
      raf(function () { finish({ played: false }); });
      return S.promise;
    }
    try {
      start();
    } catch (e) {
      hardStop(e);
    }
    return S.promise;
  }

  function skip() {
    if (!S || S.done || S.skipping || !S.root) return;
    S.skipping = true;
    S.skipAt = now();
    S.marks.skip = Math.round(S.skipAt - S.t0);
    // finish whatever is running quickly, then play the remaining steps compressed
    var budget = sk(S.phase === 'fly' ? 'fly' : S.phase === 'handoff' ? 'handoff' : S.phase === 'form' ? 'form' : 'now');
    S.anims.forEach(function (a) { speedUp(a, budget); });
    S.wake();
  }

  /* ---------------------------------------------------------------- start */
  function start() {
    var o = S.opts;
    var theme = o.theme || html.getAttribute('data-sdam-theme') || 'light';
    S.theme = theme === 'dark' ? 'dark' : 'light';
    S.reduced = !!(w.matchMedia && w.matchMedia('(prefers-reduced-motion: reduce)').matches);
    S.short = S.reduced || now() > T.late;

    var root = d.createElement('div');
    root.className = 'sdam-boot sdam-boot--' + S.theme;
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML = TEMPLATE;
    fitToVisualViewport(root);
    // The overlay is sized to the visible area at this moment, so it is centred on what the user sees. Its background is
    // painted by a separate cover under it that reaches past the top and bottom of the screen: on phones the visible
    // area grows when the address bar or toolbar slides away, and the page also draws behind a see-through bottom bar
    // or gesture bar; that room shows the cover colour instead of the page (owner report 2026-12-18). One layer, not
    // two, so the dissolve looks as before (two same-colour layers fading together would be more opaque mid-fade).
    var under = d.createElement('div');
    under.className = 'sdam-boot-under sdam-boot-under--' + S.theme;
    under.setAttribute('aria-hidden', 'true');
    d.body.appendChild(under);
    S.under = under;
    d.body.appendChild(root);
    S.root = root;
    S.el = {
      bg: q('.sdam-boot__bg'), fly: q('.sdam-boot__fly'), lockup: q('.sdam-boot__lockup'),
      slot: q('.sdam-boot__slot'), text: q('.sdam-boot__text'), mark: q('.sdam-boot__mark'),
      y: q('.sdam-boot__y'), m: q('.sdam-boot__m'), g: q('.sdam-boot__g'),
      tr: q('.sdam-boot__tr'), bl: q('.sdam-boot__bl'), full: q('.sdam-boot__full'),
      led: q('.sdam-boot__led'), bar: q('.sdam-boot__bar'), fill: q('.sdam-boot__bar > i')
    };
    if (S.theme === 'dark') S.el.lockup.classList.add('sdam-lockup--reverse');

    hideTarget(findTarget());
    html.classList.add('sdam-boot-active', 'sdam-boot-cover');
    html.classList.remove('sdam-booting');      // the overlay now covers the page itself
    bindInputs();

    // readiness = the lockup font + window load + all pending fonts
    var F = d.fonts;
    S.fontsP = (F && F.load ? Promise.all([
      F.load('700 100px "Pretendard Variable"', 'SDAM Lab'),
      F.load('600 100px "Pretendard Variable"', 'STRUCT DES & MANUF LAB')
    ]) : Promise.resolve()).catch(noop);
    var loadP = d.readyState === 'complete' ? Promise.resolve() :
      new Promise(function (r) { w.addEventListener('load', r, { once: true }); });
    S.readyP = Promise.all([S.fontsP, loadP]).then(function () { return F && F.ready; }).catch(noop);

    S.failsafe = setTimeout(function () { hardStop(new Error('timeout')); }, T.cap + 3500);
    fire('sdam:boot-start', { theme: S.theme, reduced: S.reduced });

    (S.short ? playShort() : playFull()).then(function () {
      finish({ played: true });
    }, hardStop);
  }

  /* ------------------------------------------------------ full choreography */
  async function playFull() {
    assemble();                       // a) + b): scheduled up front on one clock
    await loading();                  // c)
    await form();                     // d)
    await flyHome();                  // e)
  }

  /* a) frames assemble, b) fills sweep + LED power-on */
  function assemble() {
    phase('assemble');
    var e = S.el, ma = e.mark.offsetWidth || 120;
    var off = ma * 0.5, blur = Math.max(6, ma * 0.08);
    var A = T.assemble, F = T.fill;    // defaults 900 / 600 give the times in the comments
    var tA = A * .022, tB = A * .111;  // 20 / 100: the two frames are slightly staggered

    // a) top-right frame glides in from up-right, bottom-left from down-left
    anim(e.tr, [{ transform: 'translate(' + px(off) + ',' + px(-off) + ') scale(1.18)' }, { transform: 'none' }],
      { duration: A * .956, delay: tA, easing: EASE.frame });                       // 860
    anim(e.tr, [{ opacity: 0, filter: 'blur(' + px(blur) + ')' }, { opacity: 1, filter: 'blur(0px)' }],
      { duration: A * .578, delay: tA, easing: EASE.sharpen });                     // 520
    anim(e.bl, [{ transform: 'translate(' + px(-off) + ',' + px(off) + ') scale(1.18)' }, { transform: 'none' }],
      { duration: A * .956, delay: tB, easing: EASE.frame });
    anim(e.bl, [{ opacity: 0, filter: 'blur(' + px(blur) + ')' }, { opacity: 1, filter: 'blur(0px)' }],
      { duration: A * .578, delay: tB, easing: EASE.sharpen });

    // b) maroon + yellow L-fills sweep along their L (pinwheel), then the LED powers on
    var tFill = A * .933, tLed = A + F * .567;                                      // 840 / 1240
    anim(e.m, sweepFrames(false), { duration: F * .9, delay: tFill, easing: EASE.sweep });   // 540
    anim(e.y, sweepFrames(true), { duration: F * .9, delay: tFill, easing: EASE.sweep });

    anim(e.g, [{ opacity: 1, transform: 'scale(0)' }, { opacity: 1, transform: 'none' }],
      { duration: F * 1.033, delay: tLed, easing: EASE.led });                      // 620
    anim(e.g, [{ filter: 'brightness(2.3) saturate(1.25)' }, { filter: 'brightness(1) saturate(1)' }],
      { duration: F * 1.167, delay: tLed + 40, easing: EASE.out });                 // 700
    // the LED light bleeds into the navy around it (screen blend: invisible on white)
    anim(e.led, [
      { opacity: 0, transform: 'scale(.4)' },
      { opacity: 0.9, transform: 'scale(1.45)', offset: 0.2 },
      { opacity: 0, transform: 'scale(1.9)' }
    ], { duration: F * 1.667, delay: tLed + 20, easing: 'cubic-bezier(.25,.6,.3,1)' });  // 1000

    // c) the progress bar appears under the mark
    anim(e.bar, [{ opacity: 0, transform: 'scaleX(.55)' }, { opacity: 1, transform: 'none' }],
      { duration: F * .7, delay: A + F * .8, easing: EASE.out });                   // 420 @ 1380
    // fill to 84% when the minimum load time is up, then creep while waiting for readiness
    S.tBarFill = A + F * .9;                                                        // 1440
    var creep = 2000, at84 = clamp((T.load - 140) / creep, .05, .9);                // .31
    S.fillAnim = anim(e.fill, [
      { transform: 'scaleX(0)', easing: 'cubic-bezier(.3,.55,.35,1)' },
      { transform: 'scaleX(.84)', offset: at84, easing: 'cubic-bezier(.2,.6,.35,1)' },
      { transform: 'scaleX(.96)' }
    ], { duration: creep, delay: S.tBarFill });
  }

  /* c) wait for real readiness (fonts + load), bounded by the cap; then complete the bar */
  async function loading() {
    var tMin = S.t0 + S.tBarFill + T.load - 140;                 // bar reached ~84%
    var tCap = S.t0 + T.cap - T.form - T.fly - T.handoff - 200;   // must start completing by here
    var minP = wait(tMin - now()), capP = wait(tCap - now());
    await Promise.race([S.skipP, capP, Promise.all([minP, S.readyP])]);
    phase('loaded');
    var e = S.el;
    if (S.skipping) {
      await settled(S.anims.filter(function (a) { return a !== S.fillAnim; }));
      return;
    }
    try { S.fillAnim.commitStyles(); } catch (err) { /* ignore */ }
    drop(S.fillAnim);
    await settled([anim(e.fill, [{ transform: getComputedStyle(e.fill).transform }, { transform: 'none' }],
      { duration: 200, easing: EASE.inOut })]);
  }

  /* d) swap in the original artwork, glide the mark left, reveal the wordmark to its right */
  async function form() {
    phase('form');
    var e = S.el, D = S.skipping ? sk('form') : T.form;
    swapToArtwork();
    anim(e.bar, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scaleX(.92)' }],
      { duration: Math.min(D, 240), easing: 'cubic-bezier(.4,0,1,1)' });

    var mr = rect(e.mark), sr = rect(e.slot), tr = rect(e.text);
    var mcx = mr.left + mr.width / 2, mcy = mr.top + mr.height / 2;
    var dx = sr.left + sr.width / 2 - mcx, dy = sr.top + sr.height / 2 - mcy;
    var k = sr.width / mr.width, m = sr.width, W = tr.width, Tl = tr.left;
    var slide = 0.12 * m, u0 = 0.14, N = 36;

    var list = [];
    list.push(anim(e.mark, sample(N, function (u) {
      var g = E.glide(u);
      return { transform: 'translate(' + px(dx * g) + ',' + px(dy * g) + ') scale(' + (1 + (k - 1) * g).toFixed(5) + ')' };
    }), { duration: D }));

    // the visible part of the wordmark starts at the mark's right edge (it emerges from
    // behind the mark) and a wipe front runs to the right
    var textAnim = anim(e.text, sample(N, function (u) {
      var g = E.glide(u), r = E.reveal(sub(u, u0, 1));
      var R = mcx + dx * g + mr.width * (1 + (k - 1) * g) / 2;
      var tx = -slide * (1 - r);
      var edge = R - (Tl + tx);                          // mark's right edge, text-local
      var left = clamp(edge, 0, W + 6);
      var front = clamp(edge + (W + 6 - edge) * r, left, W + 6);   // wipe: mark edge -> past the end
      return {
        transform: 'translateX(' + px(tx) + ')',
        clipPath: 'polygon(' + px(left) + ' -40%,' + px(front) + ' -40%,' + px(front) + ' 140%,' + px(left) + ' 140%)'
      };
    }), { duration: D });
    list.push(textAnim);

    // slight letter-spacing settle (per-letter transforms, kerning preserved)
    var letters = splitLetters(e.text);
    letters.forEach(function (line) {
      var step = (0.15 * m) / Math.max(1, line.count - 1);
      line.spans.forEach(function (s) {
        list.push(anim(s.el, [{ transform: 'translateX(' + px(s.i * step) + ')' }, { transform: 'none' }],
          { duration: D * (1 - u0) + (S.skipping ? 0 : 60), delay: D * u0, easing: 'cubic-bezier(.18,.8,.24,1)' }));
      });
    });

    await settled(list);
    unsplitLetters(letters);
    e.text.style.clipPath = 'none';     // inline + cancel: the wordmark is now plain, unclipped text
    e.text.style.transform = 'none';
    drop(textAnim);
  }

  /* e) FLIP the lockup onto the header lockup while the overlay dissolves */
  async function flyHome() {
    phase('fly');
    var e = S.el, D = S.skipping ? sk('fly') : T.fly;
    var L = landing();
    reveal();

    var frost = null;
    if (!S.skipping) {
      frost = d.createElement('div');
      frost.className = 'sdam-boot__frost';
      S.root.insertBefore(frost, e.bg);
    }
    var dissolve = fadeCover({ duration: D * 0.8, delay: D * 0.06, easing: EASE.dissolve });
    if (frost) dissolve.push(anim(frost, [{ opacity: 1 }, { opacity: 0 }], { duration: D * 0.82, delay: D * 0.22, easing: EASE.dissolve }));

    var flight;
    if (L) {
      hideTarget(L.el);
      flight = anim(e.fly, [{ transform: 'none' }, { transform: 'translate(' + px(L.tx) + ',' + px(L.ty) + ') scale(' + L.s.toFixed(5) + ')' }],
        { duration: D, easing: EASE.fly });
      if (!L.textVisible) anim(e.text, [{ opacity: 1 }, { opacity: 0 }], { duration: D * 0.45, easing: 'ease-out' });
    } else {
      // no visible target: settle back slightly and fade with the overlay
      var fr = rect(e.fly), cx = fr.width / 2, cy = fr.height * 0.48, s = 0.94;
      flight = anim(e.fly, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translate(' + px(cx * (1 - s)) + ',' + px(cy * (1 - s)) + ') scale(' + s + ')' }],
        { duration: D * 0.9, easing: EASE.dissolve });
    }
    await settled([flight]);

    phase('handoff');
    if (L) {
      showTarget(L.el);
      var H = S.skipping ? sk('handoff') : T.handoff;
      await settled([anim(e.fly, [{ opacity: 1 }, { opacity: 0 }], { duration: H, easing: 'linear' })]);
    }
    await settled(dissolve);          // let the frost finish clearing
  }

  /* ------------------------------------------------ prefers-reduced-motion */
  async function playShort() {
    phase('short');
    var e = S.el;
    swapToArtwork();
    // place the assembled lockup directly (no flying, no springs)
    var mr = rect(e.mark), sr = rect(e.slot);
    var dx = sr.left + sr.width / 2 - (mr.left + mr.width / 2), dy = sr.top + sr.height / 2 - (mr.top + mr.height / 2);
    e.mark.style.transform = 'translate(' + px(dx) + ',' + px(dy) + ') scale(' + (sr.width / mr.width).toFixed(5) + ')';
    e.text.style.clipPath = 'none';
    e.fly.style.opacity = '0';
    // don't let the font swap mid-fade
    await Promise.race([S.fontsP, wait(450), S.skipP]);
    var total = S.skipping ? 200 : T.reduced;
    var fin = Math.round(total * 0.33), hold = Math.round(total * 0.27), fout = total - fin - hold;
    if (S.skipping) { fin = 0; hold = 0; }
    anim(e.fly, [{ opacity: 0 }, { opacity: 1 }], { duration: fin || 1, easing: 'ease-out' });
    await Promise.race([wait(fin + hold), S.skipP]);
    if (S.skipping) fout = Math.min(fout, 160);
    reveal();
    var t = findTarget();
    if (t) showTarget(t);
    await settled(fadeCover({ duration: fout, easing: EASE.inOut }).concat([
      anim(e.fly, [{ opacity: 1 }, { opacity: 0 }], { duration: fout, easing: EASE.inOut })
    ]));
  }

  /* ------------------------------------------------------------- helpers */
  // the background dissolves: the cover under the overlay (.sdam-boot-under) is the only layer that paints it
  function fadeCover(o) {
    return [anim(S.under || S.el.bg, [{ opacity: 1 }, { opacity: 0 }], o)];
  }

  // Center on what the user actually sees: on phones a page with accidental horizontal
  // overflow widens the layout viewport, and a plain inset:0 overlay would be off-center.
  function fitToVisualViewport(root) {
    var vv = w.visualViewport;
    if (!vv || Math.abs((vv.scale || 1) - 1) > 0.01) return;
    var st = root.style;
    st.left = px(vv.offsetLeft); st.top = px(vv.offsetTop);
    st.right = 'auto'; st.bottom = 'auto';
    st.width = px(vv.width); st.height = px(vv.height);
    st.setProperty('--vw', px(vv.width));
    st.setProperty('--vh', px(vv.height));
  }

  function swapToArtwork() {
    var e = S.el;
    e.full.style.opacity = '1';
    [e.y, e.m, e.g, e.tr, e.bl].forEach(function (p) { p.style.visibility = 'hidden'; });
  }

  function splitLetters(textEl) {
    var out = [], range = d.createRange();
    var ink = getComputedStyle(textEl).color;
    var lines = textEl.querySelectorAll('.sdam-lockup__name, .sdam-lockup__tag');
    for (var li = 0; li < lines.length; li++) {
      var line = lines[li], node = line.firstChild;
      if (!node || node.nodeType !== 3) continue;
      var lr = rect(line), str = node.data, layer = d.createElement('span'), spans = [], first = null;
      layer.className = 'sdam-boot__letters';
      layer.style.color = ink;
      for (var i = 0; i < str.length; i++) {
        if (str.charAt(i) === ' ') continue;
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        var r = range.getBoundingClientRect();
        var sp = d.createElement('span');
        sp.textContent = str.charAt(i);
        sp.style.left = px(r.left - lr.left);
        sp.style.top = px(r.top - lr.top);
        layer.appendChild(sp);
        spans.push({ el: sp, i: i });
        if (!first) first = { el: sp, r: r };
      }
      line.appendChild(layer);
      if (first) {   // calibrate: the copied glyph must sit exactly on the original glyph
        range.setStart(first.el.firstChild, 0);
        range.setEnd(first.el.firstChild, 1);
        var c = range.getBoundingClientRect();
        layer.style.transform = 'translate(' + px(first.r.left - c.left) + ',' + px(first.r.top - c.top) + ')';
      }
      line.style.color = 'transparent';
      out.push({ line: line, layer: layer, spans: spans, count: str.length });
    }
    return out;
  }
  function unsplitLetters(list) {
    list.forEach(function (l) {
      l.line.style.color = '';
      if (l.layer.parentNode) l.layer.parentNode.removeChild(l.layer);
    });
  }

  function findTarget() {
    var t = S && S.opts.target;
    if (!t) return null;
    try {
      return typeof t === 'string' ? d.querySelector(t) : (t.nodeType === 1 ? t : null);
    } catch (e) { return null; }
  }
  function hideTarget(t) {
    if (!t || S.hidden === t) return;
    if (S.hidden && S.hidden !== t) showTarget(S.hidden);
    t.classList.add('sdam-boot-target');
    S.hidden = t;
  }
  function showTarget(t) {
    if (!t) return;
    t.classList.add('sdam-boot-instant');
    t.classList.remove('sdam-boot-target');
    if (S && S.hidden === t) S.hidden = null;
    raf(function () { raf(function () { t.classList.remove('sdam-boot-instant'); }); });
  }

  /* where the boot lockup must land: maps the boot mark slot onto the header mark */
  function landing() {
    var t = findTarget();
    if (!t) return null;
    var tm = t.querySelector('.sdam-lockup__mark') || t.querySelector('svg');
    var box = rect(tm || t), vw = w.innerWidth, vh = w.innerHeight;
    if (box.width < 2 || box.height < 2 || box.bottom <= 0 || box.right <= 0 || box.top >= vh || box.left >= vw) return null;
    // the fly layer scales about its own top-left (transform-origin 0 0):
    // a point p lands at  o + t + s * (p - o)
    var o = rect(S.el.fly), sr = rect(S.el.slot), s, tx, ty;
    if (tm) {
      s = box.width / sr.width;
      tx = box.left - o.left - s * (sr.left - o.left);
      ty = box.top - o.top - s * (sr.top - o.top);
    } else {        // target is not a lockup: fit our lockup into its box
      var lr = rect(S.el.lockup);
      s = Math.min(box.width / lr.width, box.height / lr.height);
      tx = box.left + (box.width - lr.width * s) / 2 - o.left - s * (lr.left - o.left);
      ty = box.top + (box.height - lr.height * s) / 2 - o.top - s * (lr.top - o.top);
    }
    var tt = t.querySelector('.sdam-lockup__text');
    var ttr = tt && rect(tt);
    var textVisible = !!(tt && ttr.width > 1 && getComputedStyle(tt).display !== 'none');
    // landing error of the wordmark (debug: SDAMBoot.last.textError should be ~0)
    var br = rect(S.el.text);
    S.textError = ttr ? {
      x: +(o.left + tx + s * (br.left - o.left) - ttr.left).toFixed(2),
      y: +(o.top + ty + s * (br.top - o.top) - ttr.top).toFixed(2),
      w: +(s * br.width - ttr.width).toFixed(2)
    } : null;
    return { el: t, s: s, tx: tx, ty: ty, textVisible: textVisible && !!tm };
  }

  function reveal() {
    if (S.revealed) return;
    S.revealed = true;
    S.root.classList.add('is-revealing');
    if (S.under) S.under.classList.add('is-revealing');
    html.classList.remove('sdam-boot-cover');
    html.classList.add('sdam-boot-reveal');
    fire('sdam:boot-reveal', { skipped: S.skipping });
  }

  /* ------------------------------------------------------------------ input */
  var SCROLL_KEYS = { ' ': 1, Spacebar: 1, PageUp: 1, PageDown: 1, Home: 1, End: 1, ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1 };
  function onKey(e) {
    if (SCROLL_KEYS[e.key] && !e.ctrlKey && !e.metaKey && !e.altKey) e.preventDefault();
    skip();
  }
  function onWheel(e) { if (e.cancelable) e.preventDefault(); skip(); }
  function onTouchMove(e) { if (e.cancelable) e.preventDefault(); }
  function onPointer() { skip(); }   // never prevented: once revealing, clicks reach the page
  function bindInputs() {
    w.addEventListener('keydown', onKey, true);
    w.addEventListener('wheel', onWheel, { passive: false, capture: true });
    w.addEventListener('touchmove', onTouchMove, { passive: false, capture: true });
    w.addEventListener('pointerdown', onPointer, true);
  }
  function unbindInputs() {
    w.removeEventListener('keydown', onKey, true);
    w.removeEventListener('wheel', onWheel, { capture: true });
    w.removeEventListener('touchmove', onTouchMove, { capture: true });
    w.removeEventListener('pointerdown', onPointer, true);
  }

  /* ----------------------------------------------------------------- finish */
  function finish(info) {
    if (!S || S.done) return;
    S.done = true;
    S.phase = 'done';
    clearTimeout(S.failsafe);
    if (S.root) unbindInputs();      // (bound only once the overlay exists)
    var t = findTarget();
    if (S.hidden) showTarget(S.hidden);
    if (t && t.classList.contains('sdam-boot-target')) showTarget(t);
    if (S.root && S.root.parentNode) S.root.parentNode.removeChild(S.root);
    if (S.under && S.under.parentNode) S.under.parentNode.removeChild(S.under);
    S.anims.length = 0;
    html.classList.remove('sdam-booting', 'sdam-boot-active', 'sdam-boot-cover');
    if (!S.revealed) {
      S.revealed = true;
      html.classList.add('sdam-boot-reveal');
      fire('sdam:boot-reveal', { skipped: S.skipping });
    }
    html.classList.add('sdam-boot-done');
    var detail = {
      played: !!(info && info.played),
      skipped: S.skipping,
      reduced: !!S.short,
      duration: Math.round(now() - S.t0),
      skipToLand: S.skipAt ? Math.round(now() - S.skipAt) : null,
      marks: S.marks,
      textError: S.textError || null
    };
    api.last = detail;
    fire('sdam:boot-done', detail);
    S.resolve(detail);
  }
  function hardStop(err) {
    if (err && w.console && console.warn) console.warn('[SDAMBoot] intro aborted:', err && err.message ? err.message : err);
    try { S.anims.forEach(function (a) { a.cancel(); }); } catch (e) { /* ignore */ }
    finish({ played: false });
  }

  var api = {
    version: '1.0.1',
    timing: T,
    run: run,
    skip: skip,
    isActive: function () { return !!(S && !S.done && S.root); },
    last: null
  };
  w.SDAMBoot = api;
})(window, document);
