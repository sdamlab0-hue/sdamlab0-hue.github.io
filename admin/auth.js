/* SDAM 사이트 관리: sessions and the sign-in screens (로그인 · 새 비밀번호 정하기), plus the re-login sheet used when
   a session ends mid-edit. Flow modelled on SEM tools/login.html. One admin account, no signup (worker/DESIGN.md 10.11). */
(function () {
  'use strict';
  const A = window.SDAMAdmin;
  const { h, icon, mark, field, passwordInput, busy, statebox, api, derive, newKey, line, errMsg, MSG, apiBase, toast, clear, openLayer, uid } = A;
  const KEY = 'sdam-auth-v1';
  const LOGIN_RE = /^[a-z0-9][a-z0-9._-]{3,19}$/;

  // ------------------------------------------------------------------ session storage {t, keep, u, exp, api}
  function load() {
    for (const area of [localStorage, sessionStorage]) {
      try {
        const s = JSON.parse(area.getItem(KEY) || 'null');
        if (s && typeof s.t === 'string' && s.u && s.api === apiBase.base) return s;
      } catch (e) { /* storage blocked or bad JSON */ }
    }
    return null;
  }
  function forget() {
    try { localStorage.removeItem(KEY); } catch (e) { /* blocked */ }
    try { sessionStorage.removeItem(KEY); } catch (e) { /* blocked */ }
  }
  function save() {
    const s = auth.session;
    forget();
    if (!s) return;
    try { (s.keep ? localStorage : sessionStorage).setItem(KEY, JSON.stringify({ t: s.t, keep: s.keep, u: s.u, exp: s.exp, api: s.api })); } catch (e) { /* blocked */ }
  }

  let temp = null; // {key, salt, iter}: the temp password's key, kept in memory only for the forced change (DESIGN 7.3)
  let relogging = null;
  let lastRefresh = 0, refreshing = false;

  const auth = A.auth = {
    session: null,
    get user() { return auth.session ? auth.session.u : null; },
    isAdmin() { return !!(auth.session && auth.session.u.role === 'admin'); },
    set(s) {
      const before = auth.session ? auth.session.u.id : null;
      auth.session = s;
      save();
      if (A.emit && (s ? s.u.id : null) !== before) A.emit('auth'); // a re-login of the same person keeps the screen as it is
    },
    async check() {
      const s = load();
      if (!s) return null;
      auth.session = s;
      try {
        const r = await api('/api/auth/session', { relogin: false });
        Object.assign(s, { u: r.user, exp: r.session.expiresAt, keep: r.session.keep });
        save();
        lastRefresh = Date.now();
        return s;
      } catch (e) {
        if (e.status === 401) { auth.session = null; forget(); return null; }
        throw e;
      }
    },
    // re-read my account (role, name) on focus (at most once a minute) and after a 403 forbidden. No screen changes a
    // role any more; the menus still follow what the server reports (an editor row of an older database: DESIGN 10.11)
    async refresh(force) {
      const s = auth.session;
      if (!s || refreshing || (!force && Date.now() - lastRefresh < 60000)) return;
      refreshing = true;
      try {
        const r = await api('/api/auth/session', { relogin: false });
        lastRefresh = Date.now();
        if (auth.session !== s) return;
        const was = s.u;
        Object.assign(s, { u: r.user, exp: r.session.expiresAt, keep: r.session.keep });
        save();
        if (was.role !== r.user.role) {
          toast('이 계정의 권한이 바뀌었어요.', { kind: 'info', timeout: 8000 });
          A.emit && A.emit('role', r.user.role);
        } else if (was.name !== r.user.name) A.emit && A.emit('role', r.user.role);
      } catch (e) {
        /* 401 is handled by the next real request (re-login sheet); anything else: try later */
      } finally { refreshing = false; }
    },
    async login(login, pw, keep) {
      const s = await api('/api/auth/salt?login=' + encodeURIComponent(login), { auth: false });
      const key = await derive(pw, s.salt, s.iter);
      const r = await api('/api/auth/login', { method: 'POST', body: { login, key, keep: !!keep }, auth: false });
      lastRefresh = Date.now();
      // before auth.set: setting the user re-renders at once, and the forced-change screen must already know the temp key
      temp = r.user.mustChangePassword ? { key, salt: s.salt, iter: s.iter } : null;
      auth.set({ t: r.token, keep: r.keep, u: r.user, exp: r.expiresAt, api: apiBase.base });
      return r;
    },
    // my own account changed (name via 내 계정): keep the session and re-render what shows it
    updateUser(u) {
      if (!auth.session || !u || u.id !== auth.session.u.id) return;
      auth.session.u = u;
      save();
      A.emit && A.emit('role', u.role);
    },
    mustChange() {
      if (auth.session) { auth.session.u.mustChangePassword = true; save(); }
      if (location.hash !== '#/password') location.hash = '#/password';
    },
    // ends the session here (and on the server unless it is already gone)
    async logout(o) {
      o = o || {};
      if (auth.session && !o.localOnly) {
        try { await api(o.all ? '/api/auth/logout-all' : '/api/auth/logout', { method: 'POST', body: {}, relogin: false }); } catch (e) { /* already gone */ }
      }
      if (o.dropDrafts && auth.session && A.edit) A.edit.dropDrafts(auth.session.u.id);
      auth.session = null;
      temp = null;
      forget();
      if (A.edit) A.edit.reset();
      A.emit && A.emit('auth');
      location.hash = '#/login';
    },
    relogin() {
      if (!relogging) relogging = new Promise(reloginSheet).finally(() => { relogging = null; });
      return relogging;
    },
    // the last screen, or 재학생 (a stored '#/accounts' of the removed 계정 관리 is not reopened)
    afterLoginRoute() {
      const last = A.store.get('sdam-admin-last');
      if (typeof last === 'string' && /^#\/(c\/[a-z]+|history|me)$/.test(last)) {
        if (last === '#/history' && !auth.isAdmin()) return '#/c/students';
        return last;
      }
      return '#/c/students';
    }
  };

  // ------------------------------------------------------------------ shared pieces
  function brand() {
    return h('div', { class: 'auth__brand' }, mark(''), h('div', { class: 'auth__brand-text' }, h('b', null, 'SDAM Lab'), h('span', null, '모빌리티구조설계생산연구실')));
  }
  function localBadge() {
    return apiBase.local ? h('div', { class: 'auth__local' }, A.badge('로컬 시험 서버', 'warn', true)) : null;
  }
  function frame(card, foot) {
    return h('main', { class: 'auth', id: 'main', tabindex: '-1' }, localBadge(), h('div', { class: 'auth__card' }, card), foot || null);
  }
  function msgBox() {
    const el = h('div', { class: 'form-msg', role: 'alert' });
    return {
      el,
      show(text) { clear(el); if (text) { el.appendChild(icon('alert')); el.appendChild(h('span', null, text)); } },
      clear() { clear(el); }
    };
  }
  function checkbox(label, checked, helpText) {
    const id = uid('chk'), hid = id + '-help';
    const input = h('input', { type: 'checkbox', id, checked: !!checked, 'aria-describedby': helpText ? hid : null });
    const el = h('div', { class: 'field' }, h('label', { class: 'check', for: id }, input, h('span', null, label)), helpText ? h('p', { class: 'field__help', id: hid }, helpText) : null);
    return { el, input };
  }

  // ------------------------------------------------------------------ 로그인 (the one admin account; no signup)
  // the account states of an older database (pending, rejected, disabled) get a plain message here (DESIGN 10.11)
  const BLOCKED = { pending: '쓸 수 없는 계정이에요', rejected: '쓸 수 없는 계정이에요', disabled: '사용이 중지된 계정이에요' };
  function loginScreen() {
    const idInput = h('input', { class: 'input', type: 'text', name: 'username', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', inputmode: 'email', enterkeyhint: 'next' });
    const fId = field({ label: '아이디', input: idInput });
    const pw = passwordInput({ autocomplete: 'current-password', name: 'password' });
    const fPw = field({ label: '비밀번호', input: pw.input, control: pw.control });
    const keep = checkbox('로그인 유지 (14일)', false, '공용 컴퓨터에서는 켜지 마세요. 끄면 브라우저를 닫거나 2시간 동안 쓰지 않을 때 로그아웃돼요.');
    const msg = msgBox();
    const state = h('div', { class: 'auth__state', hidden: true });
    const btn = h('button', { type: 'submit', class: 'btn btn--primary btn--lg btn--block' }, '로그인');
    let working = false;
    const form = h('form', { class: 'auth__form', novalidate: true, 'aria-label': '로그인' }, fId.el, fPw.el, keep.el, msg.el, btn);
    function showState(kind, title, text) {
      clear(state).appendChild(statebox(kind, title, text));
      state.hidden = false;
    }
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (working) return;
      msg.clear(); state.hidden = true; fId.setError(''); fPw.setError('');
      const login = line(idInput.value).toLowerCase();
      const pass = pw.input.value;
      if (!login || !pass) {
        if (!login) fId.setError('아이디를 적어 주세요.');
        if (!pass) fPw.setError('비밀번호를 적어 주세요.');
        (login ? pw.input : idInput).focus();
        return;
      }
      if (!LOGIN_RE.test(login)) { msg.show(MSG.bad_login); pw.input.focus(); pw.input.select(); return; }
      working = true;
      busy(btn, true, '확인하는 중…');
      try {
        const r = await auth.login(login, pass, keep.input.checked);
        pw.input.value = '';
        location.hash = r.user.mustChangePassword ? '#/password' : auth.afterLoginRoute();
      } catch (err) {
        if (BLOCKED[err.code]) showState('bad', BLOCKED[err.code], '이 계정으로는 로그인할 수 없어요. 관리자 계정으로 로그인해 주세요.');
        else if (err.code === 'temp_expired') showState('warn', '임시 비밀번호의 기한이 지났어요', '임시 비밀번호는 3일 동안만 쓸 수 있어요. 담당자에게 비밀번호를 새로 정해 달라고 해 주세요.');
        else msg.show(errMsg(err));
        if (err.code === 'bad_login') { pw.input.focus(); pw.input.select(); }
      } finally {
        working = false;
        busy(btn, false);
      }
    });
    // back to the public site in the same tab (its footer's Admin button brought most people here); keeps a loopback ?api=
    const back = h('a', { class: 'auth__back', href: A.siteUrl('#/') }, icon('chevLeft'), '사이트로 돌아가기');
    const card = [
      brand(),
      h('h1', { class: 'auth__title' }, '관리자 로그인'),
      h('p', { class: 'auth__sub' }, 'SDAM Lab 홈페이지 내용을 고치려면 관리자 계정으로 로그인해 주세요.'),
      state,
      form,
      h('div', { class: 'auth__alt' }, back)
    ];
    // the page is one click from the public footer: plain words here, the command is in the README it names
    const root = frame(card, h('p', { class: 'auth__foot' }, '비밀번호를 잊었다면 담당자에게 새로 정해 달라고 해 주세요. 방법은 worker/README.md 3절에 있어요.'));
    return { el: root, focus: () => idInput.focus() };
  }

  // ------------------------------------------------------------------ 새 비밀번호 정하기 (temp session)
  // Nothing in the UI hands out temporary passwords any more, but the server still has them (rows of an older database)
  function passwordScreen() {
    const u = auth.user;
    const min = u && u.role === 'admin' ? 10 : 8;
    let oldF = null, oldPw = null;
    if (!temp) {
      oldPw = passwordInput({ autocomplete: 'current-password', name: 'current-password' });
      oldF = field({ label: '임시 비밀번호', input: oldPw.input, control: oldPw.control, required: true, help: '방금 로그인할 때 쓴 임시 비밀번호예요.' });
    }
    const pw = passwordInput({ autocomplete: 'new-password', name: 'new-password' });
    const list = A.checklist(A.pwChecks('', u && u.login, min));
    const fPw = field({ label: '새 비밀번호', input: pw.input, control: pw.control, required: true, extra: list.el });
    const pw2 = passwordInput({ autocomplete: 'new-password', name: 'confirm-password' });
    const fPw2 = field({ label: '새 비밀번호 확인', input: pw2.input, control: pw2.control, required: true });
    const msg = msgBox();
    const btn = h('button', { type: 'submit', class: 'btn btn--primary btn--lg btn--block' }, '비밀번호 바꾸기');
    let working = false;
    const refresh = () => {
      list.update(A.pwChecks(pw.input.value, u && u.login, min));
      fPw2.setError(pw2.input.value && pw2.input.value !== pw.input.value ? '비밀번호가 서로 달라요.' : '');
    };
    pw.input.addEventListener('input', refresh);
    pw2.input.addEventListener('input', refresh);
    const form = h('form', { class: 'auth__form', novalidate: true, 'aria-label': '새 비밀번호 정하기' }, oldF && oldF.el, fPw.el, fPw2.el, msg.el, btn);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (working || !auth.session) return;
      msg.clear();
      [oldF, fPw, fPw2].forEach((f) => f && f.setError(''));
      const pass = pw.input.value;
      const errs = [];
      if (oldF && !oldPw.input.value) errs.push([oldF, '임시 비밀번호를 적어 주세요.']);
      const p = A.pwProblem(pass, u.login, min, oldPw ? oldPw.input.value : '');
      if (p) errs.push([fPw, p]);
      if (!pw2.input.value) errs.push([fPw2, '새 비밀번호를 한 번 더 적어 주세요.']);
      else if (pw2.input.value !== pass) errs.push([fPw2, '비밀번호가 서로 달라요.']);
      if (errs.length) { errs.forEach(([f, m]) => f.setError(m)); errs[0][0].input.focus(); return; }
      working = true;
      busy(btn, true, '바꾸는 중…');
      try {
        let old = temp;
        if (!old) {
          const s = await api('/api/auth/salt?login=' + encodeURIComponent(u.login), { auth: false });
          old = { key: await derive(oldPw.input.value, s.salt, s.iter), salt: s.salt, iter: s.iter };
        } else if (await derive(pass, old.salt, old.iter) === old.key) {
          fPw.setError('임시 비밀번호와 다른 비밀번호를 정해 주세요.');
          pw.input.focus();
          return;
        }
        const k = await newKey(pass);
        await api('/api/auth/password', { method: 'POST', body: { oldKey: old.key, salt: k.salt, iter: k.iter, key: k.key }, relogin: false });
        temp = null;
        auth.session.u.mustChangePassword = false;
        save();
        pw.input.value = ''; pw2.input.value = '';
        toast('새 비밀번호로 바꿨어요. 이제 사이트 내용을 고칠 수 있어요.', { kind: 'ok' });
        location.hash = auth.afterLoginRoute();
      } catch (err) {
        if (err.code === 'bad_password' && oldF) { oldF.setError(errMsg(err)); oldPw.input.focus(); }
        else if (err.status === 401) { msg.show('로그인이 끝났어요. 임시 비밀번호로 다시 로그인해 주세요.'); }
        else msg.show(errMsg(err));
      } finally {
        working = false;
        busy(btn, false);
      }
    });
    const out = h('button', { type: 'button', class: 'btn btn--plain btn--block', on: { click: () => auth.logout() } }, '로그아웃');
    const card = [
      brand(),
      h('h1', { class: 'auth__title' }, '새 비밀번호 정하기'),
      h('p', { class: 'auth__sub' }, '임시 비밀번호로 로그인했어요. 계속하려면 새 비밀번호로 바꿔 주세요.'),
      form,
      h('div', { class: 'auth__actions' }, out)
    ];
    return { el: frame(card), focus: () => (oldPw ? oldPw.input : pw.input).focus() };
  }

  // ------------------------------------------------------------------ re-login sheet (session ended while editing)
  function reloginSheet(resolve, reject) {
    const s = auth.session;
    if (!s) { reject(new A.ApiError(401, 'relogin_cancelled', MSG.relogin_cancelled)); return; }
    const tid = uid('rl-t'), bid = uid('rl-b');
    const idInput = h('input', { class: 'input', type: 'text', name: 'username', autocomplete: 'username', readonly: true, value: s.u.login });
    const fId = field({ label: '아이디', input: idInput });
    const pw = passwordInput({ autocomplete: 'current-password', name: 'password' });
    const fPw = field({ label: '비밀번호', input: pw.input, control: pw.control });
    const keep = checkbox('로그인 유지 (14일)', s.keep);
    const msg = msgBox();
    const btn = h('button', { type: 'submit', class: 'btn btn--primary' }, '로그인');
    const other = h('button', { type: 'button', class: 'btn btn--secondary' }, '로그인 화면으로');
    let working = false, done = false, layer = null;
    const form = h('form', { novalidate: true, class: 'auth__form', style: { marginTop: '18px' } }, fId.el, fPw.el, keep.el, msg.el,
      h('div', { class: 'dialog__actions', style: { marginTop: '4px' } }, other, btn));
    const finish = (ok, err) => {
      if (done) return;
      done = true;
      layer.close();
      if (ok) resolve(); else reject(err || new A.ApiError(401, 'relogin_cancelled', MSG.relogin_cancelled));
    };
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (working) return;
      msg.clear(); fPw.setError('');
      if (!pw.input.value) { fPw.setError('비밀번호를 적어 주세요.'); pw.input.focus(); return; }
      working = true;
      busy(btn, true, '확인하는 중…');
      try {
        await auth.login(s.u.login, pw.input.value, keep.input.checked);
        pw.input.value = '';
        toast('다시 로그인했어요. 하던 일을 이어서 할게요.', { kind: 'ok' });
        finish(true);
      } catch (err) {
        msg.show(errMsg(err));
        pw.input.focus(); pw.input.select();
      } finally {
        working = false;
        busy(btn, false);
      }
    });
    other.addEventListener('click', () => { finish(false); auth.logout({ localOnly: true }); });
    const box = h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': tid, 'aria-describedby': bid },
      h('h2', { class: 'dialog__title', id: tid }, '로그인이 끝났어요'),
      h('div', { class: 'dialog__body', id: bid }, h('p', null, '다시 로그인하면 저장하지 않은 변경은 그대로 남아 있어요.')),
      form);
    const el = h('div', { class: 'layer layer--dialog layer--relogin' }, h('div', { class: 'scrim' }), box);
    layer = openLayer(el, { onEscape: () => finish(false), initial: () => pw.input });
  }

  A.screens = Object.assign(A.screens || {}, { login: loginScreen, password: passwordScreen });
}());
