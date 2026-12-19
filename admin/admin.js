/* SDAM 사이트 관리: event bus, hash router with guards (DESIGN §7.2), the shell (sidebar · top bar · mobile menu),
   global keys and the boot sequence. Loaded last; the other files only define things. */
(function () {
  'use strict';
  const A = window.SDAMAdmin;
  const S = A.S;
  const { h, icon, clear, toast } = A;

  // ------------------------------------------------------------------ event bus
  const bus = new Map();
  A.on = function (type, f) { if (!bus.has(type)) bus.set(type, new Set()); bus.get(type).add(f); return () => bus.get(type).delete(f); };
  A.emit = function (type, data) { (bus.get(type) || []).forEach((f) => { try { f(data); } catch (e) { setTimeout(() => { throw e; }); } }); };

  const app = document.getElementById('app');
  const LAST = 'sdam-admin-last';
  const NAV = [
    { label: '구성원', items: ['students', 'alumni', 'professor', 'recruit'] },
    { label: '소식', items: ['events', 'notice'] },
    { label: '실적', items: ['papers', 'patents', 'conferences', 'projects', 'selected'] },
    { label: '연구실 소개', items: ['intro', 'topics', 'research', 'equipment', 'contact'] },
    { label: '', items: ['history'] }
  ];
  const SECTION = {};
  NAV.forEach((s) => s.items.forEach((id) => { SECTION[id] = s.label; }));
  const PW_ROUTE = '#/me/password'; // 관리 › 비밀번호 변경: the password card of 내 계정, scrolled to and focused
  let screen = null, shell = null, token = 0, navSheet = null, lastHash = '', suppress = false;

  // ------------------------------------------------------------------ shell
  function navItem(href, iconName, label, extra, current, onClick) {
    return h('li', null, h('a', { class: 'nav-item', href, 'aria-current': current ? 'page' : null, on: onClick ? { click: onClick } : null }, icon(iconName), h('span', { class: 'nav-item__label' }, label), extra));
  }
  // a click on 비밀번호 변경 while it is already open changes no hash: bring the form back into view instead
  function againPw(e) {
    if (location.hash !== PW_ROUTE || !screen || !screen.focus) return;
    e.preventDefault();
    if (navSheet) navSheet.close({ noFocus: true });
    screen.focus();
  }
  function buildNav(cur) {
    const admin = A.auth.isAdmin();
    const secs = NAV.map((sec) => {
      const items = sec.items.map((id) => {
        const col = A.edit.cols[id];
        const n = col ? A.edit.lists(col, col.work).reduce((s, L) => s + L.list.length, 0) : null;
        const dirty = col && col.ops.length;
        return navItem('#/c/' + id, A.edit.ICON[id], S.collection(id).ko, [
          dirty ? h('span', { class: 'dot', title: '저장하지 않은 변경 ' + col.ops.length + '개' }, h('span', { class: 'vh' }, ', 저장하지 않은 변경 있음')) : null,
          n !== null ? h('span', { class: 'nav-item__count', 'aria-hidden': 'true' }, String(n)) : null
        ], cur === '#/c/' + id);
      });
      return h('div', { class: 'nav-sec', role: 'group', 'aria-label': sec.label || '연혁' }, sec.label ? h('p', { class: 'nav-sec__label', 'aria-hidden': 'true' }, sec.label) : null, h('ul', { class: 'nav-list' }, items));
    });
    // 관리: 변경 기록 (admin role) and 비밀번호 변경 (every account; one admin account in practice, DESIGN 10.11)
    secs.push(h('div', { class: 'nav-sec', role: 'group', 'aria-label': '관리' }, h('p', { class: 'nav-sec__label', 'aria-hidden': 'true' }, '관리'),
      h('ul', { class: 'nav-list' },
        admin ? navItem('#/history', 'history', '변경 기록', null, /^#\/history/.test(cur)) : null,
        navItem(PW_ROUTE, 'key', '비밀번호 변경', null, cur === PW_ROUTE, againPw))));
    return secs;
  }
  function footEl(cur) {
    const u = A.auth.user;
    return h('div', { class: 'side__foot' },
      h('a', { class: 'me-chip', href: '#/me', 'aria-current': cur === '#/me' ? 'page' : null, 'aria-label': '내 계정: ' + u.name },
        A.avatar(u.name, u.login), h('span', { class: 'me-chip__text' }, h('b', null, u.name), h('span', null, u.role === 'admin' ? '관리자' : '편집자'))),
      h('button', { type: 'button', class: 'nav-item nav-item--button', on: { click: () => A.manage.logout(false) } }, icon('logout'), h('span', { class: 'nav-item__label' }, '로그아웃')));
  }
  function buildShell() {
    const nav = h('nav', { class: 'side__nav', 'aria-label': '사이트 관리 메뉴' });
    const foot = h('div');
    const side = h('aside', { class: 'side', 'aria-label': '사이드바' },
      h('div', { class: 'side__head' }, A.mark('side__mark'), h('div', { class: 'side__brand' }, h('b', null, 'SDAM Lab'), h('span', null, '사이트 관리'))),
      nav, foot);
    const menuBtn = h('button', { type: 'button', class: 'btn btn--plain btn--icon menu-btn', 'aria-label': '메뉴 열기', 'aria-haspopup': 'dialog', on: { click: openNavSheet } }, icon('menu'));
    const crumb = h('span', { class: 'topbar__crumb' });
    const name = h('span', { class: 'topbar__name' });
    const site = h('a', { class: 'btn btn--secondary btn--sm', target: '_blank', rel: 'noopener', 'aria-label': '사이트에서 보기 (새 탭)' }, h('span', { class: 'btn__label' }, '사이트에서 보기'), icon('external'));
    const topbar = h('header', { class: 'topbar' }, menuBtn, h('div', { class: 'topbar__title' }, crumb, name),
      h('div', { class: 'topbar__actions' }, A.apiBase.local ? A.badge('로컬 시험 서버', 'warn', true) : null, site));
    const banners = h('div', { class: 'banners global-banners' });
    const content = h('main', { class: 'content', id: 'main', tabindex: '-1' }, banners, h('div'));
    const root = h('div', { class: 'shell' }, side, h('div', { class: 'main' }, topbar, content));
    shell = { root, nav, foot, crumb, name, site, topbar, content, banners, menuBtn, cur: '' };
    clear(app).appendChild(root);
    app.removeAttribute('aria-busy');
    renderOffline();
    return shell;
  }
  function slot() { return shell.content.lastChild; }
  // Since 2026-12-18 (17 collections) the sidebar scrolls on shorter screens (1440x900 included): a rebuild keeps its
  // scroll position, and a new page brings its own item into view inside the sidebar (never scrolling the page itself).
  function updateNav() {
    if (!shell) return;
    const top = shell.nav.scrollTop;
    clear(shell.nav);
    A.append(shell.nav, buildNav(shell.cur));
    shell.nav.scrollTop = top;
    clear(shell.foot).appendChild(footEl(shell.cur));
    if (shell.navCur === shell.cur) return;
    shell.navCur = shell.cur;
    const a = shell.nav.querySelector('[aria-current="page"]');
    if (!a || !shell.nav.clientHeight) return;   // the phone layout shows no sidebar
    const r = a.getBoundingClientRect(), n = shell.nav.getBoundingClientRect();
    if (r.top < n.top) shell.nav.scrollTop -= n.top - r.top + 12;
    else if (r.bottom > n.bottom) shell.nav.scrollTop += r.bottom - n.bottom + 12;
  }
  function setTop(view, route) {
    const section = view.section !== undefined ? view.section : '';
    clear(shell.crumb).appendChild(document.createTextNode(section || ''));
    clear(shell.name);
    if (section) shell.name.appendChild(icon('chevRight'));
    shell.name.appendChild(document.createTextNode(view.title));
    const c = /^#\/c\/([a-z]+)/.exec(route);
    shell.site.href = A.siteUrl(c ? S.collection(c[1]).route : '#/');
    document.title = view.title + ' · 사이트 관리 · SDAM Lab';
  }
  function renderOffline() {
    if (!shell) return;
    clear(shell.banners);
    if (A.net.offline) {
      shell.banners.appendChild(h('div', { class: 'banner banner--warn', role: 'status' }, icon('wifiOff'),
        h('div', { class: 'banner__text' }, h('b', null, '인터넷 연결이 끊겼어요.'), h('p', null, '변경 사항은 이 기기에 임시로 보관돼요. 연결되면 저장할 수 있어요.'))));
    }
  }
  A.net.on((off) => { renderOffline(); if (!off) toast('인터넷에 다시 연결됐어요.', { kind: 'ok' }); });
  function openNavSheet() {
    const cur = shell ? shell.cur : '';
    const body = h('div', { class: 'side side--sheet' }, h('nav', { class: 'side__nav', 'aria-label': '사이트 관리 메뉴' }, buildNav(cur)), footEl(cur));
    navSheet = A.sheet({ title: '메뉴', body, side: 'left', cancelLabel: '닫기', onClose: () => { navSheet = null; } });
  }
  window.addEventListener('scroll', () => { if (shell) shell.topbar.classList.toggle('is-scrolled', window.scrollY > 56); }, { passive: true });

  // ------------------------------------------------------------------ screens
  function showAuth(v) {
    shell = null;
    clear(app).appendChild(v.el);
    app.removeAttribute('aria-busy');
    const h1 = v.el.querySelector('h1');
    const t = h1 ? h1.textContent.trim() : '';
    document.title = (t && t !== '사이트 관리' ? t + ' · ' : '') + '사이트 관리 · SDAM Lab';
    window.scrollTo(0, 0);
    v.focus();
  }
  function showView(v, route) {
    if (!shell) buildShell();
    shell.cur = route;
    clear(slot()).appendChild(v.el);
    updateNav();
    setTop(v, route);
    window.scrollTo(0, 0);
    shell.topbar.classList.remove('is-scrolled');
    v.focus();
  }
  function loadingView(title, section) {
    const el = h('div', { class: 'collection' },
      h('header', { class: 'page-head' }, h('div', { class: 'page-head__titles' }, h('h1', { class: 'page-title', tabindex: '-1' }, title), h('p', { class: 'page-meta' }, '불러오는 중…'))),
      h('div', { class: 'skel', 'aria-hidden': 'true' }, [0, 1].map(() => h('div', { class: 'group__body' }, [0, 1, 2, 3].map((i) => h('div', { class: 'skel__row' }, h('div', { class: 'skel__thumb' }),
        h('div', { class: 'skel__lines' }, h('div', { class: 'skel__bar', style: { width: (58 - i * 7) + '%' } }), h('div', { class: 'skel__bar', style: { width: (34 + (i % 2) * 10) + '%' } }))))))));
    return { el, title, section, focus() { el.querySelector('h1').focus({ preventScroll: true }); } };
  }
  function errorView(title, section, e, retry) {
    const el = h('div', null, h('header', { class: 'page-head' }, h('div', { class: 'page-head__titles' }, h('h1', { class: 'page-title', tabindex: '-1' }, title))),
      h('div', { class: 'stack' }, A.statebox('bad', '내용을 불러오지 못했어요', A.errMsg(e)), h('div', null, h('button', { type: 'button', class: 'btn btn--secondary', on: { click: retry } }, icon('refresh'), '다시 시도'))));
    return { el, title, section, focus() { el.querySelector('h1').focus({ preventScroll: true }); } };
  }
  function notSeededView(id) {
    const col = S.collection(id);
    const el = h('div', null, h('header', { class: 'page-head' }, h('div', { class: 'page-head__titles' }, h('h1', { class: 'page-title', tabindex: '-1' }, col.ko))),
      A.emptyState({ icon: 'layers', title: '아직 내용을 가져오지 않았어요.', body: '담당자가 tools/seed_content.py로 data.js의 내용을 서버에 먼저 넣어야 해요.' }));
    return { el, title: col.ko, section: SECTION[id], focus() { el.querySelector('h1').focus({ preventScroll: true }); } };
  }

  // ------------------------------------------------------------------ router
  function go(hash) { if (location.hash !== hash) location.hash = hash; else route(); }
  async function route() {
    const my = ++token;
    const hash = location.hash || '';
    const s = A.auth.session;
    if (navSheet) navSheet.close({ noFocus: true });
    const top = A.topLayer();
    if (top && top.o.kind === 'menu') top.close({ noFocus: true });

    // signed out: only the login screen (no signup; old #/signup and #/wait links land here too)
    if (!s) {
      if (screen && screen.destroy) screen.destroy();
      screen = null;
      if (hash !== '#/login') { history.replaceState(null, '', '#/login'); }
      return showAuth(A.screens.login());
    }
    // temp password: only the forced change
    if (s.u.mustChangePassword) {
      if (screen && screen.destroy) screen.destroy();
      screen = null;
      if (hash !== '#/password') history.replaceState(null, '', '#/password');
      return showAuth(A.screens.password());
    }
    if (/^#\/(login|signup|wait|password)?$/.test(hash) || hash === '') return go(A.auth.afterLoginRoute());

    let m;
    let make = null, title = '', section = '';
    if ((m = /^#\/c\/([a-z]+)$/.exec(hash)) && S.collection(m[1])) {
      const id = m[1];
      title = S.collection(id).ko; section = SECTION[id];
      make = async () => {
        if (!A.edit.ready) await A.edit.load();
        return A.edit.cols[id] ? A.edit.view(id) : notSeededView(id);
      };
    } else if (hash === '#/me' || hash === PW_ROUTE) {
      make = async () => A.views.me({ password: hash === PW_ROUTE });
    } else if (/^#\/history(\/[a-z]+\/\d+)?$/.test(hash)) {
      if (!A.auth.isAdmin()) { toast('관리자만 쓸 수 있는 화면이에요.'); return go('#/c/students'); }
      if ((m = /^#\/history\/([a-z]+)\/(\d+)$/.exec(hash)) && S.collection(m[1])) make = async () => A.views.revision(m[1], m[2]);
      else if (hash === '#/history') make = async () => A.views.history();
      else return go('#/history');
    } else {
      return go('#/c/students'); // also the removed #/accounts (계정 관리)
    }
    A.store.set(LAST, /^#\/history\//.test(hash) ? '#/history' : hash === PW_ROUTE ? '#/me' : hash);
    if (screen && screen.destroy) screen.destroy();
    screen = null;
    if (!A.edit.ready && /^#\/c\//.test(hash)) showView(loadingView(title, section), hash);
    try {
      const v = await make();
      if (my !== token) { if (v && v.destroy) v.destroy(); return; }
      if (v.section === undefined) v.section = section;
      screen = v;
      showView(v, hash);
    } catch (e) {
      if (my !== token) return;
      if (e.code === 'relogin_cancelled') return;
      showView(errorView(title || '사이트 관리', section, e, () => route()), hash);
    }
  }

  window.addEventListener('hashchange', async () => {
    if (suppress) { suppress = false; lastHash = location.hash; return; }
    const f = A.forms && A.forms.active;
    if (f) {
      const target = location.hash;
      suppress = true;
      location.hash = lastHash; // stay until the sheet is closed
      const closed = await f.cancel();
      if (!closed) return;
      location.hash = target;
      return;
    }
    lastHash = location.hash;
    route();
  });
  A.on('auth', () => route());
  // my role or name changed (auth.refresh): menus follow, and a non-admin leaves 변경 기록
  A.on('role', () => {
    if (!A.auth.session) return;
    updateNav();
    if (!A.auth.isAdmin() && /^#\/history/.test(location.hash)) go('#/c/students');
    else if (location.hash === '#/me') route();
  });
  window.addEventListener('focus', () => { if (A.auth.session && A.auth.refresh) A.auth.refresh(false); });
  A.edit.on((type) => { if (type === 'change' || type === 'load') updateNav(); });

  // ------------------------------------------------------------------ keys
  document.addEventListener('keydown', (e) => {
    const save = (e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 's' || e.key === 'S');
    if (A.topLayer()) {
      if (save) { e.preventDefault(); toast('편집 창을 먼저 닫아 주세요 (완료나 취소).'); }
      return;
    }
    const t = e.target;
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    if (!save && typing) return;
    if (screen && screen.onKey) screen.onKey(e);
    else if (save) e.preventDefault();
  });
  document.getElementById('skip').addEventListener('click', (e) => {
    e.preventDefault();
    const main = document.getElementById('main');
    if (main) { main.focus(); main.scrollIntoView(); }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && A.auth.session && A.edit.ready) A.edit.poll(); });

  // ------------------------------------------------------------------ boot
  // a screen with no way on but 다시 시도, so it keeps the login screen's way back to the public site (its footer's Admin
  // button brought most people here; a loopback ?api= is kept)
  function fatal(title, text, retry) {
    clear(app).appendChild(h('main', { class: 'auth', id: 'main', tabindex: '-1' }, h('div', { class: 'auth__card' },
      h('div', { class: 'auth__brand' }, A.mark(''), h('div', { class: 'auth__brand-text' }, h('b', null, 'SDAM Lab'), h('span', null, '사이트 관리'))),
      h('h1', { class: 'auth__title', tabindex: '-1' }, title), h('p', { class: 'auth__sub' }, text),
      retry ? h('div', { class: 'auth__actions' }, h('button', { type: 'button', class: 'btn btn--primary btn--lg btn--block', on: { click: retry } }, '다시 시도')) : null,
      h('div', { class: 'auth__alt' }, h('a', { class: 'auth__back', href: A.siteUrl('#/') }, icon('chevLeft'), '사이트로 돌아가기')))));
    app.removeAttribute('aria-busy');
    const t = app.querySelector('h1');
    if (t) t.focus();
  }
  async function boot() {
    if (window.SDAMFramed) return;
    if (!A.apiBase.valid) { fatal('서버 주소가 없어요', 'site.config.js에 API 주소(api)를 적어 주세요.'); return; }
    try {
      await A.auth.check();
    } catch (e) {
      fatal('서버에 연결하지 못했어요', A.errMsg(e), () => { app.setAttribute('aria-busy', 'true'); boot(); });
      return;
    }
    lastHash = location.hash;
    route();
  }
  boot();
}());
