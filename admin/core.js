/* SDAM 사이트 관리: core. DOM helper (no innerHTML), icons, time, storage, API client, key derivation,
   dialogs / sheets / menus with focus trap, toasts and the live region. Classic script; shares window.SDAMAdmin. */
(function () {
  'use strict';
  const A = window.SDAMAdmin = window.SDAMAdmin || {};
  const S = window.SDAM_SCHEMA;
  A.S = S;

  // ------------------------------------------------------------------ DOM
  const SVGNS = 'http://www.w3.org/2000/svg';
  const PROPS = { value: 1, checked: 1, selected: 1, indeterminate: 1 };

  // h(tag, attrs, ...children): attrs → properties/attributes; text via textContent; style only as an object (CSSOM).
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    const late = [];
    if (attrs) {
      for (const k of Object.keys(attrs)) {
        const v = attrs[k];
        if (v === undefined || v === null || v === false) continue;
        if (k === 'class') el.className = Array.isArray(v) ? v.filter(Boolean).join(' ') : v;
        else if (k === 'text') el.textContent = String(v);
        else if (k === 'style') { if (typeof v === 'object') Object.assign(el.style, v); }
        else if (k === 'on') { for (const ev of Object.keys(v)) if (v[ev]) el.addEventListener(ev, v[ev]); }
        else if (k === 'dataset') Object.assign(el.dataset, v);
        else if (k === 'ref') late.push(() => v(el));
        else if (PROPS[k]) late.push(() => { el[k] = v; });
        else if (v === true) el.setAttribute(k, '');
        else el.setAttribute(k, String(v));
      }
    }
    append(el, kids);
    late.forEach((f) => f());
    return el;
  }
  function append(el, ...kids) { // append(el, a, b, [c, d]) and append(el, [a, b]) both work
    for (const c of kids) {
      if (c === null || c === undefined || c === false || c === '') continue;
      if (Array.isArray(c)) append(el, ...c);
      else el.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
    }
    return el;
  }
  function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.from((root || document).querySelectorAll(sel)); }
  let uidN = 0;
  function uid(p) { uidN += 1; return (p || 'u') + uidN; }

  // ------------------------------------------------------------------ icons (constant geometry, 24×24, stroke)
  const C = (cx, cy, r) => ['circle', { cx, cy, r }];
  const P = (d) => ['path', { d }];
  const R = (x, y, width, height, rx) => ['rect', { x, y, width, height, rx }];
  const ICONS = {
    plus: [P('M12 5v14M5 12h14')],
    close: [P('M6 6l12 12M18 6L6 18')],
    search: [C(11, 11, 6.5), P('M20 20l-4.2-4.2')],
    menu: [P('M4 7h16M4 12h16M4 17h16')],
    chevDown: [P('M6 9l6 6 6-6')],
    chevRight: [P('M9 6l6 6-6 6')],
    chevLeft: [P('M15 6l-6 6 6 6')],
    external: [P('M14 4h6v6'), P('M20 4l-9 9'), P('M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5')],
    check: [P('M5 12.5l4.5 4.5L19 7.5')],
    pencil: [P('M4 20h4L19 9a2.83 2.83 0 0 0-4-4L4 16v4z'), P('M13.5 6.5l4 4')],
    trash: [P('M4 7h16'), P('M10 11v6M14 11v6'), P('M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12'), P('M9 7V4.5A.5.5 0 0 1 9.5 4h5a.5.5 0 0 1 .5.5V7')],
    image: [R(3, 4, 18, 16, 2.5), C(8.5, 9.5, 1.6), P('M21 16l-5-5L5 20')],
    upload: [P('M12 15V4'), P('M7.5 8.5L12 4l4.5 4.5'), P('M5 15v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3')],
    user: [C(12, 8, 4), P('M4.5 20.5a7.5 7.5 0 0 1 15 0')],
    users: [C(9, 8, 3.5), P('M2.5 20a6.5 6.5 0 0 1 13 0'), P('M16 4.6a3.5 3.5 0 0 1 0 6.8'), P('M18 14.2a6.5 6.5 0 0 1 3.5 5.8')],
    cap: [P('M2 9.5l10-5 10 5-10 5z'), P('M6 11.5v4.5c0 1.7 2.7 3 6 3s6-1.3 6-3v-4.5'), P('M22 9.5v5')],
    camera: [P('M4 8h3l1.6-2.4A1.5 1.5 0 0 1 9.9 5h4.2a1.5 1.5 0 0 1 1.3.6L17 8h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z'), C(12, 13.5, 3.5)],
    megaphone: [P('M3.5 10v4a1 1 0 0 0 1 1H7l6 4V5L7 9H4.5a1 1 0 0 0-1 1z'), P('M16.5 9a4 4 0 0 1 0 6'), P('M19 6.5a7.5 7.5 0 0 1 0 11')],
    doc: [P('M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z'), P('M14 3v5h5'), P('M9 13h6M9 17h6')],
    award: [C(12, 9, 6), P('M8.6 13.8L7 21l5-2.8 5 2.8-1.6-7.2')],
    mic: [R(9, 3, 6, 11, 3), P('M5.5 11a6.5 6.5 0 0 0 13 0'), P('M12 17.5V21M8.5 21h7')],
    flask: [P('M9 3h6'), P('M10 3v6L4.8 17.6A2.2 2.2 0 0 0 6.7 21h10.6a2.2 2.2 0 0 0 1.9-3.4L14 9V3'), P('M7.2 14h9.6')],
    clock: [C(12, 12, 9), P('M12 7v5l3.2 2')],
    shield: [P('M12 3l7.5 3v5.6c0 4.6-3.2 8.4-7.5 9.4-4.3-1-7.5-4.8-7.5-9.4V6z'), P('M9 12l2 2 4-4')],
    history: [P('M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5'), P('M3.5 3.5v5h5'), P('M12 7.5V12l3 2')],
    logout: [P('M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3'), P('M16 17l5-5-5-5'), P('M21 12H9')],
    eye: [P('M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z'), C(12, 12, 3)],
    eyeOff: [P('M3 3l18 18'), P('M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17.7 17.7 0 0 1-3.1 4.1'), P('M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.6 9.6 0 0 0 5.4-1.6'), P('M9.9 9.9a3 3 0 0 0 4.2 4.2')],
    alert: [P('M10.3 4.2L2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.2a2 2 0 0 0-3.4 0z'), P('M12 9.5v4'), P('M12 17h.01')],
    info: [C(12, 12, 9), P('M12 11v5'), P('M12 7.8h.01')],
    okCircle: [C(12, 12, 9), P('M8 12.4l2.7 2.6L16 9.6')],
    wifiOff: [P('M3 3l18 18'), P('M8.5 16.4a5 5 0 0 1 7 0'), P('M5 12.8a10 10 0 0 1 4.4-2.5'), P('M2 8.8a15 15 0 0 1 3.9-2.5'), P('M14.6 10.3A10 10 0 0 1 19 12.8'), P('M10.3 4.6A15 15 0 0 1 22 8.8'), P('M12 20h.01')],
    refresh: [P('M20 11a8 8 0 0 0-14.8-3.8'), P('M4 3.5V8h4.5'), P('M4 13a8 8 0 0 0 14.8 3.8'), P('M20 20.5V16h-4.5')],
    copy: [R(9, 9, 11, 11, 2), P('M5 15H4.5A1.5 1.5 0 0 1 3 13.5v-9A1.5 1.5 0 0 1 4.5 3h9A1.5 1.5 0 0 1 15 4.5V5')],
    sun: [C(12, 12, 4), P('M12 2.5v2M12 19.5v2M4.6 4.6L6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4')],
    moon: [P('M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z')],
    monitor: [R(3, 4, 18, 12, 2), P('M8 20h8M12 16v4')],
    key: [C(7.5, 15.5, 4), P('M10.4 12.6L20 3'), P('M16.5 6.5l3 3'), P('M14 9l2 2')],
    lock: [R(5, 11, 14, 10, 2), P('M8 11V7.5a4 4 0 0 1 8 0V11')],
    arrowUp: [P('M12 19V5'), P('M6 11l6-6 6 6')],
    arrowDown: [P('M12 5v14'), P('M6 13l6 6 6-6')],
    toTop: [P('M5 4h14'), P('M12 20V9'), P('M7 13l5-5 5 5')],
    toBottom: [P('M5 20h14'), P('M12 4v11'), P('M7 11l5 5 5-5')],
    folderMove: [P('M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'), P('M10 13h6'), P('M13.5 10.5L16 13l-2.5 2.5')],
    undo: [P('M9 14L4 9l5-5'), P('M4 9h10.5a5.5 5.5 0 0 1 0 11H11')],
    userCheck: [C(9, 8, 4), P('M2.5 20.5a6.5 6.5 0 0 1 13 0'), P('M16 11l2 2 4-4')],
    userX: [C(9, 8, 4), P('M2.5 20.5a6.5 6.5 0 0 1 13 0'), P('M17 8l4 4M21 8l-4 4')],
    ban: [C(12, 12, 9), P('M5.6 5.6l12.8 12.8')],
    play: [C(12, 12, 9), P('M10 8.5v7l5.5-3.5z')],
    star: [P('M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z')],
    layers: [P('M12 3l9 5-9 5-9-5z'), P('M3 13l9 5 9-5')],
    wrench: [P('M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z')],
    idcard: [R(3, 5, 18, 14, 2.5), C(9, 11, 2), P('M6 16a3 3 0 0 1 6 0'), P('M14.5 10h4M14.5 13.5h3')],
    userPlus: [C(9, 8, 4), P('M2.5 20.5a6.5 6.5 0 0 1 13 0'), P('M19 8v6M16 11h6')],
    home: [P('M4 10.5L12 4l8 6.5'), P('M6 9v10a1 1 0 0 0 1 1h3.5v-5.5h3V20H17a1 1 0 0 0 1-1V9')],
    book: [P('M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5z'), P('M20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z')],
    pin: [P('M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z'), C(12, 10, 2.3)],
    eyeOn: [P('M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z'), C(12, 12, 3)]
  };
  const DOTS = { grip: [[9, 6], [15, 6], [9, 12], [15, 12], [9, 18], [15, 18]], more: [[5.5, 12], [12, 12], [18.5, 12]] };
  function icon(name, cls) {
    const svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');
    if (DOTS[name]) {
      svg.setAttribute('class', 'i i--fill' + (cls ? ' ' + cls : ''));
      for (const [cx, cy] of DOTS[name]) {
        const c = document.createElementNS(SVGNS, 'circle');
        c.setAttribute('cx', cx); c.setAttribute('cy', cy); c.setAttribute('r', name === 'more' ? 1.7 : 1.5);
        svg.appendChild(c);
      }
      return svg;
    }
    svg.setAttribute('class', 'i' + (cls ? ' ' + cls : ''));
    for (const [tag, at] of (ICONS[name] || ICONS.info)) {
      const e = document.createElementNS(SVGNS, tag);
      for (const k of Object.keys(at)) e.setAttribute(k, at[k]);
      svg.appendChild(e);
    }
    return svg;
  }
  function mark(cls) {
    // the SDAM mark from site/brand (light and reverse); CSS shows the one that fits the theme
    return [
      h('img', { class: (cls || '') + ' mark--light', src: '../brand/logo-mark.svg', alt: '', width: 32, height: 32, decoding: 'async' }),
      h('img', { class: (cls || '') + ' mark--dark', src: '../brand/logo-mark-reverse.svg', alt: '', width: 32, height: 32, decoding: 'async' })
    ];
  }

  // ------------------------------------------------------------------ text
  const J = (v) => JSON.stringify(v);
  const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  function nfc(s) { return String(s == null ? '' : s).normalize('NFC'); }
  // Single-line field: NFC, newlines and tabs → space, runs of spaces collapsed, trimmed (DESIGN 4.1).
  function line(s) { return nfc(s).replace(/[\r\n\t\u2028\u2029]+/g, ' ').replace(/[ \u00a0]{2,}/g, ' ').trim(); }
  function lines(s) { return nfc(s).split(/\r\n|\r|\n/).map(line).filter(Boolean); }
  function cpLen(s) { return Array.from(String(s || '')).length; }
  function fold(s) { return nfc(s).toLowerCase(); }
  function initial(name) { const s = String(name || '').trim(); return s ? Array.from(s)[0].toUpperCase() : '?'; }
  const AV = ['#003596', '#891539', '#007A34', '#7A5A00', '#3F4E8C', '#6B2D5C', '#2F6B6B', '#5B4B8A'];
  function avatar(name, login, big) {
    let n = 0;
    for (const ch of String(login || name || '')) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
    return h('span', { class: 'avatar' + (big ? ' avatar--lg' : ''), 'aria-hidden': 'true', ref: (el) => el.style.setProperty('--av', AV[n % AV.length]) }, initial(name || login));
  }
  // highlight(text, q): text nodes with <mark> around case-insensitive matches (q already folded).
  function highlight(text, q) {
    text = String(text == null ? '' : text);
    if (!q) return text;
    const low = fold(text);
    if (low.length !== text.length) return text; // NFC/case folding changed lengths: no marks, still matched
    const out = [];
    let pos = 0, i;
    while ((i = low.indexOf(q, pos)) >= 0) {
      if (i > pos) out.push(text.slice(pos, i));
      out.push(h('mark', null, text.slice(i, i + q.length)));
      pos = i + q.length;
    }
    if (pos < text.length) out.push(text.slice(pos));
    return out;
  }

  // 합니다체 → 해요체 for server and schema messages shown in the UI (known endings only; the rest stays as is).
  const YO = [
    [/있습니다/g, '있어요'], [/없습니다/g, '없어요'], [/않습니다/g, '않아요'], [/틀립니다/g, '틀려요'], [/맞습니다/g, '맞아요'],
    [/큽니다/g, '커요'], [/깁니다/g, '길어요'], [/많습니다/g, '많아요'], [/쓰입니다/g, '쓰여요'], [/바랍니다/g, '바라요'],
    [/했습니다/g, '했어요'], [/었습니다/g, '었어요'], [/았습니다/g, '았어요'], [/였습니다/g, '였어요'], [/겠습니다/g, '겠어요'],
    [/됩니다/g, '돼요'], [/아닙니다/g, '아니에요'], [/합니다/g, '해요'], [/드립니다/g, '드려요'], [/집니다/g, '져요'],
    [/보입니다/g, '보여요'], [/붙입니다/g, '붙여요'], [/줄입니다/g, '줄여요'], [/립니다/g, '려요'], [/갑니다/g, '가요'],
    [/옵니다/g, '와요'], [/웁니다/g, '워요'],
    [/(\S)\s?입니다/g, (m, c) => S.josa(c, '이에요', '예요')]
  ];
  function yo(s) { let t = String(s || ''); for (const [re, to] of YO) t = t.replace(re, to); return t; }

  // ------------------------------------------------------------------ time (KST)
  const TZ = 'Asia/Seoul';
  const dfYMD = new Intl.DateTimeFormat('ko-KR', { timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric' });
  const dfHM = new Intl.DateTimeFormat('ko-KR', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
  const dfMD = new Intl.DateTimeFormat('ko-KR', { timeZone: TZ, month: 'long', day: 'numeric' });
  let skew = 0;
  const dayIdx = (ms) => Math.floor((ms + 9 * 3600e3) / 864e5);
  const kstYear = (ms) => new Date(ms + 9 * 3600e3).getUTCFullYear();
  const time = {
    sync(serverNow) { if (typeof serverNow === 'number' && serverNow > 0) skew = serverNow - Date.now(); },
    now() { return Date.now() + skew; },
    rel(ms) {
      if (!ms) return '';
      const now = time.now(), d = now - ms;
      if (Math.abs(d) < 60e3) return '방금';
      if (d > 0 && d < 3600e3) return Math.floor(d / 60e3) + '분 전';
      const dd = dayIdx(now) - dayIdx(ms);
      if (dd === 0) return '오늘 ' + dfHM.format(ms);
      if (dd === 1) return '어제 ' + dfHM.format(ms);
      if (kstYear(now) === kstYear(ms)) return dfMD.format(ms);
      return dfYMD.format(ms);
    },
    relTime(ms) { // with the clock for older ones: "12월 1일 오후 2:03"
      const r = time.rel(ms);
      return /[일.]$/.test(r) ? r + ' ' + dfHM.format(ms) : r;
    },
    full(ms) { return ms ? dfYMD.format(ms) + ' ' + dfHM.format(ms) : ''; },
    md(ms) { return ms ? dfMD.format(ms) + ' ' + dfHM.format(ms) : ''; },
    day(ms) { return ms ? dfMD.format(ms) : ''; },
    date(ms) { return ms ? dfYMD.format(ms) : ''; },
    kstParts(ms) { const d = new Date((ms || time.now()) + 9 * 3600e3); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() }; }
  };

  // ------------------------------------------------------------------ storage
  const store = {
    get(k, area) { try { const v = (area || localStorage).getItem(k); return v === null ? null : JSON.parse(v); } catch (e) { return null; } },
    set(k, v, area) { try { (area || localStorage).setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
    del(k, area) { try { (area || localStorage).removeItem(k); } catch (e) { /* storage blocked */ } },
    keys(prefix) { const out = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.indexOf(prefix) === 0) out.push(k); } } catch (e) { /* storage blocked */ } return out; }
  };

  // ------------------------------------------------------------------ API base (DESIGN 7.1)
  const LOOP_HOST = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
  const LOOP_API = /^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/;
  const apiBase = (function () {
    let base = String((window.SDAM_CONFIG && window.SDAM_CONFIG.api) || '').trim().replace(/\/+$/, '');
    let override = '';
    if (LOOP_HOST) {
      const raw = new URLSearchParams(location.search).get('api');
      const q = raw ? raw.trim().replace(/\/+$/, '') : '';   // a copied base URL may end in '/'
      if (q && LOOP_API.test(q)) { base = q; override = q; }
      else if (raw && window.console) console.warn('[SDAM admin] ?api= must be http://127.0.0.1:<port> or http://localhost:<port>; using ' + (base || '(none)') + ' instead. Got: ' + raw);
    }
    return { base, override, local: /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base), valid: /^https?:\/\/[^/]+$/.test(base) };
  }());
  // The public site reads this server (site/sdam live.js, worker/DESIGN.md 10). Until then a save shows up on the
  // homepage only after the next site build, and the admin says so instead of "바로 반영돼요".
  const LIVE = !!(window.SDAM_CONFIG && window.SDAM_CONFIG.live === true);

  // ------------------------------------------------------------------ messages (해요체)
  const MSG = {
    network: apiBase.local
      ? '로컬 시험 서버(' + apiBase.base.replace(/^https?:\/\//, '') + ')에 연결하지 못했어요. 꺼져 있으면 worker 폴더에서 npm run dev 를 실행한 뒤 다시 해 주세요.'
      : '서버에 연결하지 못했어요. 인터넷 연결을 확인하고 다시 해 주세요. 계속되면 담당자에게 알려 주세요.',
    bad_json: '보낸 내용의 형식이 맞지 않아요. 페이지를 새로 고친 뒤 다시 해 주세요.',
    invalid_content: '입력한 내용에 고칠 곳이 있어요.',
    unauthorized: '로그인이 필요해요. 로그인이 끝났거나 다른 곳에서 로그아웃됐어요.',
    bad_login: '아이디 또는 비밀번호가 맞지 않아요.',
    origin: '이 주소에서는 관리 서버를 쓸 수 없어요 (허용되지 않은 출처). 관리 화면 주소를 확인해 주세요.',
    forbidden: '관리자만 할 수 있어요.',
    // one admin account (worker/DESIGN.md 10.11): pending, rejected and disabled are rows of an older database
    pending: '쓸 수 없는 계정이에요. 관리자 계정으로 로그인해 주세요.',
    rejected: '쓸 수 없는 계정이에요. 관리자 계정으로 로그인해 주세요.',
    disabled: '사용이 중지된 계정이에요. 관리자 계정으로 로그인해 주세요.',
    temp_expired: '임시 비밀번호의 사용 기한(3일)이 지났어요. 담당자에게 비밀번호를 새로 정해 달라고 해 주세요.',
    must_change_password: '임시 비밀번호로 로그인했어요. 먼저 새 비밀번호로 바꿔 주세요.',
    bad_password: '지금 비밀번호가 맞지 않아요.',
    not_found: '알 수 없는 경로예요.',
    no_collection: '알 수 없는 콘텐츠 종류예요.',
    no_revision: '그 버전을 찾을 수 없어요. 보관 기간이 지났을 수 있어요.',
    no_media: '사진을 찾을 수 없어요.',
    setup_closed: '최초 관리자가 이미 있어요. 관리자 계정은 하나만 써요 (비밀번호를 잊었으면 admin_create.py --reset).',
    not_owner: '설정 토큰으로는 최초 관리자 계정의 비밀번호만 다시 정할 수 있어요.',
    import_closed: '관리 화면에서 이미 고친 칸이 있어 설정 도구로 덮어쓸 수 없어요.',
    conflict: '다른 곳에서 먼저 저장했어요.',
    unknown_media: '서버에 없는 사진이 들어 있어요. 사진을 다시 올려 주세요.',
    media_in_use: '지금 사이트에 쓰이는 사진은 지울 수 없어요. 먼저 항목에서 사진을 빼고 저장해 주세요.',
    restore_invalid: '이 버전은 지금 규칙에 맞지 않아 되돌릴 수 없어요.',
    length_required: '보낼 내용의 길이를 알 수 없어요. 다시 해 주세요.',
    too_large: '내용이 너무 커요.',
    bad_image: 'PNG · JPEG · WebP 사진만 올릴 수 있어요.',
    image_size: '사진 크기가 허용 범위를 벗어났어요 (가로 · 세로 32–4096px, 1,600만 화소 이하).',
    rate_limited: '요청이 너무 많아요. {m}분 뒤에 다시 해 주세요.',
    locked: '로그인을 너무 여러 번 실패해서 잠시 막았어요. {m}분 뒤에 다시 해 주세요.',
    internal: '서버에 문제가 생겼어요. 잠시 뒤에 다시 해 주세요.',
    server_config: '서버 설정(계정용 비밀 값)이 빠졌어요. 담당자에게 알려 주세요.',
    db: '데이터베이스에 문제가 생겼어요. 잠시 뒤에 다시 해 주세요.',
    storage: '파일 저장소(R2)에 문제가 생겼어요. 잠시 뒤에 다시 해 주세요.',
    not_seeded: '콘텐츠가 아직 준비되지 않았어요. 서버에 data.js 내용을 먼저 넣어 주세요 (seed_content.py import).',
    storage_full: '사진 저장 공간 한도에 닿았어요. 담당자에게 알려 주세요.',
    method_not_allowed: '허용되지 않는 요청이에요.',
    relogin_cancelled: '다시 로그인하지 않아서 요청을 보내지 못했어요. 변경 사항은 이 기기에 그대로 있어요.'
  };
  const FIELD_MSG = {
    login: '아이디는 영문 소문자 · 숫자 4–20자예요 (첫 글자는 영문 소문자나 숫자, 그다음엔 . _ - 도 쓸 수 있어요).',
    name: '이름은 1–20자로 적어 주세요 (꺾쇠 < > 와 보이지 않는 문자는 쓸 수 없어요).',
    password: '비밀번호 키 형식이 맞지 않아요. 페이지를 새로 고친 뒤 다시 해 주세요.',
    key: '비밀번호 키 형식이 맞지 않아요. 페이지를 새로 고친 뒤 다시 해 주세요.',
    salt: '비밀번호 키 형식이 맞지 않아요. 페이지를 새로 고친 뒤 다시 해 주세요.',
    iter: '비밀번호 키 형식이 맞지 않아요. 페이지를 새로 고친 뒤 다시 해 주세요.',
    baseRevision: '기준 버전이 맞지 않아요. 새로 불러온 뒤 다시 해 주세요.',
    kind: '사진 종류가 맞지 않아요.'
  };
  function errMsg(e) {
    if (!e) return MSG.internal;
    const code = e.code || '', d = e.data || {};
    if (code === 'network' && (!navigator.onLine || net.offline)) return '인터넷 연결이 끊겨 있어요. 연결되면 다시 해 주세요.';
    if (code === 'bad_field' && FIELD_MSG[d.field]) return FIELD_MSG[d.field];
    if (code === 'too_large' && e.media) return '사진 파일이 너무 커요 (최대 8MB).';
    if (MSG[code]) {
      const m = Math.max(1, Math.ceil(Number(d.retry_after || 60) / 60));
      return MSG[code].replace('{m}', String(m));
    }
    return yo(e.message || MSG.internal);
  }

  // ------------------------------------------------------------------ network state
  // offline comes only from the browser (navigator.onLine and its events), never from one failed request: a failed
  // request is that request's error (with "다시 시도"). While offline a backoff probe (GET /api/health) clears the flag
  // as soon as the server answers, in case the browser's 'online' event is late. Nothing is ever blocked by the flag.
  const net = {
    offline: !navigator.onLine,
    listeners: new Set(),
    set(off) {
      if (net.offline === off) return;
      net.offline = off;
      net.listeners.forEach((f) => { try { f(off); } catch (e) { /* listener */ } });
      if (off) probe(true);
    },
    on(f) { net.listeners.add(f); return () => net.listeners.delete(f); }
  };
  let probeTimer = 0, probeDelay = 0;
  function probe(start) {
    if (start) { if (probeTimer) return; probeDelay = 5000; }
    clearTimeout(probeTimer);
    probeTimer = setTimeout(async () => {
      probeTimer = 0;
      if (!net.offline) return;
      try {
        const r = await fetch(apiBase.base + '/api/health', { cache: 'no-store', credentials: 'omit', mode: 'cors', referrerPolicy: 'no-referrer' });
        if (r.ok) { net.set(false); return; }
      } catch (e) { /* still offline */ }
      probeDelay = Math.min(probeDelay * 2, 60000);
      probe(false);
    }, probeDelay);
  }
  window.addEventListener('offline', () => net.set(true));
  window.addEventListener('online', () => net.set(false));
  if (net.offline) probe(true);

  // ------------------------------------------------------------------ API client
  class ApiError extends Error {
    constructor(status, code, message, data) { super(message); this.status = status; this.code = code; this.data = data || {}; }
  }
  // api(path, {method, body, raw, type, auth, relogin, headers, signal}) → JSON (or {status: 304}).
  // 401 on an authenticated call opens the re-login sheet and retries once (DESIGN 7.7).
  async function api(path, o) {
    o = o || {};
    const headers = Object.assign({}, o.headers);
    const sess = A.auth && A.auth.session;
    if (o.auth !== false && sess) headers.authorization = 'Bearer ' + sess.t;
    let body;
    if (o.raw !== undefined) { body = o.raw; headers['content-type'] = o.type; }
    else if (o.body !== undefined) { body = JSON.stringify(o.body); headers['content-type'] = 'application/json'; }
    let res;
    try {
      res = await fetch(apiBase.base + path, {
        method: o.method || 'GET', headers, body, cache: 'no-store', credentials: 'omit', mode: 'cors', referrerPolicy: 'no-referrer', signal: o.signal
      });
    } catch (e) {
      if (e && e.name === 'AbortError') throw e;
      if (!navigator.onLine) net.set(true);
      throw new ApiError(0, 'network', MSG.network);
    }
    if (net.offline) net.set(false);
    if (res.status === 304) return { status: 304, headers: res.headers };
    let j = null;
    try { j = await res.json(); } catch (e) { j = null; }
    if (res.ok) {
      if (j && typeof j.now === 'number') time.sync(j.now);
      if (j && res.headers.get('etag') && j.etag === undefined) j._etag = res.headers.get('etag');
      return j || {};
    }
    const code = (j && j.error) || 'http_' + res.status;
    const err = new ApiError(res.status, code, (j && j.message) || MSG.internal, j);
    if (res.status === 401 && code === 'unauthorized' && o.auth !== false && sess && o.relogin !== false && A.auth) {
      await A.auth.relogin(); // throws relogin_cancelled when the person gives up
      return api(path, Object.assign({}, o, { relogin: false }));
    }
    if (res.status === 403 && code === 'must_change_password' && A.auth) A.auth.mustChange();
    // my role may differ from what this page thinks (another device, an older database): re-read the session so the menus follow
    if (res.status === 403 && code === 'forbidden' && o.auth !== false && sess && A.auth && A.auth.refresh) A.auth.refresh(true);
    throw err;
  }
  // Upload with progress (XMLHttpRequest: fetch has no upload progress). Same 401 → re-login → retry rule.
  function upload(path, blob, type, onProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', apiBase.base + path);
      const sess = A.auth && A.auth.session;
      if (sess) xhr.setRequestHeader('authorization', 'Bearer ' + sess.t);
      xhr.setRequestHeader('content-type', type);
      xhr.responseType = 'text';
      xhr.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
      xhr.onerror = () => { if (!navigator.onLine) net.set(true); reject(new ApiError(0, 'network', MSG.network)); };
      xhr.onload = async () => {
        if (net.offline) net.set(false);
        let j = null;
        try { j = JSON.parse(xhr.responseText); } catch (e) { j = null; }
        if (xhr.status >= 200 && xhr.status < 300) { resolve(j || {}); return; }
        const code = (j && j.error) || 'http_' + xhr.status;
        const err = new ApiError(xhr.status, code, (j && j.message) || MSG.internal, j);
        err.media = true;
        if (xhr.status === 401 && code === 'unauthorized' && sess && A.auth) {
          try { await A.auth.relogin(); resolve(await upload(path, blob, type, onProgress)); } catch (e2) { reject(e2); }
          return;
        }
        reject(err);
      };
      xhr.send(blob);
    });
  }

  // ------------------------------------------------------------------ key derivation (SEM tools/login.html derive())
  const ITER = 600000;
  const enc = new TextEncoder();
  function b64u(bytes) { let s = ''; bytes.forEach((b) => { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function unb64u(s) { s = String(s).replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const bin = atob(s); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }
  async function derive(pw, salt, iter) {
    const k = await crypto.subtle.importKey('raw', enc.encode(String(pw).normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64u(salt), iterations: iter }, k, 256);
    return b64u(new Uint8Array(bits));
  }
  function newSalt() { return b64u(crypto.getRandomValues(new Uint8Array(16))); }
  async function newKey(pw) { const salt = newSalt(); return { salt, iter: ITER, key: await derive(pw, salt, ITER) }; }

  // password rules (DESIGN 7.6): 8+ (10 for admins), 2 of letters/digits/symbols, no login, not common, not the current one
  const COMMON = ['password', 'password1', 'password12', 'password123', '12345678', '123456789', '1234567890', 'qwerty123', 'qwertyuiop',
    'sdamlab', 'sdamlab1', 'sdamlab123', 'chonnam', 'chonnam1', 'jnu12345', 'admin1234', 'iloveyou', '11111111', 'abcd1234', 'qwer1234'];
  function pwKinds(pw) { return [/[A-Za-z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((re) => re.test(pw)).length; }
  function pwChecks(pw, login, min) {
    return [
      { ok: cpLen(pw) >= min, text: min + '자 이상' },
      { ok: pwKinds(pw) >= 2, text: '영문 · 숫자 · 기호 중 2가지 이상' },
      { ok: !!pw && !(login && pw.toLowerCase().indexOf(String(login).toLowerCase()) >= 0), text: '아이디가 들어가지 않음' }
    ];
  }
  function pwProblem(pw, login, min, current) {
    if (!pw) return '새 비밀번호를 적어 주세요.';
    if (cpLen(pw) < min) return '비밀번호는 ' + min + '자 이상으로 정해 주세요.';
    if (pwKinds(pw) < 2) return '영문 · 숫자 · 기호 중 2가지 이상을 섞어 주세요.';
    if (login && pw.toLowerCase().indexOf(String(login).toLowerCase()) >= 0) return '비밀번호에 아이디가 들어가면 안 돼요.';
    if (COMMON.indexOf(pw.toLowerCase()) >= 0) return '너무 흔한 비밀번호예요. 다른 비밀번호를 정해 주세요.';
    if (current && pw === current) return '지금 비밀번호와 다른 비밀번호를 정해 주세요.';
    return '';
  }
  function checklist(list) {
    const ul = h('ul', { class: 'checklist', 'aria-label': '비밀번호 조건' });
    function update(items) {
      clear(ul);
      items.forEach((c) => ul.appendChild(h('li', { class: c.ok ? 'is-ok' : '' }, c.text, h('span', { class: 'vh' }, c.ok ? ' (충족)' : ' (아직)'))));
    }
    update(list);
    return { el: ul, update };
  }

  // ------------------------------------------------------------------ live region and toasts
  const sr = () => document.getElementById('sr');
  function announce(text) {
    const el = sr();
    if (!el) return;
    el.textContent = '';
    setTimeout(() => { el.textContent = text; }, 30);
  }
  function toast(text, o) {
    o = o || {};
    const box = document.getElementById('toasts');
    if (!box) return null;
    const kind = o.kind || 'info';
    const t = h('div', { class: 'toast toast--' + kind },
      icon(kind === 'ok' ? 'okCircle' : kind === 'error' ? 'alert' : 'info'),
      h('span', { class: 'toast__text' }, text));
    let timer = null;
    const close = () => {
      clearTimeout(timer);
      t.classList.remove('is-in');
      setTimeout(() => t.remove(), 260);
    };
    if (o.action) {
      t.appendChild(h('button', { type: 'button', class: 'toast__action', on: { click: () => { close(); o.action.run(); } } }, o.action.label));
    }
    t.appendChild(h('button', { type: 'button', class: 'toast__close', 'aria-label': '알림 닫기', on: { click: close } }, icon('close')));
    while (box.children.length >= 3) box.firstChild.remove();
    box.appendChild(t);
    requestAnimationFrame(() => requestAnimationFrame(() => t.classList.add('is-in')));
    const ms = o.timeout === 0 ? 0 : (o.timeout || (o.action ? 8000 : 5000));
    if (ms) {
      timer = setTimeout(close, ms);
      // paused while pointed at or focused; it closes 2.5 s after the pointer and the focus have both left
      const later = () => { clearTimeout(timer); if (!t.matches(':hover') && !t.contains(document.activeElement)) timer = setTimeout(close, 2500); };
      t.addEventListener('mouseenter', () => clearTimeout(timer));
      t.addEventListener('mouseleave', later);
      t.addEventListener('focusin', () => clearTimeout(timer));
      t.addEventListener('focusout', () => setTimeout(later, 0));
    }
    return { close };
  }

  // ------------------------------------------------------------------ layers (focus trap, Esc, inert background)
  const stack = [];
  const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  function focusables(root) {
    return $$(FOCUSABLE, root).filter((el) => !el.closest('[hidden]') && !el.closest('[inert]') && (el.offsetWidth || el.offsetHeight || el.getClientRects().length));
  }
  function setInert() {
    const app = document.getElementById('app');
    const top = stack[stack.length - 1];
    if (app) app.inert = stack.length > 0;
    stack.forEach((l) => { l.el.inert = l !== top; });
  }
  // openLayer(el, {onEscape, initial, kind}) → {close(), el}. el is the full-screen .layer element.
  function openLayer(el, o) {
    o = o || {};
    const prev = document.activeElement;
    const layer = { el, o, prev, closed: false };
    layer.close = (opts) => {
      if (layer.closed) return;
      layer.closed = true;
      const i = stack.indexOf(layer);
      if (i >= 0) stack.splice(i, 1);
      el.classList.remove('is-open');
      el.inert = true; // fading out: no focus, and clicks go to what is underneath (see .layer:not(.is-open))
      setInert();
      const done = () => el.remove();
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) done(); else setTimeout(done, 280);
      const back = (opts && opts.focus) || layer.prev;
      if (back && back.isConnected && !(opts && opts.noFocus)) { try { back.focus({ preventScroll: true }); } catch (e) { /* gone */ } }
      if (o.onClose) o.onClose();
    };
    stack.push(layer);
    document.getElementById('layers').appendChild(el);
    setInert();
    requestAnimationFrame(() => {
      el.classList.add('is-open');
      const target = (typeof o.initial === 'function' ? o.initial() : o.initial) || focusables(el)[0] || el;
      try { target.focus({ preventScroll: o.kind === 'menu' }); } catch (e) { /* not focusable */ }
    });
    return layer;
  }
  function topLayer() { return stack[stack.length - 1] || null; }
  document.addEventListener('keydown', (e) => {
    const top = topLayer();
    if (!top) return;
    if (e.key === 'Escape') {
      e.preventDefault(); e.stopPropagation();
      if (top.o.onEscape) top.o.onEscape(); else top.close();
      return;
    }
    if (e.key === 'Tab') {
      const f = focusables(top.el);
      if (!f.length) { e.preventDefault(); return; }
      const first = f[0], last = f[f.length - 1];
      if (!top.el.contains(document.activeElement)) { e.preventDefault(); first.focus(); return; }
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }, true);

  // dialog({title, body, actions: [{label, value, kind}], dismiss, wide, role, initialIndex}) → Promise<value>
  function dialog(o) {
    return new Promise((resolve) => {
      const tid = uid('dlg-t'), bid = uid('dlg-b');
      let layer;
      const finish = (v) => { if (layer) layer.close(); resolve(v); };
      const buttons = (o.actions || [{ label: '확인', value: true, kind: 'primary' }]).map((a) =>
        h('button', { type: 'button', class: 'btn btn--' + (a.kind || 'secondary'), on: { click: () => finish(a.value) } }, a.label));
      const body = o.body === undefined ? null : h('div', { class: 'dialog__body', id: bid }, (Array.isArray(o.body) ? o.body : [o.body]).map((b) => (typeof b === 'string' ? h('p', null, b) : b)));
      const box = h('div', { class: 'dialog' + (o.wide ? ' dialog--wide' : ''), role: o.role || 'dialog', 'aria-modal': 'true', 'aria-labelledby': tid, 'aria-describedby': body ? bid : null },
        h('h2', { class: 'dialog__title', id: tid }, o.title),
        body,
        h('div', { class: 'dialog__actions' }, buttons));
      const el = h('div', { class: 'layer layer--dialog' }, h('div', { class: 'scrim', on: { click: () => { if (o.dismiss !== undefined && o.scrim !== false) finish(o.dismiss); } } }), box);
      const idx = o.initialIndex === undefined ? buttons.length - 1 : o.initialIndex;
      layer = openLayer(el, { onEscape: () => finish(o.dismiss === undefined ? null : o.dismiss), initial: () => (o.initial ? o.initial() : buttons[idx]) });
      if (o.onOpen) o.onOpen(box, finish);
    });
  }
  function confirm(o) {
    return dialog({
      title: o.title, body: o.body, role: 'alertdialog', dismiss: false, wide: o.wide,
      actions: [{ label: o.cancel || '취소', value: false, kind: 'secondary' }, { label: o.ok || '확인', value: true, kind: o.danger ? 'danger' : 'primary' }],
      initialIndex: o.focusCancel ? 0 : 1
    });
  }

  // sheet({title, body, onDone, doneLabel, cancelLabel, onCancel, side}) → {close, el, setTitle, doneBtn}
  function sheet(o) {
    const tid = uid('sh-t');
    const cancelBtn = h('button', { type: 'button', class: 'btn btn--ghost', on: { click: () => (o.onCancel ? o.onCancel() : api0.close()) } }, o.cancelLabel || '취소');
    const doneBtn = o.onDone ? h('button', { type: 'button', class: 'btn btn--ghost', style: { fontWeight: '700' }, on: { click: () => o.onDone() } }, o.doneLabel || '완료') : h('span');
    const title = h('h2', { class: 'sheet__title', id: tid }, o.title);
    const body = h('div', { class: 'sheet__body' }, o.body);
    const box = h('div', { class: 'sheet' + (o.side === 'left' ? ' sheet--left' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': tid },
      h('div', { class: 'sheet__head' }, cancelBtn, title, doneBtn), body);
    const el = h('div', { class: 'layer layer--sheet' }, h('div', { class: 'scrim', on: { click: () => (o.onCancel ? o.onCancel() : api0.close()) } }), box);
    const layer = openLayer(el, { onEscape: () => (o.onCancel ? o.onCancel() : api0.close()), initial: o.initial, onClose: o.onClose });
    const api0 = { el: box, body, doneBtn, cancelBtn, layer, close: (x) => layer.close(x), setTitle: (t) => { title.textContent = t; } };
    return api0;
  }

  // menu(anchor, items) — items: {label, icon, run, danger, disabled, hint} | 'sep'
  function menu(anchor, items, o) {
    o = o || {};
    const btns = [];
    const list = h('div', { class: 'menu', role: 'menu', 'aria-label': o.label || '메뉴' });
    let layer;
    items.forEach((it) => {
      if (it === 'sep') { list.appendChild(h('div', { class: 'menu__sep', role: 'separator' })); return; }
      if (!it) return;
      const b = h('button', {
        type: 'button', role: 'menuitem', class: 'menu__item' + (it.danger ? ' menu__item--danger' : ''), tabindex: '-1',
        'aria-disabled': it.disabled ? 'true' : null, title: it.disabled && it.hint ? it.hint : null,
        on: {
          click: () => {
            if (it.disabled) { if (it.hint) toast(it.hint); return; }
            layer.close({ noFocus: !!it.noReturn });
            setTimeout(() => it.run(), 0);
          }
        }
      }, it.icon ? icon(it.icon) : null, h('span', null, it.label));
      btns.push(b);
      list.appendChild(b);
      if (it.disabled && it.hint && o.hints !== false) list.appendChild(h('span', { class: 'menu__hint', 'aria-hidden': 'true' }, it.hint));
    });
    list.addEventListener('keydown', (e) => {
      const i = btns.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); btns[(i + 1) % btns.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); btns[(i - 1 + btns.length) % btns.length].focus(); }
      else if (e.key === 'Home') { e.preventDefault(); btns[0].focus(); }
      else if (e.key === 'End') { e.preventDefault(); btns[btns.length - 1].focus(); }
      else if (e.key === 'Tab') { e.preventDefault(); layer.close(); }
    });
    const el = h('div', { class: 'layer layer--menu' }, h('div', { class: 'scrim', on: { pointerdown: (e) => { e.preventDefault(); layer.close(); } } }), list);
    anchor.setAttribute('aria-expanded', 'true');
    layer = openLayer(el, { kind: 'menu', initial: () => btns.find((b) => b.getAttribute('aria-disabled') !== 'true') || btns[0], onClose: () => anchor.setAttribute('aria-expanded', 'false') });
    // position under the anchor, flipped when there is no room
    const r = anchor.getBoundingClientRect();
    const mw = Math.max(216, list.offsetWidth), mh = list.offsetHeight;
    let left = Math.min(window.innerWidth - mw - 8, Math.max(8, r.right - mw));
    let top = r.bottom + 6;
    if (top + mh > window.innerHeight - 8) top = Math.max(8, r.top - mh - 6);
    list.style.left = left + 'px';
    list.style.top = top + 'px';
    list.style.transformOrigin = (top < r.top ? 'bottom' : 'top') + ' right';
    return layer;
  }

  // field(o) → {el, input, setError(msg), id}: label, control, help and error linked with aria-describedby
  function field(o) {
    const id = o.id || uid('f');
    const helpId = id + '-help', errId = id + '-err';
    const input = o.input;
    input.id = id;
    const err = h('div', { class: 'field__err', id: errId, hidden: true });
    const help = o.help ? h('div', { class: 'field__help', id: helpId }, o.help) : null;
    const count = o.max ? h('span', { class: 'field__count', 'aria-hidden': 'true' }) : null;
    const describe = () => [help && !help.hidden ? helpId : null, !err.hidden ? errId : null].concat(o.describedBy || []).filter(Boolean).join(' ');
    input.setAttribute('aria-describedby', describe() || '');
    if (!input.getAttribute('aria-describedby')) input.removeAttribute('aria-describedby');
    if (o.required) input.setAttribute('aria-required', 'true');
    const label = h('label', { class: 'field__label', for: id }, o.label, o.required ? h('span', { class: 'field__req' }, '필수') : null, count);
    const el = h('div', { class: 'field' + (o.cls ? ' ' + o.cls : '') }, label, o.control || input, o.extra || null, help, err);
    function updateCount() {
      if (!count) return;
      const n = cpLen(input.value);
      count.textContent = n + ' / ' + o.max;
      count.classList.toggle('is-over', n > o.max);
    }
    if (count) { input.addEventListener('input', updateCount); updateCount(); }
    return {
      el, input, id, updateCount,
      setError(msg) {
        clear(err);
        if (msg) { err.appendChild(icon('alert')); err.appendChild(h('span', null, msg)); err.hidden = false; input.setAttribute('aria-invalid', 'true'); }
        else { err.hidden = true; input.removeAttribute('aria-invalid'); }
        const d = describe();
        if (d) input.setAttribute('aria-describedby', d); else input.removeAttribute('aria-describedby');
      },
      setHelp(text) { if (help) help.textContent = text; }
    };
  }
  function passwordInput(o) {
    const input = h('input', { class: 'input', type: 'password', autocomplete: o.autocomplete || 'current-password', spellcheck: 'false', autocapitalize: 'none', name: o.name || null });
    const btn = h('button', { type: 'button', class: 'input-wrap__btn', 'aria-pressed': 'false', 'aria-label': '비밀번호 표시' }, '표시');
    btn.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? '숨기기' : '표시';
      btn.setAttribute('aria-pressed', String(show));
      btn.setAttribute('aria-label', show ? '비밀번호 숨기기' : '비밀번호 표시');
      input.focus();
    });
    return { input, control: h('div', { class: 'input-wrap' }, input, btn) };
  }
  function busy(btn, on, label) {
    if (on) {
      btn.dataset.label = btn.dataset.label || btn.textContent;
      btn.classList.add('is-busy');
      btn.setAttribute('aria-disabled', 'true');
      clear(btn).appendChild(h('span', { class: 'spin', 'aria-hidden': 'true' }));
      btn.appendChild(document.createTextNode(label || '처리하는 중…'));
    } else {
      btn.classList.remove('is-busy');
      btn.removeAttribute('aria-disabled');
      if (btn.dataset.label) { clear(btn).appendChild(document.createTextNode(btn.dataset.label)); delete btn.dataset.label; }
    }
  }
  function statebox(kind, title, text, ic) {
    return h('div', { class: 'statebox statebox--' + kind, role: kind === 'bad' ? 'alert' : 'status' },
      icon(ic || (kind === 'bad' ? 'alert' : kind === 'ok' ? 'okCircle' : kind === 'warn' ? 'alert' : 'info')),
      h('div', { class: 'banner__text' }, h('b', null, title), text ? h('p', null, text) : null));
  }
  function emptyState(o) {
    return h('div', { class: 'empty' + (o.compact ? ' empty--compact' : '') },
      h('div', { class: 'empty__icon' }, icon(o.icon || 'info')),
      h('p', { class: 'empty__title' }, o.title),
      o.body ? h('p', { class: 'empty__body' }, o.body) : null,
      o.action || null);
  }
  function badge(text, kind, withDot) { return h('span', { class: 'badge' + (kind ? ' badge--' + kind : '') }, withDot ? h('span', { class: 'badge__dot' }) : null, text); }
  function debounce(f, ms) { let t; return function () { const a = arguments; clearTimeout(t); t = setTimeout(() => f.apply(null, a), ms); }; }
  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(() => true, () => false);
    return Promise.resolve(false);
  }
  function siteUrl(route) {
    const q = apiBase.override ? '?api=' + encodeURIComponent(apiBase.override) : '';
    return '../sdam/index.html' + q + (route || '#/');
  }

  Object.assign(A, {
    h, append, clear, $, $$, uid, icon, mark, J, clone, nfc, line, lines, cpLen, fold, initial, avatar, highlight, yo,
    time, store, apiBase, LIVE, MSG, errMsg, net, ApiError, api, upload, ITER, derive, newSalt, newKey,
    pwChecks, pwProblem, checklist, announce, toast, openLayer, topLayer, dialog, confirm, sheet, menu, field, passwordInput,
    busy, statebox, emptyState, badge, debounce, copyText, siteUrl, focusables, layerCount: () => stack.length
  });
}());
