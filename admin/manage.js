/* SDAM 사이트 관리: 변경 기록 (DESIGN §7.8) and 내 계정 (§7.6) with its 비밀번호 변경 route (#/me/password).
   One admin account, so there is no 계정 관리 screen (worker/DESIGN.md 10.11). */
(function () {
  'use strict';
  const A = window.SDAMAdmin;
  const S = A.S;
  const { h, icon, clear, toast, api, errMsg, time, busy } = A;
  const ROLE = { admin: '관리자', editor: '편집자' }; // editor: only rows of an older database
  A.views = A.views || {};

  function pageHead(title, desc, actions, back) {
    const t = h('h1', { class: 'page-title', tabindex: '-1', id: 'page-title' }, title);
    return {
      el: h('header', { class: 'page-head' }, h('div', { class: 'page-head__titles' }, back || null, t, desc ? h('p', { class: 'page-desc' }, desc) : null),
        actions ? h('div', { class: 'page-actions' }, actions) : null),
      title: t
    };
  }
  function skeleton(n, plain) {
    return h('div', { class: 'skel', 'aria-hidden': 'true' }, h('div', { class: 'group__body' },
      Array.from({ length: n || 4 }, (_, i) => h('div', { class: 'skel__row' }, plain ? null : h('div', { class: 'skel__thumb', style: { width: '32px', height: '32px', borderRadius: '50%' } }),
        h('div', { class: 'skel__lines' }, h('div', { class: 'skel__bar', style: { width: (52 - (i % 3) * 9) + '%' } }), h('div', { class: 'skel__bar', style: { width: (30 + (i % 2) * 12) + '%' } }))))));
  }
  function loadError(e, retry) {
    return h('div', { class: 'stack' }, A.statebox('bad', '불러오지 못했어요', errMsg(e)),
      h('div', null, h('button', { type: 'button', class: 'btn btn--secondary', on: { click: retry } }, icon('refresh'), '다시 시도')));
  }
  function tabs(list, current, onPick, label) {
    const el = h('div', { class: 'seg', role: 'tablist', 'aria-label': label });
    const btns = list.map((t) => {
      const b = h('button', { type: 'button', role: 'tab', id: 'tab-' + t.id, 'aria-selected': String(t.id === current), tabindex: t.id === current ? '0' : '-1', 'aria-controls': 'tabpanel' }, t.label);
      b.addEventListener('click', () => onPick(t.id));
      return b;
    });
    el.addEventListener('keydown', (e) => {
      const i = btns.indexOf(document.activeElement);
      if (i < 0) return;
      let j = -1;
      if (e.key === 'ArrowRight') j = (i + 1) % btns.length;
      else if (e.key === 'ArrowLeft') j = (i - 1 + btns.length) % btns.length;
      else if (e.key === 'Home') j = 0;
      else if (e.key === 'End') j = btns.length - 1;
      if (j < 0) return;
      e.preventDefault();
      onPick(list[j].id, true);
    });
    btns.forEach((b) => el.appendChild(b));
    return el;
  }

  // ================================================================== 이름 바꾸기 (내 계정)
  // the name dialog of 내 계정: same rule as the server (1–20 characters, no < > or invisible characters)
  const NAME_BAD = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028\u2029\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\ufffd<>]/;
  async function askName(title, value) {
    const input = h('input', { class: 'input', type: 'text', maxlength: '40', autocomplete: 'off', value: value || '' });
    const f = A.field({ label: '이름', input, help: '관리 화면과 변경 기록에 보이는 이름이에요. 실명을 적어 주세요.' });
    let result = null;
    const ok = await A.dialog({
      title, body: [f.el], actions: [{ label: '취소', value: false }, { label: '바꾸기', value: true, kind: 'primary' }], dismiss: false, initial: () => input,
      onOpen: (box) => {
        const btn = box.querySelector('.dialog__actions .btn--primary');
        btn.addEventListener('click', (e) => {
          const v = A.nfc(A.line(input.value));
          const m = !v ? '이름을 적어 주세요.' : A.cpLen(v) > 20 ? '이름은 20자까지 쓸 수 있어요.' : NAME_BAD.test(v) ? '꺾쇠(< >)나 보이지 않는 문자는 쓸 수 없어요.' : '';
          if (m) { e.stopImmediatePropagation(); f.setError(m); input.focus(); return; }
          result = v;
        }, true);
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); btn.click(); } });
      }
    });
    return ok ? result : null;
  }

  // ================================================================== 변경 기록
  const ACT = {
    'auth.login': '로그인', 'auth.login_fail': '로그인 실패', 'auth.logout': '로그아웃', 'auth.logout_all': '모든 기기 로그아웃', 'auth.signup': '가입 신청',
    'auth.password': '비밀번호 변경', 'auth.name': '이름 변경', 'auth.expire': '오래된 신청 정리',
    'admin.approve': '승인', 'admin.reject': '거절', 'admin.disable': '사용 중지', 'admin.enable': '다시 사용', 'admin.role': '역할 변경',
    'admin.reset_password': '비밀번호 초기화', 'admin.revoke': '강제 로그아웃', 'admin.delete': '계정 삭제', 'admin.bootstrap': '관리자 만들기(설정 토큰)',
    'admin.bootstrap_fail': '관리자 만들기 실패',
    'content.save': '콘텐츠 저장', 'content.restore': '되돌리기', 'content.import': '가져오기',
    'media.upload': '사진 올림', 'media.delete': '사진 삭제', 'media.purge': '사진 정리'
  };
  const FAIL = { password: '비밀번호 틀림', unknown_id: '없는 아이디', pending: '승인 대기 계정', rejected: '거절된 계정', disabled: '사용 중지된 계정', temp_expired: '임시 비밀번호 기한 지남', locked: '잠김 (이 기기)', locked_account: '잠김 (계정)' };
  // admin.*: the setup tool (admin_create.py) now; 승인 · 역할 변경 and the like are rows of an older database
  const KINDS = [['', '모든 종류'], ['auth.', '로그인 · 비밀번호'], ['admin.', '설정 도구'], ['content.', '콘텐츠'], ['media.', '사진']];
  const PERIODS = [['7', '최근 7일'], ['30', '최근 30일'], ['90', '최근 90일'], ['', '전체 기간']];
  let histState = { tab: 'content', col: '', audit: { action: '', days: '30' } };

  function revNote(r) {
    if (r.action === 'import' || r.action === 'seed') return '처음 가져온 내용';
    if (r.action === 'restore') return r.note || ('버전 ' + r.restoredFrom + ' 상태로 되돌림');
    return r.note || '저장';
  }
  function revWho(r) {
    if (!r.savedBy) return r.action === 'import' || r.action === 'seed' ? '설정 도구' : '알 수 없음';
    return r.savedBy.name || '삭제된 계정';
  }
  // the same as the subject of a sentence: "홍길동 님이", "설정 도구가", "삭제된 계정이"
  function revWhoSubj(r) {
    if (r.savedBy && r.savedBy.name) return r.savedBy.name + ' 님이';
    const w = revWho(r);
    return S.josa(w, '이', '가');
  }
  // the version text of a save that will be undone by a restore
  function laterText(x) { return '버전 ' + x.revision + ' · ' + revWho(x) + ' · ' + time.md(x.savedAt) + ' · ' + revNote(x); }

  A.views.history = function () {
    const head = pageHead('변경 기록', '누가 언제 무엇을 바꿨는지 보고, 예전 버전으로 되돌릴 수 있어요.');
    const tabBox = h('div');
    const panel = h('div', { id: 'tabpanel', role: 'tabpanel', tabindex: '-1', style: { marginTop: '20px' } });
    const root = h('div', { class: 'history' }, head.el, tabBox, panel);
    let alive = true;
    function renderTabs(focus) {
      clear(tabBox).appendChild(tabs([{ id: 'content', label: '콘텐츠' }, { id: 'audit', label: '계정 · 로그인' }], histState.tab,
        (id, kb) => { histState.tab = id; renderTabs(kb); show(); }, '기록 종류'));
      panel.setAttribute('aria-labelledby', 'tab-' + histState.tab);
      if (focus) { const b = tabBox.querySelector('[aria-selected="true"]'); if (b) b.focus(); }
    }
    function show() { if (histState.tab === 'content') contentTab(); else auditTab(); }

    // ---- 콘텐츠
    function contentTab() {
      const sel = h('select', { class: 'select' }, h('option', { value: '' }, '전체'), S.COLLECTIONS.map((c) => h('option', { value: c.id }, c.ko)));
      sel.value = histState.col;
      const f = A.field({ label: '콘텐츠', input: sel });
      const listBox = h('div');
      clear(panel).appendChild(h('div', null, h('div', { class: 'filters' }, f.el), listBox));
      sel.addEventListener('change', () => { histState.col = sel.value; load(); });
      let next = null, items = [], heads = {};
      async function load(more) {
        if (!more) { clear(listBox).appendChild(skeleton(5, true)); items = []; next = null; }
        try {
          if (histState.col) {
            const r = await api('/api/content/' + histState.col + '/history?limit=30' + (more && next ? '&before=' + next : ''));
            r.items.forEach((x) => { x.col = histState.col; if (x.current) heads[x.col] = x.revision; });
            items = items.concat(r.items);
            next = r.next;
          } else {
            const all = await Promise.all(S.COLLECTIONS.map((c) => api('/api/content/' + c.id + '/history?limit=12').then((r) => r.items.map((x) => Object.assign(x, { col: c.id })), () => [])));
            items = [].concat(...all).sort((a, b) => b.savedAt - a.savedAt || b.revision - a.revision);
            items.forEach((x) => { if (x.current) heads[x.col] = x.revision; });
            next = null;
          }
          if (!alive) return;
          render();
        } catch (e) {
          if (alive) clear(listBox).appendChild(loadError(e, () => load(more)));
        }
      }
      function render() {
        clear(listBox);
        if (!items.length) { listBox.appendChild(A.emptyState({ icon: 'history', title: '아직 기록이 없어요.' })); return; }
        listBox.appendChild(h('ul', { class: 'list', 'aria-label': '콘텐츠 변경 기록' }, items.map(revRow)));
        if (next) listBox.appendChild(h('div', { class: 'more-row' }, h('button', { type: 'button', class: 'btn btn--secondary', on: { click: (e) => { busy(e.currentTarget, true, '불러오는 중…'); load(true); } } }, '더 보기')));
        else if (!histState.col) listBox.appendChild(h('p', { class: 'page-desc', style: { textAlign: 'center', margin: '16px auto 0' } }, '콘텐츠마다 최근 12개까지 보여요. 더 보려면 위에서 콘텐츠를 골라 주세요.'));
      }
      function revRow(r) {
        const col = S.collection(r.col);
        const stats = r.stats ? h('span', { class: 'mono' }, '+' + r.stats.added + ' −' + r.stats.removed) : null;
        const sub = [histState.col ? null : h('span', null, col.ko), h('time', { datetime: new Date(r.savedAt).toISOString(), title: time.full(r.savedAt) }, time.relTime(r.savedAt)), h('span', null, revWho(r)), stats].filter(Boolean);
        const subNodes = [];
        sub.forEach((x, i) => { if (i) subNodes.push(h('span', { class: 'sep', 'aria-hidden': 'true' }, '·')); subNodes.push(x); });
        const view = h('a', { class: 'btn btn--secondary btn--sm', href: '#/history/' + r.col + '/' + r.revision, 'aria-label': col.ko + ' 버전 ' + r.revision + ' 보기' }, '보기');
        const later = items.filter((x) => x.col === r.col && x.revision > r.revision);
        const restore = r.current ? null : h('button', { type: 'button', class: 'btn btn--plain btn--sm', 'aria-label': col.ko + ' 버전 ' + r.revision + ' 상태로 되돌리기', on: { click: () => restoreRev(r, heads[r.col], later).then((done) => { if (done) load(); }) } }, icon('undo'), '이 버전으로 되돌리기');
        return h('li', { class: 'list__item' },
          h('div', { class: 'rev' + (r.current ? ' rev--current' : ''), 'aria-hidden': 'true' }, h('small', null, '버전'), String(r.revision)),
          h('div', { class: 'list__main' },
            h('p', { class: 'list__title' }, h('span', { class: 'vh' }, '버전 ' + r.revision + ', '), h('span', null, revNote(r)), r.current ? A.badge('지금 버전', 'ok') : null),
            h('p', { class: 'list__sub' }, subNodes)),
          h('div', { class: 'list__actions' }, view, restore));
      }
      load();
    }

    // ---- 계정 · 로그인 (audit). One admin account: no filter by person, and no account list to read names from
    function auditTab() {
      const st = histState.audit;
      const me = A.auth.user;
      const kinds = h('select', { class: 'select' }, KINDS.map(([v, l]) => h('option', { value: v }, l)));
      const period = h('select', { class: 'select' }, PERIODS.map(([v, l]) => h('option', { value: v }, l)));
      kinds.value = st.action; period.value = st.days;
      const filters = h('div', { class: 'filters' }, A.field({ label: '종류', input: kinds }).el, A.field({ label: '기간', input: period }).el);
      const listBox = h('div');
      clear(panel).appendChild(h('div', null, filters, listBox));
      let next = null, rows = [];
      [kinds, period].forEach((s) => s.addEventListener('change', () => { st.action = kinds.value; st.days = period.value; load(); }));
      async function load(more) {
        if (!more) { clear(listBox).appendChild(skeleton(6, true)); rows = []; next = null; }
        const q = ['limit=100'];
        if (st.action) q.push('action=' + encodeURIComponent(st.action));
        if (st.days) q.push('from=' + (time.now() - Number(st.days) * 864e5));
        if (more && next) q.push('before=' + next);
        try {
          const r = await api('/api/admin/audit?' + q.join('&'));
          rows = rows.concat(r.items);
          next = r.next;
          if (alive) render();
        } catch (e) { if (alive) clear(listBox).appendChild(loadError(e, () => load(more))); }
      }
      // my account → "이름 (아이디)"; any other id is a row of an older database: its login when the row has it
      function person(id, r) {
        if (me && id === me.id) return me.name + ' (' + me.login + ')';
        if (r.detail && r.detail.login) return r.detail.login;
        if (r.userId === id && r.login) return r.login;
        return '계정 #' + id;
      }
      function target(r) {
        const t = r.target || '';
        if (t.indexOf('user:') === 0) return person(Number(t.slice(5)), r);
        if (t.indexOf('content:') === 0) { const c = S.collection(t.slice(8)); return c ? c.ko : t.slice(8); }
        if (t.indexOf('media:') === 0) return t.slice(6).split('/').pop();
        return t || '—';
      }
      function what(r) {
        const d = r.detail || {};
        const out = [ACT[r.action] || r.action];
        if (r.action === 'auth.login_fail' && d.reason) out.push(FAIL[d.reason] || d.reason);
        if (r.action === 'auth.login') { if (d.temp) out.push('임시 비밀번호'); else if (d.keep) out.push('로그인 유지'); }
        if ((r.action === 'admin.approve' || r.action === 'admin.role') && d.role) out.push(ROLE[d.role] + '로');
        if (r.action === 'auth.name' && d.to) out.push((d.from ? d.from + ' → ' : '') + d.to);
        if (r.action === 'admin.bootstrap' && d.reset) { out[0] = '관리자 비밀번호 다시 정하기(설정 토큰)'; if (d.sessions) out.push('기기 ' + d.sessions + '대 로그아웃'); }
        if ((r.action === 'content.save' || r.action === 'content.restore') && d.revision) out.push('버전 ' + d.revision + (d.added !== undefined ? ' (+' + d.added + ' −' + d.removed + ')' : ''));
        if (r.action === 'content.restore' && d.restoredFrom) out.push('버전 ' + d.restoredFrom + '에서');
        if (r.action === 'media.upload' && d.w) out.push(d.w + ' × ' + d.h);
        if (r.action === 'media.purge' && d.count !== undefined) out.push(d.count + '개');
        if (r.action === 'auth.logout_all' && d.sessions !== undefined) out.push('기기 ' + d.sessions + '대');
        return out.join(' · ');
      }
      function actor(r) {
        if (r.login === 'system') return '시스템';
        if (r.login === 'setup') return '설정 도구';
        if (!r.login) return '—';
        return me && r.userId === me.id ? me.name + ' (' + r.login + ')' : r.login;
      }
      function render() {
        clear(listBox);
        if (!rows.length) { listBox.appendChild(A.emptyState({ icon: 'shield', title: '조건에 맞는 기록이 없어요.', body: '기간을 늘리거나 다른 조건을 골라 보세요.', compact: true })); return; }
        const table = h('table', { class: 'table' },
          h('caption', { class: 'vh' }, '계정 · 로그인 기록'),
          h('thead', null, h('tr', null, ['시각', '누가', '무엇', '대상', 'IP'].map((t) => h('th', { scope: 'col' }, t)))),
          h('tbody', null, rows.map((r) => h('tr', { class: r.action === 'auth.login_fail' || r.action === 'admin.bootstrap_fail' ? 'is-bad' : null },
            h('td', { class: 'nowrap' }, h('time', { datetime: new Date(r.at).toISOString(), title: time.full(r.at) }, time.md(r.at))),
            h('td', null, actor(r)),
            h('td', null, what(r)),
            h('td', null, target(r)),
            h('td', { class: 'nowrap muted mono' }, r.ip || '—')))));
        listBox.appendChild(h('div', { class: 'table-wrap' }, table));
        if (next) listBox.appendChild(h('div', { class: 'more-row' }, h('button', { type: 'button', class: 'btn btn--secondary', on: { click: (e) => { busy(e.currentTarget, true, '불러오는 중…'); load(true); } } }, '더 보기')));
        listBox.appendChild(h('p', { class: 'page-desc', style: { margin: '14px 0 0' } }, 'IP 주소는 90일이 지나면 지워지고, 기록은 1년 동안 보관해요.'));
      }
      load();
    }

    renderTabs();
    show();
    return {
      el: root, title: '변경 기록', section: '관리',
      focus() { head.title.focus({ preventScroll: true }); },
      destroy() { alive = false; }
    };
  };

  // restore (shared by the list and the revision view) → true when restored. later: the saves after r (when known);
  // the confirmation lists what will be undone.
  async function restoreRev(r, headRev, later) {
    const col = S.collection(r.col);
    const local = A.edit.cols[r.col];
    if (!later) {
      try {
        const hh = await api('/api/content/' + r.col + '/history?limit=30');
        later = hh.items.filter((x) => x.revision > r.revision);
      } catch (e) { later = []; }
    }
    later = later.slice().sort((a, b) => b.revision - a.revision);
    const body = [revWhoSubj(r) + ' ' + time.md(r.savedAt) + '에 저장한 버전이에요.'];
    if (later.length) {
      body.push(h('div', null, h('p', { style: { marginBottom: '8px' } }, '그 뒤에 저장한 ' + later.length + '번의 변경이 취소돼요:'),
        h('ul', { class: 'difflist' }, later.slice(0, 12).map((x) => h('li', null, laterText(x))), later.length > 12 ? h('li', null, '… 그리고 ' + (later.length - 12) + '개 더') : null)));
    }
    body.push('지금 내용도 기록에 남아서 언제든 다시 되돌릴 수 있어요.');
    if (local && local.ops.length) body.push(A.statebox('warn', '저장하지 않은 변경 ' + local.ops.length + '개가 있어요', '되돌린 뒤에 저장하면 내 변경을 최신 내용에 다시 적용해요.'));
    const ok = await A.confirm({ title: '‘' + col.ko + '’' + S.josa(col.ko, '을', '를').slice(col.ko.length) + ' 버전 ' + r.revision + ' 상태로 되돌릴까요?', body, ok: '되돌리기', wide: later.length > 0 });
    if (!ok) return false;
    let base = headRev || (local && local.base.revision);
    try {
      if (!base) { const hh = await api('/api/content/' + r.col + '/history?limit=1'); base = hh.items[0] && hh.items[0].revision; }
      const res = await api('/api/content/' + r.col + '/restore', { method: 'POST', body: { revision: r.revision, baseRevision: base } });
      if (!res.changed) toast('지금 내용과 같아서 바뀐 것이 없어요.');
      else {
        const dropped = res.droppedMedia && res.droppedMedia.length ? ' (지운 사진 ' + res.droppedMedia.length + '장은 빠졌어요)' : '';
        if (A.LIVE) toast('버전 ' + r.revision + ' 상태로 되돌렸어요.' + dropped, { kind: 'ok', action: { label: '사이트에서 보기', run: () => window.open(A.siteUrl(col.route), '_blank', 'noopener') } });
        else toast('버전 ' + r.revision + ' 상태로 되돌렸어요.' + dropped + ' 공개 홈페이지는 아직 이 서버를 읽지 않아서 바로 바뀌지는 않아요.', { kind: 'ok', timeout: 8000 });
      }
      try { await A.edit.load(true); } catch (e) { /* the editor reloads on its own */ }
      return true;
    } catch (e) {
      if (e.code === 'relogin_cancelled') return false;
      if (e.code === 'conflict') { toast('그사이 다른 곳에서 저장했어요. 목록을 새로 불러왔어요. 다시 해 주세요.', { kind: 'error' }); return true; }
      toast(errMsg(e), { kind: 'error' });
      return false;
    }
  }

  // read-only revision view: #/history/<collection>/<rev>
  A.views.revision = function (id, rev) {
    const col = S.collection(id);
    const root = h('div');
    const back = h('a', { class: 'link-btn', href: '#/history', style: { marginBottom: '8px' } }, icon('chevLeft'), '변경 기록');
    let view = null, alive = true;
    const shell = { el: root, title: col.ko + ' · 버전 ' + rev, section: '변경 기록', focus() { const t = root.querySelector('h1'); if (t) t.focus({ preventScroll: true }); }, destroy() { alive = false; if (view) view.destroy(); } };
    root.appendChild(h('div', null, back, h('h1', { class: 'page-title', tabindex: '-1' }, col.ko + ' · 버전 ' + rev)));
    root.appendChild(skeleton(5));
    (async () => {
      try {
        const [r] = await Promise.all([api('/api/content/' + id + '/history/' + rev), A.edit.ready ? null : A.edit.load()]);
        if (!alive) return;
        const current = A.edit.cols[id];
        const curBag = current ? A.edit.bag(current, current.base.blocks) : new Map();
        const revBag = A.edit.bag(current, r.blocks);
        let onlyHere = 0, onlyNow = [];
        revBag.forEach((n, j) => { const m = curBag.get(j) || 0; if (n > m) onlyHere += n - m; });
        curBag.forEach((n, j) => { const m = revBag.get(j) || 0; for (let k = m; k < n; k++) onlyNow.push(j); });
        const isCurrent = current && current.base.revision === Number(rev);
        const restoreBtn = isCurrent ? null : h('button', { type: 'button', class: 'btn btn--primary', on: { click: async () => {
          const done = await restoreRev(Object.assign({}, r, { col: id }), current && current.base.revision);
          if (done) location.hash = '#/c/' + id;
        } } }, icon('undo'), '이 버전으로 되돌리기');
        const metaBits = [h('time', { datetime: new Date(r.savedAt).toISOString() }, time.full(r.savedAt)), h('span', null, revWho(r)), h('span', null, revNote(r))];
        const meta = [];
        metaBits.forEach((x, i) => { if (i) meta.push(h('span', { class: 'page-meta__sep', 'aria-hidden': 'true' }, '·')); meta.push(x); });
        const summary = isCurrent
          ? A.statebox('ok', A.LIVE ? '지금 사이트에 나오는 버전이에요.' : '지금(가장 최근에 저장한) 버전이에요.', null, 'okCircle')
          : h('div', { class: 'banner' }, icon('layers'), h('div', { class: 'banner__text' },
            h('b', null, '지금 버전과 비교'),
            h('p', null, onlyHere || onlyNow.length ? '이 버전에만 있는 항목 ' + onlyHere + '개 · 지금 버전에만 있는 항목 ' + onlyNow.length + '개' : '항목은 지금 버전과 같아요. 순서나 그룹만 다를 수 있어요.'),
            onlyNow.length ? h('details', { class: 'diffmore' }, h('summary', null, '지금 버전에만 있는 항목 보기'),
              h('ul', { class: 'difflist' }, onlyNow.slice(0, 30).map((j) => h('li', null, A.edit.short(A.edit.summary(current, JSON.parse(j)), 80))))) : null));
        clear(root);
        view = A.edit.view(id, {
          readOnly: true, blocks: r.blocks, compareBag: curBag,
          title: col.ko + ' · 버전 ' + rev, back, meta, actions: restoreBtn ? [restoreBtn] : null, header: h('div', { style: { marginBottom: '20px' } }, summary)
        });
        root.appendChild(view.el);
        shell.focus();
      } catch (e) {
        if (!alive) return;
        clear(root).appendChild(h('div', null, back, h('h1', { class: 'page-title', tabindex: '-1' }, col.ko + ' · 버전 ' + rev)));
        root.appendChild(h('div', { style: { marginTop: '20px' } }, loadError(e, () => { location.hash = '#/history'; })));
      }
    })();
    return shell;
  };

  // ================================================================== 내 계정
  function hasDrafts() {
    const u = A.auth.user;
    return (A.edit && A.edit.anyDirty()) || (u && A.store.keys('sdam-admin-draft-v1:' + u.id + ':').length > 0);
  }
  async function logout(all) {
    const drafts = hasDrafts();
    if (all) {
      const ok = await A.confirm({ title: '모든 기기에서 로그아웃할까요?', body: ['이 기기도 로그아웃돼요.'].concat(drafts ? ['저장하지 않은 변경이 있어요. 로그아웃하면 이 기기에 임시로 보관한 변경도 지워요.'] : []), ok: '모두 로그아웃', danger: true });
      if (!ok) return;
    } else if (drafts) {
      const ok = await A.confirm({ title: '저장하지 않은 변경이 있어요', body: '로그아웃하면 이 기기에 임시로 보관한 변경도 지워요.', ok: '로그아웃', cancel: '취소', danger: true, focusCancel: true });
      if (!ok) return;
    }
    await A.auth.logout({ all, dropDrafts: true });
    toast(all ? '모든 기기에서 로그아웃했어요.' : '로그아웃했어요.');
  }
  A.manage = { logout };

  // 내 계정 (#/me) and 비밀번호 변경 (#/me/password): the same page; the second one opens at the password form with
  // 지금 비밀번호 focused (the menu item 관리 › 비밀번호 변경)
  A.views.me = function (opts) {
    const o = opts || {};
    const u = A.auth.user;
    const s = A.auth.session;
    // show what the server has now (the name may have been changed on another device): a change re-renders #/me
    A.auth.refresh(true);
    const head = pageHead('내 계정');
    const min = u.role === 'admin' ? 10 : 8;

    const nameBtn = h('button', { type: 'button', class: 'btn btn--secondary btn--sm', on: { click: async () => {
      const name = await askName('이름 바꾸기', u.name);
      if (!name || name === u.name) return;
      busy(nameBtn, true, '바꾸는 중…');
      try {
        const r = await api('/api/auth/name', { method: 'POST', body: { name } });
        toast('이름을 바꿨어요: ' + r.user.name, { kind: 'ok' });
        // #/me re-renders on the 'role' event; #/me/password keeps the form (and what is typed in it), so update in place
        nameText.textContent = r.user.name;
        const av = A.avatar(r.user.name, r.user.login, true);
        avatar.replaceWith(av); avatar = av;
        A.auth.updateUser(r.user);
      } catch (e) {
        if (e.code !== 'relogin_cancelled') toast(errMsg(e), { kind: 'error' });
      } finally { busy(nameBtn, false); }
    } } }, icon('pencil'), '이름 바꾸기');
    const nameText = h('span', null, u.name);
    let avatar = A.avatar(u.name, u.login, true);
    const profile = h('section', { class: 'card', 'aria-labelledby': 'me-profile' },
      h('h2', { class: 'vh', id: 'me-profile' }, '프로필'),
      h('div', { class: 'profile' }, avatar,
        h('div', { style: { flex: '1 1 auto', minWidth: '0' } }, h('p', { class: 'profile__name' }, nameText, A.badge(ROLE[u.role] || u.role, u.role === 'admin' ? 'accent' : 'outline')),
          h('p', { class: 'profile__sub mono' }, u.login)), nameBtn));

    // password
    const cur = A.passwordInput({ autocomplete: 'current-password', name: 'current-password' });
    const fCur = A.field({ label: '지금 비밀번호', input: cur.input, control: cur.control, required: true });
    const pw = A.passwordInput({ autocomplete: 'new-password', name: 'new-password' });
    const list = A.checklist(A.pwChecks('', u.login, min));
    const fPw = A.field({ label: '새 비밀번호', input: pw.input, control: pw.control, required: true, extra: list.el });
    const pw2 = A.passwordInput({ autocomplete: 'new-password', name: 'confirm-password' });
    const fPw2 = A.field({ label: '새 비밀번호 확인', input: pw2.input, control: pw2.control, required: true });
    const pwBtn = h('button', { type: 'submit', class: 'btn btn--primary' }, '비밀번호 바꾸기');
    const user = h('input', { type: 'text', name: 'username', autocomplete: 'username', value: u.login, hidden: true, readonly: true, tabindex: '-1', 'aria-hidden': 'true' });
    const pwForm = h('form', { class: 'stack', novalidate: true, 'aria-labelledby': 'me-pw' }, user, fCur.el, fPw.el, fPw2.el, h('div', null, pwBtn));
    const refresh = () => {
      list.update(A.pwChecks(pw.input.value, u.login, min));
      fPw2.setError(pw2.input.value && pw2.input.value !== pw.input.value ? '비밀번호가 서로 달라요.' : '');
    };
    pw.input.addEventListener('input', refresh);
    pw2.input.addEventListener('input', refresh);
    let working = false;
    pwForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (working) return;
      [fCur, fPw, fPw2].forEach((f) => f.setError(''));
      const errs = [];
      if (!cur.input.value) errs.push([fCur, '지금 비밀번호를 적어 주세요.']);
      const p = A.pwProblem(pw.input.value, u.login, min, cur.input.value);
      if (p) errs.push([fPw, p]);
      if (!pw2.input.value) errs.push([fPw2, '새 비밀번호를 한 번 더 적어 주세요.']);
      else if (pw2.input.value !== pw.input.value) errs.push([fPw2, '비밀번호가 서로 달라요.']);
      if (errs.length) { errs.forEach(([f, m]) => f.setError(m)); errs[0][0].input.focus(); return; }
      working = true;
      busy(pwBtn, true, '바꾸는 중…');
      try {
        const sl = await api('/api/auth/salt?login=' + encodeURIComponent(u.login), { auth: false });
        const oldKey = await A.derive(cur.input.value, sl.salt, sl.iter);
        const k = await A.newKey(pw.input.value);
        await api('/api/auth/password', { method: 'POST', body: { oldKey, salt: k.salt, iter: k.iter, key: k.key } });
        cur.input.value = ''; pw.input.value = ''; pw2.input.value = '';
        refresh();
        toast('비밀번호를 바꿨어요. 다른 기기에서는 모두 로그아웃됐어요.', { kind: 'ok' });
      } catch (err) {
        if (err.code === 'bad_password') { fCur.setError(A.errMsg(err)); cur.input.focus(); cur.input.select(); }
        else if (err.code !== 'relogin_cancelled') toast(errMsg(err), { kind: 'error' });
      } finally {
        working = false;
        busy(pwBtn, false);
      }
    });
    const pwCard = h('section', { class: 'card', 'aria-labelledby': 'me-pw' },
      h('h2', { class: 'card__title', id: 'me-pw' }, '비밀번호 변경'),
      h('p', { class: 'card__desc' }, (min) + '자 이상, 영문 · 숫자 · 기호 중 2가지 이상으로 정해 주세요. 바꾸면 다른 기기에서는 로그아웃돼요.'),
      h('div', { class: 'card__body' }, pwForm));

    // appearance
    const pref = window.SDAMTheme ? window.SDAMTheme.get() : 'auto';
    const modes = [['auto', '자동', 'monitor'], ['light', '라이트', 'sun'], ['dark', '다크', 'moon']];
    const seg = h('div', { class: 'seg', role: 'group', 'aria-label': '화면 모드' });
    modes.forEach(([v, l, ic]) => {
      const b = h('button', { type: 'button', 'aria-pressed': String(pref === v) }, icon(ic), l);
      b.addEventListener('click', () => {
        if (window.SDAMTheme) window.SDAMTheme.set(v);
        seg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        A.announce('화면 모드: ' + l);
      });
      seg.appendChild(b);
    });
    const look = h('section', { class: 'card', 'aria-labelledby': 'me-look' },
      h('h2', { class: 'card__title', id: 'me-look' }, '화면 모드'),
      h('p', { class: 'card__desc' }, '자동으로 두면 기기 설정을 따라요. 이 기기에만 적용돼요.'),
      h('div', { class: 'card__body' }, seg));

    // session
    const status = s.keep ? '이 기기: 로그인 유지 중 (' + time.day(s.exp) + '까지)' : '이 기기: 2시간 동안 쓰지 않으면 로그아웃돼요';
    const out1 = h('button', { type: 'button', class: 'btn btn--secondary', on: { click: () => logout(false) } }, icon('logout'), '로그아웃');
    const out2 = h('button', { type: 'button', class: 'btn btn--danger-text', on: { click: () => logout(true) } }, '모든 기기에서 로그아웃');
    const sess = h('section', { class: 'card', 'aria-labelledby': 'me-sess' },
      h('h2', { class: 'card__title', id: 'me-sess' }, '로그인 상태'),
      h('p', { class: 'card__desc' }, status),
      h('div', { class: 'card__actions' }, out1, out2));

    const root = h('div', null, head.el, h('div', { class: 'stack me' }, profile, pwCard, look, sess));
    if (o.password) {
      // scroll-margin-top (admin.css .me .card) keeps the card clear of the sticky top bar
      return { el: root, title: '비밀번호 변경', section: '내 계정', focus() { pwCard.scrollIntoView({ block: 'start' }); cur.input.focus({ preventScroll: true }); } };
    }
    return { el: root, title: '내 계정', section: '', focus() { head.title.focus({ preventScroll: true }); } };
  };
}());
