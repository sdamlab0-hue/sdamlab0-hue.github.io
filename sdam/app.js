/*!
 * SDAM Lab — the site (site/sdam): the light concept (a1) as the base, with 라이트 / 다크 / 자동 modes.
 * Single-page renderer for window.SITE (../data.js), hash router, motion system and display modes.
 * live.js (before this file) merges the live content of the sdam-site Worker into window.SITE (worker/DESIGN.md §10):
 * the header is drawn at once, the page waits for window.SDAM_LIVE (see "init" at the end).
 *   ?static=1  QA mode: no boot, no motion, every state final, data.js only (used by tools/check_render.py)
 *   ?intro=0   skip the boot intro (motion stays on)
 *   ?live=0    data.js only (live.js does not ask the Worker)
 *   ?theme=light|dark|auto  QA override of the display mode for this load only (never stored)
 * Only transform / opacity / clip-path (+ filter on entrances) are animated.
 */
(function () {
  'use strict';

  var w = window, d = document, html = d.documentElement;
  var SITE = w.SITE;
  var main = d.getElementById('main');
  if (!SITE || !main) {
    if (main) main.innerHTML = '<p style="padding:120px 20px;text-align:center">data.js를 불러오지 못했습니다.</p>';
    return;
  }
  var meta = SITE.meta, NAV = SITE.nav, PAGES = SITE.pages;

  var STATIC = html.classList.contains('qa-static');
  var rmq = w.matchMedia ? w.matchMedia('(prefers-reduced-motion: reduce)') : null;
  function reducedNow() { return !!(rmq && rmq.matches); }
  var REDUCED = reducedNow();
  var MOTION = !STATIC && !REDUCED;
  if (REDUCED) html.classList.add('rm');
  try { if ('scrollRestoration' in history) history.scrollRestoration = 'manual'; } catch (e) { /* ignore */ }

  /* ================================================================ utils */
  var raf = w.requestAnimationFrame ? w.requestAnimationFrame.bind(w) : function (f) { return setTimeout(f, 16); };
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function smooth(t) { return t * t * (3 - 2 * t); }
  function easeOutExpo(t) { return t >= 1 ? 1 : 1 - Math.pow(2, -10 * t); }
  function debounce(f, ms) { var t; return function () { clearTimeout(t); t = setTimeout(f, ms); }; }
  function $(s, r) { return (r || d).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || d).querySelectorAll(s)); }
  function scrollY() { return w.scrollY || w.pageYOffset || 0; }
  function docTop(el) { return el.getBoundingClientRect().top + scrollY(); }
  /* site/ files resolve from ../; uploads (media/<yyyy>/<32 hex>.<ext>) from the Worker that served the live content,
     or from ../media/ (the static snapshot, tools/build_data.py) without live content */
  function asset(p) { p = String(p || ''); return (/^media\//.test(p) && SITE.live ? SITE.live.api + '/' : '../') + p; }
  /* a picture size from meta.assets: a whole number of pixels, else 0 (never anything else in a width / height attribute) */
  function px(v) { v = +v; return v >= 1 && v <= 100000 ? Math.round(v) : 0; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9가-힣]+/g, '-').replace(/^-|-$/g, '') || 'x'; }
  function tel(s) { return 'tel:' + String(s).replace(/[^\d+]/g, ''); }
  function tcase(s) { return /^[A-Z][A-Z\s]+$/.test(s) ? s.charAt(0) + s.slice(1).toLowerCase() : s; }
  function blockOf(page, type) { return (page.blocks || []).filter(function (b) { return b.type === type; })[0]; }
  function blocksOf(page, type) { return (page.blocks || []).filter(function (b) { return b.type === type; }); }
  function flat(groups) { return [].concat.apply([], (groups || []).map(function (g) { return g.items || g.members || []; })); }
  function firstWord(s) { return String(s).split(' ')[0]; }
  function sum(a) { return a.reduce(function (x, y) { return x + y; }, 0); }

  var CHEV = '<span class="chev" aria-hidden="true">›</span>';
  var ICON = {
    down: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4.2 6 8l4-3.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    left: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10.2 2.6 4.8 8l5.4 5.4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    right: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.8 2.6 11.2 8l-5.4 5.4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    search: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="5.2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m11 11 3.4 3.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>'
  };
  var LOCKUP = function (href, cls) {
    return '<a class="sdam-lockup' + (cls ? ' ' + cls : '') + '" href="' + href + '" aria-label="SDAM Lab — Structures Design and Manufacturing Laboratory">' +
      '<svg class="sdam-lockup__mark" viewBox="0 0 327 327" aria-hidden="true" focusable="false">' +
      '<path class="sdam-lockup__frame" d="M90 0H327V237H237V327H0V90H90Z"/>' +
      '<path fill="#EFB435" d="M126 36H291V201H237V90H126Z"/>' +
      '<path fill="#891539" d="M36 126H90V237H201V291H36Z"/>' +
      '<rect fill="#007A34" x="126" y="126" width="75" height="75"/></svg>' +
      '<span class="sdam-lockup__text"><span class="sdam-lockup__name">SDAM Lab</span><span class="sdam-lockup__tag">Struct Des &amp; Manuf Lab</span></span></a>';
  };

  /* ================================================================ THEME */
  /* 라이트 / 다크 / 자동. The inline <head> script resolved the mode before the first paint
     (html[data-theme-pref] = light|dark|auto, html[data-theme] = light|dark, html[data-sdam-theme] for the boot).
     From here on it stays live: a choice in any of the three controls (stored in localStorage['sdam-theme']),
     ?theme= (QA override for this load only, never stored), the device setting while in 자동, and other tabs.
     A switch never reloads or scrolls: tokens flip, twin pictures swap, the lockups reverse, theme-color follows. */
  var THEME_KEY = 'sdam-theme';
  var MODES = ['light', 'dark', 'auto'];
  var MODE_KO = { light: '라이트', dark: '다크', auto: '자동' };
  var MODE_ICON = {
    light: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4.1"/><path d="M12 2.6v2.1M12 19.3v2.1M2.6 12h2.1M19.3 12h2.1M5.35 5.35l1.5 1.5M17.15 17.15l1.5 1.5M5.35 18.65l1.5-1.5M17.15 6.85l1.5-1.5"/></svg>',
    dark: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M20.2 14.6A8.4 8.4 0 0 1 9.4 3.8a8.4 8.4 0 1 0 10.8 10.8z"/></svg>',
    auto: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8.3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 3.7a8.3 8.3 0 0 0 0 16.6z" fill="currentColor"/></svg>'
  };
  var CHECK = '<svg class="mode__check" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M3.2 8.6l3.1 3 6.5-7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var Theme = (function () {
    var mq = w.matchMedia ? w.matchMedia('(prefers-color-scheme: dark)') : null;
    function valid(v) { return MODES.indexOf(v) >= 0; }
    function sys() { return mq && mq.matches ? 'dark' : 'light'; }
    var T = {
      pref: valid(html.getAttribute('data-theme-pref')) ? html.getAttribute('data-theme-pref') : 'auto',
      resolved: html.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'
    };
    var animT = 0;
    T.resolve = function (p) { return p === 'auto' ? sys() : p; };
    function swapTwins(t) {
      var out = [];
      $$('img[data-twin]').forEach(function (im) {
        var p = im.getAttribute('data-twin'), m = (meta.assets && meta.assets[p]) || {};
        var dk = t === 'dark' && m.dark;
        var src = asset(dk ? m.dark : p);
        if (im.getAttribute('src') === src) return;
        var W = px(dk ? (m.darkW || m.w) : m.w), H = px(dk ? (m.darkH || m.h) : m.h);
        if (W && H) { im.setAttribute('width', W); im.setAttribute('height', H); }
        im.setAttribute('src', src);
        out.push(im);
      });
      return out;
    }
    function commit(t) {
      T.resolved = t;
      html.setAttribute('data-theme', t);
      html.setAttribute('data-sdam-theme', t);
      html.style.colorScheme = t;
      var tc = d.querySelector('meta[name="theme-color"]');
      if (tc) tc.setAttribute('content', t === 'dark' ? '#000000' : '#ffffff');
      $$('#site-header .sdam-lockup, #site-footer .sdam-lockup').forEach(function (l) { l.classList.toggle('sdam-lockup--reverse', t === 'dark'); });
      return swapTwins(t);
    }
    // swapped pictures that are on screen: wait (briefly) until they are decoded, so the crossfade never shows a gap
    function decoded(list, ms) {
      var vh = w.innerHeight;
      var vis = list.filter(function (im) { var r = im.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < vh; });
      if (!vis.length) return Promise.resolve();
      return Promise.race([
        Promise.all(vis.map(function (im) { return im.decode ? im.decode().catch(function () {}) : null; })),
        new Promise(function (r) { setTimeout(r, ms); })
      ]);
    }
    T.apply = function (t, animate) {
      if (t === T.resolved && html.getAttribute('data-theme') === t) { T.sync(); return; }
      // reduced motion is read at switch time (the OS setting can change while the page is open)
      var anim = animate && !STATIC && !reducedNow() && d.visibilityState !== 'hidden';
      if (anim && typeof d.startViewTransition === 'function') {
        try {
          var vt = d.startViewTransition(function () { var l = commit(t); T.sync(); return decoded(l, 260); });
          ['ready', 'finished', 'updateCallbackDone'].forEach(function (k) { if (vt && vt[k] && vt[k].catch) vt[k].catch(function () {}); });
          return;
        } catch (e) { /* fall back to the transient transition class */ }
      }
      if (anim) {
        html.classList.add('theme-anim');
        clearTimeout(animT);
        animT = setTimeout(function () { html.classList.remove('theme-anim'); }, 340);
      }
      commit(t);
      T.sync();
    };
    T.set = function (p) {
      if (!valid(p)) return;
      T.pref = p;
      html.setAttribute('data-theme-pref', p);
      try { localStorage.setItem(THEME_KEY, p); } catch (e) { /* storage blocked: this page only */ }
      T.apply(T.resolve(p), true);
      T.sync();
    };
    // every control shows the preference (자동 stays 자동 even while it resolves to dark)
    T.sync = function () {
      var p = T.pref, btn = d.getElementById('mode-btn');
      if (btn) {
        if (btn.getAttribute('data-mode') !== p) { btn.innerHTML = MODE_ICON[p]; btn.setAttribute('data-mode', p); }
        btn.setAttribute('aria-label', '화면 모드: ' + MODE_KO[p]);
        btn.title = '화면 모드: ' + MODE_KO[p] + (p === 'auto' ? ' (기기 설정)' : '');
      }
      $$('.mode__item').forEach(function (it) { it.setAttribute('aria-checked', String(it.getAttribute('data-mode') === p)); });
      $$('.seg__track').forEach(function (tr) {
        tr.setAttribute('data-value', p);
        $$('input', tr).forEach(function (r) { r.checked = r.value === p; });
      });
    };
    T.init = function () {
      if (html.getAttribute('data-theme') !== T.resolve(T.pref)) commit(T.resolve(T.pref));   // head script missing or stale
      else commit(T.resolved);
      if (mq) {
        var onMq = function () { if (T.pref === 'auto') T.apply(sys(), true); };
        if (mq.addEventListener) mq.addEventListener('change', onMq); else if (mq.addListener) mq.addListener(onMq);
      }
      w.addEventListener('storage', function (e) {
        if (e.key !== THEME_KEY) return;
        T.pref = valid(e.newValue) ? e.newValue : 'auto';
        html.setAttribute('data-theme-pref', T.pref);
        T.apply(T.resolve(T.pref), false);
        T.sync();
      });
      T.sync();
    };
    return T;
  })();

  /* segmented control (mobile menu, footer): native radios, so arrows / Space work as everywhere else */
  var segN = 0;
  function segHTML(cls) {
    var id = 'seg' + (++segN);
    return '<div class="seg ' + (cls || '') + '" role="radiogroup" aria-labelledby="' + id + '-l">' +
      '<span class="seg__label" id="' + id + '-l">화면 모드</span>' +
      '<div class="seg__track" data-value="' + Theme.pref + '"><span class="seg__thumb" aria-hidden="true"></span>' +
      MODES.map(function (m) {
        return '<label class="seg__opt"' + (m === 'auto' ? ' title="기기 설정을 따릅니다"' : '') + '><input type="radio" name="' + id + '" value="' + m + '"' + (Theme.pref === m ? ' checked' : '') + '>' +
          '<span>' + MODE_KO[m] + '</span></label>';
      }).join('') + '</div></div>';
  }

  /* Portrait thumbnails (site/sdam/thumbs, made by site/_shots/fix-sdam/make_thumbs.py from ../assets):
     path -> [source w, source h, thumb widths...]; a width equal to the source width is a lighter full-size re-encode.
     Used only where the picture is drawn small (avatars, people cards: o.sizes) and only while meta.assets still
     reports the same source size, so a replaced photo never shows a stale thumbnail (it falls back to the original). */
  var THUMBS = {"assets/alumni_0.jpg":[1536,2048,160,320,480],"assets/professor_0.jpg":[354,472,160,354],"assets/students_0.jpg":[756,972,160,320,480],"assets/students_1.jpg":[260,346,160,260],"assets/students_2.jpg":[425,567,160,320,425],"assets/students_3.jpg":[1084,1445,160,320,480],"assets/students_4.jpg":[300,400,160,300],"assets/students_5.jpg":[1024,1280,160,320,480],"assets/students_6.png":[189,256,189],"assets/students_7.jpg":[689,886,160,320,480],"assets/students_8.jpg":[1490,1916,160,320,480]};
  function thumbSet(path, m) {
    var t = THUMBS[path];
    if (!t || t[0] !== m.w || t[1] !== m.h) return '';
    var base = 'thumbs/' + path.replace(/^.*\//, '').replace(/\.[a-z]+$/i, '');
    var list = t.slice(2).map(function (tw) { return base + '-' + tw + '.jpg ' + tw + 'w'; });
    // a source narrower than 600px with no full-size re-encode is itself the largest candidate
    if (t[0] < 600 && t.slice(2).indexOf(t[0]) < 0) list.push(asset(path) + ' ' + t[0] + 'w');
    return list.join(', ');
  }

  /* <img> with intrinsic size from meta.assets (no layout shift); '' when there is no picture */
  function img(path, alt, o) {
    if (!path) return '';
    o = o || {};
    var m = (meta.assets && meta.assets[path]) || {};
    // pictures with a dark twin: only the variant for the current mode is requested; Theme swaps it on a switch
    var dk = !!m.dark && Theme.resolved === 'dark';
    var W = px(dk ? (m.darkW || m.w) : m.w), H = px(dk ? (m.darkH || m.h) : m.h);
    var s = '<img src="' + esc(asset(dk ? m.dark : path)) + '" alt="' + esc(alt || '') + '"';
    var set = o.sizes && !m.dark ? thumbSet(path, m) : '';
    if (set) s += ' srcset="' + esc(set) + '" sizes="' + esc(o.sizes) + '"';
    if (W && H) s += ' width="' + W + '" height="' + H + '"';
    if (m.dark) s += ' data-twin="' + esc(path) + '"';
    if (o.cls) s += ' class="' + o.cls + '"';
    s += (o.eager || STATIC) ? ' loading="eager"' : ' loading="lazy"';
    s += ' decoding="async"';
    if (o.high) s += ' fetchpriority="high"';
    if (o.par && MOTION) s += ' data-par="' + o.par + '"';
    return s + '>';
  }

  /* Verbatim text with emphasis: wraps exact substrings in <b>, links e-mail addresses. */
  function rich(text, bold, opts) {
    text = String(text); opts = opts || {};
    var marks = [];
    (bold || []).forEach(function (ph) {
      if (!ph) return;
      var i = text.indexOf(ph);
      if (i >= 0) marks.push({ a: i, b: i + ph.length, open: '<b>', close: '</b>' });
    });
    if (opts.mail !== false) {
      var re = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, m;
      while ((m = re.exec(text))) marks.push({ a: m.index, b: m.index + m[0].length, open: '<a href="mailto:' + esc(m[0]) + '">', close: '</a>' });
    }
    marks.sort(function (x, y) { return x.a - y.a || y.b - x.b; });
    var out = '', pos = 0;
    marks.forEach(function (k) {
      if (k.a < pos) return;
      out += esc(text.slice(pos, k.a)) + k.open + esc(text.slice(k.a, k.b)) + k.close;
      pos = k.b;
    });
    return out + esc(text.slice(pos));
  }

  /* Prof. Kim in author lists */
  var PI_SRC = '(Daeyong Kim\\*?|D\\. ?Kim\\*?|김대용\\s?\\*?)';
  function authorsHTML(s) {
    return String(s).split(new RegExp(PI_SRC, 'g')).map(function (seg, i) {
      return i % 2 ? '<b class="pi">' + esc(seg) + '</b>' : esc(seg);
    }).join('');
  }
  /* Full citation, every character kept: authors (PI marked) · title bold · venue marked */
  function citeHTML(text, parts) {
    parts = parts || {};
    var out = '', pos = 0;
    [['authors', authorsHTML], ['inventors', authorsHTML],
     ['title', function (s) { return '<b class="t">' + esc(s) + '</b>'; }],
     ['venue', function (s) { return '<span class="venue">' + esc(s) + '</span>'; }],
     ['event', function (s) { return '<span class="venue">' + esc(s) + '</span>'; }]
    ].forEach(function (p) {
      var v = parts[p[0]];
      if (!v) return;
      var i = text.indexOf(v, pos);
      if (i < 0) return;
      out += esc(text.slice(pos, i)) + p[1](v);
      pos = i + v.length;
    });
    return out + esc(text.slice(pos));
  }
  /* "Head, rest" -> <b>Head</b>, rest. A " / " between two names is glued to the name before it (no-break space
     before the slash, output only), so a wrapped line ends with the slash instead of starting with it. */
  function firstBold(s) {
    var i = s.indexOf(', ');
    function glue(t) { return esc(t).replace(/ \/ /g, '&nbsp;/ '); }
    return i < 0 ? '<b>' + glue(s) + '</b>' : '<b>' + glue(s.slice(0, i)) + '</b>' + glue(s.slice(i));
  }
  /* list rows: "Society (KSAE), 2010" / "Lecture (Spring 2022)" */
  function listBold(s) {
    var m = s.match(/^(.*\S)(,\s\d{4}.*)$/) || s.match(/^(.+?)(\s\(.*)$/);
    return m ? '<b>' + esc(m[1]) + '</b>' + esc(m[2]) : '<b>' + esc(s) + '</b>';
  }
  /* topic bullets: "Head (tail)" / "Head of tail" -> bold head, regular tail */
  function headTail(s) {
    var m = String(s).match(/^(.+?)(\s(?:\(|of\s).*)$/);
    return m ? esc(m[1]) + '<span>' + esc(m[2]) + '</span>' : esc(s);
  }
  /* topic titles always break the same way: "<b>Design</b> / for Mobility" (bold first word, regular rest on line 2) */
  function topicTitle(s) {
    var i = s.indexOf(' ');
    return i < 0 ? '<b>' + esc(s) + '</b>' : '<b>' + esc(s.slice(0, i)) + '</b> <span class="t2">' + esc(s.slice(i + 1)) + '</span>';
  }
  /* history entries: bold the name(s) before the role */
  function histBold(s) {
    var m = s.match(/^(.+?)(\s(?:학부생|석사과정|박사과정|홈페이지|오픈|이전)[\s\S]*)$/);
    return m ? '<b>' + esc(m[1]) + '</b>' + esc(m[2]) : esc(s);
  }
  function doiLink(doi) {   // only https://doi.org/10.… (as the editor's validator stores them) becomes a link
    if (!/^https:\/\/doi\.org\/10\./.test(String(doi))) return '';
    return '<a class="doi" href="' + esc(doi) + '" target="_blank" rel="noopener">DOI <span aria-hidden="true">↗</span><span class="vh"> (새 창)</span></a>';
  }

  /* ============================================================ nav model */
  function navItem(route) { return NAV.filter(function (n) { return n.route === route; })[0]; }
  function sectionOf(r) { return (PAGES[r] && PAGES[r].parent) || r; }
  function navLabel(r) {
    for (var i = 0; i < NAV.length; i++) {
      var n = NAV[i];
      if (n.route === r) return n.label;
      var ch = n.children || [];
      for (var j = 0; j < ch.length; j++) if (ch[j].route === r) return ch[j].labelFixed || ch[j].label;
    }
    var p = PAGES[r];
    return p ? (p.titleFixed || p.title) : r;
  }
  function pageLabel(r) { return tcase(navLabel(r)); }
  function parentEyebrow(r) {
    var par = PAGES[r] && PAGES[r].parent;
    return par ? '<a href="#/' + par + '">' + esc(pageLabel(par)) + '</a>' : '';
  }
  var LANDING = { people: 'Join us', research: 'Topics', publication: 'Selected Papers', news: 'Overview' };

  var TOPIC_KEY = { maroon: 'design', yellow: 'manufacturing', green: 'mechanics' };
  var TOPIC_KO = { design: '설계', manufacturing: '생산', mechanics: '역학' };
  function topicKey(t) { return TOPIC_KEY[t.accent] || 'design'; }
  /* "설계 · DESIGN": Hangul untracked, only the Latin word gets the uppercase tracking */
  function topicTag(t) {
    var k = topicKey(t);
    return '<i class="sq" aria-hidden="true"></i><span>' + TOPIC_KO[k] + ' · <span class="lat">' + esc(firstWord(t.title)) + '</span></span>';
  }
  /* values derived from the data. derive() runs again when live content arrives after the first render
     (live.js 'sdam:live', see the init block), so nothing here may be computed once and kept elsewhere. */
  var HOME_TOPICS, HOME_TEXT, C, CONTACT;
  function groupsOf(page, type) { return (blockOf(page, type) || {}).groups || []; }
  function itemsOf(page, type) { return (blockOf(page, type) || {}).items || []; }
  /* years for the notes, oldest first: "2024" · "2023, 2024" (list) · "2023–2024" (range) · "2019–2024" */
  function yearSpan(ys, range) {
    ys = ys.map(String).filter(function (y, i, a) { return a.indexOf(y) === i; }).sort();
    return ys.length < 2 ? ys.join('') : range || ys.length > 2 ? ys[0] + '–' + ys[ys.length - 1] : ys.join(', ');
  }
  function derive() {
    HOME_TOPICS = blockOf(PAGES.home, 'topics');
    HOME_TEXT = blockOf(PAGES.home, 'text');
    /* e-mail, phone and campuses for the footer, the notice, Join us and the menu: the Contact page's block (edited in
       사이트 관리 › 연락처 since 2026-12-18), data.js meta where the block has none */
    var cb = blockOf(PAGES.contact, 'contact') || {}, per = cb.person || {}, mp = meta.professor || {};
    var email = per.email || mp.email || '', phone = per.phone || mp.phone || '';
    CONTACT = {
      email: email,
      emailHref: per.email ? per.emailHref || 'mailto:' + per.email : 'mailto:' + email,
      phone: phone,
      phoneHref: per.phone ? per.phoneHref || tel(per.phone) : tel(phone),
      campuses: Array.isArray(cb.locations) ? cb.locations.map(function (l) {
        return { name: l.campus, address: l.address, rooms: (l.rooms || []).map(function (r) { return r.label + ' ' + r.value; }).join(' · ') };
      }) : (meta.campuses || []).map(function (c) {
        return { name: c.name, address: c.address, rooms: 'Office ' + c.office + ' · Laboratory ' + c.laboratory };
      })
    };

    /* counts computed from the lists the pages show, so a number always matches its page, also with live content;
       meta.counts (data.js, the Worker) says the same and is not read */
    C = (function () {
      var patGroups = groupsOf(PAGES.patent, 'patents');
      var pat = flat(patGroups);
      // registration numbers as editors write them: 10-2013926, KR 10-2013926, 제10-2013926호 (Korea) · US 8,793,877 B2
      function pno(x) { return String((x && x.number) || '').replace(/\s+/g, ''); }
      function isKr(x) { return /^(KR)?제?10-\d/i.test(pno(x)); }
      function isUs(x) { return /^US\d/i.test(pno(x)); }
      var kr = pat.filter(isKr).length;
      var us = pat.filter(isUs).length;
      var stuBlocks = blocksOf(PAGES.students, 'people').map(function (b) {
        return { h: b.heading, n: sum((b.groups || []).map(function (g) { return (g.members || []).length; })) };
      });
      var alGroups = groupsOf(PAGES.alumni, 'people').map(function (g) { return { label: g.label, n: (g.members || []).length }; });
      var projAll = flat(groupsOf(PAGES.project, 'projects'));
      var confAll = flat(groupsOf(PAGES.conferences, 'conferences'));
      var hist = blocksOf(PAGES.history, 'timeline');
      var eq = flat(groupsOf(PAGES.equipment, 'equipment'));
      var papers = groupsOf(PAGES.paper, 'publications');
      var before = papers.filter(function (g) { return /before/i.test(g.label); })[0];
      // the same paper listed twice (same title, spelling aside): extra copies
      var seen = {}, dups = 0;
      flat(papers).forEach(function (x) {
        var k = String((x.parts && x.parts.title) || x.text || '').toLowerCase().replace(/[^0-9a-z가-힣]+/g, '');
        if (!k) return;
        if (seen[k]) dups++; else seen[k] = true;
      });
      var ev = function (s) { return confAll.length && confAll.every(function (x) { return String((x.parts && x.parts.event) || x.text).indexOf(s) >= 0; }); };
      return {
        papers: flat(papers).length,
        papersBefore: before ? (before.items || []).length : 0,
        papersDup: dups,
        papersDoi: flat(papers).filter(function (x) { return x.doi; }).length,
        patents: pat.length, patentsKr: kr, patentsUs: us, patentsOther: pat.length - kr - us,
        // "(유럽 특허 병기)" only while a US patent lists a European one (EP …) with it
        patentsUsEp: pat.some(function (x) {
          return isUs(x) && (x.related || []).some(function (r) { return /^EP\s?\d/i.test(String((r && r.number) || '')); });
        }),
        patentsAllBefore: pat.length > 0 && patGroups.every(function (g) { return /^~2021/.test(g.label); }),
        conferences: confAll.length,
        confYears: yearSpan(confAll.map(function (x) { return x.year; }).filter(Boolean)),
        confKsae: ev('한국자동차공학회') && ev('학술대회'),
        projects: projAll.length,
        projYears: yearSpan(projAll.map(function (x) { return (String(x.period).match(/^\d{4}/) || [''])[0]; }).filter(Boolean), true),
        members: sum(stuBlocks.map(function (b) { return b.n; })),
        stu: stuBlocks,
        alumni: sum(alGroups.map(function (g) { return g.n; })), alGroups: alGroups,
        equipment: eq.length,
        history: sum(hist.map(function (b) { return (b.items || []).length; })),
        histYears: hist.map(function (b) { return b.heading; }),
        events: itemsOf(PAGES.events, 'events').length,
        topics: HOME_TOPICS.items.length
      };
    })();
  }
  /* Live content (live.js) that a page or a flyout still cannot be drawn from (a shape live.js does not check, a bug):
     data.js is put back for the rest of this visit, as if the Worker had not answered, and the drawing is done again
     from it (the console says why). Without live content an error is a real bug and is thrown as before. */
  var navReady = false;   // set once buildNav has drawn the flyouts
  function dropLive(e) {
    if (!SITE.live || !SITE.live.revert) return false;
    if (w.console && console.warn) console.warn('[SDAM] live content not shown (data.js instead):', e);
    SITE.live.revert();
    derive();
    if (navReady) $('#gn-flyouts').innerHTML = flyoutsHTML();
    return true;
  }
  function safely(f) {
    try { return f(); } catch (e) { if (!dropLive(e)) throw e; return f(); }
  }
  safely(derive);
  /* students by block heading (Postgraduate / Undergraduate), not by position */
  function stuN(h) { var b = C.stu.filter(function (x) { return x.h === h; })[0]; return b ? b.n : 0; }
  /* "대학원생 7명, 학부생 2명" (a part with nobody in it is left out) */
  function studentWords(sep) {
    return [['대학원생', stuN('Postgraduate')], ['학부생', stuN('Undergraduate')]]
      .filter(function (x) { return x[1]; }).map(function (x) { return x[0] + ' ' + x[1] + '명'; }).join(sep);
  }
  /* alumni groups in words, from their labels: "전남대 1명, KIMS 지도 6명". Groups with the same word are added up
     (every cohort at Chonnam is "전남대"), empty groups are left out; any other label gives the words in its brackets,
     or the label itself. */
  function alumniWords(sep) {
    var by = Object.create(null), order = [];
    C.alGroups.forEach(function (g) {
      if (!g.n) return;
      var l = String(g.label);
      l = /chonnam/i.test(l) ? '전남대' : /kims/i.test(l) ? 'KIMS 지도' : ((l.match(/\(([^)]+)\)/) || [])[1] || l).trim();
      if (!(l in by)) { by[l] = 0; order.push(l); }
      by[l] += g.n;
    });
    return order.map(function (l) { return l + ' ' + by[l] + '명'; }).join(sep);
  }
  /* "국내 36건, 미국 1건(유럽 특허 병기)" */
  function patentWords() {
    var out = [];
    if (C.patentsKr || !(C.patentsUs || C.patentsOther)) out.push('국내 ' + C.patentsKr + '건');
    if (C.patentsUs) out.push('미국 ' + C.patentsUs + '건' + (C.patentsUsEp ? '(유럽 특허 병기)' : ''));
    if (C.patentsOther) out.push('해외 ' + C.patentsOther + '건');
    return out.join(', ');
  }

  /* ====================================================== shared blocks */
  function phead(o) {
    var s = '<header class="phead"><div class="wrap--text">';
    if (o.eyebrow) s += '<p class="eyebrow rise" style="--i:0">' + o.eyebrow + '</p>';
    s += '<h1 class="phead__title' + (o.mix ? ' mix' : '') + ' rise" style="--i:1">' + o.title + '</h1>';
    if (o.lede) s += '<p class="lede phead__lede rise" style="--i:2">' + o.lede + '</p>';
    if (o.extra) s += '<div class="rise" style="--i:3">' + o.extra + '</div>';
    return s + '</div></header>';
  }
  function secHead(o) {
    return '<header class="sec-head' + (o.center ? ' center' : '') + '">' +
      (o.eyebrow ? '<p class="eyebrow reveal">' + o.eyebrow + '</p>' : '') +
      '<h2 class="h2' + (o.mix ? ' mix' : '') + ' wipe"' + (o.id ? ' id="' + o.id + '"' : '') + '>' + o.title + '</h2>' +
      (o.lede ? '<p class="lede reveal" style="--i:1">' + o.lede + '</p>' : '') + '</header>';
  }
  function emptyNote(txt) { return '<p class="empty-note">' + (txt || '아직 등록된 내용이 없습니다.') + '</p>'; }

  function carousel(itemsHTML, label, cls) {
    return '<div class="carousel ' + (cls || '') + '" data-carousel>' +
      '<div class="carousel__track" tabindex="0" role="region" aria-roledescription="carousel" aria-label="' + esc(label) + '">' +
      itemsHTML.map(function (h) { return '<div class="carousel__item">' + h + '</div>'; }).join('') + '</div>' +
      '<div class="carousel__bar"><div class="carousel__dots" role="group" aria-label="' + esc(label) + ' 슬라이드 선택"></div>' +
      '<div class="carousel__arrows"><button class="carousel__btn" type="button" data-dir="-1" aria-label="이전">' + ICON.left + '</button>' +
      '<button class="carousel__btn" type="button" data-dir="1" aria-label="다음">' + ICON.right + '</button></div></div></div>';
  }
  /* the SDAM mark (as in the lockup), for an event without a picture */
  var MARK = '<svg class="ecard__mark" viewBox="0 0 327 327" aria-hidden="true" focusable="false">' +
    '<path class="ecard__frame" d="M90 0H327V237H237V327H0V90H90Z"/>' +
    '<path fill="#EFB435" d="M126 36H291V201H237V90H126Z"/>' +
    '<path fill="#891539" d="M36 126H90V237H201V291H36Z"/>' +
    '<rect fill="#007A34" x="126" y="126" width="75" height="75"/></svg>';
  function eventCard(ev, i) {
    return '<article class="ecard">' +
      (ev.image ? '<div class="ecard__img">' + img(ev.image, ev.title, { par: '.05' }) + '</div>'
        : '<div class="ecard__img ecard__img--none" aria-hidden="true">' + MARK + '</div>') +
      '<div class="ecard__body"><p class="ecard__date">' + esc(ev.date) + '</p>' +
      '<h3 class="ecard__title">' + esc(ev.title) + '</h3>' +
      (ev.text ? '<p class="ecard__text">' + esc(ev.text) + '</p>' : '') + '</div></article>';
  }
  function linkTile(o, i) {
    var photo = o.photo;
    return '<a class="card ltile' + (photo ? ' ltile--photo' : '') + (o.big != null ? ' ltile--stat' : '') + ' reveal" style="--i:' + i + '" href="#/' + o.route + '">' +
      (photo ? '<div class="ltile__bgimg">' + img(photo, '', { par: '.05' }) + '</div>' : '') +
      '<div class="ltile__top">' + (o.num ? '<p class="ltile__num">' + o.num + '</p>' : '') +
      (o.big != null ? '<p class="ltile__big">' + o.big + '<small>' + (o.unit || '') + '</small></p>' : '') +
      '<h3 class="ltile__title">' + esc(o.label) + '</h3>' +
      (o.desc ? '<p class="ltile__desc">' + o.desc + '</p>' : '') +
      '<span class="more">' + (o.more || '자세히 보기') + ' ' + CHEV + '</span></div>' +
      (o.img ? '<div class="ltile__img">' + img(o.img, '', {}) + '</div>' : '') + '</a>';
  }

  /* ================================================================ HOME */
  /* HOME: the three Topics boxes are the research section here; the pinned story lives on RESEARCH
     (a box's link lands on its step there), so the same pictures are not shown twice in a row.
     No photo bento under the hero any more (owner, 2026-12-18: "이거는 없애도 될거같아. 아래에 있으니까."): the
     event pictures are in the Events carousel further down, the equipment and project pictures on their own pages. */
  function renderHome(p) {
    var notice = blockOf(p, 'notice');
    return heroHTML(p) + statementHTML(HOME_TEXT) + topicsHTML(HOME_TOPICS) +
      statsHTML() + latestHTML() + noticeHTML(notice);
  }

  /* Hero, top to bottom (the dark concept's arrangement, in both modes): full English name as a small eyebrow,
     "SDAM Lab" (800) / "for Mobility" (400) on two display lines, the Korean name (600) inside the same h1,
     university · department · Since <year>, then the two CTAs. Dark adds the brand gradient and aura glows (CSS). */
  function heroHTML(p) {
    var sub = String(p.subtitle || ''), name = meta.names.en;
    var lines = sub.indexOf(name) === 0
      ? '<span class="hero__l1">' + esc(name) + '</span> <span class="hero__l2">' + esc(sub.slice(name.length).trim()) + '</span>'
      : '<span class="hero__l1">' + esc(sub) + '</span>';
    var year = String((meta.established && meta.established.date) || '').slice(0, 4);
    return '<section class="hero' + (MOTION ? ' hero--cue' : '') + '" aria-labelledby="hero-h">' +
      '<div class="hero__aura" aria-hidden="true"><i class="a1"></i><i class="a2"></i><i class="a3"></i></div>' +
      '<div class="hero__copy" data-hero-copy>' +
        '<p class="eyebrow hero__eyebrow rise" style="--i:0" lang="en">' + esc(meta.names.full) + '</p>' +
        '<h1 class="hero__h1" id="hero-h">' +
          '<span class="hero__display rise" style="--i:1" lang="en"><span class="hero__grad">' + lines + '</span></span> ' +
          '<span class="hero__ko rise" style="--i:2">' + esc(p.title) + '</span>' +
        '</h1>' +
        '<p class="hero__meta rise" style="--i:3"><b>' + esc(meta.university.ko) + '</b> ' + esc(meta.department.ko) +
          (year ? ' <span class="nowrap"><span aria-hidden="true">·</span> Since ' + esc(year) + '</span>' : '') + '</p>' +
        '<div class="cta-row center rise" style="--i:4">' +
          '<a class="btn" href="#/research">연구 분야 보기</a>' +
          '<a class="more" href="#/people">함께할 연구원 모집 ' + CHEV + '</a>' +
        '</div>' +
      '</div>' +
      (MOTION ? '<span class="hero__scroll rise" style="--i:7" aria-hidden="true"></span>' : '') +
      '</section>';
  }

  /* Welcome: big statement, words light up with scroll */
  function statementHTML(b) {
    var phrases = ['Structures Design and Manufacturing Laboratory', 'March 1, 2022', 'Prof. Daeyong Kim',
      'mechanics of materials', 'innovative design and manufacturing technologies'];
    var paras = (b.paragraphs || []).map(function (t) {
      return '<p class="statement__text"' + (MOTION ? ' data-hl' : '') + '>' + wordSpans(t, phrases) + '</p>';
    }).join('');
    return '<section class="sec sec--gray statement" aria-labelledby="welcome-h"><div class="wrap--text">' +
      '<h2 class="eyebrow reveal" id="welcome-h">' + esc(b.heading) + '</h2>' + paras + '</div></section>';
  }
  function wordSpans(text, phrases) {
    var marks = [];
    phrases.forEach(function (ph) { var i = text.indexOf(ph); if (i >= 0) marks.push([i, i + ph.length]); });
    marks.sort(function (a, b) { return a[0] - b[0]; });
    var segs = [], pos = 0;
    marks.forEach(function (m) {
      if (m[0] < pos) return;
      if (m[0] > pos) segs.push([text.slice(pos, m[0]), false]);
      segs.push([text.slice(m[0], m[1]), true]);
      pos = m[1];
    });
    if (pos < text.length) segs.push([text.slice(pos), false]);
    return segs.map(function (sg) {
      var words = sg[0].split(/(\s+)/).map(function (wd) {
        return /^\s+$/.test(wd) ? ' ' : wd ? '<span class="w">' + esc(wd) + '</span>' : '';
      }).join('');
      return sg[1] ? '<b>' + words + '</b>' : words;
    }).join('');
  }

  /* Topics: three boxes that grow on hover / keyboard focus */
  function topicsHTML(b) {
    return '<section class="sec topics-sec" id="topics" aria-labelledby="topics-h"><div class="wrap">' +
      secHead({ eyebrow: esc(b.heading), id: 'topics-h', mix: true, center: true, title: '모빌리티를 위한 <b>세 가지 연구 분야</b>' }) +
      '<div class="topics">' + b.items.map(topicCard).join('') + '</div></div></section>';
  }
  function topicCard(t, i) {
    var k = topicKey(t);
    return '<div class="topics__col reveal" style="--i:' + i + '">' +
      '<article class="tcard tcard--' + k + '" style="--c:var(--' + k + ');--g:var(--' + k + '-glow)">' +
        '<figure class="tcard__fig">' + img(t.image, t.title, { cls: 'tcard__img' }) + '</figure>' +
        '<div class="tcard__body">' +
          '<p class="tcard__tag">' + topicTag(t) + '</p>' +
          '<h3 class="tcard__title"><a class="tcard__link" href="#/research" data-story-jump="' + i + '">' + topicTitle(t.title) + '</a></h3>' +
          '<ul class="tcard__list">' + t.bullets.map(function (x) { return '<li>' + headTail(x) + '</li>'; }).join('') + '</ul>' +
          '<span class="more" aria-hidden="true">자세히 보기 ' + CHEV + '</span>' +
        '</div>' +
      '</article></div>';
  }

  /* Pinned topic story (stacked rows when motion is off) */
  function storyPanelInner(t, i, n, withCount) {
    return (withCount ? '<p class="story__count"><b>' + pad2(i + 1) + '</b> / ' + pad2(n) + '</p>' : '') +
      '<p class="eyebrow story__tag">' + topicTag(t) + '</p>' +
      '<h3 class="story__title">' + topicTitle(t.title) + '</h3>' +
      '<ul class="story__bullets">' + t.bullets.map(function (x) { return '<li>' + headTail(x) + '</li>'; }).join('') + '</ul>';
  }
  function storyHTML(items, o) {
    o = o || {};
    var n = items.length;
    var head = o.head ? '<div class="wrap">' + secHead(o.head) + '</div>' : '';
    if (!MOTION) {
      return '<section class="sec story-sec story--stacked">' + head + '<div class="wrap story-rows">' +
        items.map(function (t, i) {
          return '<div class="story-row reveal" data-row="' + i + '" style="--c:var(--' + topicKey(t) + ')">' +
            '<div class="story-row__text">' + storyPanelInner(t, i, n, true) + '</div>' +
            '<figure class="story-row__fig" style="--g:var(--' + topicKey(t) + '-glow)">' + img(t.image, t.title) + '</figure></div>';
        }).join('') + '</div></section>';
    }
    return '<section class="story-sec' + (o.head ? ' story-sec--head' : '') + '">' + head +
      '<div class="story" data-story style="--n:' + n + '">' +
        '<div class="story__sticky"><div class="story__stage wrap">' +
          '<div class="story__text"><p class="story__count"><b data-story-idx>01</b> / ' + pad2(n) + '</p>' +
            '<div class="story__panels">' + items.map(function (t, i) {
              return '<article class="story__panel" data-panel="' + i + '" style="--c:var(--' + topicKey(t) + ')">' + storyPanelInner(t, i, n, false) + '</article>';
            }).join('') + '</div></div>' +
          '<div class="story__visual" aria-hidden="true">' + items.map(function (t, i) {
            return '<figure class="story__fig" data-fig="' + i + '" style="--g:var(--' + topicKey(t) + '-glow)">' + img(t.image, '', { eager: i === 0 }) + '</figure>';
          }).join('') + '</div>' +
        '</div>' +
        '<div class="story__rail">' + items.map(function (t, i) {
          return '<button class="story__seg" type="button" data-seg="' + i + '" style="--c:var(--' + topicKey(t) + ')"><span class="story__track"><i></i></span>' + esc(firstWord(t.title)) + '</button>';
        }).join('') + '</div>' +
      '</div></div></section>';
  }

  /* Big numbers (counts from the data, labelled honestly) */
  function statsHTML() {
    // every note is read from the data (edits in /admin/ keep them true); a part with nothing to say is left out
    function note(head, parts) { return [head].concat(parts.filter(Boolean)).join(' · '); }
    var list = [
      { n: C.papers, u: '편', l: '논문', note: note('Paper 페이지 항목 수', [
        C.papersBefore ? '전남대 이전(~2021) ' + C.papersBefore + '편 포함' : '',
        C.papersDup ? '같은 논문이 두 번 실린 ' + C.papersDup + '건 포함' : '']) },
      { n: C.patents, u: '건', l: '특허', note: note('Patent 페이지 기준', [C.patents ? patentWords() : '', C.patentsAllBefore ? '모두 전남대 이전(~2021)' : '']) },
      { n: C.conferences, u: '건', l: '학회 발표', note: note('Conferences 페이지 기준', [
        C.confYears ? C.confYears + '년 ' + (C.confKsae ? '한국자동차공학회 학술대회 발표' : '학회 발표') : '']) },
      { n: C.projects, u: '건', l: '연구 과제', note: note('Project 페이지 기준', [C.projYears ? C.projYears + '년 과제' : '']) },
      { n: C.members, u: '명', l: '학생 연구원', note: note('Students 페이지 기준', [studentWords(', ')]) },
      { n: C.alumni, u: '명', l: '동문', note: note('Alumni 페이지 기준', [alumniWords(', ')]) }
    ];
    return '<section class="sec sec--gray stats-sec" aria-labelledby="stats-h"><div class="wrap">' +
      secHead({ eyebrow: 'In numbers', id: 'stats-h', mix: true, title: '<b>숫자</b>로 보는 연구 기록' }) +
      '<div class="stats">' + list.map(function (s, i) {
        return '<div class="stat reveal" style="--i:' + i + '">' +
          '<p class="stat__num"><span data-count="' + s.n + '">' + s.n + '</span><small>' + s.u + '</small></p>' +
          '<p class="stat__label">' + s.l + '</p><p class="stat__note">' + esc(s.note) + '</p></div>';
      }).join('') + '</div></div></section>';  // owner (2026-12-18): the line under the numbers ("숫자는 각 페이지에 …") removed
  }

  /* Latest: newest papers, projects, events carousel */
  function latestHTML() {
    // newest first: the year groups and the items in them keep the placement rules of the editor (DESIGN §4)
    var newest = flat(groupsOf(PAGES.paper, 'publications')).slice(0, 3);
    var projs = flat(groupsOf(PAGES.project, 'projects'));
    var events = itemsOf(PAGES.events, 'events');
    var papersHTML = newest.map(function (it) {
      var pt = it.parts || {};
      return '<div class="mini-paper">' +
        '<p class="mini-paper__meta"><span class="pill">' + esc(it.year) + '</span>' + (pt.venue ? '<span>' + esc(pt.venue) + '</span>' : '') +
        (it.doi ? doiLink(it.doi) : '') + '</p>' +
        '<p class="mini-paper__title">' + esc(pt.title || it.text) + '</p>' +
        (pt.authors ? '<p class="mini-paper__by">' + authorsHTML(pt.authors) + '</p>' : '') + '</div>';
    }).join('');
    var projHTML = projs.map(function (it) {
      return '<div class="mini-proj"><p class="mini-proj__period">' + esc(it.period) + (isOngoing(it.period) ? ' <span class="badge">진행 중</span>' : '') + '</p>' +
        '<p class="mini-proj__title">' + esc(it.titleKo) + '</p></div>';
    }).join('');
    return '<section class="sec latest" aria-labelledby="latest-h"><div class="wrap">' +
      secHead({ eyebrow: 'Latest', id: 'latest-h', mix: true, title: '<b>최근</b> 소식' }) +
      '<div class="bento">' +
        '<article class="tile latest__papers reveal" style="--i:0"><div class="tile__label"><p class="eyebrow">Paper</p><a class="more" href="#/paper">전체 논문 ' + CHEV + '</a></div>' + (papersHTML || emptyNote()) + '</article>' +
        '<article class="tile latest__projects reveal" style="--i:1"><div class="tile__label"><p class="eyebrow">Project</p><a class="more" href="#/project">전체 과제 ' + CHEV + '</a></div>' + (projHTML || emptyNote()) + '</article>' +
      '</div></div>' +
      // no events: the home page leaves the whole row out (the Events page itself says that there are none)
      (events.length ? '<div class="wrap events-head"><div><p class="eyebrow reveal">Events</p><h3 class="h3 wipe">행사 소식</h3></div><a class="more reveal" style="--i:2" href="#/events">모든 행사 ' + CHEV + '</a></div>' +
        carousel(events.map(eventCard), 'Events') : '') + '</section>';
  }
  /* "진행 중": the period has started (first YYYY.MM no later than this month) and not ended (last YYYY.MM not before it).
     A project the owner adds before it starts (e.g. 2027.01.-2027.12. in 2026-12) has no badge until its first month. */
  function isOngoing(period) {
    var parts = String(period).split('-'), re = /(\d{4})\.(\d{1,2})/;
    var a = (parts[0] || '').match(re), m = (parts[parts.length - 1] || '').match(re);
    if (!m) return false;
    var now = new Date(), cur = now.getFullYear() * 12 + now.getMonth() + 1;
    if (a && (+a[1]) * 12 + (+a[2]) > cur) return false;
    return (+m[1]) * 12 + (+m[2]) >= cur;
  }

  /* recruiting term, read from the HOME notice text (e.g. "2027학년도 1학기 석사과정"); '' if the notice changes shape */
  function recruitTerm() {
    var nb = PAGES.home && blockOf(PAGES.home, 'notice');
    var m = nb && (nb.items || []).join(' ').match(/\d{4}학년도\s*\d학기\s*\S*과정/);
    return m ? m[0] : '';
  }

  function noticeHTML(b) {
    if (!b) return '';
    var rt = recruitTerm();
    var bold = (rt ? [rt + ' 대학원생을 모집합니다'] : []).concat(['학부연구생, 인턴']);
    return '<section class="notice" aria-labelledby="notice-h"><div class="wrap"><div class="notice__panel reveal">' +
      '<p class="eyebrow">' + esc(b.heading) + '</p>' +
      '<h2 class="notice__head" id="notice-h"><b>함께 연구할</b> 대학원생을 찾습니다.</h2>' +
      ((b.items || []).length ? '<ul class="notice__items">' + b.items.map(function (t) { return '<li>' + rich(t, bold) + '</li>'; }).join('') + '</ul>' : '') +
      '<div class="cta-row"><a class="btn btn--white" href="' + esc(CONTACT.emailHref) + '">이메일로 문의하기</a>' +
      '<a class="more" href="#/people">Join us ' + CHEV + '</a></div>' +
      '</div></div></section>';
  }

  /* ============================================================== PEOPLE */
  function renderPeople(p) {
    var b = blockOf(p, 'recruit');
    var EMPH = ['석사/박사/석박사 대학원 연구원을 모집', '학부생 연구원을 수시 모집', 'Master, Ph.D, and Integrated MS-PhD students', '"finite element simulation"'];
    var cards = b.groups.map(function (g, i) {
      return '<article class="card rcard reveal" style="--i:' + i + '" lang="' + esc(g.lang) + '">' +
        '<span class="rcard__lang">' + esc(String(g.lang).toUpperCase()) + '</span>' +
        '<h2 class="rcard__title">' + esc(g.title) + '</h2>' +
        g.paragraphs.map(function (t) { return '<p>' + rich(t, EMPH) + '</p>'; }).join('') + '</article>';
    }).join('');
    var prof = blockOf(PAGES.professor, 'profile');
    var stuPhotos = flat(blocksOf(PAGES.students, 'people').reduce(function (a, bb) { return a.concat(bb.groups || []); }, []))
      .filter(function (m) { return m.photo; }).slice(0, 4);
    var alum = flat(groupsOf(PAGES.alumni, 'people')).filter(function (m) { return m.photo; })[0];
    var tiles = [
      { route: 'professor', label: 'Professor', num: esc(prof.name), photo: prof.photo, more: '프로필 보기' },
      { route: 'students', label: 'Students', num: '학생 연구원', big: C.members, unit: '명',
        desc: studentWords(' · ') + (stuPhotos.length ? avatars(stuPhotos) : '') },
      { route: 'alumni', label: 'Alumni', num: '동문', big: C.alumni, unit: '명',
        desc: esc(alumniWords(' · ')) + (alum ? avatars([alum]) : '') }
    ];
    return phead({
      eyebrow: esc(p.title),
      title: esc(b.heading),
      lede: '재료역학을 기반으로, 모빌리티 구조 시스템의 <b>설계</b>와 <b>생산 기술</b>을 함께 연구할 분을 찾습니다.'
    }) +
      '<section class="sec sec--first recruit-sec"><div class="wrap"><div class="recruit">' + cards + '</div>' +
      '<div class="join-cta reveal"><p>지원 및 문의<span>' + esc(meta.professor.nameKo) + ' 교수 · ' + esc(CONTACT.email) + '</span></p>' +
      '<a class="btn" href="' + esc(CONTACT.emailHref) + '">이메일 보내기</a></div></div></section>' +
      /* gray section: the professor portrait (white backdrop) reads as a card with an edge, like the stat tiles */
      '<section class="sec sec--gray"><div class="wrap">' + secHead({ eyebrow: 'Members', mix: true, title: '<b>연구실</b> 사람들' }) +
      '<div class="ltiles" style="--cols:3">' + tiles.map(linkTile).join('') + '</div></div></section>';
  }
  function avatars(list) {
    return '<span class="avatars">' + list.map(function (m) {
      return '<span class="avatar">' + img(m.photo, '', { sizes: '52px' }) + '</span>';
    }).join('') + '</span>';
  }

  function renderProfessor(p) {
    var prof = blockOf(p, 'profile');
    var rest = (p.blocks || []).filter(function (b) { return b.type !== 'profile'; });
    var fields = (prof.fields || []).map(function (f) {
      var v = f.href ? '<a href="' + esc(f.href) + '"' + (/^https?:/.test(f.href) ? ' target="_blank" rel="noopener"' : '') + '>' + esc(f.value) + '</a>' : esc(f.value);
      return '<dt>' + esc(f.label) + '</dt><dd>' + v + '</dd>';
    }).join('');
    /* the data has no URLs for these profiles: show them as clearly inactive (dashed, not a link) with a visible note */
    var plinks = prof.links || [];
    var noUrl = plinks.some(function (l) { return !l.url; });
    var links = plinks.length ? (prof.linksLabel ? '<span class="lbl">' + esc(prof.linksLabel) + '</span>' : '') + plinks.map(function (l) {
      return l.url ? '<a class="pill pill--line" href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.label) + ' ↗</a>'
        : '<span class="pill pill--off">' + esc(l.label) + '</span>';
    }).join('') + (noUrl ? '<span class="profile__note">링크 준비 중</span>' : '') : '';
    var role = [prof.degree, prof.position].filter(Boolean).map(function (x) { return '<span class="pill pill--line">' + esc(x) + '</span>'; }).join('');
    var hero = '<section class="sec--gray profile-sec"><div class="wrap profile">' +
      '<figure class="profile__photo rise" style="--i:1">' + img(prof.photo, prof.name, { eager: true, high: true, par: '.04' }) + '</figure>' +
      '<div class="profile__info">' +
        '<p class="eyebrow rise" style="--i:0">' + parentEyebrow('professor') + '<span aria-hidden="true">·</span>' + esc(p.title) + '</p>' +
        '<h1 class="profile__name rise" style="--i:1">' + esc(prof.name) + '<span>' + esc(meta.professor.nameKo) + ' 교수</span></h1>' +
        (role ? '<div class="profile__role rise" style="--i:2">' + role + '</div>' : '') +
        (fields ? '<dl class="profile__fields rise" style="--i:3">' + fields + '</dl>' : '') +
        (links ? '<div class="profile__links rise" style="--i:4">' + links + '</div>' : '') +
      '</div></div></section>';
    var ids = {};
    var cv = rest.map(function (b) {
      var id = 'cv-' + slug(b.heading), its = b.items || [];
      ids[id] = (ids[id] || 0) + 1;
      if (ids[id] > 1) id += '-' + ids[id];   // two sections with the same heading (사이트 관리 allows it)
      var rows = b.type === 'timeline'
        ? its.map(function (it, i) {
          return '<div class="tl__row reveal" style="--i:' + i + '"><p class="tl__date">' + esc(it.date) + '</p><p class="tl__text">' + firstBold(it.text) + '</p></div>';
        }).join('')
        : its.map(function (it, i) { return '<p class="lst__row reveal" style="--i:' + i + '">' + listBold(it) + '</p>'; }).join('');
      return '<section class="cv" aria-labelledby="' + id + '"><div class="cv__head"><div><h2 class="cv__title wipe" id="' + id + '">' + esc(b.heading) + '</h2>' +
        '<p class="cv__count">' + its.length + '개 항목</p></div></div><div class="cv__body">' + rows + '</div></section>';
    }).join('');
    return hero + '<div class="sec sec--tight"><div class="wrap">' + cv + '</div></div>';
  }

  /* monogram for a member without a photo in a group with photos: first letter of the Korean name, else the initials */
  function monogram(m) {
    if (m.nameKo) return Array.from(String(m.nameKo).trim())[0] || '';
    return String(m.nameEn || '').split(/[\s-]+/).filter(Boolean).slice(0, 2).map(function (s) { return Array.from(s)[0]; }).join('').toUpperCase();
  }
  function personCard(m, i, groupHasPhoto) {
    var name = m.nameKo || m.nameEn;
    var sub = m.nameKo && m.nameEn ? '<span lang="en">' + esc(m.nameEn) + '</span>' : '';
    // card width: 2 columns on phones, else 214px (see .groups in style.css)
    var pic = m.photo ? '<div class="person__photo">' + img(m.photo, name, { sizes: '(max-width: 600px) calc(50vw - 27px), 214px' }) + '</div>'
      : groupHasPhoto ? '<div class="person__mono" aria-hidden="true">' + esc(monogram(m)) + '</div>' : '';
    return '<article class="person reveal" style="--i:' + i + '">' + pic +
      '<h3 class="person__name">' + esc(name) + sub + '</h3>' +
      (m.period ? '<p class="person__period">' + esc(m.period) + '</p>' : '') +
      (m.lines && m.lines.length ? '<ul class="person__lines">' + m.lines.map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' : '') +
      '</article>';
  }
  function groupLabel(l) {
    var m = String(l).match(/^(.*?\S)\s*(\([^)]*\))$/);
    return m ? esc(m[1]) + ' <span class="group__sub">' + esc(m[2]) + '</span>' : esc(l);
  }
  function groupHTML(g, i) {
    var hasPhoto = g.members.some(function (m) { return m.photo; });
    var body = g.members.length
      ? '<div class="people' + (hasPhoto ? '' : ' people--compact') + '">' + g.members.map(function (m, k) { return personCard(m, k, hasPhoto); }).join('') + '</div>'
      : emptyNote();
    return '<div class="group"><div class="group__head reveal"><h3 class="group__title">' + groupLabel(g.label) + '</h3>' +
      '<span class="group__count">' + g.members.length + '명</span></div>' + body + '</div>';
  }
  function renderStudents(p) {
    var blocks = blocksOf(p, 'people');
    var KO = { Postgraduate: '대학원생', Undergraduate: '학부생' };
    var lede = blocks.map(function (b) {
      return esc(KO[b.heading] || b.heading) + ' <b>' + sum(b.groups.map(function (g) { return g.members.length; })) + '</b>명';
    }).join(' · ');
    return phead({ eyebrow: parentEyebrow('students'), title: esc(p.title), lede: lede }) +
      blocks.map(function (b, i) {
        return '<section class="sec' + (i % 2 ? ' sec--gray' : '') + (i === 0 ? ' sec--first' : '') + '"><div class="wrap">' +
          '<h2 class="block-title wipe">' + esc(b.heading) + '</h2>' + groupsHTML(b.groups) + '</div></section>';
      }).join('');
  }
  /* the groups of a people block; a block without any group says so (an empty group already does, in groupHTML) */
  function groupsHTML(groups) {
    return groups.length ? '<div class="groups">' + groups.map(groupHTML).join('') + '</div>' : emptyNote();
  }
  function renderAlumni(p) {
    var b = blockOf(p, 'people') || { groups: [] };
    return phead({ eyebrow: parentEyebrow('alumni'), title: esc(p.titleFixed || p.title), lede: '동문 <b>' + C.alumni + '</b>명' }) +
      '<section class="sec sec--first"><div class="wrap">' + groupsHTML(b.groups) + '</div></section>';
  }

  /* ============================================================ RESEARCH */
  function renderResearch(p) {
    var sentence = (HOME_TEXT.paragraphs || [])[0] || '';
    var k = sentence.indexOf('Based on');
    var lede = k >= 0 ? sentence.slice(k) : '';
    var texts = blocksOf(p, 'text');
    var cards = blockOf(p, 'linkcards');
    var nums = { project: '연구 과제 ' + C.projects + '건', equipment: '장비·소프트웨어 ' + C.equipment + '종' };
    // the Project tile shows a project picture that is still on the Project page (its own, else the first one, else none)
    var prjImgs = flat(groupsOf(PAGES.project, 'projects')).map(function (x) { return x.image; }).filter(Boolean);
    function tileImg(c) { return c.route !== 'project' || prjImgs.indexOf(c.image) >= 0 ? c.image : prjImgs[0] || ''; }
    return phead({
      eyebrow: '<span class="ko">' + TOPIC_KO.design + ' · ' + TOPIC_KO.manufacturing + ' · ' + TOPIC_KO.mechanics + '</span>',
      title: '<span class="tc">' + esc(p.title) + '</span>',
      lede: rich(lede, ['mechanics of materials', 'design and manufacturing technologies'])
    }) +
      storyHTML(HOME_TOPICS.items, {}) +
      (texts.length ? '<section class="sec"><div class="wrap"><div class="placeholders">' + texts.map(function (t, i) {
        return '<div class="ph-card reveal" style="--i:' + i + '"><h2>' + esc(t.heading) + '</h2>' +
          (t.paragraphs && t.paragraphs.length ? t.paragraphs.map(function (x) { return '<p>' + esc(x) + '</p>'; }).join('') : '<p>아직 등록된 내용이 없습니다.</p>') + '</div>';
      }).join('') + '</div></div></section>' : '') +
      '<section class="sec sec--gray"><div class="wrap">' + secHead({ eyebrow: 'Explore', mix: true, title: '<b>과제</b>와 <b>장비</b>' }) +
      '<div class="ltiles">' + cards.items.map(function (c, i) {
        return linkTile({ route: c.route, label: c.label, img: tileImg(c), num: nums[c.route] || '' }, i);
      }).join('') + '</div></div></section>';
  }

  var KW_RULES = [[/battery|thermal runaway|multi-material/i, 'design'], [/forming|electromagnetic|pulsing/i, 'manufacturing'], [/simulation|modell?ing/i, 'mechanics']];
  function kwTopic(k) {
    for (var i = 0; i < KW_RULES.length; i++) if (KW_RULES[i][0].test(k)) return KW_RULES[i][1];
    return '';
  }
  function renderProject(p) {
    var b = blockOf(p, 'projects') || { groups: [] };
    var all = flat(b.groups);
    var legend = '<p class="kw-legend">' + HOME_TOPICS.items.map(function (t) {
      return '<span style="--c:var(--' + topicKey(t) + ')"><i></i>' + esc(t.title) + '</span>';
    }).join('') + '<span style="--c:var(--line-2)"><i></i>기타 키워드</span></p>';
    var groups = b.groups.map(function (g) {
      var isYear = /^\d{4}$/.test(g.label);
      return '<div class="year-group"><div class="year-group__label"><div><h2 class="year-group__year' + (isYear ? '' : ' is-text') + ' wipe">' + esc(g.label) + '</h2>' +
        '<p class="year-group__count">' + g.items.length + '건</p></div></div>' +
        '<div class="stack">' + (g.items.length ? g.items.map(projectCard).join('') : emptyNote()) + '</div></div>';
    }).join('');
    return phead({ eyebrow: parentEyebrow('project'), title: esc(p.title), lede: '연구 과제 <b>' + all.length + '</b>건', extra: legend }) +
      '<section class="sec sec--gray sec--first"><div class="wrap">' + (groups || emptyNote()) + '</div></section>';
  }
  function projectCard(it, i) {
    var kws = (it.keywords || []).map(function (k) {
      var t = kwTopic(k);
      return '<span class="pill pill--line"' + (t ? ' style="--c:var(--' + t + ')"' : '') + '><i></i>' + esc(k) + '</span>';
    }).join('');
    var rows = [['역할', it.role], ['지원 기관', it.funder], ['사업명', it.program], ['기간', it.period], ['참여 기업', it.partners]]
      .filter(function (x) { return x[1]; })
      .map(function (x) { return '<dt>' + x[0] + '</dt><dd>' + esc(x[1]) + (x[0] === '기간' && isOngoing(x[1]) ? ' <span class="badge">진행 중</span>' : '') + '</dd>'; }).join('');
    return '<article class="card pcard' + (it.image ? '' : ' pcard--noimg') + ' reveal" style="--i:' + i + '">' +
      (it.image ? '<figure class="pcard__img">' + img(it.image, it.titleKo, {}) + '</figure>' : '') +
      '<div class="pcard__body"><h3 class="pcard__title">' + esc(it.titleKo) + '</h3>' +
      // English title, role, funder, program and keywords are optional (site/admin/schema.js, since 2026-12-18)
      (it.titleEn ? '<p class="pcard__en" lang="en">' + esc(it.titleEn) + '</p>' : '') +
      '<dl class="pcard__meta">' + rows + '</dl>' +
      (kws ? '<div class="pcard__kw">' + kws + '</div>' : '') + '</div></article>';
  }

  /* neutral line pictogram for a software/hardware card that has no logo in the data (e.g. Workstation) */
  var ICON_DEVICE = '<svg class="sw__icon" viewBox="0 0 64 64" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    '<rect x="9" y="12" width="46" height="31" rx="4"/><path d="M24 53h16M32 43v10"/></svg>';
  function renderEquipment(p) {
    var b = blockOf(p, 'equipment');
    var n = flat(b.groups).length;
    var out = phead({ eyebrow: parentEyebrow('equipment'), title: esc(p.title), lede: '장비 및 소프트웨어 <b>' + n + '</b>종' });
    var shown = 0;
    b.groups.forEach(function (g, gi) {
      if (!(g.items || []).length) return;   // a group emptied in 사이트 관리
      var first = !shown++;
      var head = '<div class="wrap"><div class="group__head reveal"><h2 class="group__title">' + esc(g.label) + '</h2><span class="group__count">' + g.items.length + '종</span></div></div>';
      if (gi === 0) {
        out += '<section class="sec sec--gray sec--first">' + head + '<div class="wrap"><div class="eq-bento">' + g.items.map(function (it, i) {
          var a = it.image && meta.assets[it.image] || {};
          // an upload (media/…) is a photo when it has no transparency; the site's own pictures say so in bg
          var tall = it.image && a.h > a.w, photo = it.image && (a.bg === 'photo' || (/^media\//.test(it.image) && !a.alpha));
          var cls = tall ? ' eq--tall' : photo ? ' eq--wide eq--photo' : it.image ? '' : ' eq--text';
          var specs = (it.specs || []).map(function (s) { return '<span class="pill">' + esc(s) + '</span>'; }).join('');
          var txt = '<h3 class="eq__name">' + esc(it.name) + '</h3>' + (it.model ? '<p class="eq__model">' + esc(it.model) + '</p>' : '') +
            (specs ? '<div class="eq__specs">' + specs + '</div>' : '');
          if (photo) return '<article class="card eq' + cls + ' reveal" style="--i:' + i + '"><div class="eq__img">' + img(it.image, it.name, { par: '.04' }) + '</div><div class="eq__txt">' + txt + '</div></article>';
          // no photo in the data: a compact text tile (no placeholder art)
          return '<article class="card eq' + cls + ' reveal" style="--i:' + i + '">' + txt +
            (it.image ? '<div class="eq__img">' + img(it.image, it.name, {}) + '</div>' : '') + '</article>';
        }).join('') + '</div></div></section>';
      } else {
        out += '<section class="sec' + (first ? ' sec--first' : '') + '">' + head + carousel(g.items.map(function (it) {
          var specs = (it.specs || []).map(function (s) { return '<span class="pill">' + esc(s) + '</span>'; }).join('');
          var plate = it.image && /^media\//.test(it.image) && !(meta.assets[it.image] || {}).dark;   // an upload has no dark twin
          return '<article class="card sw"><div class="sw__logo' + (it.image ? plate ? ' sw__logo--plate' : '' : ' sw__logo--icon') + '">' + (it.image ? img(it.image, it.name, {}) : ICON_DEVICE) + '</div>' +
            '<h3 class="eq__name">' + esc(it.name) + '</h3>' + (it.model ? '<p class="eq__model">' + esc(it.model) + '</p>' : '') +
            (specs ? '<div class="eq__specs">' + specs + '</div>' : '') + '</article>';
        }), g.label, 'carousel--sw') + '</section>';
      }
    });
    if (!shown) out += '<section class="sec sec--first"><div class="wrap">' + emptyNote() + '</div></section>';
    return out;
  }

  /* ========================================================= PUBLICATION */
  function renderPublication(p) {
    var b = blockOf(p, 'publications');
    var items = flat(b.groups);
    var cards = items.map(function (it, i) {
      return '<article class="card sel__card reveal" style="--i:' + i + '"><p class="sel__year">' + esc(it.year) + '</p>' +
        '<p class="sel__text">' + citeHTML(it.text, it.parts) + '</p>' +
        '<div class="sel__foot">' + (it.date ? '<span class="pill">' + esc(it.date) + '</span>' : '') + (it.doi ? doiLink(it.doi) : '') + '</div></article>';
    }).join('');
    var tiles = [
      { route: 'paper', label: 'Paper', num: '논문', big: C.papers, unit: '편', more: '전체 논문' },
      { route: 'patent', label: 'Patent', num: '특허', big: C.patents, unit: '건', more: '전체 특허' },
      { route: 'conferences', label: 'Conferences', num: '학회 발표', big: C.conferences, unit: '건', more: '전체 발표' }
    ];
    return phead({
      title: '<span class="tc">' + esc(p.title) + '</span>',
      lede: '논문 <b>' + C.papers + '</b>편 · 특허 <b>' + C.patents + '</b>건 · 학회 발표 <b>' + C.conferences + '</b>건'
    }) +
      '<section class="sec sec--gray sec--first"><div class="wrap">' + secHead({ eyebrow: 'Selected', title: esc(b.heading) }) + '<div class="sel">' + cards + '</div></div></section>' +
      '<section class="sec"><div class="wrap"><div class="ltiles" style="--cols:3">' + tiles.map(function (t, i) { return linkTile(t, i); }).join('') + '</div></div></section>';
  }

  function renderPaper(p) {
    var b = blockOf(p, 'publications') || { groups: [] };
    var groups = b.groups;
    var total = flat(groups).length;
    var chips = groups.map(function (g, i) {
      return '<button class="chip' + (i === 0 ? ' is-on' : '') + '" type="button" data-target="g-' + slug(g.label) + '">' + esc(g.label) + ' <small>' + g.items.length + '</small></button>';
    }).join('');
    var list = groups.map(function (g) {
      var id = 'g-' + slug(g.label);
      var n = g.items.length;
      var rows = g.items.map(function (it, i) {
        return '<div class="pitem"><p class="pitem__n">' + pad2(n - i) + '</p><div><p class="pitem__text">' + citeHTML(it.text, it.parts) + '</p>' +
          '<p class="pitem__meta">' + (it.date ? '<span>' + esc(it.date) + '</span>' : '') + (it.doi ? doiLink(it.doi) : '') + '</p></div></div>';
      }).join('') || emptyNote();
      var count = '<span class="pgroup__count"><span data-n="' + n + '">' + n + '</span>편</span>';
      if (/before/i.test(g.label)) {
        return '<details class="pgroup pdetails" id="' + id + '"><summary><span class="pgroup__year">' + esc(g.label) + '</span>' +
          '<span class="pdetails__toggle">' + count + ' <span class="when-closed">펼치기</span><span class="when-open">접기</span>' + ICON.down + '</span></summary>' +
          '<div class="pdetails__body">' + rows + '</div></details>';
      }
      return '<section class="pgroup" id="' + id + '"><div class="pgroup__head"><h2 class="pgroup__year">' + esc(g.label) + '</h2>' + count + '</div>' + rows + '</section>';
    }).join('');
    return phead({ eyebrow: parentEyebrow('paper'), title: esc(p.title), lede: '총 <b>' + total + '</b>편 · DOI 링크 <b>' + C.papersDoi + '</b>편' }) +
      '<section class="pubwrap" data-pubs>' +
        '<div class="pubtools"><div class="wrap"><div class="pubtools__row">' +
          '<div class="chips" role="group" aria-label="연도별 이동">' + chips + '</div>' +
          '<div class="search"><label class="vh" for="paper-q">논문 검색</label>' + ICON.search +
          '<input id="paper-q" type="search" placeholder="저자, 제목, 저널 검색" autocomplete="off">' +
          '<button class="search__clear" type="button" aria-label="검색어 지우기">✕</button></div>' +
        '</div><p class="pubstatus" aria-live="polite"></p></div></div>' +
        '<div class="wrap pubs">' + (list || emptyNote()) + '<p class="noresult">검색 결과가 없습니다.</p></div>' +
      '</section><div class="pubs-end"></div>';
  }

  function renderPatent(p) {
    var b = blockOf(p, 'patents') || { groups: [] };
    var groups = b.groups.map(function (g) {
      return '<div class="group"><div class="group__head reveal"><h2 class="group__title">' + esc(g.label) + '</h2><span class="group__count">' + g.items.length + '건</span></div>' +
        (g.items.map(function (it) {
          var rel = (it.related || []).map(function (r) { return '<div class="rel"><b>' + esc(r.number) + '</b><span>' + esc(r.date) + '</span></div>'; }).join('');
          return '<div class="patent reveal"><p class="patent__text">' + citeHTML(it.text, it.parts) + '</p>' +
            '<div class="patent__num"><b>' + esc(it.number) + '</b><span>' + esc(it.date) + '</span>' + rel + '</div></div>';
        }).join('') || emptyNote()) + '</div>';
    }).join('');
    return phead({ eyebrow: parentEyebrow('patent'), title: esc(p.title), lede: '특허 <b>' + C.patents + '</b>건' + (C.patents ? ' · ' + esc(patentWords()) : '') }) +
      '<section class="sec sec--first"><div class="wrap--text">' + (groups || emptyNote()) + '</div></section>';
  }

  function renderConferences(p) {
    var b = blockOf(p, 'conferences') || { groups: [] };
    var groups = b.groups.map(function (g) {
      return '<div class="group"><div class="group__head reveal"><h2 class="group__title">' + esc(g.label) + '</h2><span class="group__count">' + g.items.length + '건</span></div>' +
        (g.items.map(function (it) {
          return '<div class="conf reveal"><p class="conf__text">' + citeHTML(it.text, it.parts) + '</p>' + (it.code ? '<span class="code">' + esc(it.code) + '</span>' : '') + '</div>';
        }).join('') || emptyNote()) + '</div>';
    }).join('') || emptyNote();
    return phead({ eyebrow: parentEyebrow('conferences'), title: esc(p.title), lede: '학회 발표 <b>' + C.conferences + '</b>건' }) +
      '<section class="sec sec--first"><div class="wrap--text">' + groups + '</div></section>';
  }

  /* ================================================================ NEWS */
  function renderNews(p) {
    var b = blockOf(p, 'linkcards');
    var hist = blocksOf(PAGES.history, 'timeline');
    var latest = flat(hist).slice(0, 3);
    // the Events tile: the newest event that has a picture, with its own title and date; with no picture at all a plain
    // tile with the newest event (never the picture of an event that is no longer listed)
    var evs = itemsOf(PAGES.events, 'events');
    var pic = evs.filter(function (e) { return e.image; })[0], ev = pic || evs[0];
    var tiles = b.items.map(function (c, i) {
      if (c.route === 'history') {
        return '<a class="card ltile ltile--list reveal" style="--i:' + i + '" href="#/history"><div class="ltile__top"><p class="ltile__num">기록 ' + C.history + '건</p>' +
          '<h3 class="ltile__title">' + esc(c.label) + '</h3><ul class="mini-hist">' + latest.map(function (it) {
            return '<li><span>' + esc(it.date) + '</span>' + esc(it.text) + '</li>';
          }).join('') + '</ul><span class="more">전체 기록 ' + CHEV + '</span></div></a>';
      }
      return linkTile({ route: c.route, label: c.label, photo: c.route === 'events' ? (pic ? pic.image : '') : c.image,
        num: '행사 ' + C.events + '건', desc: ev ? esc(ev.title) + ' · ' + esc(ev.date) : '', more: '모든 행사' }, i);
    }).join('');
    return phead({ title: '<span class="tc">' + esc(p.title) + '</span>', lede: '연구실의 기록과 행사 소식' }) +
      '<section class="sec sec--gray sec--first"><div class="wrap"><div class="ltiles">' + tiles + '</div></div></section>';
  }

  function renderHistory(p) {
    var tls = blocksOf(p, 'timeline');
    var years = tls.map(function (b) {
      return '<div class="hist__year"><div class="hist__ylabel"><div><h2 class="hist__ynum wipe">' + esc(b.heading) + '</h2><p class="hist__ycount">' + b.items.length + '건</p></div></div>' +
        '<ol class="hist__items">' + b.items.map(function (it, i) {
          return '<li class="hist__item"><span class="hist__dot" aria-hidden="true"></span><div class="hist__body reveal" style="--i:' + (i % 4) + '">' +
            '<p class="hist__date">' + esc(it.date) + '</p><p class="hist__text">' + histBold(it.text) + '</p></div></li>';
        }).join('') + '</ol></div>';
    }).join('');
    var ys = C.histYears.slice().sort();
    var span = ys.length > 1 ? esc(ys[0]) + '–' + esc(ys[ys.length - 1]) : ys.length ? esc(ys[0]) : '';
    return phead({ eyebrow: parentEyebrow('history'), title: esc(p.title), lede: '기록 <b>' + C.history + '</b>건' + (span ? ' · ' + span : '') }) +
      '<section class="sec sec--first"><div class="wrap">' + (years
        ? '<div class="hist" data-hist><div class="hist__line" aria-hidden="true"><i></i></div>' + years + '</div>' : emptyNote()) + '</div></section>';
  }

  function renderEvents(p) {
    var items = itemsOf(p, 'events');
    return phead({ eyebrow: parentEyebrow('events'), title: esc(p.title), lede: '행사 기록 <b>' + items.length + '</b>건' }) +
      '<section class="sec sec--gray sec--first">' + (items.length ? carousel(items.map(eventCard), 'Events', 'carousel--events')
        : '<div class="wrap">' + emptyNote() + '</div>') + '</section>';
  }

  /* ============================================================= CONTACT */
  function renderContact(p) {
    var b = blockOf(p, 'contact');
    var per = b.person;
    var campus = (b.locations || []).map(function (l, i) {
      return '<article class="card campus reveal" style="--i:' + i + '"><h3 class="campus__name">' + esc(l.campus) + '</h3>' +
        '<p class="campus__addr">' + esc(l.address) + '</p><dl class="campus__rooms">' + (l.rooms || []).map(function (r) {
          return '<div><dt>' + esc(r.label) + '</dt><dd>' + esc(r.value) + '</dd></div>';
        }).join('') + '</dl></article>';
    }).join('');
    return phead({ eyebrow: esc(p.title), title: esc(b.heading) }) +
      '<section class="sec sec--first contact-sec"><div class="wrap--text"><div class="contact-hero">' +
        '<a class="biglink reveal" href="' + esc(per.emailHref || 'mailto:' + per.email) + '"><small>E-mail ' + esc(per.emailNote || '') + '</small>' + esc(per.email) + '</a>' +
        '<a class="biglink reveal" style="--i:1" href="' + esc(per.phoneHref || tel(per.phone)) + '"><small>Telephone</small>' + esc(per.phone) + '</a>' +
      '</div><div class="contact-person reveal" style="--i:2"><b>' + esc(per.name) + '</b><p>' + esc(per.affiliation) + '</p></div></div></section>' +
      '<section class="sec sec--gray"><div class="wrap">' + secHead({ eyebrow: 'Campus', title: esc(b.locationsHeading) }) +
      '<div class="ltiles">' + campus + '</div></div></section>';
  }

  var RENDER = {
    home: renderHome, people: renderPeople, professor: renderProfessor, students: renderStudents, alumni: renderAlumni,
    research: renderResearch, project: renderProject, equipment: renderEquipment,
    publication: renderPublication, paper: renderPaper, patent: renderPatent, conferences: renderConferences,
    news: renderNews, history: renderHistory, events: renderEvents, contact: renderContact
  };

  /* =============================================================== FOOTER */
  /* Admin (the owner's login to 사이트 관리): ../admin/ = site/admin, locally and on GitHub Pages (worker/DESIGN.md 10.8),
     same tab. A page that reads a test Worker through a loopback ?api= passes the same ?api= on, so the admin
     (site/admin/core.js, same rule) talks to that Worker too, also while it does not answer, and never to the configured
     one (on this PC the owner's demo). live.js made window.SDAM_LIVE only if it accepted its address (an unusable ?api=
     stops it first), so the parameter is read again only then, with live.js's own rule, never a looser one.
     ?static=1, ?live=0 and live: false read no Worker: their link is plain ../admin/. */
  var LOCK = '<svg viewBox="0 0 12 12" aria-hidden="true" focusable="false"><path d="M3.9 5.3V3.9a2.1 2.1 0 0 1 4.2 0v1.4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><rect x="2.2" y="5.2" width="7.6" height="5.6" rx="1.6" fill="currentColor"/></svg>';
  function adminHref() {
    var m = w.SDAM_LIVE && /^(127\.0\.0\.1|localhost)$/.test(location.hostname) && /[?&]api=([^&#]+)/.exec(location.search), o = '';
    if (m) { try { o = decodeURIComponent(m[1]).replace(/\/+$/, ''); } catch (e) { o = ''; } }
    return '../admin/' + (/^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(o) ? '?api=' + encodeURIComponent(o) : '');
  }
  function renderFooter() {
    var cols = NAV.map(function (n) {
      return '<div class="ft__col"><h3><a href="#/' + n.route + '">' + esc(tcase(n.label)) + '</a></h3>' +
        (n.children ? '<ul>' + n.children.map(function (c) { return '<li><a href="#/' + c.route + '">' + esc(c.labelFixed || c.label) + '</a></li>'; }).join('') + '</ul>' : '') + '</div>';
    }).join('');
    $('#site-footer').innerHTML = '<div class="wrap">' +
      '<div class="ft__top">' + LOCKUP('#/home', Theme.resolved === 'dark' ? 'sdam-lockup--reverse' : '') + '<p class="ft__names"><b>' + esc(meta.names.ko) + '</b><br>' + esc(meta.names.full) + '</p></div>' +
      '<nav class="ft__map" aria-label="사이트맵">' + cols + '</nav>' +
      '<div class="ft__info">' + footInfoHTML() + '</div>' +
      '<div class="ft__legal"><p class="ft__copy"><span>Copyright © SDAM Lab. ' + esc(meta.university.ko) + ' ' + esc(meta.department.ko) + '</span><span>' + esc(meta.university.en) + '</span></p>' +
      // one group: the mode segment, then Admin (also in Tab order: the checked radio, then Admin)
      '<div class="ft__end">' + segHTML('seg--ft') +
      '<a class="ft__admin" href="' + esc(adminHref()) + '" rel="nofollow" title="관리자 로그인 (사이트 관리)">' + LOCK + '<span>Admin</span></a></div></div></div>';
  }

  // campuses and the contact line of the footer (CONTACT: the Contact page's block, see derive)
  function footInfoHTML() {
    return CONTACT.campuses.map(function (c) {
      return '<div><b>' + esc(c.name) + '</b>' + esc(c.address) + (c.rooms ? '<br>' + esc(c.rooms) : '') + '</div>';
    }).join('') + '<div><b>Contact</b>' + esc(meta.professor.nameEn) + ' · <a href="' + esc(CONTACT.emailHref) + '">' + esc(CONTACT.email) +
      '</a><br><a href="' + esc(CONTACT.phoneHref) + '">' + esc(CONTACT.phone) + '</a></div>';
  }

  /* ========================================================== GLOBAL NAV */
  var header = d.getElementById('site-header');
  var curtain = d.getElementById('gn-curtain');
  var mnav = d.getElementById('mnav');
  var burger = d.getElementById('gn-burger');

  function factsFor(sec) {
    var ev = itemsOf(PAGES.events, 'events')[0];
    switch (sec) {
      case 'people':
        var rt = recruitTerm();
        return [['students', '학생 연구원', C.members + '명'], ['alumni', '동문', C.alumni + '명']].concat(rt ? [['people', '대학원생 모집', rt]] : []);
      case 'research': return [['project', '연구 과제', C.projects + '건'], ['equipment', '장비·소프트웨어', C.equipment + '종'], ['research', '연구 분야', C.topics + '개']];
      case 'publication': return [['paper', '논문', C.papers + '편'], ['patent', '특허', C.patents + '건'], ['conferences', '학회 발표', C.conferences + '건']];
      case 'news': return [['history', '기록', C.history + '건'], ['events', '행사', C.events + '건']].concat(ev ? [['events', '최근 행사', ev.date]] : []);
    }
    return [];
  }
  function flyExtra(sec) {
    if (sec === 'people') {
      var prof = blockOf(PAGES.professor, 'profile');
      return '<p class="fly__label" data-st style="--st:2">Professor</p><a class="fly__person" data-st style="--st:3" href="#/professor">' +
        '<span class="avatar avatar--lg">' + img(prof.photo, '', { sizes: '64px' }) + '</span><span><b>' + esc(prof.name) + '</b><br>' + esc(prof.position) + '</span></a>';
    }
    if (sec === 'research') {
      return '<p class="fly__label" data-st style="--st:2">Topics</p><ul class="fly__small">' + HOME_TOPICS.items.map(function (t, i) {
        return '<li data-st style="--st:' + (i + 3) + '"><a href="#/research"><i class="sq" style="--c:var(--' + topicKey(t) + ')"></i> ' + esc(t.title) + '</a></li>';
      }).join('') + '</ul>';
    }
    if (sec === 'publication') {
      var lp = flat(groupsOf(PAGES.paper, 'publications'))[0];
      return lp ? '<p class="fly__label" data-st style="--st:2">최신 논문</p><a class="fly__paper" data-st style="--st:3" href="#/paper"><span>' + esc(lp.year) + ' · ' + esc((lp.parts || {}).venue || '') + '</span><b>' + esc((lp.parts || {}).title || lp.text) + '</b></a>' : '';
    }
    if (sec === 'news') {
      var ev = itemsOf(PAGES.events, 'events')[0];
      return ev ? '<p class="fly__label" data-st style="--st:2">최근 행사</p><a class="fly__paper" data-st style="--st:3" href="#/events"><span>' + esc(ev.date) + '</span><b>' + esc(ev.title) + '</b></a>' : '';
    }
    return '';
  }
  /* flyouts (desktop): counts and the latest paper / event come from the data, so they are rebuilt when live
     content arrives late (refreshFlyouts) */
  function flyoutsHTML() {
    return NAV.filter(function (n) { return n.children; }).map(function (n) {
      var big = [{ r: n.route, l: LANDING[n.route] || tcase(n.label) }].concat(n.children.map(function (c) { return { r: c.route, l: c.labelFixed || c.label }; }));
      var facts = factsFor(n.route);
      return '<div class="fly" id="fly-' + n.route + '" data-sec="' + n.route + '">' +
        '<div class="fly__inner wrap">' +
          '<div class="fly__col"><p class="fly__label" data-st style="--st:0">' + esc(tcase(n.label)) + ' 살펴보기</p><ul class="fly__big">' +
            big.map(function (b, i) { return '<li data-st style="--st:' + (i + 1) + '"><a href="#/' + b.r + '" data-route="' + b.r + '">' + esc(b.l) + '</a></li>'; }).join('') + '</ul></div>' +
          '<div class="fly__col"><p class="fly__label" data-st style="--st:1">한눈에 보기</p><ul class="fly__small">' +
            facts.map(function (f, i) { return '<li data-st style="--st:' + (i + 2) + '"><a href="#/' + f[0] + '">' + esc(f[1]) + '</a> <span>' + esc(f[2]) + '</span></li>'; }).join('') + '</ul></div>' +
          '<div class="fly__col fly__col--extra">' + flyExtra(n.route) + '</div>' +
        '</div></div>';
    }).join('');
  }
  function buildNav() {
    $('#gn-list').innerHTML = NAV.map(function (n) {
      return '<li class="gn__item' + (n.children ? ' has-sub' : '') + '" data-sec="' + n.route + '">' +
        '<a class="gn__link" href="#/' + n.route + '" data-route="' + n.route + '">' + esc(n.label) + '</a>' +
        (n.children ? '<button class="gn__disclose" type="button" aria-expanded="false" aria-controls="fly-' + n.route + '" aria-label="' + esc(tcase(n.label)) + ' 하위 메뉴">' + ICON.down + '</button>' : '') +
        '</li>';
    }).join('');
    $('#gn-flyouts').innerHTML = safely(flyoutsHTML);
    var st = 0;
    mnav.innerHTML = '<nav class="mnav__list" aria-label="모바일 메뉴">' + NAV.map(function (n) {
      // same entries as the desktop flyout: the section's landing page first (Join us, Topics, …), then its children
      var subs = n.children ? [{ r: n.route, l: LANDING[n.route] || tcase(n.label) }].concat(n.children.map(function (c) {
        return { r: c.route, l: c.labelFixed || c.label };
      })) : null;
      return '<div class="mnav__sec" data-st style="--st:' + (st++) + '"><a class="mnav__top" href="#/' + n.route + '" data-route="' + n.route + '">' + esc(tcase(n.label)) + '</a>' +
        (subs ? '<div class="mnav__subs">' + subs.map(function (c) {
          return '<a href="#/' + c.r + '" data-route="' + c.r + '">' + esc(c.l) + '</a>';
        }).join('') + '</div>' : '') + '</div>';
    }).join('') + '</nav>' +
      '<div class="mnav__foot" data-st style="--st:' + st + '">' + esc(meta.names.ko) + '<br><a href="' + esc(CONTACT.emailHref) + '">' + esc(CONTACT.email) + '</a></div>' +
      '<div class="mnav__mode" data-st style="--st:' + (st + 1) + '">' + segHTML('seg--lg') + '</div>';
  }

  /* flyouts: hover intent, keyboard disclosure, Esc */
  var fly = { open: null, t: 0 };
  function setDisclose() {
    $$('.gn__disclose', header).forEach(function (b) {
      b.setAttribute('aria-expanded', String(b.getAttribute('aria-controls') === 'fly-' + fly.open));
    });
  }
  function openFly(sec) {
    clearTimeout(fly.t);
    closeMode(false);
    if (fly.open === sec) return;
    var next = d.getElementById('fly-' + sec);
    if (!next) return;
    var prev = fly.open && d.getElementById('fly-' + fly.open);
    if (prev) {
      prev.classList.add('is-swap'); next.classList.add('is-swap');
      prev.classList.remove('is-open');
      raf(function () { raf(function () { prev.classList.remove('is-swap'); next.classList.remove('is-swap'); }); });
    }
    next.classList.add('is-open');
    fly.open = sec;
    header.classList.add('is-open');
    curtain.classList.add('is-on');
    setDisclose();
  }
  function closeFly(delay) {
    clearTimeout(fly.t);
    var go = function () {
      if (!fly.open) return;
      var el = d.getElementById('fly-' + fly.open);
      if (el) el.classList.remove('is-open');
      fly.open = null;
      header.classList.remove('is-open');
      curtain.classList.remove('is-on');
      setDisclose();
      if (flyStale) setTimeout(refreshFlyouts, 500);   // after the close transition
    };
    if (delay) fly.t = setTimeout(go, delay); else go();
  }
  /* live content that came late: new counts and latest items in the flyouts (not while one is open) */
  var flyStale = false;
  function refreshFlyouts() {
    if (fly.open) { flyStale = true; return; }
    flyStale = false;
    $('#gn-flyouts').innerHTML = safely(flyoutsHTML);
    if (current) setActive(current);
  }
  function bindNav() {
    $$('.gn__item', header).forEach(function (li) {
      var sec = li.getAttribute('data-sec'), has = li.classList.contains('has-sub');
      li.addEventListener('mouseenter', function () {
        moveInk(li.querySelector('.gn__link'));
        if (!has) { closeFly(90); return; }
        if (fly.open) openFly(sec);
        else { clearTimeout(fly.t); fly.t = setTimeout(function () { openFly(sec); }, 110); }
      });
      var btn = li.querySelector('.gn__disclose');
      if (btn) btn.addEventListener('click', function () {
        if (fly.open === sec) closeFly(); else {
          openFly(sec);
          var first = $('#fly-' + sec + ' .fly__big a');
          if (first) setTimeout(function () { first.focus(); }, 60);
        }
      });
    });
    $('#gn-list').addEventListener('mouseleave', function () { moveInk(null); });
    header.addEventListener('mouseleave', function () { closeFly(160); });
    $('#gn-flyouts').addEventListener('mouseenter', function () { clearTimeout(fly.t); });
    curtain.addEventListener('click', function () { closeFly(); });
    header.addEventListener('focusout', function (e) {
      if (fly.open && !header.contains(e.relatedTarget)) closeFly(60);
    });
    d.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      if (modeOpen) { closeMode(header.contains(d.activeElement)); return; }
      if (fly.open) {
        var b = $('.gn__disclose[aria-controls="fly-' + fly.open + '"]', header);
        closeFly();
        if (b && header.contains(d.activeElement)) b.focus();
      }
      if (menuOpen) { closeMenu(); burger.focus(); }
      var ln = $('#ln');
      if (ln && ln.classList.contains('is-open')) toggleLn(false);
    });
    burger.addEventListener('click', function () { if (menuOpen) closeMenu(); else openMenu(); });
    w.addEventListener('resize', debounce(function () { moveInk(null, true); moveLnInk(); if (w.innerWidth > 834 && menuOpen) closeMenu(); }, 120));
  }

  /* sliding underline under the global nav */
  function moveInk(target, instant) {
    var ink = d.getElementById('gn-ink');
    if (!ink) return;
    var a = target || $('.gn__link[aria-current]', header);
    if (!a || !a.offsetWidth) { ink.style.opacity = '0'; return; }
    var pad = 12;
    if (instant) { ink.style.transition = 'none'; raf(function () { ink.style.transition = ''; }); }
    ink.style.opacity = '1';
    ink.style.transform = 'translateX(' + (a.parentNode.offsetLeft + a.offsetLeft + pad) + 'px) scaleX(' + Math.max(1, a.offsetWidth - pad * 2) + ')';
  }

  /* While the full-screen menu is open, everything it covers is inert (out of the Tab order and the accessibility tree),
     so focus can only move between the header (lockup, mode button, close button) and the menu itself.
     Not aria-modal: the close button lives in the header, outside the menu panel, and must stay reachable. */
  function setPageInert(on) {
    [d.getElementById('skip-link'), lnEl, main, d.getElementById('site-footer')].forEach(function (el) {
      if (!el) return;
      if (on) el.setAttribute('inert', ''); else el.removeAttribute('inert');
    });
  }
  var menuOpen = false;
  function openMenu() {
    menuOpen = true;
    mnav.hidden = false;
    setPageInert(true);
    header.classList.add('is-menu');
    html.classList.add('is-menu-open');
    burger.setAttribute('aria-expanded', 'true');
    burger.setAttribute('aria-label', '메뉴 닫기');
    raf(function () { raf(function () { mnav.classList.add('is-open'); }); });
    var first = $('.mnav__top', mnav);
    if (first) setTimeout(function () { first.focus({ preventScroll: true }); }, 80);
  }
  function closeMenu() {
    if (!menuOpen) return;
    menuOpen = false;
    setPageInert(false);
    mnav.classList.remove('is-open');
    header.classList.remove('is-menu');
    html.classList.remove('is-menu-open');
    burger.setAttribute('aria-expanded', 'false');
    burger.setAttribute('aria-label', '메뉴 열기');
    setTimeout(function () { if (!menuOpen) mnav.hidden = true; }, MOTION ? 320 : 0);
  }

  /* display-mode control in the global nav: icon button (sun / moon / half circle) + a small popover with
     three menuitemradio entries. Enter / Space / ↓ open it, ↑ ↓ Home End move, Enter / Space choose,
     Esc closes and returns focus to the button; a click outside or Tab closes it. */
  var modeOpen = false, modeT = 0;
  function closeMode(returnFocus) {
    var btn = d.getElementById('mode-btn'), pop = d.getElementById('mode-pop');
    if (!modeOpen || !pop) return;
    modeOpen = false;
    pop.classList.remove('is-open');
    btn.setAttribute('aria-expanded', 'false');
    clearTimeout(modeT);
    if (MOTION) modeT = setTimeout(function () { if (!modeOpen) pop.hidden = true; }, 200);
    else pop.hidden = true;
    if (returnFocus) btn.focus();
  }
  function bindMode() {
    var wrap = d.getElementById('gn-mode');
    if (!wrap) return;
    wrap.innerHTML = '<button class="mode__btn" id="mode-btn" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="mode-pop" aria-label="화면 모드: ' + MODE_KO[Theme.pref] + '" data-mode="' + Theme.pref + '">' + MODE_ICON[Theme.pref] + '</button>' +
      '<div class="mode__pop" id="mode-pop" role="menu" aria-label="화면 모드" hidden>' +
        '<p class="mode__label" aria-hidden="true">화면 모드</p>' +
        MODES.map(function (m) {
          return '<button class="mode__item" type="button" role="menuitemradio" tabindex="-1" data-mode="' + m + '" aria-checked="' + (Theme.pref === m) + '">' +
            MODE_ICON[m].replace('<svg ', '<svg class="mode__ico" ') +
            '<span>' + MODE_KO[m] + (m === 'auto' ? '<small>(기기 설정)</small>' : '') + '</span>' + CHECK + '</button>';
        }).join('') +
      '</div>';
    var btn = d.getElementById('mode-btn'), pop = d.getElementById('mode-pop'), items = $$('.mode__item', pop);
    function focusItem(i) { var n = items.length; items[((i % n) + n) % n].focus(); }
    function checkedIdx() { return Math.max(0, MODES.indexOf(Theme.pref)); }
    function open(idx) {
      if (!modeOpen) {
        closeFly();
        modeOpen = true;
        clearTimeout(modeT);
        pop.hidden = false;
        btn.setAttribute('aria-expanded', 'true');
        void pop.offsetWidth;
        pop.classList.add('is-open');
      }
      focusItem(idx);
    }
    btn.addEventListener('click', function () { if (modeOpen) closeMode(false); else open(checkedIdx()); });
    btn.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); open(e.key === 'ArrowDown' ? 0 : items.length - 1); }
    });
    pop.addEventListener('keydown', function (e) {
      var i = items.indexOf(d.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); focusItem(i + 1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); focusItem(i - 1); }
      else if (e.key === 'Home') { e.preventDefault(); focusItem(0); }
      else if (e.key === 'End') { e.preventDefault(); focusItem(items.length - 1); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMode(true); }
      else if (e.key === 'Tab') closeMode(false);
    });
    items.forEach(function (it) {
      it.addEventListener('click', function () {
        // the popover leaves at once, so the crossfade does not carry it
        modeOpen = false;
        clearTimeout(modeT);
        pop.classList.remove('is-open');
        pop.hidden = true;
        btn.setAttribute('aria-expanded', 'false');
        btn.focus();
        Theme.set(it.getAttribute('data-mode'));
      });
    });
    d.addEventListener('pointerdown', function (e) { if (modeOpen && !wrap.contains(e.target)) closeMode(false); }, true);
    wrap.addEventListener('focusout', function (e) {
      if (modeOpen && e.relatedTarget && !wrap.contains(e.relatedTarget)) closeMode(false);
    });
    // the segmented controls (mobile menu, footer)
    d.addEventListener('change', function (e) {
      var t = e.target;
      if (t && t.name && /^seg\d+$/.test(t.name) && t.checked) Theme.set(t.value);
    });
  }

  function setActive(r) {
    var sec = sectionOf(r);
    $$('[data-route]', header).concat($$('[data-route]', mnav)).forEach(function (a) {
      var ar = a.getAttribute('data-route');
      if (ar === r) a.setAttribute('aria-current', 'page');
      else if (ar === sec && a.classList.contains('gn__link')) a.setAttribute('aria-current', 'true');
      else if (ar === sec && a.classList.contains('mnav__top')) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
    raf(function () { moveInk(null); });
  }

  /* ============================================================ LOCAL NAV */
  var lnEl = d.getElementById('ln-slot');
  lnEl.id = 'ln';
  lnEl.className = 'ln';
  lnEl.addEventListener('animationend', function (e) { if (e.animationName === 'ln-in') lnEl.classList.remove('is-swapping'); });
  function setChrome(hasLn) {
    html.style.setProperty('--chrome', hasLn ? 'calc(var(--gn-h) + var(--ln-h))' : 'var(--gn-h)');
  }
  function chromeH() { return header.offsetHeight + (lnEl.hidden ? 0 : lnEl.offsetHeight); }
  function toggleLn(open) {
    var t = $('.ln__toggle', lnEl);
    lnEl.classList.toggle('is-open', open);
    if (t) t.setAttribute('aria-expanded', String(open));
  }
  function renderLocalNav(r, first) {
    var sec = sectionOf(r), n = navItem(sec);
    if (!n || !n.children) {
      lnEl.hidden = true; lnEl.innerHTML = ''; lnEl.removeAttribute('data-sec'); setChrome(false); return;
    }
    if (lnEl.getAttribute('data-sec') !== sec || lnEl.hidden) {
      lnEl.innerHTML = '<div class="ln__bg" aria-hidden="true"></div><div class="ln__bar wrap">' +
        '<a class="ln__title" href="#/' + sec + '">' + esc(tcase(n.label)) + '</a>' +
        '<button class="ln__toggle" type="button" aria-expanded="false" aria-controls="ln-menu" aria-label="' + esc(tcase(n.label)) + ' 메뉴 펼치기">' + ICON.down + '</button>' +
        '<nav class="ln__menu" id="ln-menu" aria-label="' + esc(tcase(n.label)) + ' 하위 메뉴">' +
          '<a class="ln__link" href="#/' + sec + '" data-route="' + sec + '">' + esc(LANDING[sec] || 'Overview') + '</a>' +
          n.children.map(function (c) { return '<a class="ln__link" href="#/' + c.route + '" data-route="' + c.route + '">' + esc(c.labelFixed || c.label) + '</a>'; }).join('') +
          '<span class="ln__ink" aria-hidden="true"></span></nav></div>';
      lnEl.setAttribute('data-sec', sec);
      lnEl.hidden = false;
      $('.ln__toggle', lnEl).addEventListener('click', function () { toggleLn(!lnEl.classList.contains('is-open')); });
      $$('.ln__link', lnEl).forEach(function (a) { a.addEventListener('click', function () { toggleLn(false); }); });
      if (MOTION && !first) { lnEl.classList.remove('is-swapping'); void lnEl.offsetWidth; lnEl.classList.add('is-swapping'); }
    }
    toggleLn(false);
    $$('.ln__link', lnEl).forEach(function (a) {
      if (a.getAttribute('data-route') === r) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    setChrome(true);
    raf(moveLnInk);
  }
  function moveLnInk() {
    var ink = $('.ln__ink', lnEl), a = $('.ln__link[aria-current]', lnEl);
    if (!ink || !a) return;
    var pad = 12;
    ink.style.transform = 'translateX(' + (a.offsetLeft + pad) + 'px) scaleX(' + Math.max(1, a.offsetWidth - pad * 2) + ')';
  }

  /* ======================================================= SCROLL ENGINE */
  var Scroll = {
    comps: [], vh: w.innerHeight, ticking: false,
    reset: function () { this.comps = []; },
    add: function (c) { this.comps.push(c); },
    measure: function () {
      this.vh = w.innerHeight;
      for (var i = 0; i < this.comps.length; i++) if (this.comps[i].measure) this.comps[i].measure(this);
    },
    frame: function () {
      this.ticking = false;
      var y = scrollY();
      for (var i = 0; i < this.comps.length; i++) this.comps[i].update(y, this);
    },
    request: function () {
      if (this.ticking) return;
      this.ticking = true;
      var self = this;
      raf(function () { self.frame(); });
    },
    refresh: function () { this.measure(); this.frame(); }
  };
  var refreshSoon = debounce(function () { Scroll.refresh(); }, 90);
  var scrolledState = false;
  w.addEventListener('scroll', function () {
    Scroll.request();
    var s = scrollY() > 4;
    if (s !== scrolledState) { scrolledState = s; header.classList.toggle('is-scrolled', s); }
  }, { passive: true });
  w.addEventListener('resize', refreshSoon);
  w.addEventListener('load', refreshSoon);
  if (d.fonts && d.fonts.ready) d.fonts.ready.then(refreshSoon);
  if (w.ResizeObserver) new ResizeObserver(refreshSoon).observe(main);

  /* hero: the scroll cue fades out as soon as the page moves. The copy scrolls away plainly under the glass header
     (an old lift-and-fade left the meta line and the CTAs ghosted at 25-45% opacity, looking disabled, so it was
     removed rather than softened). */
  var heroIO = null;
  function initHero() {
    var hero = $('.hero', main), cue = $('.hero__scroll', main);
    if (heroIO) { heroIO.disconnect(); heroIO = null; }
    // dark-mode aura glows drift only while the hero is on screen (CSS pauses them on .is-off)
    if (hero && MOTION && w.IntersectionObserver) {
      heroIO = new IntersectionObserver(function (en) { hero.classList.toggle('is-off', !en[en.length - 1].isIntersecting); });
      heroIO.observe(hero);
    }
    if (!hero || !cue || !MOTION) return;
    var h = 1, last = -1;
    Scroll.add({
      measure: function () { h = hero.offsetHeight || 1; last = -1; },
      update: function (y) {
        var o = Math.round(clamp(1 - y / (h * .9) * 4, 0, 1) * 100) / 100;
        if (o === last) return;
        last = o;
        cue.style.transition = o < 1 ? 'opacity .25s linear' : '';
        cue.style.opacity = o < 1 ? String(o) : '';
      }
    });
  }

  /* Welcome statement: words light up as it scrolls through */
  function initStatement() {
    $$('.statement__text[data-hl]', main).forEach(function (p) {
      var words = $$('.w', p), n = words.length, top = 0, h = 1, last = [];
      Scroll.add({
        measure: function () { top = docTop(p); h = p.offsetHeight || 1; last = []; },
        update: function (y, S) {
          var prog = clamp((y + S.vh * .86 - top) / (h + S.vh * .3), 0, 1);
          var front = prog * (n + 7);
          for (var i = 0; i < n; i++) {
            var o = Math.round((.16 + .84 * clamp((front - i) / 7, 0, 1)) * 50) / 50;
            if (o !== last[i]) { last[i] = o; words[i].style.setProperty('--o', o); }
          }
        }
      });
    });
  }

  /* Pinned story: visual crossfades/morphs (opacity + translate/scale only — no per-frame filter), text panels advance, progress rail */
  var storyRef = null;
  function initStory() {
    storyRef = null;
    var el = $('[data-story]', main);
    if (!el) return;
    var panels = $$('[data-panel]', el), figs = $$('[data-fig]', el), segs = $$('[data-seg]', el);
    var fills = segs.map(function (s) { return $('i', s); });
    var idxEl = $('[data-story-idx]', el), n = panels.length;
    var start = 0, end = 1, active = -1, lastT = -1;
    storyRef = { el: el, n: n, y: function (i) { return start + (i + .5) / n * (end - start); } };
    segs.forEach(function (s, i) {
      s.addEventListener('click', function () { w.scrollTo({ top: Math.round(storyRef.y(i)), behavior: 'smooth' }); });
    });
    Scroll.add({
      measure: function (S) {
        var top = docTop(el);
        start = top - chromeH();
        end = top + el.offsetHeight - S.vh;
        if (end <= start + 10) end = start + 10;
        lastT = -1;
      },
      update: function (y) {
        var t = clamp((y - start) / (end - start), 0, 1) * n;
        var tq = Math.round(t * 1000) / 1000;
        if (tq === lastT) return;
        lastT = tq;
        for (var i = 0; i < n; i++) {
          var dd = t - (i + .5), ad = Math.abs(dd);
          var edge = (i === 0 && dd < 0) || (i === n - 1 && dd > 0);
          // dip-crossfade: each picture is ~18% at the hand-over point, so two sharp pictures never sit 50/50 on top of each other
          var v = edge ? 1 : smooth(clamp((.58 - ad) / .3, 0, 1));
          var dir = dd > 0 ? -1 : 1, k = 1 - v;
          var f = figs[i];
          f.style.opacity = v.toFixed(3);
          f.style.visibility = v > .001 ? '' : 'hidden';
          f.style.transform = 'translate3d(0,' + (dir * 46 * k).toFixed(1) + 'px,0) scale(' + (dir > 0 ? 1 + .09 * k : 1 - .1 * k).toFixed(4) + ')';
          var vt = edge ? 1 : smooth(clamp((.5 - ad) / .1, 0, 1));
          var pnl = panels[i];
          pnl.style.opacity = vt.toFixed(3);
          pnl.style.visibility = vt > .001 ? '' : 'hidden';
          pnl.style.transform = vt < 1 ? 'translate3d(0,' + (dir * 34 * (1 - vt)).toFixed(1) + 'px,0)' : '';
          fills[i].style.transform = 'scaleX(' + clamp(t - i, 0, 1).toFixed(4) + ')';
        }
        var a = clamp(Math.floor(t), 0, n - 1);
        if (a !== active) {
          active = a;
          if (idxEl) idxEl.textContent = pad2(a + 1);
          segs.forEach(function (s, i) { s.classList.toggle('is-on', i === a); s.setAttribute('aria-current', i === a ? 'step' : 'false'); });
        }
      }
    });
  }

  /* subtle parallax for photos inside clipped frames */
  function initParallax() {
    if (!MOTION) return;
    var els = $$('[data-par]', main);
    if (!els.length) return;
    var data = [];
    Scroll.add({
      measure: function () {
        data = els.map(function (e) {
          var box = e.parentElement;
          return { el: e, top: docTop(box), h: box.offsetHeight, k: parseFloat(e.getAttribute('data-par')) || .05, last: null };
        });
      },
      update: function (y, S) {
        for (var i = 0; i < data.length; i++) {
          var o = data[i], c = o.top + o.h / 2 - y - S.vh / 2;
          if (Math.abs(c) > S.vh + o.h) continue;
          var off = Math.round(clamp(-c * o.k, -o.h * .045, o.h * .045) * 10) / 10;
          if (off === o.last) continue;
          o.last = off;
          o.el.style.transform = 'translate3d(0,' + off + 'px,0) scale(1.1)';
        }
      }
    });
  }

  /* History: the line draws with scroll, dots light up as it passes */
  function initHistory() {
    var el = $('[data-hist]', main);
    if (!el) return;
    var line = $('.hist__line', el), fill = $('i', line), items = $$('.hist__item', el);
    if (!MOTION) { fill.style.transform = 'none'; items.forEach(function (i) { i.classList.add('is-on'); }); return; }
    var top = 0, h = 1, tops = [], lastP = -1;
    Scroll.add({
      measure: function () {
        top = docTop(line); h = line.offsetHeight || 1;
        tops = items.map(function (it) { return docTop($('.hist__dot', it)) + 6; });
        lastP = -1;
      },
      update: function (y, S) {
        var p = clamp((y + S.vh * .62 - top) / h, 0, 1);
        var pq = Math.round(p * 2000) / 2000;
        if (pq === lastP) return;
        lastP = pq;
        fill.style.transform = 'scaleY(' + pq + ')';
        var ly = top + p * h;
        items.forEach(function (it, i) {
          var on = tops[i] <= ly + 1;
          if (on !== it._on) { it._on = on; it.classList.toggle('is-on', on); }
        });
      }
    });
  }

  /* Paper: instant search, year chips (sticky) with scroll-spy, collapsible "Before JNU" */
  function initPaper() {
    var root = $('[data-pubs]', main);
    if (!root) return;
    var input = $('#paper-q', root), box = $('.search', root), clear = $('.search__clear', root);
    var items = $$('.pitem', root), groups = $$('.pgroup', root), chips = $$('.chip', root);
    var status = $('.pubstatus', root), none = $('.noresult', root), det = $('details', root), tools = $('.pubtools', root);
    var index = items.map(function (it) { return (it.textContent || '').toLowerCase(); });
    // search hits are wrapped in <mark> inside the citation text (the text itself never changes);
    // a term that runs across two styled parts (e.g. into the bold PI name) still filters, it is just not marked
    var texts = items.map(function (it) { return $('.pitem__text', it); });
    var orig = texts.map(function (t) { return t ? t.innerHTML : ''; });
    var marked = [];
    function unmark(i) { if (marked[i]) { texts[i].innerHTML = orig[i]; marked[i] = false; } }
    function markHits(i, re) {
      var el = texts[i];
      if (!el) return;
      var walk = d.createTreeWalker(el, 4 /* NodeFilter.SHOW_TEXT */, null), nodes = [], n;
      while ((n = walk.nextNode())) nodes.push(n);
      nodes.forEach(function (tn) {
        var s = tn.nodeValue, mm, pos = 0, frag = null;
        re.lastIndex = 0;
        while ((mm = re.exec(s))) {
          if (!mm[0]) { re.lastIndex++; continue; }
          frag = frag || d.createDocumentFragment();
          if (mm.index > pos) frag.appendChild(d.createTextNode(s.slice(pos, mm.index)));
          var mk = d.createElement('mark');
          mk.textContent = mm[0];
          frag.appendChild(mk);
          pos = mm.index + mm[0].length;
        }
        if (!frag) return;
        if (pos < s.length) frag.appendChild(d.createTextNode(s.slice(pos)));
        tn.parentNode.replaceChild(frag, tn);
      });
      marked[i] = true;
    }
    function apply() {
      var q = input.value.trim().toLowerCase();
      var terms = q ? q.split(/\s+/) : [];
      var re = terms.length ? new RegExp(terms.slice().sort(function (a, b) { return b.length - a.length; })
        .map(function (t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|'), 'gi') : null;
      var shown = 0;
      items.forEach(function (it, i) {
        var ok = terms.every(function (t) { return index[i].indexOf(t) >= 0; });
        it.hidden = !ok;
        unmark(i);
        if (ok && re) markHits(i, re);
        if (ok) shown++;
      });
      groups.forEach(function (g) {
        var vis = $$('.pitem:not([hidden])', g).length;
        g.hidden = terms.length > 0 && vis === 0;   // an empty year group stays (with its note) while not searching
        var c = $('[data-n]', g);
        if (c) c.textContent = terms.length ? vis + ' / ' + c.getAttribute('data-n') : c.getAttribute('data-n');
      });
      if (terms.length && det && !det.hidden) det.open = true;
      status.textContent = terms.length ? '검색 결과 ' + shown + '편' : '';
      none.classList.toggle('is-on', terms.length > 0 && shown === 0);
      box.classList.toggle('has-q', !!q);
      refreshSoon();
    }
    input.addEventListener('input', apply);
    clear.addEventListener('click', function () { input.value = ''; apply(); input.focus(); });
    chips.forEach(function (c) {
      c.addEventListener('click', function () {
        var g = d.getElementById(c.getAttribute('data-target'));
        if (!g || g.hidden) return;
        var y = docTop(g) - chromeH() - tools.offsetHeight - 8;
        w.scrollTo({ top: Math.max(0, Math.round(y)), behavior: MOTION ? 'smooth' : 'auto' });
      });
    });
    if (det) det.addEventListener('toggle', refreshSoon);
    var tops = [], cur = -1;
    Scroll.add({
      measure: function () { tops = groups.map(function (g) { return g.hidden ? Infinity : docTop(g); }); },
      update: function (y) {
        var line = y + chromeH() + tools.offsetHeight + 40, a = 0;
        for (var i = 0; i < tops.length; i++) if (tops[i] <= line) a = i;
        if (a !== cur) {
          cur = a;
          chips.forEach(function (c, i) { c.classList.toggle('is-on', i === a); });
          var on = chips[a];
          if (on && on.parentNode.scrollWidth > on.parentNode.clientWidth) {
            on.parentNode.scrollTo({ left: on.offsetLeft - 20, behavior: MOTION ? 'smooth' : 'auto' });
          }
        }
      }
    });
  }

  /* Carousels: arrows, dots, drag, keyboard.
     - one dot per distinct reachable stop (items near the end clamp to the same max scroll, so they share a stop)
     - when the overflow is smaller than one item, the row is shown as a static grid instead (.is-fit, no controls)
     - a single card (nothing to scroll) keeps its row but has no controls either (.is-still) */
  var carouselLayouts = [];
  w.addEventListener('resize', debounce(function () { carouselLayouts.forEach(function (f) { f(); }); }, 150));
  function initCarousels() {
    carouselLayouts = [];
    $$('[data-carousel]', main).forEach(function (root) {
      var track = $('.carousel__track', root), items = $$('.carousel__item', track);
      var dotsBox = $('.carousel__dots', root), btns = $$('.carousel__btn', root);
      var stops = [0], dots = [], cur = -1, fit = false, still = false;
      root.style.setProperty('--n', items.length);
      function posOf(i) { return items[i].offsetLeft - items[0].offsetLeft; }
      function layout() {
        root.classList.remove('is-fit');
        var max = track.scrollWidth - track.clientWidth;
        fit = items.length > 1 && max < (items[0].offsetWidth || 0);
        root.classList.toggle('is-fit', fit);
        if (fit) {
          track.scrollLeft = 0;
          stops = [0];
        } else {
          stops = [];
          for (var i = 0; i < items.length; i++) {
            var p = Math.min(posOf(i), max);
            if (!stops.length || p - stops[stops.length - 1] > 8) stops.push(p);
          }
        }
        still = !fit && stops.length < 2;
        root.classList.toggle('is-still', still);
        if (fit || still) { track.removeAttribute('tabindex'); track.removeAttribute('aria-roledescription'); }
        else { track.setAttribute('tabindex', '0'); track.setAttribute('aria-roledescription', 'carousel'); }
        dotsBox.innerHTML = stops.map(function (_, i) {
          return '<button class="carousel__dot" type="button" aria-label="' + (i + 1) + ' / ' + stops.length + '"></button>';
        }).join('');
        dots = $$('.carousel__dot', dotsBox);
        dots.forEach(function (dt, i) { dt.addEventListener('click', function () { go(i); }); });
        cur = -1;
        sync();
      }
      function nearest() {
        var x = track.scrollLeft, best = 0, bd = Infinity;
        for (var i = 0; i < stops.length; i++) { var dd = Math.abs(stops[i] - x); if (dd < bd) { bd = dd; best = i; } }
        return best;
      }
      function sync() {
        var i = nearest(), max = track.scrollWidth - track.clientWidth;
        if (track.scrollLeft >= max - 4) i = stops.length - 1;
        if (i !== cur) {
          cur = i;
          dots.forEach(function (dt, k) { dt.classList.toggle('is-on', k === i); dt.setAttribute('aria-current', k === i ? 'true' : 'false'); });
        }
        btns[0].disabled = fit || track.scrollLeft <= 4;
        btns[1].disabled = fit || track.scrollLeft >= max - 4;
      }
      function go(i) {
        i = clamp(i, 0, stops.length - 1);
        track.scrollTo({ left: stops[i], behavior: MOTION ? 'smooth' : 'auto' });
      }
      var ticking = false;
      track.addEventListener('scroll', function () {
        if (ticking) return;
        ticking = true;
        raf(function () { ticking = false; sync(); });
      }, { passive: true });
      btns.forEach(function (b) {
        b.addEventListener('click', function () { go((cur < 0 ? 0 : cur) + (+b.getAttribute('data-dir'))); });
      });
      track.addEventListener('keydown', function (e) {
        if (fit) return;
        if (e.key === 'ArrowRight') { e.preventDefault(); go(cur + 1); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); go(cur - 1); }
      });
      // mouse drag (touch and trackpads scroll natively)
      var drag = null, moved = false;
      track.addEventListener('pointerdown', function (e) {
        if (fit || still || e.pointerType !== 'mouse' || e.button !== 0) return;
        drag = { x: e.clientX, left: track.scrollLeft, id: e.pointerId };
        moved = false;
      });
      track.addEventListener('pointermove', function (e) {
        if (!drag) return;
        var dx = e.clientX - drag.x;
        if (!moved && Math.abs(dx) > 5) {
          moved = true;
          track.classList.add('is-drag');
          try { track.setPointerCapture(drag.id); } catch (err) { /* ignore */ }
        }
        if (moved) track.scrollLeft = drag.left - dx;
      });
      function endDrag() {
        if (!drag) return;
        var was = moved;
        drag = null;
        if (was) {
          var left = track.scrollLeft;
          track.classList.remove('is-drag');
          track.scrollLeft = left;
          go(nearest());
        }
      }
      track.addEventListener('pointerup', endDrag);
      track.addEventListener('pointercancel', endDrag);
      track.addEventListener('lostpointercapture', endDrag);
      track.addEventListener('click', function (e) { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
      track.addEventListener('dragstart', function (e) { e.preventDefault(); });
      layout();
      carouselLayouts.push(layout);
    });
  }

  /* count-up for the numbers band */
  function initCounters(io) {
    if (!MOTION) return;
    $$('[data-count]', main).forEach(function (el) {
      var to = +el.getAttribute('data-count');
      el.textContent = '0';
      el._count = function () {
        var t0 = 0, dur = 1500 + Math.min(to, 150) * 4;
        function step(ts) {
          if (!t0) t0 = ts;
          var k = clamp((ts - t0) / dur, 0, 1);
          el.textContent = String(Math.round(to * easeOutExpo(k)));
          if (k < 1) raf(step);
        }
        raf(step);
      };
      io.observe(el);
    });
  }

  /* scroll reveals + count-up trigger */
  var io = null;
  function startObservers() {
    if (io) io.disconnect();
    var targets = $$('.reveal, .wipe', main);
    if (!w.IntersectionObserver) { targets.forEach(function (t) { t.classList.add('is-in'); }); return; }
    io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        var t = en.target;
        if (t._count) { t._count(); t._count = null; }
        if (t._marks) { t._marks.forEach(function (m) { m.classList.add('is-in'); }); t._marks = null; }
        io.unobserve(t);
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: .12 });
    // a .wipe is fully clipped while hidden, and Chrome counts the target's own clip-path,
    // so the observer watches its parent block instead
    targets.forEach(function (t) {
      var obs = t.classList.contains('wipe') && t.parentElement ? t.parentElement : t;
      (obs._marks || (obs._marks = [])).push(t);
      io.observe(obs);
    });
    initCounters(io);
  }

  /* in-page jumps (hero CTA -> topics, topic box -> its story step) */
  function initJumps() {
    $$('[data-jump]', main).forEach(function (a) {
      a.addEventListener('click', function (e) {
        var t = d.getElementById(a.getAttribute('data-jump'));
        if (!t) return;
        e.preventDefault();
        w.scrollTo({ top: Math.max(0, Math.round(docTop(t) - chromeH() + 1)), behavior: MOTION ? 'smooth' : 'auto' });
      });
    });
    $$('[data-story-jump]', main).forEach(function (a) {
      a.addEventListener('click', function (e) {
        var i = +a.getAttribute('data-story-jump');
        if (storyRef) {
          e.preventDefault();
          w.scrollTo({ top: Math.round(storyRef.y(i)), behavior: MOTION ? 'smooth' : 'auto' });
          return;
        }
        // HOME box -> RESEARCH: let the hash change happen, then land on this topic's step there
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
        pendingJump = { route: 'research', i: i, t: Date.now() };
      });
    });
  }
  var pendingJump = null;
  function consumeJump(r) {
    var pj = pendingJump;
    pendingJump = null;
    if (!pj || pj.route !== r || Date.now() - pj.t > 4000) return;
    var y = null, row;
    if (storyRef) y = storyRef.y(pj.i);
    else if ((row = $('[data-row="' + pj.i + '"]', main))) y = docTop(row) - chromeH() - 24;
    if (y != null) { w.scrollTo(0, Math.max(0, Math.round(y))); Scroll.request(); }
  }

  /* =============================================================== ROUTER */
  /* entrances start when the boot starts revealing the page (BRAND.md §4.1), not after the overlay is gone;
     boot-done and a 7 s timer are fallbacks */
  var bootDone = new Promise(function (res) {
    if (STATIC || w.SDAM_REVEALED) { res(); return; }   // live.js: the reveal may have come while the page waited
    d.addEventListener('sdam:boot-reveal', function () { res(); }, { once: true });
    d.addEventListener('sdam:boot-done', function () { res(); }, { once: true });
    setTimeout(res, 7000);
  });
  /* current = the route on screen; target = the route the router is heading to (= current except during the 200 ms
     page-out). "Same page?" checks compare with target: coming back to the page you are leaving (Back, HOME or the
     logo during the fade-out) is a real route change, so the pending mount of the other page is dropped. */
  var current = null, target = null, token = 0, pageOut = null;

  function parseHash() {
    var h = location.hash || '';
    if (h === '' || h === '#' || h === '#/') return 'home';
    if (h.indexOf('#/') !== 0) return null;          // in-page anchors (#main) are not routes
    var r = decodeURIComponent(h.slice(2)).split(/[?#/]/)[0].toLowerCase();
    return PAGES[r] ? r : 'home';
  }
  function titleFor(r) {
    return r === 'home' ? 'SDAM Lab · ' + meta.names.ko : pageLabel(r) + ' · SDAM Lab ' + meta.names.ko;
  }
  function closeAll() { closeFly(); closeMenu(); toggleLn(false); closeMode(false); }

  var shownHTML = '';   // the markup of the page on screen, as its renderer produced it (see 'sdam:live' below)
  function mount(r, first) {
    current = r;
    if (io) { io.disconnect(); io = null; }
    Scroll.reset();
    shownHTML = safely(function () { return RENDER[r](PAGES[r], r); });
    main.innerHTML = shownHTML;
    main.setAttribute('data-route', r);
    d.title = titleFor(r);
    setActive(r);
    renderLocalNav(r, first);
    if (!first) w.scrollTo(0, 0);
    hydrate(first);
    consumeJump(r);
  }
  function hydrate(first) {
    initHero(); initStatement(); initStory(); initParallax(); initHistory(); initPaper(); initCarousels(); initJumps();
    Scroll.refresh();
    raf(function () { Scroll.refresh(); });
    if (STATIC) return;
    if (first) {
      bootDone.then(function () { html.classList.remove('motion-pending'); startObservers(); });
    } else {
      html.classList.remove('motion-pending');
      main.classList.add('is-pre');
      void main.offsetWidth;
      raf(function () { main.classList.remove('is-pre'); });
      startObservers();
    }
  }
  function go(r) {
    var my = ++token;
    target = r;
    if (current !== null) closeAll();   // first page: a menu opened in the header while it waited stays open
    if (current === null || !MOTION) {
      var first = current === null;
      mount(r, first);
      if (!first) try { main.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
      return;
    }
    // one page-out at a time: a route change during the fade-out joins it (no restart, no stacked fill-forwards
    // animations), and only the latest route is mounted when it ends
    if (!pageOut) {
      var foot = d.getElementById('site-footer');
      var outs = [main, foot].map(function (el) {
        return el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-10px)' }],
          { duration: 200, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' });
      });
      pageOut = { els: [main, foot], anims: outs,
        done: Promise.all(outs.map(function (a) { return a.finished.catch(function () {}); })) };
    }
    var po = pageOut;
    po.done.then(function () {
      if (my !== token) return;
      pageOut = null;
      mount(r, false);
      po.anims.forEach(function (a) { a.cancel(); });
      po.els.forEach(function (el) {
        el.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }],
          { duration: 350, easing: 'cubic-bezier(.16,1,.3,1)' });
      });
      try { main.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    });
  }
  function onHash() {
    var r = parseHash();
    if (r === null) return;
    if (r === target) { closeAll(); w.scrollTo({ top: 0, behavior: MOTION ? 'smooth' : 'auto' }); return; }
    go(r);
  }

  /* skip link: focus main without touching the hash route */
  d.getElementById('skip-link').addEventListener('click', function (e) {
    e.preventDefault();
    main.focus();
  });
  /* clicking the link of the page you are on scrolls back to top */
  d.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#/"]');
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    var r = a.getAttribute('href').slice(2);
    if (r === target) { e.preventDefault(); closeAll(); w.scrollTo({ top: 0, behavior: MOTION ? 'smooth' : 'auto' }); }
  });

  /* ================================================================ init */
  // ?intro=0: the header text was hidden until Pretendard is ready (no font swap in view); index.html caps it at 1.5 s
  if (html.classList.contains('fonts-pending')) {
    var fontsIn = function () { html.classList.remove('fonts-pending'); };
    try {
      Promise.all([
        d.fonts.load('700 18px "Pretendard Variable"', 'SDAM Lab'),
        d.fonts.load('600 12px "Pretendard Variable"', 'STRUCT DES & MANUF LAB'),
        d.fonts.load('500 13px "Pretendard Variable"', NAV.map(function (n) { return n.label; }).join(' '))
      ]).then(fontsIn, fontsIn);
    } catch (e) { fontsIn(); }
  }
  // the header (nav, flyouts, mode control) at once; the page and the footer wait for the live content (begin below)
  Theme.init();
  buildNav();
  navReady = true;
  bindNav();
  bindMode();
  /* the menu foot (drawn with the header, before live content) and the footer's contact part show the contact block:
     only those nodes change, so the rest of the footer (the mode control, Admin) stays as it is */
  function refreshContact() {
    var a = $('.mnav__foot a');
    if (a) { a.setAttribute('href', CONTACT.emailHref); a.textContent = CONTACT.email; }
    var info = $('#site-footer .ft__info'), html = safely(footInfoHTML);
    if (info && html && info.innerHTML !== html && !info.contains(d.activeElement)) info.innerHTML = html;
  }
  function begin(how) {
    if (how === 'live') { safely(derive); refreshFlyouts(); refreshContact(); }   // the answer came while app.js waited
    renderFooter();
    Theme.sync();
    w.addEventListener('hashchange', onHash);
    go(parseHash() || 'home');
    if (!STATIC) w.scrollTo(0, 0);
  }
  /* live content that came after the page was drawn (live.js): the numbers and the flyouts are recomputed at once.
     The page itself is drawn again only while nobody can see it: before the boot reveal (under the intro cover), and
     only if it really changes and nothing is open, scrolled or focused in it. After the reveal the page on screen stays
     as it is (no second entrance); the next page change shows the new content. */
  d.addEventListener('sdam:live', function () {
    safely(derive);
    refreshFlyouts();
    refreshContact();
    if (current === null || pageOut || w.SDAM_REVEALED) return;
    var a = d.activeElement;
    if (fly.open || menuOpen || modeOpen || lnEl.classList.contains('is-open') || scrollY() > 40 || (a && a !== main && main.contains(a))) return;
    var r = current;
    if (safely(function () { return RENDER[r](PAGES[r], r); }) !== shownHTML) mount(r, true);
  });
  // live.js: the first page waits for the live content (at most 1.8 s with the boot intro, whose reveal ends the wait
  // sooner, 0.7 s without); index.html starts a boot without intro only after this, so its reveal follows the page
  if (w.SDAM_LIVE && !w.SDAM_LIVE_SETTLED) w.SDAM_LIVE.then(begin); else begin();
})();
