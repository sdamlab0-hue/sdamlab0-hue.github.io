/* Live content from the sdam-site Worker (worker/DESIGN.md §10). After ../site.config.js and ../data.js, before app.js.
   Reads the Worker only when site.config.js says live: true (live: false = data.js only, and the admin says so too), and
   never with ?static=1 (QA stays on data.js) or ?live=0.
   GET <api>/api/content is merged into window.SITE in place: the editable slots (DESIGN §3.5, and §4.13 for the eight
   added on 2026-12-18) take the Worker's blocks, meta.counts and meta.assets take its keys. A slot the Worker does not
   have yet (one nobody has saved) stays as data.js has it. app.js draws the header at once and waits for window.SDAM_LIVE with
   the page: at most 1.8 s with the boot intro (its reveal ends the wait sooner), 0.7 s without. An answer that comes later
   is merged too and announced with the 'sdam:live' event. Anything unusable (Worker down or slow, HTTP error, bad JSON,
   another schema, a slot that is not the expected page and block type or not the shape the pages read, a count or a
   picture size that is not a whole number) leaves data.js exactly as it is: all of the answer or none of it.
   SITE.live.revert() puts data.js back (app.js calls it if a page still cannot be drawn from the live content). */
(function (w, d, loc) {
  'use strict';
  var q = loc.search, CFG = w.SDAM_CONFIG || {};
  if (!w.SITE || !w.fetch || CFG.live !== true || /[?&](static=1|live=0)(&|$)/.test(q)) return;
  var api = String(CFG.api || '').replace(/\/+$/, '');
  // ?api=http://127.0.0.1:<port> (agent tests): honoured on loopback pages only, and only for a loopback Worker
  var m = /^(127\.0\.0\.1|localhost)$/.test(loc.hostname) && /[?&]api=([^&#]+)/.exec(q);
  if (m) {
    var o = '';
    try { o = decodeURIComponent(m[1]).replace(/\/+$/, ''); } catch (e) { /* malformed: refused below */ }
    if (!/^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}$/.test(o)) {
      // a test that named a Worker never silently reads the configured one (on this PC the owner demo) instead
      if (w.console && console.warn) console.warn('[SDAM] ?api= must be http://127.0.0.1:<port> or http://localhost:<port>; this page shows data.js only. Got: ' + m[1]);
      return;
    }
    api = o;
  }
  if (!/^(https:\/\/[^/]+|http:\/\/(127\.0\.0\.1|localhost)(:\d+)?)$/.test(api)) return;
  // collection id -> [page, block type] (DESIGN §3.5, site/admin/schema.js COLLECTIONS); other ids are ignored
  var SLOTS = {
    students: ['students', 'people'], alumni: ['alumni', 'people'], events: ['events', 'events'], notice: ['home', 'notice'],
    papers: ['paper', 'publications'], patents: ['patent', 'patents'], conferences: ['conferences', 'conferences'],
    projects: ['project', 'projects'], history: ['history', 'timeline'],
    // 2026-12-18 (DESIGN 4.13). professor holds three block types (the profile first, then timelines and lists)
    equipment: ['equipment', 'equipment'], professor: ['professor', 'profile|timeline|list'], recruit: ['people', 'recruit'],
    intro: ['home', 'text'], topics: ['home', 'topics'], research: ['research', 'text'],
    selected: ['publication', 'publications'], contact: ['contact', 'contact']
  };
  var MEDIA = /^media\/\d{4}\/[0-9a-f]{32}\.(jpg|png|webp)$/;   // the only paths the Worker serves (uploads)
  var S = w.SITE;
  S.liveRev = 0;
  // index.html adds 'sdam-booting' unless ?intro=0: the intro covers the wait and its reveal ends it.
  // Without the intro the boot reveals right after app.js has drawn the page (index.html), so only the short limit applies.
  var intro = d.documentElement.classList.contains('sdam-booting');
  var LIMIT = intro ? 1800 : 700;   // ms
  function mark() { w.SDAM_REVEALED = true; }
  d.addEventListener('sdam:boot-reveal', mark, { once: true });
  d.addEventListener('sdam:boot-done', mark, { once: true });
  w.SDAM_LIVE = new Promise(function (resolve) {
    var settled = false;
    function done(how) { if (!settled) { settled = true; w.SDAM_LIVE_SETTLED = how; resolve(how); } }
    setTimeout(function () { done('timeout'); }, LIMIT);
    if (intro) d.addEventListener('sdam:boot-reveal', function () { done('reveal'); }, { once: true });
    fetch(api + '/api/content', { mode: 'cors', credentials: 'omit', cache: 'no-cache' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (j) {
        var late = settled, pages = apply(j);
        done(pages ? 'live' : 'stale');
        // arrived after app.js started: it recomputes what it derived (and redraws a page nobody has seen yet)
        if (late && pages && pages.length) d.dispatchEvent(new CustomEvent('sdam:live', { detail: { pages: pages } }));
      })
      .catch(function () { done('error'); });
  });

  /* ---- the shape app.js reads (the Worker's validators, site/admin/schema.js, check the rest). tools/build_data.py
     _live_blocks_ok applies the same rules to the static snapshot. */
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function isStr(v) { return typeof v === 'string'; }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function list(v, f) { return Array.isArray(v) && v.every(f); }
  function plain(o) { return isObj(o) && Object.keys(o).every(function (k) { return o[k] == null || isStr(o[k]) || isNum(o[k]); }); }
  // an item: texts and numbers (year), lists of texts (lines, keywords), related patents [{number, date}], citation parts
  function item(x) {
    return isObj(x) && Object.keys(x).every(function (k) {
      var v = x[k];
      return v == null || isStr(v) || isNum(v) || (k === 'parts' ? plain(v) : k === 'related' ? list(v, plain) : list(v, isStr));
    });
  }
  function cited(x) { return item(x) && isStr(x.text); }   // the citation and history renderers read the text
  function grouped(key, f) {
    return function (b) { return list(b.groups, function (g) { return isObj(g) && isStr(g.label) && list(g[key], f); }); };
  }
  var SHAPE = {
    people: grouped('members', item), publications: grouped('items', cited), patents: grouped('items', cited),
    conferences: grouped('items', cited), projects: grouped('items', item),
    events: function (b) { return list(b.items, item); },
    notice: function (b) { return list(b.items, isStr); },
    timeline: function (b) { return list(b.items, cited); },
    equipment: grouped('items', function (x) { return item(x) && isStr(x.name); }),
    topics: function (b) { return list(b.items, function (t) { return item(t) && isStr(t.title) && isStr(t.image); }); },
    recruit: function (b) { return list(b.groups, function (g) { return item(g) && isStr(g.title) && list(g.paragraphs, isStr); }); },
    text: function (b) { return list(b.paragraphs, isStr) && (b.empty == null || typeof b.empty === 'boolean'); },
    list: function (b) { return list(b.items, isStr); },
    profile: function (b) { return isStr(b.name) && isStr(b.photo) && list(b.fields, plain) && list(b.links, plain); },
    contact: function (b) {
      return plain(b.person) && isStr(b.person.email) && isStr(b.person.phone) && list(b.locations, function (l) {
        return isObj(l) && isStr(l.campus) && isStr(l.address) && list(l.rooms, plain);
      });
    }
  };
  // 대표 논문 (selected): one group without a label
  var ID_SHAPE = {
    selected: function (b) { return list(b.groups, function (g) { return isObj(g) && (g.label == null || isStr(g.label)) && list(g.items, cited); }); }
  };
  // rules on a slot's whole list of blocks: the profile comes first and once, one welcome text with a paragraph, one contact
  var SLOT_OK = {
    professor: function (bs) { return bs[0].type === 'profile' && bs.filter(function (b) { return b.type === 'profile'; }).length === 1; },
    intro: function (bs) { return bs.length === 1 && bs[0].paragraphs.length > 0; },
    contact: function (bs) { return bs.length === 1; }
  };
  function typesOf(type) { return String(type).split('|'); }
  function blocksOk(id, type, blocks) {   // every slot has at least one block; history and research may have none
    var types = typesOf(type);
    return Array.isArray(blocks) && (blocks.length > 0 || id === 'history' || id === 'research') && blocks.every(function (b) {
      return isObj(b) && types.indexOf(b.type) >= 0 && (b.heading == null || isStr(b.heading)) && (ID_SHAPE[id] || SHAPE[b.type])(b);
    }) && (!blocks.length || !SLOT_OK[id] || SLOT_OK[id](blocks));
  }
  // counts: whole numbers >= 0, or {label: whole number} (papersByGroup, membersByGroup)
  function whole(v) { return typeof v === 'number' && v >= 0 && v <= 1e7 && Math.floor(v) === v; }
  function countOk(v) { return whole(v) || (isObj(v) && Object.keys(v).every(function (k) { return whole(v[k]); })); }
  // an uploaded picture: its size in pixels (whole numbers) and short words for kind / bg; anything else is not copied
  function side(v) { return typeof v === 'number' && v >= 1 && v <= 16384 && Math.floor(v) === v; }
  function word(v) { return v == null || (isStr(v) && /^[a-z]{1,20}$/.test(v)); }
  function cleanAsset(a) {
    if (!isObj(a) || !side(a.w) || !side(a.h) || !word(a.kind) || !word(a.bg)) return null;
    var out = { w: a.w, h: a.h };
    if (a.kind != null) out.kind = a.kind;
    if (a.bg != null) out.bg = a.bg;
    if (a.alpha != null) out.alpha = a.alpha === true;
    return out;
  }
  function merged(a, b) {
    var o = {};
    [a || {}, b].forEach(function (x) { Object.keys(x).forEach(function (k) { o[k] = x[k]; }); });
    return o;
  }

  // merges the answer into window.SITE in place; returns the pages whose blocks changed, or null for an unusable answer.
  // Everything is checked before anything is written, so a bad answer never leaves a half-merged SITE.
  function apply(j) {
    if (!isObj(j) || j.schema !== 1 || !isObj(j.collections)) return null;
    var counts = j.counts == null ? {} : j.counts, assets = j.assets == null ? {} : j.assets;
    if (!isObj(counts) || !isObj(assets)) return null;
    var P = S.pages, meta = S.meta, next = {}, changed = [], cnt = {}, pics = {}, bad = false;
    Object.keys(counts).forEach(function (k) { if (countOk(counts[k])) cnt[k] = counts[k]; else bad = true; });
    Object.keys(assets).forEach(function (k) {
      if (!MEDIA.test(k)) return;
      var a = cleanAsset(assets[k]);
      if (a) pics[k] = a; else bad = true;
    });
    Object.keys(j.collections).forEach(function (id) {
      var slot = Object.prototype.hasOwnProperty.call(SLOTS, id) && SLOTS[id];
      if (!slot || bad) return;
      var c = j.collections[id], page = P[slot[0]];
      if (!isObj(c) || c.page !== slot[0] || c.type !== slot[1] || !isObj(page) || !blocksOk(id, slot[1], c.blocks)) { bad = true; return; }
      // the live blocks take the place of the first block of that type (of those types); the others are removed
      var out = [], before = [], put = false, types = typesOf(slot[1]);
      (next[slot[0]] || page.blocks || []).forEach(function (b) {
        if (!b || types.indexOf(b.type) < 0) { out.push(b); return; }
        before.push(b);
        if (!put) { out.push.apply(out, c.blocks); put = true; }
      });
      if (!put) out.push.apply(out, c.blocks);
      next[slot[0]] = out;
      if (JSON.stringify(before) !== JSON.stringify(c.blocks) && changed.indexOf(c.page) < 0) changed.push(c.page);
    });
    if (bad) return null;
    var keep = { blocks: {}, counts: meta.counts, assets: meta.assets };
    Object.keys(next).forEach(function (p) { keep.blocks[p] = P[p].blocks; P[p].blocks = next[p]; });
    meta.counts = merged(meta.counts, cnt);
    meta.assets = merged(meta.assets, pics);
    S.live = {
      etag: isStr(j.etag) ? j.etag : null, api: api,
      revert: function () {   // data.js again, as if the Worker had not answered
        Object.keys(keep.blocks).forEach(function (p) { P[p].blocks = keep.blocks[p]; });
        meta.counts = keep.counts;
        meta.assets = keep.assets;
        S.live = null;
        S.liveRev++;
      }
    };
    S.liveRev++;
    return changed;
  }
})(window, document, location);
