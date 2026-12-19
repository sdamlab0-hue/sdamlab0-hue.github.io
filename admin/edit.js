/* SDAM 사이트 관리: editing (DESIGN §7.4, §7.7). Per collection: base snapshot (revision) + operations → working copy.
   Operations reference items by canonical JSON + occurrence, so they can be replayed on a newer base after a conflict
   (items enter operations in canonical key order, S.canonItem). Drafts live in localStorage per user and collection.
   A save sends the first n operations; changes made while it is on its way stay queued and are replayed on the saved
   content (nothing is merged into the operations being saved). Each save attempt is remembered in the draft
   ({base, sha, n}) so that a save whose answer was lost is recognised later instead of being applied twice.
   The list view renders groups and rows, search, reorder (keyboard: Space/↑/↓/Space/Esc; pointer: handle drag,
   250 ms long-press on touch) and the save bar.
   2026-12-18: list shapes come from the collection (schema shape, DESIGN 4.13): free named groups (students, alumni,
   equipment), year groups, one plain list (events, notice, topics, recruit cards, selected papers) and page sections
   (professor, home and research texts, contact: the blocks themselves). A collection the database does not have yet
   starts from data.js at revision 0 and is created by its first save. */
(function () {
  'use strict';
  const A = window.SDAMAdmin;
  const S = A.S;
  const { h, icon, clear, J, clone, line, fold, toast, time, api, errMsg } = A;
  const DRAFT = 'sdam-admin-draft-v1:';
  // no ADD entry: a single block (홈 소개글, 연락처) has nothing to add
  const ADD = { students: '재학생 추가', alumni: '졸업생 추가', events: '이벤트 추가', notice: '공지 추가', papers: '논문 추가', patents: '특허 추가', conferences: '학회 발표 추가', projects: '연구 과제 추가', history: '연혁 추가',
    equipment: '장비 추가', professor: '소개 묶음 추가', recruit: '모집 카드 추가', topics: '연구 분야 추가', research: '글 묶음 추가', selected: '대표 논문 추가' };
  const ICON = { students: 'users', alumni: 'cap', events: 'camera', notice: 'megaphone', papers: 'doc', patents: 'award', conferences: 'mic', projects: 'flask', history: 'clock',
    equipment: 'wrench', professor: 'idcard', recruit: 'userPlus', intro: 'home', topics: 'layers', research: 'book', selected: 'star', contact: 'pin' };
  const ACCENT_KO = { maroon: '설계 · 마룬', yellow: '생산 · 옐로', green: '역학 · 그린' };
  const RECRUIT_RE = /\d{4}학년도\s*\d학기\s*\S*과정/;
  const subj = (w) => '‘' + w + '’' + S.josa(w, '을', '를').slice(w.length);
  // who saved first, as the start of a sentence. With one admin account that is almost always me in another tab or on
  // another device, not "<my name> 님이"; a name only for another account (a row of an older database, DESIGN 10.11)
  function savedBy(by) {
    const me = A.auth.user;
    if (!by || !by.name) return '다른 곳에서';
    if (me && by.id === me.id) return '다른 기기나 창에서';
    return by.name + ' 님이';
  }

  // ------------------------------------------------------------------ store
  const listeners = new Set();
  const E = A.edit = {
    cols: {}, ready: false, etag: null, loading: null,
    ADD, ICON,
    on(f) { listeners.add(f); return () => listeners.delete(f); },
    emit(type, id) { listeners.forEach((f) => { try { f(type, id); } catch (e) { setTimeout(() => { throw e; }); } }); },
    reset() { E.cols = {}; E.ready = false; E.etag = null; },
    anyDirty() { return Object.keys(E.cols).some((k) => E.cols[k].ops.length); },
    dirtyCount() { return Object.keys(E.cols).reduce((n, k) => n + E.cols[k].ops.length, 0); },
    load,
    poll,
    save,
    discard,
    push,
    confirmDelete,
    dropDrafts(uid) { A.store.keys(DRAFT + uid + ':').forEach((k) => A.store.del(k)); }
  };

  function draftKey(id) { return DRAFT + (A.auth.user ? A.auth.user.id : 0) + ':' + id; }
  function saveDraft(col) {
    if (!col.ops.length && !(col.lost && col.lost.length)) { A.store.del(draftKey(col.id)); return; }
    A.store.set(draftKey(col.id), {
      v: 1, baseRevision: col.base.revision, at: Date.now(), ops: col.ops, mediaDeletes: col.mediaDeletes,
      pending: col.ops.length && col.pending ? col.pending : null, link: col.ops.length ? col.link : null,
      lost: col.lost && col.lost.length ? col.lost : null
    });
  }
  async function shaOf(blocks) {
    try {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(J(blocks)));
      return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
    } catch (e) { return ''; }
  }
  // the attempt (of those remembered) whose content is exactly the server's head one revision later
  async function landedAttempt(pending, src) {
    if (!Array.isArray(pending) || !pending.length) return null;
    const sha = await shaOf(src.blocks);
    return (sha && pending.find((x) => x && src.revision === x.base + 1 && x.sha === sha && Number.isInteger(x.n))) || null;
  }

  function makeCol(id, src) {
    const col = {
      id, def: S.collection(id), ops: [], errors: null, mediaDeletes: [], remote: null, draft: null, saving: false,
      pending: null, link: null, lost: [],
      ui: { q: '', collapsed: {} }
    };
    setBase(col, src);
    col.work = clone(src.blocks);
    // the long "Before JNU" group starts folded, unless it is the only group (patents today)
    if (col.def.before && lists(col, col.work).some((L) => L.label !== col.def.before && L.list.length)) col.ui.collapsed[col.def.before] = true;
    return col;
  }
  function setBase(col, src) {
    col.base = { revision: src.revision, updatedAt: src.updatedAt, updatedBy: src.updatedBy || null, note: src.note || '', blocks: src.blocks };
    col.baseJson = J(src.blocks);
    col.baseBag = bag(col, src.blocks);
  }
  function bag(col, blocks) {
    const m = new Map();
    lists(col, blocks).forEach((L) => L.list.forEach((it) => { const j = J(it); m.set(j, (m.get(j) || 0) + 1); }));
    return m;
  }

  async function load(force) {
    if (E.loading && !force) return E.loading;
    E.loading = (async () => {
      const r = await api('/api/edit/content');
      E.assets = r.assets || {};
      for (const c of S.COLLECTIONS) {
        // a collection the database does not have yet (the ones added on 2026-12-18, until their first save) starts
        // from the site's data.js at revision 0; its first save creates it (DESIGN 4.13)
        const src = (r.collections && r.collections[c.id]) || staticSrc(c);
        if (!src) continue;
        const col = E.cols[c.id];
        if (!col) { const nc = makeCol(c.id, src); await restoreDraft(nc); E.cols[c.id] = nc; }
        else if (col.base.revision !== src.revision && !col.saving) absorb(col, src);
      }
      E.ready = true;
      E.emit('load');
    })().finally(() => { E.loading = null; });
    return E.loading;
  }
  // the collection's slot in the site's own data.js (loaded by index.html), as revision 0; null when it is not usable
  function staticSrc(c) {
    const page = window.SITE && window.SITE.pages && window.SITE.pages[c.page];
    if (!page || !Array.isArray(page.blocks)) return null;
    const r = S.canonicalize(c.id, S.slotBlocks(c.id, page.blocks));
    return r.errors.length ? null : { revision: 0, updatedAt: 0, updatedBy: null, note: '', blocks: r.blocks };
  }
  // a newer revision arrived: reload silently when there are no local changes, otherwise remember it
  function absorb(col, src) {
    if (!col.ops.length) {
      setBase(col, src);
      col.work = clone(src.blocks);
      col.errors = null; col.remote = null; col.draft = null;
      return 'reloaded';
    }
    col.remote = { by: src.updatedBy, at: src.updatedAt, revision: src.revision };
    return 'remote';
  }
  async function restoreDraft(col) {
    const d = A.store.get(draftKey(col.id));
    if (!d || typeof d !== 'object') return;
    col.lost = Array.isArray(d.lost) ? d.lost.filter((x) => x && typeof x.text === 'string').slice(-20) : [];
    let ops = Array.isArray(d.ops) ? d.ops : [];
    // a save whose answer never came back (tab closed, network): if the server's head is exactly that save, its
    // operations are already in and only the later ones are replayed
    const landed = ops.length ? await landedAttempt(d.pending, col.base) : null;
    if (landed) ops = ops.slice(landed.n);
    if (ops.length) {
      const r = foldOps(col, col.base.blocks, ops);
      col.ops = J(r.work) === col.baseJson ? [] : r.applied;
      col.work = col.ops.length ? r.work : clone(col.base.blocks);
      col.mediaDeletes = col.ops.length && Array.isArray(d.mediaDeletes) ? d.mediaDeletes.filter((p) => typeof p === 'string') : [];
      const lk = d.link;
      col.link = col.ops.length && lk && LINKED[col.id] === lk.other && (lk.side === 'add' || lk.side === 'del') ? { other: lk.other, side: lk.side } : null;
      if (col.ops.length || r.failed.length) {
        col.draft = { at: d.at, rebased: !landed && d.baseRevision !== col.base.revision, landed: !!landed, by: col.base.updatedBy, failed: r.failed.map((op) => opSummary(col, op)) };
      }
    }
    saveDraft(col);
  }
  const LINKED = { students: 'alumni', alumni: 'students' };

  // ------------------------------------------------------------------ structure helpers
  // lists(col, blocks) → [{bi, gi, label, g, list}] in page order (groups, or the single item list of a block).
  // Shapes of DESIGN 4.13: page sections are one list, the blocks themselves; recruit cards are the list `groups` of
  // their block; the selected papers are the items of one unnamed group (label null).
  function lists(col, blocks) {
    const out = [];
    const shape = col.def.shape;
    if (shape === 'blocks') { if (Array.isArray(blocks)) out.push({ bi: 0, gi: null, label: null, g: null, list: blocks }); return out; }
    (blocks || []).forEach((b, bi) => {
      if (shape === 'cards') { if (Array.isArray(b.groups)) out.push({ bi, gi: null, label: null, g: b, list: b.groups }); return; }
      if (Array.isArray(b.groups)) b.groups.forEach((g, gi) => out.push({ bi, gi, label: shape === 'group' ? null : g.label, g, list: Array.isArray(g[col.def.list]) ? g[col.def.list] : [] }));
      else if (Array.isArray(b.items)) out.push({ bi, gi: null, label: col.def.item === 'history' ? b.heading : null, g: b, list: b.items });
    });
    return out;
  }
  function findList(col, blocks, bi, label) {
    return lists(col, blocks).find((L) => (col.def.free ? L.bi === bi : true) && L.label === label) || null;
  }
  // the item an error path points into and the rest of the path (relative to the item), or null
  function itemAtPath(col, blocks, path) {
    let m;
    if (col.def.shape === 'blocks') {
      m = /^\/(\d+)(\/.*)?$/.exec(path);
      return m && blocks[Number(m[1])] !== undefined ? { it: blocks[Number(m[1])], rest: m[2] || '' } : null;
    }
    if (col.def.shape === 'cards') {
      m = /^\/(\d+)\/groups\/(\d+)(\/.*)?$/.exec(path);
      const cb = m && blocks[Number(m[1])];
      const card = cb && Array.isArray(cb.groups) ? cb.groups[Number(m[2])] : undefined;
      return card !== undefined ? { it: card, rest: m[3] || '' } : null;
    }
    m = /^\/(\d+)\/(?:groups\/(\d+)\/(?:members|items)|items)\/(\d+)(\/.*)?$/.exec(path);
    if (!m) return null;
    const b = blocks[Number(m[1])];
    const list = m[2] !== undefined ? b && b.groups && b.groups[Number(m[2])] && b.groups[Number(m[2])][col.def.list] : b && b.items;
    const it = list && list[Number(m[3])];
    return it !== undefined ? { it, rest: m[4] || '' } : null;
  }
  // the path of L.list[i] in the blocks (for errors the editor makes itself)
  function itemPath(col, L, i) {
    if (col.def.shape === 'blocks') return '/' + i;
    if (col.def.shape === 'cards') return '/' + L.bi + '/groups/' + i;
    return (L.gi === null ? '/' + L.bi + '/items/' : '/' + L.bi + '/groups/' + L.gi + '/' + col.def.list + '/') + i;
  }
  function findByKey(col, blocks, key) {
    let n = 0;
    for (const L of lists(col, blocks)) {
      for (let i = 0; i < L.list.length; i++) {
        if (J(L.list[i]) === key.j) { if (n === key.n) return { L, i }; n++; }
      }
    }
    return null;
  }
  function keyAt(col, blocks, L0, i0) {
    const j = J(L0.list[i0]);
    let n = 0;
    for (const L of lists(col, blocks)) {
      for (let i = 0; i < L.list.length; i++) {
        if (L.bi === L0.bi && L.gi === L0.gi && i === i0) return { j, n };
        if (J(L.list[i]) === j) n++;
      }
    }
    return { j, n: 0 };
  }
  function countJ(col, blocks, j) { let n = 0; lists(col, blocks).forEach((L) => L.list.forEach((it) => { if (J(it) === j) n++; })); return n; }
  function insertIdx(col, list, item) {
    const own = S.sortKey(col.id, item);
    if (!own) return list.length;
    for (let i = 0; i < list.length; i++) { const k = S.sortKey(col.id, list[i]); if (k && S.compareKeys(k, own) <= 0) return i; }
    return list.length;
  }
  function newGroupAt(groups, label) {
    if (S.isYearLabel(label)) {
      const y = Number(label);
      for (let i = 0; i < groups.length; i++) { const l = groups[i].label; if (!S.isYearLabel(l) || Number(l) < y) return i; }
    }
    return groups.length;
  }
  function placeGrouped(col, blocks, item, label) {
    const groups = blocks[0].groups;
    let gi;
    if (label) {
      gi = groups.findIndex((g) => g.label === label);
      if (gi < 0) { gi = newGroupAt(groups, label); groups.splice(gi, 0, { label, items: [] }); }
    } else {
      const r = S.groupFor(col.id, item, blocks);
      if (r.index >= 0) gi = r.index;
      else { gi = r.insertAt; groups.splice(gi, 0, { label: r.label, items: [] }); }
    }
    const list = groups[gi].items;
    list.splice(insertIdx(col, list, item), 0, item);
  }
  function placeHistory(col, blocks, item) {
    const r = S.groupFor('history', item, blocks);
    let bi = r.index;
    if (bi < 0) { bi = r.insertAt; blocks.splice(bi, 0, { type: col.def.type, heading: r.label, kind: col.def.kind, items: [] }); }
    const list = blocks[bi].items;
    list.splice(insertIdx(col, list, item), 0, item);
  }
  // after an item left L: drop an emptied year group (DESIGN 4.6.2) or an emptied history block (4.10)
  function afterRemove(col, blocks, L) {
    if (L.list.length) return;
    if (col.def.item === 'history') { const bi = blocks.indexOf(L.g); if (bi >= 0) blocks.splice(bi, 1); return; }
    if (col.def.grouping === 'year' && S.isYearLabel(L.label)) {
      const groups = blocks[0].groups, gi = groups.indexOf(L.g);
      if (gi >= 0) groups.splice(gi, 1);
    }
  }
  function fixEmpty(col, blocks) {
    if (col.def.shape === 'cards' || col.def.shape === 'blocks') return; // recruit cards and page sections are not groups
    blocks.forEach((b) => {
      if (!Array.isArray(b.groups)) return;
      b.groups.forEach((g) => {
        const list = g[col.def.list];
        if (Array.isArray(list) && list.length) delete g.empty; else if (g.empty !== true) g.empty = true;
      });
    });
  }
  function labelExists(col, blocks, label) { return lists(col, blocks).some((L) => L.gi !== null && L.label === label); }

  // ------------------------------------------------------------------ operations
  function applyOp(col, blocks, op) {
    const kind = col.def.item;
    let f, item;
    switch (op.t) {
      case 'add':
        item = clone(op.item);
        if (col.def.free) { // named groups (students, alumni, equipment): the chosen group, at its end
          let L = op.to ? findList(col, blocks, op.to.bi, op.to.label) : null;
          if (!L) L = lists(col, blocks)[0];
          if (!L) return false;
          L.list.push(item);
          return true;
        }
        if (kind === 'notice') { blocks[0].items.splice(0, 0, item); return true; }
        if (kind === 'event') { const list = blocks[0].items; list.splice(insertIdx(col, list, item), 0, item); return true; }
        if (kind === 'history') { placeHistory(col, blocks, item); return true; }
        if (col.def.shape !== 'groups') { // one list (topics, recruit cards, selected papers, page sections): at its end
          const L1 = lists(col, blocks)[0];
          if (!L1) return false;
          L1.list.push(item);
          return true;
        }
        placeGrouped(col, blocks, item, op.to && op.to.label);
        return true;
      case 'edit':
        f = findByKey(col, blocks, op.key);
        if (!f) return false;
        item = clone(op.item);
        if (col.def.free && op.to && (op.to.bi !== f.L.bi || op.to.label !== f.L.label)) {
          const dest = findList(col, blocks, op.to.bi, op.to.label);
          if (dest) { f.L.list.splice(f.i, 1); dest.list.push(item); return true; }
        }
        if (kind === 'history') {
          const y = S.yearOf('history', item);
          if (y !== null && String(y) !== f.L.label) { f.L.list.splice(f.i, 1); afterRemove(col, blocks, f.L); placeHistory(col, blocks, item); return true; }
        }
        if (col.def.grouping === 'year' && op.to && op.to.label && op.to.label !== f.L.label) {
          f.L.list.splice(f.i, 1); afterRemove(col, blocks, f.L);
          placeGrouped(col, blocks, item, op.to.label);
          return true;
        }
        f.L.list[f.i] = item;
        return true;
      case 'del':
        f = findByKey(col, blocks, op.key);
        if (!f) return false;
        f.L.list.splice(f.i, 1);
        afterRemove(col, blocks, f.L);
        return true;
      case 'move': {
        f = findByKey(col, blocks, op.key);
        if (!f) return false;
        const it = f.L.list.splice(f.i, 1)[0];
        let dest = findList(col, blocks, op.to.bi, op.to.label);
        if (!dest) dest = f.L;
        // page sections: nothing goes above the profile (it stays first, DESIGN 4.13)
        const lo = col.def.first && col.def.shape === 'blocks' && it && it.type !== col.def.first ? Math.min(1, dest.list.length) : 0;
        dest.list.splice(Math.max(lo, Math.min(op.to.i, dest.list.length)), 0, it);
        if (dest !== f.L) afterRemove(col, blocks, f.L);
        return true;
      }
      case 'gadd': {
        if (labelExists(col, blocks, op.label)) return false;
        const b = blocks[op.bi];
        if (!b || !Array.isArray(b.groups)) return false;
        const g = { label: op.label };
        g[col.def.list] = [];
        b.groups.splice(Math.max(0, Math.min(op.index, b.groups.length)), 0, g);
        return true;
      }
      case 'gren': {
        const L = findList(col, blocks, op.bi, op.from);
        if (!L || labelExists(col, blocks, op.to)) return false;
        L.g.label = op.to;
        return true;
      }
      case 'gmove': {
        const L = findList(col, blocks, op.bi, op.label);
        if (!L) return false;
        const groups = blocks[L.bi].groups;
        const g = groups.splice(L.gi, 1)[0];
        groups.splice(Math.max(0, Math.min(op.index, groups.length)), 0, g);
        return true;
      }
      case 'gdel': {
        const L = findList(col, blocks, op.bi, op.label);
        if (!L || L.list.length) return false;
        blocks[L.bi].groups.splice(L.gi, 1);
        return true;
      }
      default:
        return false;
    }
  }
  function foldOps(col, baseBlocks, ops) {
    const work = clone(baseBlocks);
    const applied = [], failed = [];
    ops.forEach((op) => {
      let ok = false;
      try { ok = applyOp(col, work, op); } catch (e) { ok = false; }
      (ok ? applied : failed).push(op);
      fixEmpty(col, work);
    });
    return { work, applied, failed };
  }
  // Merge the new op into an earlier one when that gives exactly the same working copy (fewer, clearer changes).
  function merged(col, op) {
    const ops = col.ops;
    if (op.t !== 'edit' && op.t !== 'del' && op.t !== 'move') return null;
    if (countJ(col, col.work, op.key.j) !== 1) return null;
    if (op.t === 'edit' && countJ(col, col.work, J(op.item)) !== 0) return null;
    for (let i = ops.length - 1; i >= 0; i--) {
      const p = ops[i];
      const produced = (p.t === 'add' || p.t === 'edit') && J(p.item) === op.key.j;
      if (op.t === 'move' && p.t === 'move' && p.key.j === op.key.j) {
        const out = ops.slice(); out.splice(i, 1); out.push(op); return out;
      }
      if (!produced) continue;
      const out = ops.slice();
      const later = (fn) => { for (let k = i + 1; k < out.length; k++) if (out[k].key && out[k].key.j === op.key.j) fn(k); };
      if (op.t === 'edit') {
        const q = clone(p);
        q.item = op.item;
        if (op.to) q.to = op.to;
        if (p.t === 'edit' && J(q.item) === p.key.j && !q.to) out.splice(i, 1);
        else out[i] = q;
        const nj = J(op.item);
        later((k) => { out[k] = clone(out[k]); out[k].key = { j: nj, n: 0 }; });
        return out;
      }
      if (op.t === 'del') {
        const drop = [];
        later((k) => drop.push(k));
        if (p.t === 'add') out.splice(i, 1, null);
        else out[i] = { t: 'del', key: p.key };
        drop.forEach((k) => { out[k] = null; });
        return out.filter(Boolean);
      }
      return null; // move after add/edit: keep both
    }
    return null;
  }
  function push(col, op, extra) {
    if ((op.t === 'add' || op.t === 'edit') && op.item !== undefined) {
      const k = S.canonItem(col.id, op.item);
      if (k !== null) op = Object.assign({}, op, { item: k });
    }
    const plain = col.ops.concat([op]);
    const truth = foldOps(col, col.base.blocks, plain);
    let ops = truth.applied, work = truth.work;
    // while a save is on its way its operations are sent as they are: nothing merges into them and nothing collapses
    const m = col.saving ? null : merged(col, op);
    if (m) {
      const r = foldOps(col, col.base.blocks, m);
      if (!r.failed.length && J(r.work) === J(truth.work)) { ops = r.applied; work = r.work; }
    }
    col.ops = ops;
    col.work = work;
    if (!col.saving && J(col.work) === col.baseJson) { col.ops = []; col.work = clone(col.base.blocks); }
    if (extra && extra.mediaDelete) extra.mediaDelete.forEach((p) => { if (col.mediaDeletes.indexOf(p) < 0) col.mediaDeletes.push(p); });
    if (!col.ops.length) { col.mediaDeletes = []; col.link = null; }
    col.draft = null;
    saveDraft(col);
    E.emit('change', col.id);
    return truth.failed.length === 0;
  }

  // ------------------------------------------------------------------ summaries and notes
  function summary(col, item) {
    if (item === null || item === undefined) return '';
    switch (col.def.item) {
      case 'member': return [item.nameKo, item.nameEn].filter(Boolean).join(' · ');
      case 'event': return item.title || '';
      case 'notice': return String(item);
      case 'paper': case 'conference': case 'patent': return (item.parts && item.parts.title) || item.text || '';
      case 'project': return item.titleKo || item.titleEn || '';
      case 'history': return (item.date ? item.date + ' ' : '') + (item.text || '');
      case 'equipment': return item.name || '';
      case 'topic': return item.title || '';
      case 'recruit': return [item.lang ? String(item.lang).toUpperCase() : '', item.title].filter(Boolean).join(' · ');
      case 'section': return sectionName(item);
      default: return '';
    }
  }
  function sectionName(b) {
    if (!b || typeof b !== 'object') return '';
    if (b.type === 'profile') return '프로필 · ' + (b.name || '');
    if (b.type === 'contact') return '연락처 · ' + (b.heading || '');
    return b.heading || S.SECTION_KO[b.type] || '';
  }
  const short = (s, n) => { const a = Array.from(String(s)); return a.length > (n || 48) ? a.slice(0, n || 48).join('') + '…' : a.join(''); };
  function opSummary(col, op) {
    const verb = { add: '추가', edit: '수정', del: '삭제', move: '순서 변경', gadd: '그룹 추가', gren: '그룹 이름 변경', gmove: '그룹 순서 변경', gdel: '그룹 삭제' }[op.t] || '변경';
    let what = '';
    try {
      if (op.t === 'add') what = summary(col, op.item);
      else if (op.key) what = summary(col, JSON.parse(op.key.j));
      else what = op.label || op.from || '';
    } catch (e) { what = ''; }
    return verb + ': ' + short(what, 60);
  }
  function noteFor(col) {
    const c = { add: 0, edit: 0, del: 0, move: 0, group: 0 };
    col.ops.forEach((op) => { if (op.t in c) c[op.t]++; else c.group++; });
    const parts = [];
    if (c.add) parts.push(c.add + '개 추가');
    if (c.edit) parts.push(c.edit + '개 수정');
    if (c.del) parts.push(c.del + '개 삭제');
    if (c.move) parts.push('순서 변경');
    if (c.group) parts.push('그룹 변경');
    return (A.NOUN[col.id] + ' ' + parts.join(' · ')).slice(0, S.LIMITS.noteMax);
  }
  E.noteFor = noteFor;
  E.summary = summary;
  // every text of an item on one line (for the changes that could not be replayed)
  function detail(col, item) {
    if (item === null || item === undefined) return '';
    if (typeof item === 'string') return item;
    const out = [];
    (function walk(v) {
      if (typeof v === 'string') out.push(v);
      else if (typeof v === 'number') out.push(String(v));
      else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') Object.keys(v).forEach((k) => { if (k !== 'photo' && k !== 'image' && k !== 'parts') walk(v[k]); });
    }(item));
    return out.join(' · ');
  }

  // ------------------------------------------------------------------ errors from canonicalize / 400 invalid_content
  function setErrors(col, errors, blocks) {
    const byItem = new Map();
    const general = [];
    errors.forEach((e) => {
      const msg = A.yo(e.message);
      const hit = itemAtPath(col, blocks, e.path || '');
      if (!hit) { general.push(msg); return; }
      const j = J(hit.it);
      if (!byItem.has(j)) byItem.set(j, []);
      byItem.get(j).push({ path: hit.rest, message: msg });
    });
    col.errors = { byItem, general, count: byItem.size + general.length };
  }

  // ------------------------------------------------------------------ save, discard, conflict
  function savedToast(col, text, rest) {
    const extra = rest ? ' 저장하는 동안 고친 ' + rest + '개는 아직 저장 전이에요.' : '';
    if (A.LIVE) toast(text + ' 사이트에 바로 반영돼요.' + extra, { kind: 'ok', action: { label: '사이트에서 보기', run: () => window.open(A.siteUrl(col.def.route), '_blank', 'noopener') } });
    else toast(text + ' 공개 홈페이지는 아직 이 서버를 읽지 않아서 바로 바뀌지는 않아요.' + extra, { kind: 'ok', timeout: 8000 });
    A.announce(text);
  }
  // save(id): one collection, or both lists of a person moved between 재학생 and 졸업생 (the list that gains the
  // person first, so a failure in between never leaves them on neither page)
  async function save(id) {
    const col = E.cols[id];
    if (!col || !col.ops.length || col.saving) return false;
    const p = col.link && E.cols[col.link.other];
    const partner = p && p.ops.length && p.link && p.link.other === id ? p : null;
    if (!partner) return saveOne(col);
    if (partner.saving) { toast(subj(partner.def.ko) + ' 저장하는 중이에요. 끝난 뒤에 다시 저장해 주세요.'); return false; }
    const first = col.link.side === 'del' ? partner : col, second = first === col ? partner : col;
    const open = (c) => ({ label: c.def.ko + ' 열기', run: () => { location.hash = '#/c/' + c.id; } });
    if (!(await saveOne(first, { quiet: true }))) {
      if (first !== col) toast(subj(first.def.ko) + ' 먼저 저장하지 못해서 ' + subj(col.def.ko) + ' 저장하지 않았어요. ' + first.def.ko + ' 목록을 확인해 주세요.', { kind: 'error', timeout: 12000, action: open(first) });
      return false;
    }
    if (!(await saveOne(second, { quiet: true }))) {
      toast(first.def.ko + ' 목록은 저장했지만 ' + second.def.ko + ' 목록은 저장하지 못했어요. ' + second.def.ko + ' 목록을 다시 저장해 주세요 (그 전까지는 옮긴 사람이 두 목록에 모두 보여요).',
        { kind: 'error', timeout: 0, action: second === col ? { label: '다시 저장', run: () => save(col.id) } : open(second) });
      return false;
    }
    savedToast(col, '재학생 · 졸업생 목록을 함께 저장했어요.', col.ops.length + partner.ops.length);
    return true;
  }
  async function saveOne(col, o) {
    o = o || {};
    const id = col.id;
    if (!col.ops.length || col.saving) return !col.ops.length;
    const c = S.canonicalize(id, col.work);
    if (c.errors.length) {
      setErrors(col, c.errors, col.work);
      E.emit('change', id);
      toast('고칠 곳이 ' + col.errors.count + '개 있어요. 빨간 점이 있는 항목을 확인해 주세요.', { kind: 'error' });
      return false;
    }
    // what is being sent: the first n operations; changes made meanwhile stay queued after them
    const n = col.ops.length, sentDeletes = col.mediaDeletes.slice(), baseRevision = col.base.revision;
    const note = noteFor(col);
    col.saving = true;
    E.emit('saving', id);
    let attempt = null;
    try {
      attempt = { base: baseRevision, sha: await shaOf(c.blocks), n };
      col.pending = (col.pending || []).filter((x) => x.base === baseRevision).slice(-4).concat([attempt]);
      saveDraft(col);
      const r = await api('/api/content/' + id, { method: 'PUT', body: { baseRevision, blocks: c.blocks, note } });
      const me = A.auth.user;
      const rest = col.ops.slice(n);
      setBase(col, { revision: r.revision, updatedAt: r.updatedAt || time.now(), updatedBy: r.changed === false ? col.base.updatedBy : { id: me.id, login: me.login, name: me.name }, note, blocks: c.blocks });
      const re = foldOps(col, c.blocks, rest);
      col.ops = J(re.work) === col.baseJson ? [] : re.applied;
      col.work = col.ops.length ? re.work : clone(c.blocks);
      col.errors = null; col.remote = null; col.draft = null; col.pending = null; col.link = null;
      col.mediaDeletes = col.ops.length ? col.mediaDeletes.filter((x) => sentDeletes.indexOf(x) < 0) : [];
      if (re.failed.length) col.lost = col.lost.concat(re.failed.map((op) => lostEntry(col, op, null, null))).slice(-20);
      saveDraft(col);
      E.emit('change', id);
      if (!o.quiet) savedToast(col, '저장했어요.', col.ops.length);
      for (const x of sentDeletes) {
        try { await api('/api/admin/media/' + x.replace(/^media\//, ''), { method: 'DELETE' }); }
        catch (e) { if (e.code !== 'no_media') toast('사진을 서버에서 지우지 못했어요. ' + errMsg(e), { kind: 'error' }); }
      }
      return true;
    } catch (e) {
      // only a lost answer (network, 5xx) may have saved; anything else certainly did not
      const uncertain = e.code === 'network' || e.status >= 500;
      if (attempt && !uncertain && col.pending) {
        col.pending = col.pending.filter((x) => x !== attempt);
        if (!col.pending.length) col.pending = null;
        saveDraft(col);
      }
      if (e.code === 'conflict') { col.saving = false; E.emit('saved', id); await rebase(col); return false; } // the save bar is idle while the dialog explains
      if (e.code === 'invalid_content') {
        setErrors(col, (e.data && e.data.errors) || [], c.blocks);
        E.emit('change', id);
        toast('고칠 곳이 ' + col.errors.count + '개 있어요. 빨간 점이 있는 항목을 확인해 주세요.', { kind: 'error' });
        return false;
      }
      if (e.code === 'unknown_media') {
        const paths = (e.data && e.data.paths) || [];
        const errs = [];
        lists(col, c.blocks).forEach((L) => L.list.forEach((it, i) => {
          if (it && (paths.indexOf(it.photo) >= 0 || paths.indexOf(it.image) >= 0)) {
            const pth = itemPath(col, L, i) + (it.photo ? '/photo' : '/image');
            errs.push({ path: pth, message: '서버에 없는 사진이에요. 사진을 다시 올려 주세요.' });
          }
        }));
        setErrors(col, errs.length ? errs : [{ path: '', message: A.MSG.unknown_media }], c.blocks);
        E.emit('change', id);
        toast(A.MSG.unknown_media, { kind: 'error' });
        return false;
      }
      const retry = { label: '다시 시도', run: () => save(id) };
      if (e.code === 'network') toast(errMsg(e) + ' 변경 사항은 이 기기에 그대로 있어요.', { kind: 'error', action: retry, timeout: 0 });
      else toast(errMsg(e), { kind: 'error', action: retry, timeout: 10000 });
      return false;
    } finally {
      col.saving = false;
      E.emit('saved', id);
    }
  }
  // a change that could not be replayed on newer content: kept with my version until the person closes the notice.
  // key: the item now at the place the edited one had (when there is one), so "내 내용으로 다시 열기" can edit it.
  function lostEntry(col, op, oldBase, newBase) {
    const x = { t: op.t, text: opSummary(col, op), at: Date.now() };
    if (op.t === 'edit' || op.t === 'add') { x.mine = op.item; x.mineText = short(detail(col, op.item), 160); }
    if (op.t === 'edit' && oldBase && newBase) {
      const f = findByKey(col, oldBase, op.key);
      const L2 = f && findList(col, newBase, f.L.bi, f.L.label);
      const cand = L2 ? L2.list[f.i] : undefined;
      if (cand !== undefined && J(cand) !== J(op.item)) { x.key = { j: J(cand), n: 0 }; x.theirsText = short(detail(col, cand), 160); }
    }
    return x;
  }
  async function rebase(col) {
    let r;
    try { r = await api('/api/edit/content'); } catch (e) { toast(errMsg(e), { kind: 'error' }); return; }
    S.COLLECTIONS.forEach((c) => {
      const o = E.cols[c.id], src = r.collections && r.collections[c.id];
      if (o && src && o !== col && !o.saving && o.base.revision !== src.revision) absorb(o, src);
    });
    const src = r.collections && r.collections[col.id];
    if (!src) return;
    // my own earlier save may be the newer revision (its answer was lost): then only the later changes are replayed
    const landed = await landedAttempt(col.pending, src);
    const ops = landed ? col.ops.slice(landed.n) : col.ops;
    const oldBase = col.base.blocks;
    const res = foldOps(col, src.blocks, ops);
    setBase(col, src);
    col.pending = null;
    col.ops = J(res.work) === col.baseJson ? [] : res.applied;
    col.work = col.ops.length ? res.work : clone(src.blocks);
    if (!col.ops.length) { col.mediaDeletes = []; col.link = null; }
    col.remote = null; col.errors = null; col.draft = null;
    const lost = res.failed.map((op) => lostEntry(col, op, oldBase, src.blocks));
    col.lost = col.lost.concat(lost).slice(-20);
    saveDraft(col);
    E.emit('change', col.id);
    if (landed && !lost.length) {
      toast(col.ops.length ? '지난번 저장은 이미 서버에 들어가 있었어요. 그 뒤에 고친 ' + col.ops.length + '개만 남겨 두었어요.' : '지난번 저장은 이미 서버에 들어가 있었어요.', { kind: 'ok' });
      return;
    }
    const head = savedBy(src.updatedBy) + ' ' + time.md(src.updatedAt) + '에 ' + subj(col.def.ko) + ' 먼저 저장했어요.';
    const body = [];
    if (col.ops.length) body.push(head + ' 그 최신 내용에 내 변경 ' + col.ops.length + '개를 다시 적용했어요. 확인한 뒤 다시 저장해 주세요.');
    else if (lost.length) body.push(head + ' 내 변경은 최신 내용에 다시 적용하지 못했어요.');
    else body.push(head + ' 내 변경은 이미 그 내용에 들어 있어서 더 저장할 것이 없어요.');
    if (lost.length) {
      body.push(h('div', null, h('p', { style: { marginBottom: '8px' } }, '같은 항목이 먼저 바뀌거나 지워져서 적용하지 못한 변경 ' + lost.length + '개 (목록 위 안내에도 남겨 둘게요):'),
        h('ul', { class: 'difflist' }, lost.map((x) => h('li', null, x.text,
          x.mineText ? h('span', { class: 'difflist__sub' }, '내 내용: ' + x.mineText) : null,
          x.theirsText ? h('span', { class: 'difflist__sub' }, '지금 그 자리: ' + x.theirsText) : null)))));
    }
    const actions = [{ label: '확인', value: true, kind: 'primary' }];
    if (lost.some((x) => x.key)) actions.unshift({ label: '내 내용으로 다시 열기', value: 'reopen', kind: 'secondary' });
    const v = await A.dialog({ title: '다른 곳에서 먼저 저장했어요', body, actions, dismiss: true, wide: lost.length > 0 });
    if (v === 'reopen') E.emit('reopen', col.id);
  }
  function resetCol(col) {
    col.ops = []; col.work = clone(col.base.blocks); col.errors = null; col.mediaDeletes = []; col.draft = null; col.pending = null; col.link = null;
    saveDraft(col);
    E.emit('change', col.id);
  }
  async function discard(id) {
    const col = E.cols[id];
    if (!col || !col.ops.length || col.saving) return;
    const p = col.link && E.cols[col.link.other];
    const partner = p && p.ops.length && !p.saving && p.link && p.link.other === id ? p : null;
    let both = false;
    if (partner) {
      const v = await A.dialog({
        title: '변경 ' + col.ops.length + '개를 모두 취소할까요?', role: 'alertdialog', dismiss: false,
        body: ['마지막으로 저장한 상태로 돌아가요.', (col.link.side === 'del' ? '이 목록에서 ‘' + partner.def.ko + '’ 목록으로 옮긴 사람이 있어요.' : '‘' + partner.def.ko + '’ 목록에서 이 목록으로 옮겨 온 사람이 있어요.') +
          ' 두 목록을 함께 취소하면 옮기기 전으로 돌아가요.'],
        actions: [{ label: '계속 편집', value: false }, { label: '이 목록만 취소', value: 'one' }, { label: '두 목록 모두 취소', value: 'both', kind: 'danger' }], initialIndex: 0
      });
      if (!v) return;
      both = v === 'both';
    } else {
      const ok = await A.confirm({ title: '변경 ' + col.ops.length + '개를 모두 취소할까요?', body: '마지막으로 저장한 상태로 돌아가요.', ok: '변경 취소', cancel: '계속 편집', danger: true, focusCancel: true });
      if (!ok) return;
    }
    resetCol(col);
    if (both) resetCol(partner);
    else if (partner) { partner.link = null; saveDraft(partner); }
    toast(both ? '두 목록의 변경을 모두 취소했어요.' : '변경을 모두 취소했어요.');
  }
  // SCHEMA_COMPAT 1 only: the deletion would leave the home page reel without its project picture (S.projectsDoorOk).
  // Since compat 2 the site falls back to another project picture or an equipment photo, so nothing is blocked.
  function doorBreaks(col, item) {
    if (S.SCHEMA_COMPAT !== 1 || col.def.item !== 'project') return false;
    const w = clone(col.work), j = J(item);
    lists(col, w).some((L) => {
      const k = L.list.findIndex((it) => J(it) === j);
      if (k < 0) return false;
      L.list.splice(k, 1);
      afterRemove(col, w, L);
      return true;
    });
    return !S.projectsDoorOk(w);
  }
  async function confirmDelete(col, item) {
    if (col.def.item === 'event' && S.LIMITS.eventsMin > 0 && countAll(col) <= S.LIMITS.eventsMin) {   // SCHEMA_COMPAT 1 only
      await A.dialog({ title: '이 이벤트는 지금 지울 수 없어요', body: '이벤트는 ' + S.LIMITS.eventsMin + '개 이상 있어야 해요 (홈 화면 사진 묶음에 쓰여요). 새 이벤트를 먼저 추가해 주세요.', actions: [{ label: '확인', value: true, kind: 'primary' }], dismiss: true });
      return false;
    }
    if (doorBreaks(col, item)) {
      await A.dialog({ title: '이 과제는 지금 지울 수 없어요', body: ['이 과제의 그림이 홈 화면 사진 묶음에 쓰여요.', '맨 위 과제에 대표 그림을 먼저 넣은 뒤 지워 주세요.'], actions: [{ label: '확인', value: true, kind: 'primary' }], dismiss: true });
      return false;
    }
    // (no home-page note for the project_0 picture any more: the home photo bento was removed on 2026-12-18)
    const body = ['‘' + short(summary(col, item), 70) + '’ · 저장하기 전에는 되살릴 수 있어요.'];
    return A.confirm({ title: '이 항목을 삭제할까요?', body, ok: '삭제', danger: true });
  }
  function countAll(col) { return lists(col, col.work).reduce((n, L) => n + L.list.length, 0); }

  // others' saves: cheap public GET with If-None-Match (DESIGN 7.7)
  let lastPoll = 0;
  async function poll(force) {
    if (!E.ready || !A.auth.session || A.net.offline) return;
    if (!force && (document.hidden || Date.now() - lastPoll < 15000)) return;
    lastPoll = Date.now();
    try {
      const r = await api('/api/content', { auth: false, headers: E.etag ? { 'if-none-match': E.etag } : {} });
      if (r.status === 304) return;
      E.etag = r.etag || r._etag || null;
      const changed = S.COLLECTIONS.filter((c) => {
        const pc = r.collections && r.collections[c.id], col = E.cols[c.id];
        return pc && col && !col.saving && pc.revision !== col.base.revision && !(col.remote && col.remote.revision === pc.revision);
      }).map((c) => c.id);
      if (!changed.length) return;
      const ed = await api('/api/edit/content');
      let silent = 0;
      changed.forEach((id) => { const src = ed.collections && ed.collections[id], col = E.cols[id]; if (src && col && !col.saving && col.base.revision !== src.revision && absorb(col, src) === 'reloaded') silent++; });
      E.emit('change');
      if (silent) toast('다른 곳에서 저장한 최신 내용을 불러왔어요.');
    } catch (e) { /* quiet: the next poll tries again */ }
  }
  window.addEventListener('focus', () => poll());
  setInterval(() => poll(), 5 * 60 * 1000);
  window.addEventListener('beforeunload', (e) => { if (E.anyDirty()) { e.preventDefault(); e.returnValue = ''; } });

  // ------------------------------------------------------------------ row content
  function thumb(kind, path, fb) { // fb: {text} (an initial) or {icon}
    const cls = 'row__thumb' + (kind === 'event' ? ' row__thumb--event' : kind === 'project' ? ' row__thumb--project' : '');
    if (path) return h('img', { class: cls, src: A.imgUrl(path), alt: '', loading: 'lazy', decoding: 'async' });
    return h('span', { class: cls + ' row__thumb--empty', 'aria-hidden': 'true' }, fb && fb.text ? fb.text : icon((fb && fb.icon) || 'image'));
  }
  function isOngoing(period) {
    const m = /-(\d{4})\.(\d{2})\.$/.exec(period || '');
    if (!m) return false;
    const now = time.kstParts();
    return Number(m[1]) * 12 + Number(m[2]) >= now.y * 12 + now.m;
  }
  function rowContent(col, item, q) {
    const H = (t) => A.highlight(t, q);
    const meta = (bits) => h('span', { class: 'row__meta' }, bits.filter(Boolean));
    switch (col.def.item) {
      case 'member':
        return [thumb('member', item.photo, { text: A.initial(item.nameKo || item.nameEn) }),
          h('span', { class: 'row__text' },
            h('span', { class: 'row__primary' }, H(item.nameKo || item.nameEn || ''), item.nameKo && item.nameEn ? h('span', { class: 'sub' }, ' · ', H(item.nameEn)) : null),
            h('span', { class: 'row__secondary' }, H([item.period, (item.lines || [])[0]].filter(Boolean).join(' · ') || '소개 없음')))];
      case 'event':
        return [thumb('event', item.image, { icon: 'camera' }),
          h('span', { class: 'row__text' }, h('span', { class: 'row__primary' }, H(item.title || '')),
            h('span', { class: 'row__secondary' }, H([item.date, item.text].filter(Boolean).join(' · '))))];
      case 'notice': {
        const m = RECRUIT_RE.exec(item);
        return [h('span', { class: 'row__text' }, h('span', { class: 'row__primary' }, H(item)),
          meta([m ? A.badge('모집 시기 강조: ' + m[0], 'ok') : null, h('span', null, A.cpLen(item) + '자')]))];
      }
      case 'paper': {
        const mode = S.splitCitation('paper', item).mode;
        return [h('span', { class: 'row__text' }, h('span', { class: 'row__primary' }, H((item.parts && item.parts.title) || item.text)),
          h('span', { class: 'row__secondary' }, H((item.parts && item.parts.authors) || '')),
          meta([item.parts && item.parts.venue ? h('span', null, H(item.parts.venue)) : null, h('span', null, String(item.year || '')), item.date ? h('span', null, item.date) : null,
            item.doi ? A.badge('DOI', 'accent') : null, mode === 'manual' ? A.badge('직접 입력한 서지', 'outline') : null]))];
      }
      case 'patent':
        return [h('span', { class: 'row__text' }, h('span', { class: 'row__primary' }, H((item.parts && item.parts.title) || item.text)),
          h('span', { class: 'row__secondary' }, H((item.parts && item.parts.inventors) || '')),
          meta([h('span', null, H(item.number || '')), h('span', null, item.date || ''), item.related && item.related.length ? A.badge('관련 특허 ' + item.related.length + '건', 'outline') : null]))];
      case 'conference': {
        const mode = S.splitCitation('conference', item).mode;
        return [h('span', { class: 'row__text' }, h('span', { class: 'row__primary' }, H((item.parts && item.parts.title) || item.text)),
          h('span', { class: 'row__secondary' }, H((item.parts && item.parts.authors) || '')),
          meta([h('span', null, H((item.parts && item.parts.event) || '')), item.code ? h('span', { class: 'mono' }, H(item.code)) : null, mode === 'manual' ? A.badge('직접 입력한 서지', 'outline') : null]))];
      }
      case 'project':
        return [thumb('project', item.image, { icon: 'flask' }),
          h('span', { class: 'row__text' }, h('span', { class: 'row__primary' }, H(item.titleKo || '')),
            h('span', { class: 'row__secondary' }, H([item.role, item.funder].filter(Boolean).join(' · '))),
            meta([h('span', { class: 'mono' }, item.period || ''), isOngoing(item.period) ? A.badge('진행 중', 'ok') : null]))];
      case 'history':
        return [h('span', { class: 'row__text' }, h('span', { class: 'row__primary' }, h('span', { class: 'date' }, item.date || ''), H(item.text || '')))];
      case 'equipment':
        return [thumb('project', item.image, { icon: 'wrench' }),
          h('span', { class: 'row__text' }, h('span', { class: 'row__primary' }, H(item.name || '')),
            h('span', { class: 'row__secondary' }, H([item.model, (item.specs || []).join(' · ')].filter(Boolean).join(' · ') || '모델 · 사양 없음')))];
      case 'topic':
        return [thumb('project', item.image, { icon: 'layers' }),
          h('span', { class: 'row__text' }, h('span', { class: 'row__primary' }, H(item.title || '')),
            h('span', { class: 'row__secondary' }, H((item.bullets || []).join(' · '))),
            meta([A.badge(ACCENT_KO[item.accent] || String(item.accent || ''), 'outline')]))];
      case 'recruit':
        return [h('span', { class: 'row__text' }, h('span', { class: 'row__primary' }, H(item.title || '')),
          h('span', { class: 'row__secondary' }, H(short((item.paragraphs || [])[0] || '', 90))),
          meta([A.badge(String(item.lang || '').toUpperCase(), 'outline'), h('span', null, (item.paragraphs || []).length + '문단')]))];
      case 'section':
        return sectionRow(item, H, meta);
      default:
        return [];
    }
  }
  // a page section in the list: what it is and a glimpse of its content
  function sectionRow(b, H, meta) {
    const text = (primary, secondary, bits) => h('span', { class: 'row__text' }, h('span', { class: 'row__primary' }, H(primary || '')),
      secondary ? h('span', { class: 'row__secondary' }, H(secondary)) : null, bits ? meta(bits) : null);
    const n = (x) => (Array.isArray(x) ? x.length : 0);
    switch (b && b.type) {
      case 'profile':
        return [thumb('member', b.photo, { text: A.initial(b.name || '') }),
          text(b.name, [b.degree, b.position].filter(Boolean).join(' · '), [A.badge('프로필', 'accent'), h('span', null, '연락 정보 ' + n(b.fields) + '개 · 링크 ' + n(b.links) + '개')])];
      case 'timeline':
        return [text(b.heading, short(((b.items || [])[0] || {}).text || '', 80), [A.badge('기간 목록', 'outline'), h('span', null, n(b.items) + '개 항목')])];
      case 'list':
        return [text(b.heading, short((b.items || [])[0] || '', 80), [A.badge('목록', 'outline'), h('span', null, n(b.items) + '개 항목')])];
      case 'text':
        return [text(b.heading, n(b.paragraphs) ? short(b.paragraphs[0], 110) : '아직 내용이 없어요 (사이트에는 ‘아직 등록된 내용이 없습니다.’로 보여요)', [h('span', null, n(b.paragraphs) + '문단')])];
      case 'contact':
        return [text(b.heading, [(b.person || {}).email, (b.person || {}).phone].filter(Boolean).join(' · '), [h('span', null, '캠퍼스 ' + n(b.locations) + '곳')])];
      default:
        return [text((b && (b.heading || b.type)) || '', '', null)];
    }
  }
  function searchText(item) {
    const out = [];
    (function walk(v) {
      if (typeof v === 'string') out.push(v);
      else if (typeof v === 'number') out.push(String(v));
      else if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === 'object') Object.keys(v).forEach((k) => { if (k !== 'photo' && k !== 'image') walk(v[k]); });
    }(item));
    return fold(out.join('\n'));
  }

  // ------------------------------------------------------------------ the collection view
  E.view = function (id, opts) {
    opts = opts || {};
    const col = E.cols[id];
    const def = col.def;
    const readOnly = !!opts.readOnly;
    const blocksOf = () => (readOnly ? opts.blocks : col.work);
    const root = h('div', { class: 'collection' + (readOnly ? ' rev-view' : '') });
    const helpId = A.uid('reorder-help');
    const countEl = h('span', { class: 'page-title__count' });
    const title = h('h1', { class: 'page-title', tabindex: '-1', id: 'page-title' }, opts.title || def.ko, countEl);
    const meta = h('p', { class: 'page-meta' });
    const addBtn = readOnly || !ADD[id] ? null : h('button', { type: 'button', class: 'btn btn--primary', on: { click: () => openAdd() } }, icon('plus'), h('span', null, ADD[id]));
    // page sections whose place is fixed: the profile (first, only one) and a single block (홈 소개글, 연락처)
    const lockedItem = (it) => def.shape === 'blocks' && (!!def.single || (!!def.first && !!it && it.type === def.first));
    const searchInput = h('input', { class: 'search__input', type: 'search', placeholder: '검색 (이름, 제목, 저자 …)', 'aria-label': def.ko + ' 검색', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search' });
    searchInput.value = readOnly ? '' : col.ui.q;
    const clearBtn = h('button', { type: 'button', class: 'search__clear', 'aria-label': '검색어 지우기', hidden: true, on: { click: () => { searchInput.value = ''; onSearch(); searchInput.focus(); } } }, icon('close'));
    const kbd = h('span', { class: 'search__kbd kbd', 'aria-hidden': 'true' }, '/');
    const status = h('span', { class: 'search-status', 'aria-hidden': 'true' });
    const toolbar = h('div', { class: 'toolbar' }, h('div', { class: 'search', role: 'search' }, icon('search', 'search__icon'), searchInput, kbd, clearBtn), status);
    const banners = h('div', { class: 'banners' });
    const listRoot = h('div', { class: 'blocks' });
    const reorderHelp = h('p', { class: 'vh', id: helpId }, 'Space나 Enter로 집고, 위아래 화살표로 옮긴 뒤 Space로 내려놓으세요. Esc는 취소예요.');
    const saveCount = h('span');
    const saveNote = h('span', { class: 'savebar__note' });
    const discardBtn = h('button', { type: 'button', class: 'btn btn--plain', on: { click: () => discard(id) } }, '변경 취소');
    const saveBtn = h('button', { type: 'button', class: 'btn btn--primary', on: { click: () => doSave() } }, '저장');
    const savebar = h('div', { class: 'savebar', role: 'region', 'aria-label': '저장하지 않은 변경', inert: true },
      h('div', { class: 'savebar__text' }, h('div', { class: 'savebar__count' }, h('span', { class: 'dot', 'aria-hidden': 'true' }), saveCount), saveNote),
      h('div', { class: 'savebar__actions' }, discardBtn, saveBtn));
    const actions = addBtn ? [addBtn] : opts.actions || null;
    const head = h('header', { class: 'page-head' }, h('div', { class: 'page-head__titles' }, opts.back || null, title, meta), actions ? h('div', { class: 'page-actions' }, actions) : null);
    A.append(root, head, readOnly ? opts.header || null : null, readOnly ? null : toolbar, banners, listRoot, reorderHelp, readOnly ? null : savebar);
    let pick = null; // keyboard pick-up state
    let drag = null; // pointer drag state

    function q() { return readOnly ? '' : fold(line(searchInput.value)); }
    function onSearch() {
      col.ui.q = searchInput.value;
      clearBtn.hidden = !searchInput.value;
      kbd.hidden = !!searchInput.value;
      renderList();
      announceSearch();
    }
    const announceSearch = A.debounce(() => { if (q()) A.announce(status.textContent); }, 500);
    searchInput.addEventListener('input', onSearch);
    searchInput.addEventListener('keydown', (e) => { if (e.key === 'Escape' && searchInput.value) { e.preventDefault(); e.stopPropagation(); searchInput.value = ''; onSearch(); } });

    function renderHead() {
      const n = lists(col, blocksOf()).reduce((s, L) => s + L.list.length, 0);
      if (!q()) countEl.textContent = n + def.unit; // while searching renderList shows "shown / total"
      clear(meta);
      if (readOnly) { if (opts.meta) A.append(meta, opts.meta); return; }
      const b = col.base;
      const bits = [];
      if (!b.revision) bits.push(h('span', null, '아직 저장한 적 없음 · 지금 사이트에 나오는 내용에서 시작해요'));
      if (b.updatedAt) bits.push(h('span', null, '마지막 저장 ', h('time', { datetime: new Date(b.updatedAt).toISOString(), title: time.full(b.updatedAt) }, time.rel(b.updatedAt))));
      if (b.updatedBy && b.updatedBy.name) bits.push(h('span', null, b.updatedBy.name));
      else if (b.updatedAt) bits.push(h('span', null, '처음 가져온 내용'));
      bits.forEach((x, i) => { if (i) meta.appendChild(h('span', { class: 'page-meta__sep', 'aria-hidden': 'true' }, '·')); meta.appendChild(x); });
    }
    function renderBanners() {
      clear(banners);
      if (readOnly) return;
      if (col.draft && col.ops.length) {
        const d = col.draft;
        const text = ['이 기기에 임시로 보관한 변경이에요.'];
        if (d.landed) text.push('지난번 저장은 서버에 들어가 있었고, 그 뒤에 고친 변경만 남아 있어요.');
        else if (d.rebased) text.push('그사이 ' + savedBy(d.by) + ' 저장한 최신 내용에 다시 적용했어요.');
        banners.appendChild(h('div', { class: 'banner banner--warn', role: 'status' }, icon('info'),
          h('div', { class: 'banner__text' }, h('b', null, '저장하지 않은 변경이 남아 있어요 (' + time.relTime(d.at) + ').'), h('p', null, text.join(' ')),
            d.failed && d.failed.length ? h('ul', { class: 'banner__list' }, d.failed.map((s) => h('li', null, '적용하지 못한 변경 — ' + s))) : null),
          h('div', { class: 'banner__actions' },
            h('button', { type: 'button', class: 'btn btn--secondary btn--sm', on: { click: () => { col.draft = null; renderBanners(); } } }, '이어서 편집'),
            h('button', { type: 'button', class: 'btn btn--danger-text btn--sm', on: { click: () => discard(id) } }, '버리기'))));
      }
      if (col.lost && col.lost.length) {
        banners.appendChild(h('div', { class: 'banner banner--warn', role: 'status' }, icon('alert'),
          h('div', { class: 'banner__text' }, h('b', null, '적용하지 못한 내 변경 ' + col.lost.length + '개'),
            h('p', null, '같은 항목이 다른 곳에서 먼저 바뀌거나 지워졌어요. 필요하면 내 내용으로 다시 고쳐 주세요.'),
            h('ul', { class: 'banner__list' }, col.lost.map((x, k) => h('li', null, x.text,
              x.mineText ? h('span', { class: 'banner__sub' }, '내 내용: ' + x.mineText) : null,
              x.key ? h('button', { type: 'button', class: 'btn btn--ghost btn--sm banner__inline', on: { click: () => reopenLost(k) } }, '내 내용으로 다시 열기') : null)))),
          h('div', { class: 'banner__actions' },
            h('button', { type: 'button', class: 'btn btn--secondary btn--sm', on: { click: () => copyLost() } }, '내용 복사'),
            h('button', { type: 'button', class: 'btn btn--plain btn--sm', on: { click: () => { col.lost = []; saveDraft(col); renderBanners(); } } }, '닫기'))));
      }
      if (col.remote && col.ops.length) {
        banners.appendChild(h('div', { class: 'banner', role: 'status' }, icon('refresh'),
          h('div', { class: 'banner__text' }, h('b', null, savedBy(col.remote.by) + ' ' + subj(def.ko) + ' 저장했어요.'), h('p', null, '저장할 때 내 변경을 최신 내용에 다시 적용할게요.'))));
      }
      if (col.errors && col.errors.count) {
        banners.appendChild(h('div', { class: 'banner banner--bad', role: 'alert' }, icon('alert'),
          h('div', { class: 'banner__text' }, h('b', null, '고칠 곳이 ' + col.errors.count + '개 있어요'),
            col.errors.general.length ? h('ul', { class: 'banner__list' }, col.errors.general.map((g) => h('li', null, g))) : null,
            col.errors.byItem.size ? h('p', null, '빨간 점이 있는 항목을 눌러서 고쳐 주세요.') : null)));
      }
    }
    function renderSavebar() {
      if (readOnly) return;
      const n = col.ops.length;
      const open = n > 0;
      savebar.classList.toggle('is-open', open);
      savebar.inert = !open;
      if (open) savebar.removeAttribute('aria-hidden'); else savebar.setAttribute('aria-hidden', 'true');
      document.getElementById('toasts').classList.toggle('is-raised', open);
      saveCount.textContent = '저장하지 않은 변경 ' + n + '개';
      saveNote.textContent = n ? noteFor(col) : '';
      if (col.saving) { if (!saveBtn.classList.contains('is-busy')) A.busy(saveBtn, true, '저장하는 중…'); }
      else A.busy(saveBtn, false);
      // never blocked by the offline flag: a failed save says so and keeps everything (DESIGN 7.7)
      saveBtn.setAttribute('aria-disabled', col.saving ? 'true' : 'false');
      discardBtn.disabled = col.saving;
      if (col.saving && n) saveNote.textContent = '저장하는 동안에도 계속 고칠 수 있어요. 새 변경은 다음에 저장돼요.';
    }
    async function doSave() {
      if (col.saving) return;
      await save(id);
    }

    // ---- list
    function renderList(focusAfter) {
      clear(listRoot);
      const query = q();
      const blocks = blocksOf();
      const changedBag = readOnly ? opts.compareBag : col.baseBag;
      const added = new Set(readOnly ? [] : col.ops.filter((op) => op.t === 'add').map((op) => J(op.item)));
      let total = 0, shown = 0;
      const all = lists(col, blocks);
      all.forEach((L) => { total += L.list.length; });
      const makeGroup = (L, groupOpts) => {
        const rows = [];
        L.list.forEach((item, i) => {
          if (query && searchText(item).indexOf(query) < 0) return;
          rows.push(rowEl(L, i, item, query, changedBag, added));
        });
        if (query && !rows.length) return null;
        shown += rows.length;
        return groupEl(L, rows, groupOpts || {}, query);
      };
      if (!total && !query) {
        listRoot.appendChild(A.emptyState({ icon: ICON[id], title: '아직 항목이 없어요.', body: readOnly || !ADD[id] ? null : '첫 ' + A.NOUN[id] + ' 항목을 추가해 보세요.',
          action: readOnly || !ADD[id] ? null : h('button', { type: 'button', class: 'btn btn--primary', on: { click: () => openAdd() } }, icon('plus'), '추가') }));
      } else if (def.free) {
        blocks.forEach((b, bi) => {
          const groups = all.filter((L) => L.bi === bi).map((L) => makeGroup(L)).filter(Boolean);
          const n = all.filter((L) => L.bi === bi).reduce((s, L) => s + L.list.length, 0);
          if (query && !groups.length) return;
          const addG = readOnly ? null : h('button', { type: 'button', class: 'btn btn--ghost btn--sm', on: { click: () => addGroup(bi) } }, icon('plus'), '그룹 추가');
          const headEl = def.blocks
            ? h('div', { class: 'block-head' }, h('h2', null, def.blocks[bi].ko, h('span', null, b.heading + ' · ' + n + def.unit)), addG)
            : (addG ? h('div', { class: 'block-head' }, h('span'), addG) : null);
          listRoot.appendChild(h('section', { class: 'block', 'aria-label': def.blocks ? def.blocks[bi].ko : def.ko }, headEl,
            groups.length ? h('div', { class: 'groups' }, groups) : A.emptyState({ icon: 'layers', title: '그룹이 없어요.', body: '‘그룹 추가’로 첫 그룹을 만들어 주세요.', compact: true })));
        });
      } else if (def.shape !== 'groups' && def.shape !== 'history') { // one plain list
        const g = makeGroup(all[0], { plain: true });
        if (g) listRoot.appendChild(h('div', { class: 'groups' }, g));
      } else {
        const groups = all.map((L) => makeGroup(L)).filter(Boolean);
        if (groups.length) listRoot.appendChild(h('div', { class: 'groups' }, groups));
      }
      if (query && !shown) {
        listRoot.appendChild(A.emptyState({ icon: 'search', title: '‘' + line(searchInput.value) + '’에 맞는 항목이 없어요.', body: '다른 낱말로 찾아보세요.', compact: true }));
      }
      status.textContent = query ? (shown ? '검색 결과 ' + shown + '개' : '검색 결과 없음') : '';
      countEl.textContent = query ? shown + ' / ' + total + def.unit : total + def.unit;
      if (focusAfter) focusAfter();
    }
    function groupEl(L, rows, o, query) {
      const isYear = def.grouping === 'year';
      const isHistory = def.item === 'history';
      const collapsible = !readOnly && (isYear || isHistory) && !query;
      const collapsed = collapsible && !!col.ui.collapsed[L.label];
      const ul = h('ul', { class: 'rows', dataset: { bi: String(L.bi), label: L.label === null ? '' : L.label }, 'aria-label': L.label || def.ko });
      rows.forEach((r) => ul.appendChild(r));
      if (!rows.length) ul.appendChild(h('li', { class: 'group__empty' }, icon('info'), '비어 있는 그룹이에요.'));
      const g = h('section', { class: 'group' + (collapsed ? ' is-collapsed' : ''), dataset: { label: L.label === null ? '' : L.label } });
      if (!o.plain) {
        const titleText = h('span', { class: 'group__title-text' }, query ? A.highlight(L.label, query) : L.label);
        const count = h('span', { class: 'group__count' }, L.list.length + def.unit);
        let titleEl;
        if (collapsible) {
          const bodyId = A.uid('grp');
          ul.id = bodyId;
          titleEl = h('h3', { class: 'group__title' }, h('button', { type: 'button', class: 'group__toggle', 'aria-expanded': String(!collapsed), 'aria-controls': bodyId,
            on: { click: () => { col.ui.collapsed[L.label] = !col.ui.collapsed[L.label]; renderList(() => { const b = listRoot.querySelector('.group[data-label="' + cssEsc(L.label) + '"] .group__toggle'); if (b) b.focus(); }); } } },
          icon('chevDown'), titleText), count);
        } else titleEl = h('h3', { class: 'group__title' }, titleText, count);
        const actions = [];
        if (!readOnly && def.free) actions.push(h('button', { type: 'button', class: 'btn btn--plain btn--icon btn--sm', 'aria-label': '‘' + L.label + '’에 ' + A.NOUN[id] + ' 추가', title: '이 그룹에 추가', on: { click: () => openAdd({ bi: L.bi, label: L.label }) } }, icon('plus')));
        if (!readOnly && !isHistory) {
          const more = h('button', { type: 'button', class: 'btn btn--plain btn--icon btn--sm', 'aria-label': '‘' + L.label + '’ 그룹 메뉴', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, icon('more'));
          more.addEventListener('click', () => groupMenu(more, L));
          actions.push(more);
        }
        g.appendChild(h('div', { class: 'group__head' }, titleEl, actions));
      }
      g.appendChild(h('div', { class: 'group__body' }, ul));
      return g;
    }
    function rowEl(L, i, item, query, changedBag, added) {
      const j = J(item);
      const isNew = added.has(j);
      const changed = !isNew && changedBag && !changedBag.has(j);
      const err = !readOnly && col.errors && col.errors.byItem.get(j);
      const sum = short(summary(col, item), 40);
      const cls = ['row', def.item === 'notice' ? 'row--text' : '', def.item === 'history' ? 'row--history' : '',
        readOnly ? (changed ? 'is-only-here' : '') : (isNew ? 'is-new' : changed ? 'is-changed' : ''), err ? 'has-error' : ''].filter(Boolean).join(' ');
      const li = h('li', { class: cls, dataset: { bi: String(L.bi), gi: L.gi === null ? '' : String(L.gi), i: String(i) } });
      const handle = readOnly ? h('span', { class: 'row__handle', 'aria-hidden': 'true' })
        : h('button', { type: 'button', class: 'row__handle', 'aria-label': '‘' + sum + '’ 순서 바꾸기', 'aria-describedby': helpId, disabled: !!query || lockedItem(item),
          title: lockedItem(item) ? '이 묶음은 자리가 정해져 있어요' : query ? '검색하는 동안에는 순서를 바꿀 수 없어요' : '끌어서 순서 바꾸기' }, icon('grip'));
      const main = readOnly ? h('div', { class: 'row__main' }, rowContent(col, item, query)) : h('button', { type: 'button', class: 'row__main' }, rowContent(col, item, query));
      const flags = h('span', { class: 'row__flags' },
        err ? A.badge('고칠 곳 ' + err.length, 'danger') : null,
        readOnly ? (changed ? A.badge('이 버전에만 있음', 'ok') : null) : (isNew ? A.badge('새 항목', 'warn') : changed ? A.badge('수정됨', 'warn') : null),
        readOnly ? null : icon('chevRight', 'row__chev'));
      A.append(li, handle, main, flags);
      if (!readOnly) {
        main.addEventListener('click', () => openEdit(L, i));
        const more = h('button', { type: 'button', class: 'btn btn--plain btn--icon btn--sm row__more', 'aria-label': '‘' + sum + '’ 더 보기', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, icon('more'));
        more.addEventListener('click', () => rowMenu(more, L, i));
        li.appendChild(more);
        handle.addEventListener('keydown', (e) => onHandleKey(e, li));
        handle.addEventListener('pointerdown', (e) => onPointerDown(e, li));
        handle.addEventListener('blur', () => { setTimeout(() => { if (pick && pick.li === li && document.activeElement !== handle && !pick.moving) cancelPick(true); }, 0); });
      }
      return li;
    }
    function cssEsc(s) { return window.CSS && CSS.escape ? CSS.escape(s) : String(s).replace(/["\\]/g, '\\$&'); }
    function locate(li) { // li → {L, i} in the current working copy
      const bi = Number(li.dataset.bi), gi = li.dataset.gi === '' ? null : Number(li.dataset.gi), i = Number(li.dataset.i);
      const L = lists(col, col.work).find((x) => x.bi === bi && x.gi === gi);
      return L ? { L, i } : null;
    }
    function focusRow(test, which) {
      const lis = Array.from(listRoot.querySelectorAll('li.row'));
      const target = lis.find((li) => { const p = locate(li); return p && test(p.L.list[p.i], p); });
      if (!target) return;
      const el = target.querySelector(which || '.row__main');
      if (el) { el.focus({ preventScroll: true }); target.scrollIntoView({ block: 'center', behavior: 'smooth' }); }
      if (!which) { target.classList.add('is-flash'); setTimeout(() => target.classList.remove('is-flash'), 1500); }
    }

    // ---- add / edit / delete
    async function openAdd(where) {
      if (def.free && !lists(col, col.work).length) { toast('먼저 그룹을 만들어 주세요.'); return; }
      let type = null;
      if (def.shape === 'blocks') { type = await pickSectionType(); if (!type) return; }
      const res = await A.forms.open(col, { mode: 'add', where: where || null, type });
      if (!res) return;
      let to = null;
      if (def.free) to = res.to;
      else if (def.grouping === 'year' && res.to && !res.to.auto) to = { label: res.to.label };
      push(col, { t: 'add', item: res.item, to });
      const j = J(res.item);
      renderList(() => focusRow((it) => J(it) === j));
      A.announce(A.NOUN[id] + ' 항목을 추가했어요. 저장해야 사이트에 반영돼요.');
    }
    // a new page section: its kind (the profile is one and stays first, so it is never offered)
    async function pickSectionType() {
      const types = (def.sections || []).filter((t) => t !== def.first);
      if (types.length <= 1) return types[0] || null;
      const HINT = { timeline: '기간 목록 (예: Education)', list: '목록 (예: Lecture)', text: '글' };
      const v = await A.dialog({
        title: '어떤 묶음을 추가할까요?', body: ['‘기간 목록’은 기간과 내용을 한 줄씩 (Education · Award & Honor처럼), ‘목록’은 한 줄짜리 항목을 (Lecture처럼) 담아요.', '새 묶음은 ' + def.ko + ' 화면 맨 아래에 들어가요. 순서는 목록에서 바꿀 수 있어요.'],
        actions: [{ label: '취소', value: null }].concat(types.map((t) => ({ label: HINT[t] || t, value: t, kind: 'primary' }))), dismiss: null
      });
      return typeof v === 'string' ? v : null;
    }
    // openEdit(L, i, mine): edit the item at L[i]; mine (optional) fills the form with another version (a change of mine
    // that could not be replayed). Returns true when something changed.
    async function openEdit(L, i, mine) {
      const item = L.list[i];
      const key = keyAt(col, col.work, L, i);
      const errs = mine === undefined && col.errors && col.errors.byItem.get(J(item));
      const res = await A.forms.open(col, { mode: 'edit', item: mine === undefined ? item : mine, where: { bi: L.bi, label: L.label }, errors: errs || null, locked: lockedItem(item) });
      if (!res) { focusRow((it, p) => p.L.bi === L.bi && p.L.gi === L.gi && p.i === i); return false; }
      if (res.del) {
        const before = snapshotOps();
        push(col, { t: 'del', key });
        renderList();
        deletedToast(before);
        return true;
      }
      let to = null;
      if (def.free && res.to && (res.to.bi !== L.bi || res.to.label !== L.label)) to = res.to;
      if (def.grouping === 'year' && res.to && res.to.label && res.to.label !== L.label) to = { label: res.to.label };
      const changed = J(res.item) !== J(item) || !!to;
      if (changed) {
        push(col, { t: 'edit', key, item: res.item, to }, { mediaDelete: res.mediaDelete });
        if (col.errors) col.errors.byItem.delete(J(item));
      }
      const j = J(S.canonItem(col.id, res.item) || res.item);
      renderList(() => focusRow((it) => J(it) === j));
      return changed;
    }
    function snapshotOps() { return { ops: col.ops, work: col.work, md: col.mediaDeletes.slice(), link: col.link }; }
    // "되살리기" puts back exactly the state before the deletion, as long as nothing else changed since
    function deletedToast(before) {
      before.after = col.ops;
      toast('삭제했어요.', { action: { label: '되살리기', run: () => {
        if (col.saving || col.ops !== before.after) { toast('그사이 다른 변경이 있어서 되살리지 못했어요. 필요하면 ‘변경 취소’를 써 주세요.'); return; }
        col.ops = before.ops; col.work = before.work; col.mediaDeletes = before.md; col.link = before.link; col.draft = null;
        saveDraft(col);
        E.emit('change', col.id);
        A.announce('되살렸어요.');
      } } });
    }
    async function del(L, i) {
      const item = L.list[i];
      if (!(await confirmDelete(col, item))) return;
      const before = snapshotOps();
      push(col, { t: 'del', key: keyAt(col, col.work, L, i) });
      renderList();
      deletedToast(before);
    }
    async function reopenLost(k) {
      const x = col.lost[k];
      const f = x && x.key ? findByKey(col, col.work, x.key) : null;
      if (!f) { toast('그 항목을 지금 목록에서 찾지 못했어요. 목록에서 직접 고쳐 주세요.'); return; }
      if (await openEdit(f.L, f.i, x.mine)) {
        const j = col.lost.indexOf(x);
        if (j >= 0) col.lost.splice(j, 1);
        saveDraft(col);
        renderBanners();
      }
    }
    async function copyLost() {
      const text = col.lost.map((x) => '- ' + x.text + (x.mineText ? '\n  내 내용: ' + x.mineText : '')).join('\n');
      toast((await A.copyText(text)) ? '복사했어요.' : '복사하지 못했어요. 안내의 글을 직접 옮겨 적어 주세요.');
    }
    function moveTo(L, i, destL, di, focus) {
      const key = keyAt(col, col.work, L, i);
      push(col, { t: 'move', key, to: { bi: destL.bi, label: destL.label, i: di } });
      const pos = di;
      renderList(() => {
        const lis = Array.from(listRoot.querySelectorAll('ul.rows')).find((ul) => ul.dataset.bi === String(destL.bi) && ul.dataset.label === (destL.label === null ? '' : destL.label));
        const li = lis && lis.querySelectorAll('li.row')[pos];
        if (li) { const el = li.querySelector(focus || '.row__more'); if (el) el.focus({ preventScroll: true }); li.scrollIntoView({ block: 'nearest' }); li.classList.add('is-flash'); setTimeout(() => li.classList.remove('is-flash'), 1500); }
      });
    }
    function rowMenu(btn, L, i) {
      const n = L.list.length;
      const people = def.free;
      const locked = lockedItem(L.list[i]);
      // page sections: nothing goes above the profile
      const lo = def.first && def.shape === 'blocks' && L.list[0] && L.list[0].type === def.first ? 1 : 0;
      const fixed = locked ? '이 묶음은 자리가 정해져 있어요.' : '';
      const items = [
        { label: '편집', icon: 'pencil', run: () => openEdit(L, i), noReturn: true },
        'sep',
        { label: '맨 위로', icon: 'toTop', disabled: locked || i <= lo, hint: fixed, run: () => { moveTo(L, i, L, lo); A.announce('맨 위로 옮겼어요.'); } },
        { label: '위로', icon: 'arrowUp', disabled: locked || i <= lo, hint: fixed, run: () => { moveTo(L, i, L, i - 1); A.announce((i) + '번째 위치로 옮겼어요.'); } },
        { label: '아래로', icon: 'arrowDown', disabled: locked || i === n - 1, hint: fixed, run: () => { moveTo(L, i, L, i + 1); A.announce((i + 2) + '번째 위치로 옮겼어요.'); } },
        { label: '맨 아래로', icon: 'toBottom', disabled: locked || i === n - 1, hint: fixed, run: () => { moveTo(L, i, L, n - 1); A.announce('맨 아래로 옮겼어요.'); } },
        people ? { label: '다른 그룹으로…', icon: 'folderMove', run: () => moveToGroup(L, i), noReturn: true } : null,
        LINKED[id] && E.cols[LINKED[id]] ? { label: id === 'students' ? '졸업생으로 옮기기…' : '재학생으로 옮기기…', icon: id === 'students' ? 'cap' : 'users', run: () => transfer(L, i), noReturn: true } : null,
        locked ? null : 'sep',
        locked ? null : { label: '삭제', icon: 'trash', danger: true, run: () => del(L, i), noReturn: true }
      ];
      A.menu(btn, items, { label: '항목 메뉴' });
    }
    async function moveToGroup(L, i) {
      const sel = h('select', { class: 'select' });
      col.work.forEach((b, bi) => {
        const target = def.blocks ? h('optgroup', { label: def.blocks[bi].ko }) : sel;
        (b.groups || []).forEach((g) => target.appendChild(h('option', { value: bi + '|' + g.label, disabled: bi === L.bi && g.label === L.label }, g.label + (bi === L.bi && g.label === L.label ? ' (지금 그룹)' : ''))));
        if (target !== sel) sel.appendChild(target);
      });
      const firstOk = Array.from(sel.querySelectorAll('option')).find((o) => !o.disabled);
      if (!firstOk) { toast('옮길 수 있는 다른 그룹이 없어요.'); return; }
      sel.value = firstOk.value;
      const f = A.field({ label: '옮길 그룹', input: sel, help: '고른 그룹의 맨 아래로 옮겨요.' });
      const ok = await A.dialog({ title: '다른 그룹으로 옮기기', body: [f.el], actions: [{ label: '취소', value: false }, { label: '옮기기', value: true, kind: 'primary' }], dismiss: false, initial: () => sel });
      if (!ok) return;
      const v = sel.value, k = v.indexOf('|');
      const dest = findList(col, col.work, Number(v.slice(0, k)), v.slice(k + 1));
      if (!dest) return;
      moveTo(L, i, dest, dest.list.length, '.row__main');
      A.announce('‘' + dest.label + '’ 그룹 맨 아래로 옮겼어요.');
    }
    // a student graduates (or an alumnus comes back): add to a group of the other list and delete here, linked so that
    // both lists are saved together (the list that gains the person first)
    async function transfer(L, i) {
      const otherId = LINKED[id], other = E.cols[otherId];
      if (col.saving || other.saving) { toast('저장하는 중이에요. 끝난 뒤에 옮겨 주세요.'); return; }
      const item = L.list[i];
      const NEW = '\u0000new';
      const toAlumni = otherId === 'alumni';
      const year = time.kstParts().y;
      const suggested = toAlumni ? '~ ' + year + ' (Chonnam National University)' : '';
      const sel = h('select', { class: 'select' });
      other.work.forEach((b, bi) => {
        const target = other.def.blocks ? h('optgroup', { label: other.def.blocks[bi].ko }) : sel;
        (b.groups || []).forEach((g) => target.appendChild(h('option', { value: bi + '|' + g.label }, g.label)));
        if (target !== sel) sel.appendChild(target);
      });
      sel.appendChild(h('option', { value: NEW }, '새 그룹 만들기…'));
      const same = Array.from(sel.querySelectorAll('option')).find((o) => o.value === '0|' + suggested);
      sel.value = same ? same.value : (toAlumni ? NEW : (sel.querySelector('option') || {}).value);
      const input = h('input', { class: 'input', type: 'text', maxlength: String(S.LIMITS.labelMax), autocomplete: 'off', value: suggested });
      const fNew = A.field({ label: '새 그룹 이름', input, help: toAlumni ? '졸업생 목록 맨 위에 만들어요. 예: ' + suggested : '고른 묶음의 맨 아래에 만들어요.' });
      const f = A.field({ label: (toAlumni ? '졸업생' : '재학생') + ' 그룹', input: sel, help: '그 그룹 맨 아래에 넣고 지금 목록에서는 빼요. 저장하면 두 목록이 함께 저장돼요.' });
      const sync = () => { fNew.el.hidden = sel.value !== NEW; };
      sel.addEventListener('change', sync);
      sync();
      let result = null;
      const name = short(summary(col, item), 30);
      const ok = await A.dialog({
        title: '‘' + name + '’ ' + (toAlumni ? '졸업생으로' : '재학생으로') + ' 옮기기', body: [f.el, fNew.el],
        actions: [{ label: '취소', value: false }, { label: '옮기기', value: true, kind: 'primary' }], dismiss: false, initial: () => sel,
        onOpen: (box) => {
          const btn = box.querySelector('.dialog__actions .btn--primary');
          btn.addEventListener('click', (e) => {
            if (sel.value !== NEW) { const k = sel.value.indexOf('|'); result = { bi: Number(sel.value.slice(0, k)), label: sel.value.slice(k + 1) }; return; }
            const v = line(input.value);
            const m = !v ? '그룹 이름을 적어 주세요.' : A.cpLen(v) > S.LIMITS.labelMax ? '그룹 이름은 ' + S.LIMITS.labelMax + '자까지 쓸 수 있어요.'
              : labelExists(other, other.work, v) ? '같은 이름의 그룹이 이미 있어요. 목록에서 골라 주세요.' : '';
            if (m) { e.stopImmediatePropagation(); fNew.setError(m); input.focus(); return; }
            result = { bi: 0, label: v, isNew: true };
          }, true);
          input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); btn.click(); } });
        }
      });
      if (!ok || !result) return;
      if (col.saving || other.saving || L.list[i] !== item) { toast('그사이 목록이 바뀌었어요. 다시 해 주세요.'); return; }
      const key = keyAt(col, col.work, L, i);
      if (result.isNew) {
        // the alumni list runs newest first; a new student group goes last in its block
        push(other, { t: 'gadd', bi: result.bi, label: result.label, index: toAlumni ? 0 : other.work[result.bi].groups.length });
      }
      push(other, { t: 'add', item: clone(item), to: { bi: result.bi, label: result.label } });
      push(col, { t: 'del', key });
      if (col.ops.length && other.ops.length) {
        other.link = { other: id, side: 'add' };
        col.link = { other: otherId, side: 'del' };
        saveDraft(other); saveDraft(col);
      }
      renderList();
      toast('‘' + name + '’ 님을 ' + other.def.ko + ' ‘' + result.label + '’ 그룹으로 옮겼어요. 저장하면 두 목록이 함께 저장돼요.',
        { action: { label: other.def.ko + ' 보기', run: () => { location.hash = '#/c/' + otherId; } } });
    }
    function groupMenu(btn, L) {
      const isYear = S.isYearLabel(L.label);
      const sib = col.work[L.bi].groups;
      const gi = L.gi;
      const items = [
        { label: '그룹 이름 바꾸기', icon: 'pencil', disabled: isYear, hint: isYear ? '연도 그룹 이름은 항목의 연도로 정해져요.' : '', run: () => renameGroup(L), noReturn: true },
        { label: '위로', icon: 'arrowUp', disabled: gi === 0, run: () => { push(col, { t: 'gmove', bi: L.bi, label: L.label, index: gi - 1 }); renderList(() => focusGroup(L.label)); A.announce('그룹을 위로 옮겼어요.'); } },
        { label: '아래로', icon: 'arrowDown', disabled: gi === sib.length - 1, run: () => { push(col, { t: 'gmove', bi: L.bi, label: L.label, index: gi + 1 }); renderList(() => focusGroup(L.label)); A.announce('그룹을 아래로 옮겼어요.'); } },
        'sep',
        { label: '그룹 삭제', icon: 'trash', danger: true, disabled: L.list.length > 0, hint: L.list.length ? '비어 있는 그룹만 지울 수 있어요.' : '', run: async () => {
          const ok = await A.confirm({ title: '‘' + L.label + '’ 그룹을 삭제할까요?', body: '비어 있는 그룹이에요. 저장하기 전에는 ‘변경 취소’로 되살릴 수 있어요.', ok: '삭제', danger: true });
          if (!ok) return;
          push(col, { t: 'gdel', bi: L.bi, label: L.label });
          renderList();
          toast('그룹을 삭제했어요.');
        }, noReturn: true }
      ];
      A.menu(btn, items, { label: '그룹 메뉴' });
    }
    function focusGroup(label) {
      const g = listRoot.querySelector('.group[data-label="' + cssEsc(label) + '"]');
      const b = g && g.querySelector('.group__head .btn--icon:last-child');
      if (b) b.focus();
    }
    async function askLabel(title, value, okLabel, note) {
      const input = h('input', { class: 'input', type: 'text', maxlength: String(S.LIMITS.labelMax), autocomplete: 'off', value: value || '' });
      const f = A.field({ label: '새 그룹 이름', input, help: '예: ' + (def.id === 'alumni' ? '~ 2027 (Chonnam National University)' : def.id === 'equipment' ? 'CAD & CAE' : 'M.S. Course') + (note ? ' · ' + note : '') });
      let result = null;
      const ok = await A.dialog({
        title, body: [f.el], actions: [{ label: '취소', value: false }, { label: okLabel, value: true, kind: 'primary' }], dismiss: false, initial: () => input,
        onOpen: (box, finish) => {
          const btn = box.querySelector('.dialog__actions .btn--primary');
          const check = () => {
            const v = line(input.value);
            if (!v) return '그룹 이름을 적어 주세요.';
            if (A.cpLen(v) > S.LIMITS.labelMax) return '그룹 이름은 ' + S.LIMITS.labelMax + '자까지 쓸 수 있어요.';
            if (v !== value && labelExists(col, col.work, v)) return '같은 이름의 그룹이 이미 있어요.';
            if (def.grouping === 'year' && S.isYearLabel(v)) return '연도 4자리 이름은 항목의 연도로 만들어져요. 다른 이름을 적어 주세요.';
            return '';
          };
          btn.addEventListener('click', (e) => {
            const m = check();
            if (m) { e.stopImmediatePropagation(); f.setError(m); input.focus(); return; }
            result = line(input.value);
          }, true);
          input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); btn.click(); } });
        }
      });
      return ok ? result : null;
    }
    async function addGroup(bi) {
      // the alumni list runs newest first, so a new cohort goes to the top (as '졸업생으로 옮기기' does); elsewhere last
      const top = def.id === 'alumni';
      const label = await askLabel('그룹 추가', '', '추가', top ? '새 그룹은 목록 맨 위에 만들어요.' : '');
      if (!label) return;
      push(col, { t: 'gadd', bi, label, index: top ? 0 : col.work[bi].groups.length });
      renderList(() => focusGroup(label));
      A.announce('‘' + label + '’ 그룹을 ' + (top ? '맨 위에 ' : '') + '추가했어요.');
    }
    async function renameGroup(L) {
      const label = await askLabel('그룹 이름 바꾸기', L.label, '바꾸기');
      if (!label || label === L.label) return;
      push(col, { t: 'gren', bi: L.bi, from: L.label, to: label });
      renderList(() => focusGroup(label));
    }

    // ---- keyboard reorder (DESIGN 7.4)
    function allowedUls(li) {
      const own = li.parentElement;
      if (!def.free) return [own];
      return Array.from(listRoot.querySelectorAll('ul.rows'));
    }
    function posText(li) {
      const ul = li.parentElement;
      const idx = Array.from(ul.querySelectorAll('li.row')).indexOf(li) + 1;
      return (def.free ? '‘' + ul.dataset.label + '’ 그룹 ' : '') + idx + '번째 위치';
    }
    function onHandleKey(e, li) {
      if (pick && pick.li === li) {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); stepPick(e.key === 'ArrowUp' ? -1 : 1); }
        else if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); dropPick(); }
        else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelPick(); }
        else if (e.key === 'Tab') { e.preventDefault(); dropPick(); }
        return;
      }
      if ((e.key === ' ' || e.key === 'Enter') && !q()) {
        e.preventDefault();
        const p = locate(li);
        if (!p) return;
        pick = { li, from: p, ul: li.parentElement, idx: Array.from(li.parentElement.querySelectorAll('li.row')).indexOf(li) };
        li.classList.add('is-picked');
        li.querySelector('.row__handle').setAttribute('aria-pressed', 'true');
        A.announce('집었어요. 위아래 화살표로 옮기고 Space로 내려놓으세요. Esc는 취소예요. 지금 ' + posText(li) + '.');
      }
    }
    function stepPick(d) {
      const li = pick.li, ul = li.parentElement;
      const rows = Array.from(ul.querySelectorAll('li.row'));
      const idx = rows.indexOf(li);
      const handle = li.querySelector('.row__handle');
      pick.moving = true;
      if (d < 0 && idx > 0) ul.insertBefore(li, rows[idx - 1]);
      else if (d > 0 && idx < rows.length - 1) ul.insertBefore(li, rows[idx + 1].nextSibling);
      else {
        const uls = allowedUls(li);
        const k = uls.indexOf(ul) + d;
        if (uls.length === 1 || k < 0 || k >= uls.length) {
          pick.moving = false;
          const every = Array.from(listRoot.querySelectorAll('ul.rows'));
          const j = every.indexOf(ul) + d;
          const neighbour = uls.length === 1 && j >= 0 && j < every.length;
          A.announce(neighbour && (def.grouping === 'year' || def.item === 'history') ? '연도 그룹은 편집 화면에서 연도를 바꾸면 옮겨져요.' : (d < 0 ? '맨 위예요.' : '맨 아래예요.'));
          return;
        }
        const next = uls[k];
        const empty = next.querySelector('.group__empty');
        if (d < 0) next.appendChild(li); else next.insertBefore(li, next.querySelector('li.row') || null);
        if (empty) empty.hidden = true;
        const prevEmpty = ul.querySelector('.group__empty');
        if (prevEmpty && !ul.querySelector('li.row')) prevEmpty.hidden = false;
        const g = next.closest('.group');
        if (g && g.classList.contains('is-collapsed')) g.classList.remove('is-collapsed');
      }
      handle.focus({ preventScroll: true });
      li.scrollIntoView({ block: 'nearest' });
      pick.moving = false;
      A.announce(posText(li));
    }
    function dropPick() {
      const li = pick.li, from = pick.from;
      const ul = li.parentElement;
      const idx = Array.from(ul.querySelectorAll('li.row')).indexOf(li);
      const destL = findList(col, col.work, Number(ul.dataset.bi), ul.dataset.label === '' ? null : ul.dataset.label);
      pick = null;
      if (!destL || (destL === from.L && idx === from.i) || (destL.bi === from.L.bi && destL.label === from.L.label && idx === from.i)) {
        renderList(() => focusAt(ul.dataset.bi, ul.dataset.label, idx));
        A.announce('제자리에 내려놓았어요.');
        return;
      }
      push(col, { t: 'move', key: keyAt(col, col.work, from.L, from.i), to: { bi: destL.bi, label: destL.label, i: idx } });
      renderList(() => focusAt(String(destL.bi), destL.label === null ? '' : destL.label, idx));
      A.announce((idx + 1) + '번째 위치로 옮겼어요.');
    }
    function cancelPick(silent) {
      if (!pick) return;
      const from = pick.from;
      pick = null;
      renderList(silent ? null : () => focusAt(String(from.L.bi), from.L.label === null ? '' : from.L.label, from.i));
      if (!silent) A.announce('옮기기를 취소했어요.');
    }
    function focusAt(bi, label, idx) {
      const ul = Array.from(listRoot.querySelectorAll('ul.rows')).find((u) => u.dataset.bi === String(bi) && u.dataset.label === (label === null ? '' : label));
      const li = ul && ul.querySelectorAll('li.row')[idx];
      const hd = li && li.querySelector('.row__handle');
      if (hd) { hd.focus({ preventScroll: true }); li.scrollIntoView({ block: 'nearest' }); li.classList.add('is-flash'); setTimeout(() => li.classList.remove('is-flash'), 1500); }
    }

    // ---- pointer drag (handle; 250 ms long-press on touch; placeholder; auto-scroll)
    function onPointerDown(e, li) {
      if (e.button !== 0 || q() || drag || pick) return;
      const touch = e.pointerType === 'touch' || e.pointerType === 'pen';
      const st = { li, x0: e.clientX, y0: e.clientY, y: e.clientY, id: e.pointerId, started: false, timer: null, handle: e.currentTarget, hinted: false };
      drag = st;
      const move = (ev) => {
        if (ev.pointerId !== st.id) return;
        st.y = ev.clientY;
        if (!st.started) {
          const dist = Math.hypot(ev.clientX - st.x0, ev.clientY - st.y0);
          if (touch) { if (dist > 10) end(false); return; }
          if (dist > 4) begin();
          return;
        }
        ev.preventDefault();
        track();
      };
      const up = (ev) => { if (ev.pointerId === st.id) end(st.started); };
      const cancel = (ev) => { if (ev.pointerId === st.id) end(false); };
      const key = (ev) => { if (ev.key === 'Escape' && st.started) { ev.preventDefault(); ev.stopPropagation(); end(false); } };
      function begin() {
        st.started = true;
        clearTimeout(st.timer);
        const r = li.getBoundingClientRect();
        st.dy = st.y0 - r.top;
        st.left = r.left;
        st.ghost = li.cloneNode(true);
        st.ghost.classList.add('drag-ghost');
        st.ghost.classList.remove('is-flash');
        st.ghost.removeAttribute('data-bi');
        st.ghost.setAttribute('aria-hidden', 'true');
        st.ghost.style.width = r.width + 'px';
        st.ghost.style.left = r.left + 'px';
        st.ghost.style.top = (st.y - st.dy) + 'px';
        document.body.appendChild(st.ghost);
        li.classList.add('is-placeholder');
        document.body.classList.add('is-dragging');
        st.from = locate(li);
        st.uls = allowedUls(li);
        try { st.handle.setPointerCapture(st.id); } catch (x) { /* capture not available */ }
        if (navigator.vibrate && touch) navigator.vibrate(8);
        st.raf = requestAnimationFrame(scrollLoop);
        track();
      }
      function track() {
        st.ghost.style.top = (st.y - st.dy) + 'px';
        let ul = st.uls.find((u) => { const r = u.getBoundingClientRect(); return st.y >= r.top - 8 && st.y <= r.bottom + 8; });
        if (!ul) {
          const other = Array.from(listRoot.querySelectorAll('ul.rows')).find((u) => { const r = u.getBoundingClientRect(); return st.y >= r.top && st.y <= r.bottom; });
          if (other && other !== li.parentElement && !st.hinted && !def.free) {
            st.hinted = true;
            toast(def.grouping === 'year' ? '연도 그룹은 편집 화면에서 연도를 바꾸면 옮겨져요.' : '이 목록 안에서만 옮길 수 있어요.');
          }
          return;
        }
        const rows = Array.from(ul.querySelectorAll('li.row')).filter((x) => x !== li);
        let before = null;
        for (const r of rows) { const b = r.getBoundingClientRect(); if (st.y < b.top + b.height / 2) { before = r; break; } }
        if (before) { if (li.nextSibling !== before || li.parentElement !== ul) ul.insertBefore(li, before); }
        else if (li.parentElement !== ul || li !== ul.querySelector('li.row:last-of-type')) ul.appendChild(li);
        listRoot.querySelectorAll('ul.rows').forEach((u) => { const em = u.querySelector('.group__empty'); if (em) em.hidden = !!u.querySelector('li.row'); });
      }
      function scrollLoop() {
        if (!st.started) return;
        const top = 120, bottom = window.innerHeight - 90;
        let v = 0;
        if (st.y < top) v = -Math.ceil((top - st.y) / 6);
        else if (st.y > bottom) v = Math.ceil((st.y - bottom) / 6);
        if (v) { window.scrollBy(0, Math.max(-24, Math.min(24, v))); track(); }
        st.raf = requestAnimationFrame(scrollLoop);
      }
      function end(commit) {
        clearTimeout(st.timer);
        window.removeEventListener('pointermove', move, true);
        window.removeEventListener('pointerup', up, true);
        window.removeEventListener('pointercancel', cancel, true);
        window.removeEventListener('keydown', key, true);
        drag = null;
        if (!st.started) return;
        cancelAnimationFrame(st.raf);
        if (st.ghost) st.ghost.remove();
        document.body.classList.remove('is-dragging');
        li.classList.remove('is-placeholder');
        const ul = li.parentElement;
        const idx = Array.from(ul.querySelectorAll('li.row')).indexOf(li);
        const destL = commit ? findList(col, col.work, Number(ul.dataset.bi), ul.dataset.label === '' ? null : ul.dataset.label) : null;
        if (!commit || !destL || !st.from || (destL.bi === st.from.L.bi && destL.label === st.from.L.label && idx === st.from.i)) { renderList(); return; }
        push(col, { t: 'move', key: keyAt(col, col.work, st.from.L, st.from.i), to: { bi: destL.bi, label: destL.label, i: idx } });
        renderList(() => focusAt(String(destL.bi), destL.label === null ? '' : destL.label, idx));
        A.announce((idx + 1) + '번째 위치로 옮겼어요.');
      }
      window.addEventListener('pointermove', move, { capture: true, passive: false });
      window.addEventListener('pointerup', up, true);
      window.addEventListener('pointercancel', cancel, true);
      window.addEventListener('keydown', key, true);
      if (touch) st.timer = setTimeout(begin, 250);
    }

    // ---- lifecycle
    function renderAll() { renderHead(); renderBanners(); renderSavebar(); if (!pick && !drag) renderList(); }
    const off = readOnly ? () => {} : E.on((type, cid) => {
      if (cid && cid !== id) return;
      if (type === 'saving' || type === 'saved') { renderSavebar(); renderHead(); return; }
      if (type === 'reopen') { const k = col.lost.findIndex((x) => x.key); if (k >= 0) reopenLost(k); return; }
      renderAll();
    });
    const offNet = A.net.on(() => renderSavebar());
    const tick = setInterval(renderHead, 60000);
    renderAll();
    if (!readOnly && col.ui.q) onSearch();
    return {
      el: root,
      title: opts.title || def.ko,
      focus() { title.focus({ preventScroll: true }); },
      onKey(e) {
        if (readOnly) return false;
        if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 's' || e.key === 'S')) { e.preventDefault(); doSave(); return true; }
        if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); searchInput.focus(); searchInput.select(); return true; }
        return false;
      },
      destroy() {
        off(); offNet(); clearInterval(tick);
        document.getElementById('toasts').classList.remove('is-raised');
        if (drag && drag.ghost) drag.ghost.remove();
        document.body.classList.remove('is-dragging');
      }
    };
  };

  E.lists = lists;
  E.itemPath = itemPath;
  E.bag = bag;
  E.short = short;
}());
