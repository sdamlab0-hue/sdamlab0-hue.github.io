/* SDAM 사이트 관리: add/edit sheets for the nine collections (fields from schema.FIELDS, DESIGN §4 and §7.4),
   citation modes and preview, date helpers, and the image field (client resize → upload with progress). */
(function () {
  'use strict';
  const A = window.SDAMAdmin;
  const S = A.S;
  const { h, icon, clear, J, clone, line, lines, field, toast } = A;

  const NOUN = { students: '재학생', alumni: '졸업생', events: '이벤트', notice: '공지', papers: '논문', patents: '특허', conferences: '학회 발표', projects: '연구 과제', history: '연혁',
    equipment: '장비', professor: '소개 묶음', recruit: '모집 카드', intro: '홈 소개글', topics: '연구 분야', research: '글 묶음', selected: '대표 논문', contact: '연락처' };
  const gap = () => h('div', { style: { height: '18px' } });
  const MON = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const MAX_INPUT = 40 * 1024 * 1024;
  const TOUCH = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const PI_RE = /(Daeyong Kim\*?|D\. ?Kim\*?|김대용\s?\*?)/;
  const RECRUIT_RE = /\d{4}학년도\s*\d학기\s*\S*과정/;
  A.NOUN = NOUN;

  function imgUrl(p) {
    if (!p) return '';
    return S.isMediaPath(p) ? A.apiBase.base + '/' + p : '../' + p;
  }
  A.imgUrl = imgUrl;
  const pad = (n) => String(n).padStart(2, '0');

  // ------------------------------------------------------------------ form context
  // Leaving a field by pressing a button must not move that button before the press ends (an error line appearing
  // above it would make the click miss): checks caused by a blur wait until the pointer is released.
  let pressing = false;
  const afterPress = new Set();
  document.addEventListener('pointerdown', () => { pressing = true; }, true);
  const released = () => {
    if (!pressing) return;
    pressing = false;
    if (!afterPress.size) return;
    const q = Array.from(afterPress);
    afterPress.clear();
    setTimeout(() => q.forEach((f) => f()), 0); // after the click that ends this press
  };
  document.addEventListener('pointerup', released, true);
  document.addEventListener('pointercancel', released, true);
  const whenFree = (f) => { if (pressing) afterPress.add(f); else f(); };
  // A field shows its own error once the person has typed in it and left it (or after 완료), not just for passing through.
  function onLeave(ctx, path, input, before) {
    let edited = false;
    input.addEventListener('input', () => { edited = true; });
    input.addEventListener('blur', () => {
      if (before) before();
      if (edited) ctx.touched.add(path);
      whenFree(ctx.check);
    });
  }

  function makeCtx(col, o) {
    const ctx = { col, o, fields: {}, order: [], touched: new Set(), showAll: false, extra: [], listeners: [] };
    ctx.reg = (path, f) => { ctx.fields[path] = f; ctx.order.push(path); return f; };
    ctx.changed = () => ctx.listeners.forEach((f) => f());
    ctx.onChange = (f) => ctx.listeners.push(f);
    return ctx;
  }
  function fieldFor(ctx, path) {
    let p = path;
    while (p) {
      if (ctx.fields[p]) return { f: ctx.fields[p], rest: path.slice(p.length) };
      p = p.slice(0, p.lastIndexOf('/'));
    }
    return null;
  }

  // text field: keeps the original string untouched unless the person changed it (byte identity, DESIGN 4.1)
  function tf(ctx, path, def, opt) {
    opt = opt || {};
    const orig = opt.value === undefined || opt.value === null ? '' : String(opt.value);
    const norm = opt.norm || line;
    const input = opt.rows
      ? h('textarea', { class: 'textarea', rows: String(opt.rows), spellcheck: opt.spellcheck === false ? 'false' : null })
      : h('input', { class: 'input' + (opt.mono ? ' input--mono' : ''), type: 'text', inputmode: opt.inputmode || null, autocomplete: 'off', spellcheck: opt.spellcheck === false ? 'false' : null, list: opt.list || null, placeholder: opt.placeholder || null, enterkeyhint: 'next' });
    input.value = orig;
    const f = field({ label: opt.label || def.label, input, help: opt.help !== undefined ? opt.help : A.yo(def.help), required: !!def.required, max: def.max, extra: opt.extra });
    const api = {
      f, input, el: f.el, path, orig,
      value() {
        const raw = input.value;
        if (raw === orig) return orig === '' ? undefined : orig;
        const v = norm(raw);
        return v === '' ? undefined : v;
      },
      set(v) { input.value = v === undefined || v === null ? '' : String(v); f.updateCount(); ctx.changed(); },
      focus() { input.focus(); },
      setError: (m) => f.setError(m)
    };
    onLeave(ctx, path, input, () => {
      if (input.value !== orig) {
        const v = norm(input.value);
        if (v !== input.value) { input.value = v; f.updateCount(); }
      }
    });
    input.addEventListener('input', () => ctx.changed());
    return ctx.reg(path, api);
  }
  // one entry per line (lines, keywords)
  function lf(ctx, path, def, arr, opt) {
    opt = opt || {};
    const orig = (arr || []).join('\n');
    const input = h('textarea', { class: 'textarea', rows: String(opt.rows || Math.max(3, Math.min(8, (arr || []).length + 1))) });
    input.value = orig;
    const f = field({ label: opt.label || def.label, input, required: !!def.minItems, help: (opt.help ? opt.help + ' ' : '') + A.yo(def.help) + ' 최대 ' + def.maxItems + '줄, 한 줄에 ' + def.max + '자까지예요.' });
    const api = {
      f, input, el: f.el, path, lines: true,
      value() { return input.value === orig ? clone(arr || []) : lines(input.value); },
      focus() { input.focus(); },
      setError: (m) => f.setError(m)
    };
    onLeave(ctx, path, input, () => {
      if (input.value !== orig) { const v = lines(input.value).join('\n'); if (v !== input.value) input.value = v; }
    });
    input.addEventListener('input', () => ctx.changed());
    return ctx.reg(path, api);
  }
  // year (integer)
  function yf(ctx, path, def, value) {
    const input = h('input', { class: 'input', type: 'text', inputmode: 'numeric', maxlength: '4', autocomplete: 'off', style: { maxWidth: '140px' } });
    input.value = value === undefined || value === null ? '' : String(value);
    const f = field({ label: def.label, input, help: A.yo(def.help), required: true });
    let manual = false;
    input.addEventListener('input', () => { manual = true; ctx.changed(); });
    onLeave(ctx, path, input);
    return ctx.reg(path, {
      f, input, el: f.el, path,
      value() { const v = input.value.trim(); if (!v) return undefined; return /^\d{1,4}$/.test(v) ? Number(v) : v; },
      auto(y) { if (!manual && y && String(y) !== input.value) { input.value = String(y); } },
      focus() { input.focus(); },
      setError: (m) => f.setError(m)
    });
  }
  // a choice from a short list (분야 색, 언어); an unknown stored value stays selectable so nothing changes by itself
  function selectField(ctx, path, def, value, options) {
    const orig = value === undefined || value === null ? '' : String(value);
    const sel = h('select', { class: 'select' }, options.map((o) => h('option', { value: o[0] }, o[1])));
    if (orig && !options.some((o) => o[0] === orig)) sel.appendChild(h('option', { value: orig }, orig));
    sel.value = orig || options[0][0];
    const f = field({ label: def.label, input: sel, required: !!def.required, help: A.yo(def.help) });
    sel.addEventListener('change', () => { ctx.touched.add(path); ctx.changed(); if (ctx.check) ctx.check(); });
    return ctx.reg(path, {
      f, input: sel, el: f.el, path,
      value() { return sel.value || undefined; },
      focus() { sel.focus(); },
      setError: (m) => f.setError(m)
    });
  }

  // rowsField: rows of small fields (contact details, timeline entries, campuses and their rooms). Adding, removing or
  // moving a row builds the rows again so every field's path is its row's place (errors land on the right field); a
  // field keeps its original text until it is edited (byte identity, DESIGN 4.1).
  // cols: [{key, def, opt}] text fields, or {key, def, rows: [cols], o} rows inside a row.
  // o: {add, noun, grid, labels: 'all', card, top, build(value, orig)} — build adds what a row derives (a link).
  function rowsField(ctx, path, def, rows, cols, o) {
    o = o || {};
    const noun = o.noun || '줄';
    const id = A.uid('rows');
    const list = h('div', { class: 'rows__list' });
    const err = h('div', { class: 'field__err', id: id + '-err', hidden: true });
    const addBtn = h('button', { type: 'button', class: 'btn btn--secondary btn--sm', on: { click: () => add(false) } }, icon('plus'), h('span', null, o.add || noun + ' 추가'));
    const topBtn = o.top ? h('button', { type: 'button', class: 'btn btn--plain btn--sm', on: { click: () => add(true) } }, icon('arrowUp'), h('span', null, '맨 위에 추가')) : null;
    const help = def.help ? h('div', { class: 'field__help' }, A.yo(def.help)) : null;
    const label = h('div', { class: 'field__label', id: id + '-label' }, def.label, def.minItems ? h('span', { class: 'field__req' }, '필수') : null);
    const wrap = h('div', { class: 'field rows' + (o.card ? ' rows--cards' : ''), role: 'group', 'aria-labelledby': id + '-label' },
      label, help, list, h('div', { class: 'rows__foot' }, addBtn, topBtn), err);
    let state = (Array.isArray(rows) ? rows : []).map((r) => ({ orig: r, val: r })); // per row: the stored row and its current value
    let cells = [];
    const pre = path + '/';
    function rowValue(c) {
      const out = {};
      cols.forEach((cd) => { const v = c[cd.key].value(); if (cd.rows) out[cd.key] = v; else put(out, cd.key, v); });
      return out;
    }
    function build() {
      clear(list);
      const at = ctx.order.indexOf(path) + 1;
      const n0 = ctx.order.length;
      cells = state.map((r, i) => {
        const rp = pre + i;
        const val = r.val && typeof r.val === 'object' ? r.val : {};
        const c = {};
        const els = cols.map((cd) => {
          const cp = rp + '/' + cd.key;
          const hidden = i > 0 && o.labels !== 'all';
          const lab = [cd.def.label, h('span', { class: 'vh' }, ' · ' + (i + 1) + '번째 ' + noun)];
          if (cd.rows) c[cd.key] = rowsField(ctx, cp, cd.def, val[cd.key], cd.rows, cd.o);
          else c[cd.key] = tf(ctx, cp, cd.def, Object.assign({ value: val[cd.key], label: lab, help: hidden ? '' : undefined }, cd.opt || {}));
          const el = c[cd.key].el;
          if (hidden) { const lb = el.querySelector('.field__label'); if (lb) lb.classList.add('vh'); }
          if (cd.wide) el.classList.add('rows__wide');
          return el;
        });
        const n = state.length;
        const tool = (act, ic, text, dis, run) => h('button', { type: 'button', class: 'btn btn--plain btn--icon btn--sm', 'data-act': act, 'aria-label': (i + 1) + '번째 ' + noun + ' ' + text, title: text, disabled: dis, on: { click: run } }, icon(ic));
        const grid = h('div', { class: 'rows__cells' }, els);
        if (o.grid) grid.style.setProperty('--rows-cols', o.grid);
        list.appendChild(h('div', { class: 'rows__row' + (o.card ? ' rows__row--card' : ''), role: 'group', 'aria-label': (i + 1) + '번째 ' + noun },
          grid,
          h('div', { class: 'rows__tools' },
            tool('up', 'arrowUp', '위로', i === 0, () => move(i, i - 1, 'up')),
            tool('down', 'arrowDown', '아래로', i === n - 1, () => move(i, i + 1, 'down')),
            tool('del', 'trash', '지우기', false, () => remove(i)))));
        return c;
      });
      const added = ctx.order.splice(n0);
      ctx.order.splice(at, 0, ...added);
      addBtn.disabled = !!def.maxItems && state.length >= def.maxItems;
      if (topBtn) { topBtn.disabled = addBtn.disabled; topBtn.hidden = state.length < 4; }
    }
    function change(f) {
      state = cells.map((c, i) => ({ orig: state[i].orig, val: rowValue(c) }));
      f(state);
      Object.keys(ctx.fields).forEach((p) => { if (p.startsWith(pre)) delete ctx.fields[p]; });
      ctx.order = ctx.order.filter((p) => !p.startsWith(pre));
      Array.from(ctx.touched).forEach((p) => { if (p.startsWith(pre)) ctx.touched.delete(p); });
      build();
      ctx.touched.add(path);
      ctx.changed();
      if (ctx.check) ctx.check();
    }
    const rowAt = (i) => list.children[i] || null;
    const firstInput = (row) => row && row.querySelector('input, textarea, select');
    function add(top) {
      if (def.maxItems && state.length >= def.maxItems) { toast(def.label + '은 ' + def.maxItems + '개까지예요.'); return; }
      change((st) => { const r = { orig: null, val: {} }; if (top) st.unshift(r); else st.push(r); });
      const f = firstInput(rowAt(top ? 0 : state.length - 1));
      if (f) f.focus();
    }
    function remove(i) {
      change((st) => st.splice(i, 1));
      A.announce((i + 1) + '번째 ' + S.josa(noun, '을', '를') + ' 지웠어요.');
      const f = firstInput(rowAt(Math.min(i, state.length - 1)));
      (f || addBtn).focus();
    }
    function move(i, j, act) {
      if (j < 0 || j >= state.length) return;
      change((st) => { const x = st.splice(i, 1)[0]; st.splice(j, 0, x); });
      A.announce((j + 1) + '번째로 옮겼어요.');
      const row = rowAt(j);
      const b = row && (row.querySelector('[data-act="' + act + '"]:not([disabled])') || row.querySelector('[data-act="' + (act === 'up' ? 'down' : 'up') + '"]:not([disabled])'));
      if (b) b.focus();
    }
    const api = {
      el: wrap, path, lines: true,
      value() { return cells.map((c, i) => { const v = rowValue(c); return o.build ? o.build(v, state[i].orig) : v; }); },
      focus() { const f = firstInput(rowAt(0)); (f || addBtn).focus(); },
      setError(m) {
        clear(err);
        if (m) { err.appendChild(icon('alert')); err.appendChild(h('span', null, m)); err.hidden = false; } else err.hidden = true;
      }
    };
    ctx.reg(path, api);
    build();
    return api;
  }

  function helper(label, ...controls) {
    return h('div', { class: 'helper' }, h('span', { class: 'helper__label' }, label), controls);
  }
  function dateInput(label, type) {
    const month = type === 'month';
    return h('input', { class: 'input', type: type || 'date', 'aria-label': label, min: month ? '1950-01' : '1950-01-01', max: (S.maxYear() + 1) + (month ? '-12' : '-12-31') });
  }
  function section(title, ...kids) {
    return h('section', { class: 'sheet__section' }, title ? h('h3', { class: 'sheet__section-title' }, title) : null, kids);
  }
  function put(o, k, v) { if (v !== undefined && v !== null && v !== '') o[k] = v; }
  function ymd(v) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || ''); return m ? { y: +m[1], m: +m[2], d: +m[3] } : null; }

  // ------------------------------------------------------------------ image field (DESIGN 4.11, 7.4)
  function sniff(bytes) {
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
    if (bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp';
    return '';
  }
  function toBlob(canvas, type, q) { return new Promise((res) => canvas.toBlob(res, type, q)); }
  // createImageBitmap (EXIF orientation applied) → step-down resize → re-encode (EXIF dropped)
  async function processImage(file, kindKey) {
    const kind = S.UPLOAD_KINDS[kindKey];
    if (file.size > MAX_INPUT) throw new Error('파일이 너무 커요 (최대 40MB).');
    const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
    // iPhone photos (HEIC/HEIF: "ftyp" + heic/heix/mif1 … at byte 4) cannot be read here
    const brand = String.fromCharCode.apply(null, head.slice(4, 12));
    if (/\.(heic|heif)$/i.test(file.name || '') || /^ftyp(heic|heix|hevc|heim|heis|mif1|msf1)/.test(brand)) {
      throw new Error('아이폰 HEIC 사진은 올릴 수 없어요. JPEG로 바꿔서 올려 주세요 (아이폰 설정 → 카메라 → 포맷 → ‘높은 호환성’, 또는 사진 앱에서 공유 → 파일에 저장할 때 JPEG).');
    }
    if (!sniff(head)) throw new Error('이 파일은 사진으로 열 수 없어요. JPEG · PNG · WebP 파일을 골라 주세요.');
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { throw new Error('이 파일은 사진으로 열 수 없어요. JPEG · PNG · WebP 파일을 골라 주세요.'); }
    const w = bmp.width, hh = bmp.height;
    if (Math.min(w, hh) < S.LIMITS.mediaMinSide) { bmp.close && bmp.close(); throw new Error('사진이 너무 작아요 (가로 · 세로 ' + S.LIMITS.mediaMinSide + 'px 이상).'); }
    const scale = Math.min(1, kind.maxEdge / Math.max(w, hh));
    const tw = Math.max(1, Math.round(w * scale)), th = Math.max(1, Math.round(hh * scale));
    let src = bmp, sw = w, sh = hh;
    while (sw / 2 >= tw * 1.01 && sh / 2 >= th * 1.01) { // halve until close, then one final high-quality draw
      const c = document.createElement('canvas');
      c.width = Math.round(sw / 2); c.height = Math.round(sh / 2);
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      g.drawImage(src, 0, 0, c.width, c.height);
      src = c; sw = c.width; sh = c.height;
    }
    const out = document.createElement('canvas');
    out.width = tw; out.height = th;
    const g = out.getContext('2d', { willReadFrequently: kindKey === 'render' });
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    let type = kind.type, alpha = false;
    if (kindKey === 'render') {
      g.drawImage(src, 0, 0, tw, th);
      const data = g.getImageData(0, 0, tw, th).data;
      for (let i = 3; i < data.length; i += 4) if (data[i] < 255) { alpha = true; break; }
      type = alpha ? 'image/png' : 'image/jpeg';
      if (!alpha) { g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#fff'; g.fillRect(0, 0, tw, th); }
    } else {
      g.fillStyle = '#fff'; g.fillRect(0, 0, tw, th); // JPEG has no alpha: transparent pixels become white
      g.drawImage(src, 0, 0, tw, th);
    }
    if (bmp.close) bmp.close();
    let q = kind.quality;
    let blob = await toBlob(out, type, type === 'image/png' ? undefined : q);
    while (blob && blob.size > S.LIMITS.mediaMaxBytes && type === 'image/jpeg' && q > 0.5) { q -= 0.1; blob = await toBlob(out, type, q); }
    if (!blob) throw new Error('사진을 처리하지 못했어요. 다른 파일로 해 주세요.');
    if (blob.size > S.LIMITS.mediaMaxBytes) throw new Error('줄인 사진도 너무 커요 (최대 8MB). 더 작은 사진을 골라 주세요.');
    return { blob, w: tw, h: th, type, alpha, origW: w, origH: hh };
  }
  function kb(n) { return n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }

  function imageField(ctx, path, def, value) {
    const kindKey = def.image;
    const orig = value || undefined;
    const st = { value: orig, uploading: false, local: null, error: '', removedMedia: null };
    const id = A.uid('img');
    const fileInput = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', class: 'vh', tabindex: '-1', 'aria-hidden': 'true' });
    const box = h('div', { class: 'imgfield' });
    const err = h('div', { class: 'field__err', id: id + '-err', hidden: true });
    const help = h('div', { class: 'field__help', id: id + '-help' }, A.yo(def.help));
    const label = h('div', { class: 'field__label', id: id + '-label' }, def.label, def.required ? h('span', { class: 'field__req' }, '필수') : null);
    const delCheck = h('input', { type: 'checkbox' });
    const delWrap = h('label', { class: 'check', hidden: true }, delCheck, h('span', null, '이 사진을 서버에서도 바로 지우기 (이전 기록에서도 사라져요)'));
    const wrap = h('div', { class: 'field', role: 'group', 'aria-labelledby': id + '-label' }, label, box, fileInput, help, delWrap, err);
    const frameCls = kindKey === 'portrait' ? '' : kindKey === 'photo' ? ' imgprev__frame--event' : ' imgprev__frame--project';
    let focusTarget = null;

    function pick() { fileInput.value = ''; fileInput.click(); }
    let uploadErr = '', valErr = '';
    function paint() {
      const m = uploadErr || valErr;
      clear(err);
      if (m) { err.appendChild(icon('alert')); err.appendChild(h('span', null, m)); err.hidden = false; } else err.hidden = true;
    }
    function setError(m) { uploadErr = m || ''; paint(); }
    function render() {
      clear(box);
      if (st.uploading) {
        const pct = Math.round((st.progress || 0) * 100);
        const bar = h('div', { class: 'progress__bar' });
        bar.style.width = pct + '%';
        box.appendChild(h('div', { class: 'imgprev' },
          h('div', { class: 'imgprev__frame' + frameCls + (st.local && st.local.alpha ? ' imgprev__frame--checker' : '') }, st.local ? h('img', { src: st.local.url, alt: '' }) : null),
          h('div', { class: 'imgprev__info' },
            h('p', { class: 'imgprev__meta', role: 'status' }, st.phase === 'resize' ? '사진을 줄이는 중…' : '올리는 중… ' + pct + '%'),
            h('div', { class: 'progress', role: 'progressbar', 'aria-label': '올리는 중', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(pct) }, bar),
            st.local ? h('p', { class: 'imgprev__sub' }, st.local.w + ' × ' + st.local.h + ' · ' + kb(st.local.bytes)) : null)));
        focusTarget = null;
        return;
      }
      if (st.value) {
        const url = st.local ? st.local.url : imgUrl(st.value);
        const change = h('button', { type: 'button', class: 'btn btn--secondary btn--sm', on: { click: pick } }, icon('upload'), '사진 바꾸기');
        const remove = h('button', { type: 'button', class: 'btn btn--danger-text btn--sm', on: { click: removePhoto } }, icon('trash'), '사진 빼기');
        const isPng = st.local ? st.local.alpha : /\.png$/i.test(st.value);
        box.appendChild(h('div', { class: 'imgprev' },
          h('div', { class: 'imgprev__frame' + frameCls + (isPng ? ' imgprev__frame--checker' : '') }, h('img', { src: url, alt: '지금 ' + def.label })),
          h('div', { class: 'imgprev__info' },
            h('p', { class: 'imgprev__meta' }, st.local ? st.local.w + ' × ' + st.local.h + ' · ' + kb(st.local.bytes) : '지금 쓰는 사진'),
            h('p', { class: 'imgprev__sub' }, st.local ? (st.local.reused ? '같은 사진이 서버에 있어서 그대로 써요.' : '올렸어요. 완료를 누르고 목록에서 저장해 주세요.') : st.value.split('/').pop()),
            h('div', { class: 'imgprev__actions' }, change, remove))));
        focusTarget = change;
      } else {
        const drop = h('button', { type: 'button', class: 'drop', 'aria-describedby': id + '-help', on: { click: pick } },
          icon('image'), h('span', { class: 'drop__title' }, TOUCH ? '눌러서 사진을 고르세요' : '사진을 여기로 끌어 놓거나 눌러서 고르세요'), h('span', { class: 'drop__sub' }, 'JPEG · PNG · WebP · 40MB까지 (아이폰 HEIC는 JPEG로 바꿔서)'));
        ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('is-over'); }));
        ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove('is-over')));
        drop.addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]; if (f) take(f); });
        box.appendChild(drop);
        focusTarget = drop;
      }
    }
    function noteRemoved(oldPath) {
      if (A.auth.isAdmin() && S.isMediaPath(oldPath) && oldPath === orig) { st.removedMedia = oldPath; delWrap.hidden = false; }
    }
    function removePhoto() {
      noteRemoved(st.value);
      st.value = undefined; st.local = null;
      setError('');
      render();
      ctx.touched.add(path); ctx.changed(); ctx.check();
      if (focusTarget) focusTarget.focus();
      A.announce(def.label + '을 뺐어요.');
    }
    async function take(file) {
      setError('');
      const before = st.value;
      st.uploading = true; st.phase = 'resize'; st.progress = 0;
      render();
      try {
        const p = await processImage(file, kindKey);
        const url = URL.createObjectURL(p.blob);
        st.local = { url, w: p.w, h: p.h, bytes: p.blob.size, alpha: p.alpha };
        st.phase = 'upload';
        render();
        const r = await A.upload('/api/media?kind=' + kindKey, p.blob, p.type, (x) => { st.progress = x; const bar = box.querySelector('.progress__bar'); const meta = box.querySelector('.imgprev__meta'); const pb = box.querySelector('.progress'); if (bar) bar.style.width = Math.round(x * 100) + '%'; if (meta) meta.textContent = '올리는 중… ' + Math.round(x * 100) + '%'; if (pb) pb.setAttribute('aria-valuenow', String(Math.round(x * 100))); });
        st.local.reused = !!r.reused;
        if (before && before !== r.key) noteRemoved(before);
        st.value = r.key;
        A.announce(def.label + '을 올렸어요.');
      } catch (e) {
        st.local = null;
        st.value = before;
        setError(e instanceof A.ApiError ? A.errMsg(e) : e.message);
      } finally {
        st.uploading = false;
        render();
        ctx.touched.add(path); ctx.changed(); ctx.check();
        if (focusTarget) focusTarget.focus();
      }
    }
    fileInput.addEventListener('change', () => { const f = fileInput.files && fileInput.files[0]; if (f) take(f); });
    render();
    return ctx.reg(path, {
      el: wrap, path, fileInput,
      value() { return st.value; },
      uploading() { return st.uploading; },
      mediaDelete() { return st.removedMedia && delCheck.checked && st.value !== st.removedMedia ? st.removedMedia : null; },
      snapshot() { return [st.value || '', delCheck.checked]; },
      focus() { if (focusTarget) focusTarget.focus(); },
      setError(m) { valErr = m || ''; paint(); }
    });
  }

  // ------------------------------------------------------------------ citation (DESIGN 4.6.1)
  const CITE = { paper: ['authors', 'title', 'venue'], conference: ['authors', 'title', 'event'], patent: ['inventors', 'title'] };
  function authorsNodes(s) {
    return String(s).split(new RegExp(PI_RE.source, 'g')).map((seg, i) => (i % 2 ? h('b', { class: 'pi' }, seg) : seg));
  }
  function citeNodes(text, parts) {
    const out = [];
    let pos = 0;
    [['authors', authorsNodes], ['inventors', authorsNodes], ['title', (s) => h('b', null, s)], ['venue', (s) => h('span', { class: 'venue' }, s)], ['event', (s) => h('span', { class: 'venue' }, s)]]
      .forEach(([k, fn]) => {
        const v = parts && parts[k];
        if (!v) return;
        const i = text.indexOf(v, pos);
        if (i < 0) return;
        out.push(text.slice(pos, i));
        out.push(fn(v));
        pos = i + v.length;
      });
    out.push(text.slice(pos));
    return out;
  }
  A.citeNodes = citeNodes;

  function citation(ctx, kind, item) {
    const keys = CITE[kind];
    const F = S.FIELDS[kind];
    const split = item ? S.splitCitation(kind, item) : { mode: 'standard', parts: {}, tail: '' };
    const st = { mode: split.mode };
    const partFields = keys.map((k) => tf(ctx, '/parts/' + k, F[k], { value: split.parts[k], rows: k === 'authors' || k === 'inventors' || k === 'title' ? 2 : 0 }));
    const tail = kind === 'patent' ? null : tf(ctx, '/tail', F.tail, { value: split.tail });
    const text = tf(ctx, '/text', F.text, { value: item ? item.text : '', rows: 4, help: (kind === 'patent' ? '발명자 · 제목은' : kind === 'conference' ? '저자 · 제목 · 학회명은' : '저자 · 제목 · 학술지는') + ' 이 문장 안에 그대로 들어 있어야 해요.' });
    const previewText = h('p', { class: 'preview__text' });
    const previewErr = h('div', { class: 'field__err', hidden: true });
    const preview = h('div', { class: 'preview', 'aria-live': 'off' }, h('p', { class: 'preview__label' }, icon('eyeOn'), '사이트에 이렇게 보여요'), previewText, previewErr);
    const manualNote = h('div', { hidden: true });
    const box = h('div');
    function parts() {
      const p = {};
      keys.forEach((k) => put(p, k, ctx.fields['/parts/' + k].value()));
      return p;
    }
    function fullText() {
      if (st.mode === 'manual') return text.value() || '';
      return S.composeCitation(kind, parts(), tail ? tail.value() || '' : '');
    }
    function renderPreview() {
      clear(previewText);
      const t = fullText();
      if (!t) { previewText.appendChild(h('span', { style: { color: 'var(--ink-3)' } }, (kind === 'patent' ? '발명자와' : '저자와') + ' 제목을 적으면 여기에 미리 보여요.')); return; }
      A.append(previewText, citeNodes(t, parts()));
      const doi = ctx.fields['/doi'] && ctx.fields['/doi'].value();
      if (doi) previewText.appendChild(h('span', { class: 'preview__doi' }, 'DOI ↗'));
    }
    function layout() {
      clear(box);
      if (st.mode === 'manual') {
        const toStd = h('button', { type: 'button', class: 'btn btn--secondary btn--sm', on: { click: convert } }, icon('refresh'), '표준 형식으로 다시 만들기');
        clear(manualNote).appendChild(h('div', { class: 'banner banner--warn' }, icon('info'),
          h('div', { class: 'banner__text' }, h('b', null, '직접 입력한 서지예요'),
            h('p', null, '이 항목은 표준 형식(' + keys.map((k) => F[k].label).join(', ') + (tail ? ', ' + F.tail.label : '') + ')과 달라서 전체 서지 문장을 그대로 고쳐요.')),
          h('div', { class: 'banner__actions' }, toStd)));
        manualNote.hidden = false;
        A.append(box, manualNote, h('div', { style: { height: '18px' } }), text.el, partFields.map((f) => [h('div', { style: { height: '18px' } }), f.el]));
      } else {
        manualNote.hidden = true;
        A.append(box, partFields.map((f, i) => [i ? h('div', { style: { height: '18px' } }) : null, f.el]), tail ? [h('div', { style: { height: '18px' } }), tail.el] : null);
      }
      A.append(box, h('div', { style: { height: '18px' } }), preview);
      renderPreview();
    }
    async function convert() {
      const p = parts();
      let guess = '';
      const t = text.value() || '';
      const last = [...keys].reverse().map((k) => p[k]).find(Boolean);
      if (tail && last) { const i = t.lastIndexOf(last); if (i >= 0 && t.slice(i + last.length).indexOf(', ') === 0) guess = t.slice(i + last.length + 2); }
      const after = S.composeCitation(kind, p, guess);
      const ok = await A.dialog({
        title: '표준 형식으로 다시 만들까요?', wide: true,
        body: [h('div', { class: 'beforeafter' }, h('div', null, h('b', null, '지금'), t), h('div', null, h('b', null, '바꾼 뒤'), after)),
          '바꾼 뒤에는 ' + keys.map((k) => F[k].label).join(' · ') + (tail ? ' · ' + F.tail.label : '') + ' 칸으로 고치고, 전체 문장은 저장할 때 다시 만들어져요.'],
        actions: [{ label: '취소', value: false }, { label: '다시 만들기', value: true, kind: 'primary' }], dismiss: false
      });
      if (!ok) return;
      st.mode = 'standard';
      if (tail) tail.set(guess);
      layout();
      ctx.changed();
      (partFields[0]).focus();
    }
    ctx.onChange(renderPreview);
    layout();
    ctx.fields['/text'].setError = (m) => {
      if (st.mode === 'manual') { text.f.setError(m); return; }
      clear(previewErr);
      if (m) { previewErr.appendChild(icon('alert')); previewErr.appendChild(h('span', null, m)); previewErr.hidden = false; } else previewErr.hidden = true;
    };
    ctx.fields['/text'].focus = () => (st.mode === 'manual' ? text.input.focus() : partFields[0].input.focus());
    return {
      el: box,
      mode: () => st.mode,
      parts,
      text: fullText,
      tailValue: () => (tail ? tail.value() || '' : ''),
      snapshot: () => [st.mode]
    };
  }

  // ------------------------------------------------------------------ groups
  function blockKo(col, bi) {
    return col.def.blocks ? col.def.blocks[bi].ko : '';
  }
  function peopleGroup(ctx, col, where, noun) {
    const sel = h('select', { class: 'select' });
    col.work.forEach((b, bi) => {
      const target = col.def.blocks ? h('optgroup', { label: blockKo(col, bi) }) : sel;
      (b.groups || []).forEach((g) => target.appendChild(h('option', { value: bi + '|' + g.label }, g.label)));
      if (target !== sel) sel.appendChild(target);
    });
    const first = col.work.reduce((acc, b, bi) => acc || ((b.groups || [])[0] ? bi + '|' + b.groups[0].label : ''), '');
    sel.value = where && where.label !== undefined && where.label !== null ? where.bi + '|' + where.label : first;
    const f = field({ label: '그룹', input: sel, required: true, help: ctx.o.mode === 'add' ? '새 ' + S.josa(noun || '구성원', '은', '는') + ' 고른 그룹의 맨 아래에 들어가요. 순서는 목록에서 바꿀 수 있어요.' : '다른 그룹을 고르면 그 그룹의 맨 아래로 옮겨져요.' });
    sel.addEventListener('change', () => ctx.changed());
    return ctx.reg('/_group', {
      el: f.el, input: sel, path: '/_group',
      value() { const v = sel.value; const i = v.indexOf('|'); return i < 0 ? null : { bi: Number(v.slice(0, i)), label: v.slice(i + 1) }; },
      snapshot() { return sel.value; },
      focus() { sel.focus(); },
      setError: (m) => f.setError(m)
    });
  }
  function yearGroup(ctx, col, where, itemFn) {
    const groups = (col.work[0] && col.work[0].groups) || [];
    const sel = h('select', { class: 'select' });
    sel.appendChild(h('option', { value: '' }, '자동 (연도에 맞춰 정해요)'));
    groups.forEach((g) => sel.appendChild(h('option', { value: 'g:' + g.label }, g.label)));
    sel.appendChild(h('option', { value: 'new' }, '새 그룹…'));
    const newInput = h('input', { class: 'input', type: 'text', maxlength: '60', autocomplete: 'off', placeholder: '예: ' + (col.def.before || '2027') });
    const newF = field({ label: '새 그룹 이름', input: newInput, help: '연도 4자리(예: 2027)나 자유로운 이름을 적어 주세요.' });
    newF.el.hidden = true;
    const f = field({ label: '그룹', input: sel, help: ' ', extra: newF.el });
    function autoLabel() {
      const it = itemFn();
      const r = S.groupFor(col.id, it, col.work);
      return r ? r.label : null;
    }
    function hint() {
      const v = sel.value;
      if (v === '') {
        const l = autoLabel();
        const exists = groups.some((g) => g.label === l);
        f.setHelp(l ? (exists ? '‘' + l + '’ 그룹에 들어가요.' : '새 그룹 ‘' + l + '’' + S.josa(l, '을', '를').slice(l.length) + ' 만들어 넣어요.') : '연도를 적으면 들어갈 그룹을 알려 드려요.');
      } else if (v === 'new') f.setHelp('새 그룹을 만들어 넣어요.');
      else f.setHelp('‘' + v.slice(2) + '’ 그룹에 넣어요.');
    }
    if (where && where.label !== undefined && where.label !== null) {
      sel.value = autoLabel() === where.label ? '' : 'g:' + where.label;
    }
    sel.addEventListener('change', () => { newF.el.hidden = sel.value !== 'new'; if (sel.value === 'new') newInput.focus(); hint(); ctx.changed(); });
    newInput.addEventListener('input', () => ctx.changed());
    newInput.addEventListener('blur', () => { newInput.value = line(newInput.value); ctx.check(); });
    ctx.onChange(hint);
    setTimeout(hint, 0);
    return ctx.reg('/_group', {
      el: f.el, input: sel, path: '/_group',
      value() {
        const v = sel.value;
        if (v === '') return { auto: true, label: autoLabel() };
        if (v === 'new') return { label: line(newInput.value), isNew: true };
        return { label: v.slice(2) };
      },
      snapshot() { return [sel.value, newInput.value]; },
      focus() { (sel.value === 'new' ? newInput : sel).focus(); },
      setError: (m) => (sel.value === 'new' ? newF.setError(m) : f.setError(m))
    });
  }

  // ------------------------------------------------------------------ builders per item kind
  const B = {};

  B.member = function (ctx, item) {
    const F = S.FIELDS.member;
    item = item || {};
    const ko = tf(ctx, '/nameKo', F.nameKo, { value: item.nameKo });
    const en = tf(ctx, '/nameEn', F.nameEn, { value: item.nameEn, spellcheck: false });
    const photo = imageField(ctx, '/photo', F.photo, item.photo);
    const period = tf(ctx, '/period', F.period, { value: item.period });
    const month = dateInput('시작한 달', 'month');
    const pt = h('input', { type: 'checkbox' });
    const pm = /^(\d{4})\. (\d{2})\./.exec(item.period || '');
    if (pm) month.value = pm[1] + '-' + pm[2];
    pt.checked = /\(Part time\)/.test(item.period || '');
    const compose = () => { if (!month.value) return; const [y, m] = month.value.split('-'); period.set(y + '. ' + m + '. ~' + (pt.checked ? ' (Part time)' : '')); ctx.touched.add('/period'); ctx.check(); };
    month.addEventListener('change', compose);
    pt.addEventListener('change', compose);
    const help = helper('달력에서 고르기', month, h('label', { class: 'check' }, pt, h('span', null, '파트타임')));
    const ls = lf(ctx, '/lines', F.lines, item.lines);
    const grp = peopleGroup(ctx, ctx.col, ctx.o.where);
    return {
      sections: [
        section('이름', h('div', { class: 'fieldrow' }, ko.el, en.el)),
        section(null, photo.el),
        section('기간 · 소개', period.el, help, h('div', { style: { height: '18px' } }), ls.el),
        section(null, grp.el)
      ],
      first: ko,
      item() {
        const o = {};
        put(o, 'nameKo', ko.value()); put(o, 'nameEn', en.value()); put(o, 'photo', photo.value()); put(o, 'period', period.value());
        o.lines = ls.value();
        return o;
      },
      to() { return grp.value(); },
      snapshot: () => [photo.snapshot(), grp.snapshot()]
    };
  };

  B.event = function (ctx, item) {
    const F = S.FIELDS.event;
    item = item || {};
    const title = tf(ctx, '/title', F.title, { value: item.title });
    const date = tf(ctx, '/date', F.date, { value: item.date, inputmode: 'decimal', norm: dateNorm });
    const d1 = dateInput('시작일'), d2 = dateInput('끝나는 날 (하루면 비워 두세요)');
    const compose = () => {
      const a = ymd(d1.value), b = ymd(d2.value);
      if (!a) return;
      let s = a.y + '.' + a.m + '.' + a.d;
      if (b && (b.y !== a.y || b.m !== a.m || b.d !== a.d)) {
        if (b.y !== a.y) s += '~' + b.y + '.' + b.m + '.' + b.d;
        else if (b.m !== a.m) s += '~' + b.m + '.' + b.d;
        else s += '~' + b.d;
      }
      date.set(s); ctx.touched.add('/date'); ctx.check();
    };
    d1.addEventListener('change', compose); d2.addEventListener('change', compose);
    const text = tf(ctx, '/text', F.text, { value: item.text, rows: 3 });
    const image = imageField(ctx, '/image', F.image, item.image);
    return {
      sections: [
        section('행사', title.el, h('div', { style: { height: '18px' } }), date.el, helper('달력에서 고르기', d1, h('span', { class: 'helper__label' }, '~'), d2), h('div', { style: { height: '18px' } }), text.el),
        section(null, image.el)
      ],
      first: title,
      item() { const o = {}; put(o, 'title', title.value()); put(o, 'date', date.value()); put(o, 'text', text.value()); put(o, 'image', image.value()); return o; },
      to() { return null; },
      snapshot: () => [image.snapshot()]
    };
  };

  B.notice = function (ctx, item) {
    const F = S.FIELDS.notice.text;
    const text = tf(ctx, '/', F, { value: typeof item === 'string' ? item : '', rows: 5,
      help: '‘2027학년도 1학기 석사과정 대학원생을 모집합니다’처럼 ‘YYYY학년도 N학기 ○○과정 대학원생을 모집합니다’ 문장을 그대로 쓰면 홈 화면과 메뉴에 모집 시기가 강조돼요. 이메일 주소는 자동으로 링크가 돼요. 홈 화면 공지 상자의 제목 ‘함께 연구할 대학원생을 찾습니다.’는 고정이라, 모집과 관계없는 공지도 그 제목 아래에 나와요.' });
    ctx.fields[''] = text; // errors for a notice string have the empty path
    const hint = h('div', { 'aria-live': 'polite' });
    const prev = h('p', { class: 'preview__text' });
    const preview = h('div', { class: 'preview' }, h('p', { class: 'preview__label' }, icon('eyeOn'), '사이트에 이렇게 보여요'), prev);
    function update() {
      const t = text.input.value;
      clear(hint);
      const m = RECRUIT_RE.exec(t);
      if (m) hint.appendChild(h('div', { class: 'banner banner--ok', style: { marginTop: '12px' } }, icon('okCircle'), h('div', { class: 'banner__text' }, h('b', null, '모집 시기가 강조돼요'), h('p', null, '홈 화면과 메뉴에 ‘' + m[0] + '’이 눈에 띄게 나와요.'))));
      clear(prev);
      const bold = (m ? [m[0] + ' 대학원생을 모집합니다'] : []).concat(['학부연구생, 인턴']);
      const marks = [];
      bold.forEach((ph) => { const i = t.indexOf(ph); if (ph && i >= 0) marks.push([i, i + ph.length, 'b']); });
      const re = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
      let mm;
      while ((mm = re.exec(t))) marks.push([mm.index, mm.index + mm[0].length, 'a']);
      marks.sort((x, y) => x[0] - y[0]);
      let pos = 0;
      marks.forEach(([a, b, tag]) => {
        if (a < pos) return;
        prev.appendChild(document.createTextNode(t.slice(pos, a)));
        prev.appendChild(h(tag === 'b' ? 'b' : 'span', { style: tag === 'a' ? { color: 'var(--accent)', textDecoration: 'underline' } : null }, t.slice(a, b)));
        pos = b;
      });
      prev.appendChild(document.createTextNode(t.slice(pos)));
      if (!t) prev.appendChild(h('span', { style: { color: 'var(--ink-3)' } }, '문장을 적으면 여기에 미리 보여요.'));
    }
    text.input.addEventListener('input', update);
    update();
    return {
      sections: [section('공지', text.el, hint, h('div', { style: { height: '18px' } }), preview)],
      first: text,
      item() { return text.value(); },
      to() { return null; },
      snapshot: () => []
    };
  };

  // event and history dates: 2026-03-02 · 2026/3/2 · 2026. 3. 2. · 2026년 3월 2일 → 2026.3.2 (the site's spelling);
  // ranges and anything else stay as typed
  function dateNorm(s) {
    const v = line(s);
    const m = /^(\d{4})\s*(?:[-./]|년)\s*(\d{1,2})\s*(?:[-./]|월)\s*(\d{1,2})\s*(?:일|\.)?$/.exec(v);
    if (!m) return v;
    const mo = Number(m[2]), d = Number(m[3]);
    return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? m[1] + '.' + mo + '.' + d : v;
  }
  function doiNorm(s) {
    let v = line(s);
    if (!v) return v;
    const bare = v.replace(/^doi:\s*/i, '').replace(/^https?:\/\/(dx\.)?doi\.org\//i, '');
    return /^10\.\d{4,9}\/\S+$/.test(bare) ? 'https://doi.org/' + bare : v;
  }

  B.paper = function (ctx, item) {
    const F = S.FIELDS.paper;
    item = item || null;
    const cite = citation(ctx, 'paper', item);
    const doi = tf(ctx, '/doi', F.doi, { value: item && item.doi, mono: true, norm: doiNorm, spellcheck: false, inputmode: 'url' });
    const date = tf(ctx, '/date', F.date, { value: item && item.date, placeholder: '22 MAY 2026' });
    const pick = dateInput('게재일 고르기');
    const year = yf(ctx, '/year', F.year, item ? item.year : undefined);
    pick.addEventListener('change', () => { const a = ymd(pick.value); if (!a) return; date.set(pad(a.d) + ' ' + MON[a.m - 1] + ' ' + a.y); ctx.touched.add('/date'); ctx.check(); });
    const autoYear = () => {
      const t = cite.tailValue();
      const m = /\((\d{4})\)/.exec(t) || /(\d{4})$/.exec(date.value() || '');
      if (m) year.auto(m[1]);
    };
    ctx.onChange(autoYear);
    const grp = ctx.col.def.grouping === 'year' ? yearGroup(ctx, ctx.col, ctx.o.where, () => build()) : null; // 대표 논문: one list
    function build() {
      const o = {};
      put(o, 'text', cite.text());
      put(o, 'doi', doi.value()); put(o, 'date', date.value()); put(o, 'year', year.value());
      o.parts = cite.parts();
      return o;
    }
    return {
      sections: [
        section('서지', cite.el),
        section('세부 정보', doi.el, h('div', { style: { height: '18px' } }), h('div', { class: 'fieldrow' }, h('div', null, date.el, helper('달력에서 고르기', pick)), year.el)),
        grp ? section(null, grp.el) : null
      ],
      first: ctx.fields['/parts/authors'],
      item: build,
      mode: cite.mode,
      to() { return grp ? grp.value() : null; },
      snapshot: () => [cite.snapshot(), grp ? grp.snapshot() : null]
    };
  };

  B.conference = function (ctx, item) {
    const F = S.FIELDS.conference;
    item = item || null;
    const cite = citation(ctx, 'conference', item);
    const code = tf(ctx, '/code', F.code, { value: item && item.code, mono: true, spellcheck: false });
    const year = yf(ctx, '/year', F.year, item ? item.year : undefined);
    const autoYear = () => {
      const src = (ctx.fields['/parts/event'].value() || '') + ' ' + (cite.tailValue() || '');
      const m = /(?:^|\D)((?:19|20)\d{2})(?:\D|$)/.exec(src);
      if (m) year.auto(m[1]);
    };
    ctx.onChange(autoYear);
    const grp = yearGroup(ctx, ctx.col, ctx.o.where, () => build());
    function build() {
      const o = {};
      put(o, 'text', cite.text()); put(o, 'code', code.value()); put(o, 'year', year.value());
      o.parts = cite.parts();
      return o;
    }
    return {
      sections: [section('서지', cite.el), section('세부 정보', h('div', { class: 'fieldrow' }, code.el, year.el)), section(null, grp.el)],
      first: ctx.fields['/parts/authors'],
      item: build,
      mode: cite.mode,
      to() { return grp.value(); },
      snapshot: () => [cite.snapshot(), grp.snapshot()]
    };
  };

  B.patent = function (ctx, item) {
    const F = S.FIELDS.patent;
    item = item || null;
    const cite = citation(ctx, 'patent', item);
    const number = tf(ctx, '/number', F.number, { value: item && item.number, spellcheck: false });
    const date = tf(ctx, '/date', F.date, { value: item && item.date });
    const pick = dateInput('등록일 고르기');
    pick.addEventListener('change', () => { const a = ymd(pick.value); if (!a) return; date.set(a.y + '.' + pad(a.m) + '.' + pad(a.d)); ctx.touched.add('/date'); ctx.check(); });
    // related patents: rows of {number, date}
    const rel = [];
    const relBox = h('div', { class: 'related' });
    const addBtn = h('button', { type: 'button', class: 'btn btn--secondary btn--sm' }, icon('plus'), '관련 특허 추가');
    function addRel(r) {
      const i = rel.length;
      const n = tf(ctx, '/related/' + i + '/number', F.relatedNumber, { value: r && r.number, label: '번호', help: '', spellcheck: false });
      const d = tf(ctx, '/related/' + i + '/date', F.relatedDate, { value: r && r.date, label: '날짜', help: '' });
      const rm = h('button', { type: 'button', class: 'btn btn--plain btn--icon', 'aria-label': '관련 특허 ' + (i + 1) + ' 빼기' }, icon('close'));
      const row = h('div', { class: 'related__row' }, n.el, d.el, rm);
      const entry = { n, d, row, gone: false };
      rm.addEventListener('click', () => { entry.gone = true; row.remove(); delete ctx.fields[n.path]; delete ctx.fields[d.path]; addBtn.hidden = false; ctx.changed(); addBtn.focus(); });
      rel.push(entry);
      relBox.appendChild(row);
      addBtn.hidden = rel.filter((x) => !x.gone).length >= F.related.maxItems;
    }
    (item && item.related || []).forEach(addRel);
    addBtn.addEventListener('click', () => { addRel(null); ctx.changed(); rel[rel.length - 1].n.focus(); });
    const relField = h('div', { class: 'field' }, h('div', { class: 'field__label' }, F.related.label), h('div', { class: 'field__help' }, A.yo(F.related.help) + ' (최대 ' + F.related.maxItems + '건)'), relBox, h('div', null, addBtn));
    const grp = yearGroup(ctx, ctx.col, ctx.o.where, () => build());
    function build() {
      const o = {};
      put(o, 'text', cite.text()); put(o, 'number', number.value()); put(o, 'date', date.value());
      const list = rel.filter((x) => !x.gone).map((x) => { const r = {}; put(r, 'number', x.n.value()); put(r, 'date', x.d.value()); return r; });
      if (list.length) o.related = list;
      o.parts = cite.parts();
      return o;
    }
    return {
      sections: [section('서지', cite.el), section('등록', h('div', { class: 'fieldrow' }, number.el, h('div', null, date.el, helper('달력에서 고르기', pick))), h('div', { style: { height: '18px' } }), relField), section(null, grp.el)],
      first: ctx.fields['/parts/inventors'],
      item: build,
      mode: cite.mode,
      to() { return grp.value(); },
      snapshot: () => [cite.snapshot(), grp.snapshot(), rel.filter((x) => !x.gone).length]
    };
  };

  B.project = function (ctx, item) {
    const F = S.FIELDS.project;
    item = item || {};
    const listId = A.uid('roles');
    const titleKo = tf(ctx, '/titleKo', F.titleKo, { value: item.titleKo, rows: 2 });
    const titleEn = tf(ctx, '/titleEn', F.titleEn, { value: item.titleEn, rows: 2, spellcheck: false });
    const role = tf(ctx, '/role', F.role, { value: item.role, list: listId, extra: h('datalist', { id: listId }, ['PI', 'Co-PI', '참여'].map((v) => h('option', { value: v }))) });
    const funder = tf(ctx, '/funder', F.funder, { value: item.funder });
    const program = tf(ctx, '/program', F.program, { value: item.program });
    const period = tf(ctx, '/period', F.period, { value: item.period, mono: true, placeholder: '2024.04.-2028.12.' });
    const m1 = dateInput('시작한 달', 'month'), m2 = dateInput('끝나는 달', 'month');
    const pm = /^(\d{4})\.(\d{2})\.-(\d{4})\.(\d{2})\.$/.exec(item.period || '');
    if (pm) { m1.value = pm[1] + '-' + pm[2]; m2.value = pm[3] + '-' + pm[4]; }
    const compose = () => { if (!m1.value || !m2.value) return; const [a, b] = m1.value.split('-'), [c, d] = m2.value.split('-'); period.set(a + '.' + b + '.-' + c + '.' + d + '.'); ctx.touched.add('/period'); ctx.check(); };
    m1.addEventListener('change', compose); m2.addEventListener('change', compose);
    const partners = tf(ctx, '/partners', F.partners, { value: item.partners });
    const keywords = lf(ctx, '/keywords', F.keywords, item.keywords);
    const image = imageField(ctx, '/image', F.image, item.image);
    const grp = yearGroup(ctx, ctx.col, ctx.o.where, () => build());
    function build() {
      const o = {};
      put(o, 'titleKo', titleKo.value()); put(o, 'titleEn', titleEn.value()); put(o, 'role', role.value()); put(o, 'funder', funder.value());
      put(o, 'program', program.value()); put(o, 'period', period.value()); put(o, 'partners', partners.value());
      o.keywords = keywords.value();
      put(o, 'image', image.value());
      return o;
    }
    return {
      sections: [
        section('과제', titleKo.el, h('div', { style: { height: '18px' } }), titleEn.el),
        section('지원 · 기간', h('div', { class: 'fieldrow' }, role.el, funder.el), h('div', { style: { height: '18px' } }), program.el, h('div', { style: { height: '18px' } }), period.el,
          helper('달력에서 고르기', m1, h('span', { class: 'helper__label' }, '~'), m2), h('div', { style: { height: '18px' } }), partners.el),
        section('키워드 · 그림', keywords.el, h('div', { style: { height: '18px' } }), image.el),
        section(null, grp.el)
      ],
      first: titleKo,
      item: build,
      to() { return grp.value(); },
      snapshot: () => [image.snapshot(), grp.snapshot()]
    };
  };

  B.history = function (ctx, item) {
    const F = S.FIELDS.history;
    item = item || {};
    const date = tf(ctx, '/date', F.date, { value: item.date, inputmode: 'decimal', norm: dateNorm });
    const pick = dateInput('날짜 고르기');
    pick.addEventListener('change', () => { const a = ymd(pick.value); if (!a) return; date.set(a.y + '.' + a.m + '.' + a.d); ctx.touched.add('/date'); ctx.check(); });
    const text = tf(ctx, '/text', F.text, { value: item.text, rows: 3 });
    return {
      sections: [section('연혁', date.el, helper('달력에서 고르기', pick), h('div', { style: { height: '18px' } }), text.el)],
      first: date,
      item() { const o = {}; put(o, 'date', date.value()); put(o, 'text', text.value()); return o; },
      to() { return null; },
      snapshot: () => []
    };
  };

  // ------------------------------------------------------------------ 2026-12-18: equipment, topics, recruit cards, page sections
  B.equipment = function (ctx, item) {
    const F = S.FIELDS.equipment;
    item = item || {};
    const name = tf(ctx, '/name', F.name, { value: item.name });
    const model = tf(ctx, '/model', F.model, { value: item.model });
    const specs = lf(ctx, '/specs', F.specs, item.specs);
    const image = imageField(ctx, '/image', F.image, item.image);
    const grp = peopleGroup(ctx, ctx.col, ctx.o.where, '장비');
    return {
      sections: [section('장비', name.el, gap(), model.el), section(null, specs.el), section(null, image.el), section(null, grp.el)],
      first: name,
      item() {
        const o = {};
        put(o, 'name', name.value()); put(o, 'model', model.value());
        o.specs = specs.value();
        put(o, 'image', image.value());
        return o;
      },
      to() { return grp.value(); },
      snapshot: () => [image.snapshot(), grp.snapshot()]
    };
  };

  B.topic = function (ctx, item) {
    const F = S.FIELDS.topic;
    item = item || {};
    const title = tf(ctx, '/title', F.title, { value: item.title, spellcheck: false });
    const accent = selectField(ctx, '/accent', F.accent, item.accent, [['maroon', '설계 · 마룬'], ['yellow', '생산 · 옐로'], ['green', '역학 · 그린']]);
    const bullets = lf(ctx, '/bullets', F.bullets, item.bullets);
    const image = imageField(ctx, '/image', F.image, item.image);
    return {
      sections: [section('분야', title.el, gap(), accent.el), section(null, bullets.el), section(null, image.el)],
      first: title,
      item() {
        const o = {};
        put(o, 'title', title.value()); put(o, 'accent', accent.value()); put(o, 'image', image.value());
        o.bullets = bullets.value();
        return o;
      },
      to() { return null; },
      snapshot: () => [image.snapshot()]
    };
  };

  B.recruit = function (ctx, item) {
    const F = S.FIELDS.recruit;
    item = item || {};
    const lang = selectField(ctx, '/lang', F.lang, item.lang, [['ko', '한국어 (KO)'], ['en', '영어 (EN)']]);
    const title = tf(ctx, '/title', F.title, { value: item.title });
    const paras = lf(ctx, '/paragraphs', F.paragraphs, item.paragraphs, { rows: 8 });
    return {
      sections: [section('카드', h('div', { class: 'fieldrow' }, lang.el, title.el)), section(null, paras.el)],
      first: title,
      item() {
        const o = {};
        put(o, 'lang', lang.value()); put(o, 'title', title.value());
        o.paragraphs = paras.value();
        return o;
      },
      to() { return null; },
      snapshot: () => []
    };
  };

  // a link for a contact detail: e-mail → mailto:, ORCID iD → orcid.org, https:// → itself, a phone number (labelled as
  // one) → tel:. A detail whose text did not change keeps the link it had.
  const ORCID_RE = /^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/;
  function telOf(v) { const d = String(v || '').replace(/[^\d+]/g, ''); return /^\+?\d{3,20}$/.test(d) ? 'tel:' + d : undefined; }
  function autoHref(label, v) {
    if (!v) return undefined;
    if (/^https:\/\//i.test(v)) return v;
    if (S.PATTERNS.email.test(v)) return 'mailto:' + v;
    if (ORCID_RE.test(v)) return 'https://orcid.org/' + v;
    if (/tel|phone|전화|휴대/i.test(label || '') && S.PATTERNS.phone.test(v)) return telOf(v);
    return undefined;
  }
  function withHref(v, orig) {
    if (orig && orig.value === v.value) { if (orig.href !== undefined) v.href = orig.href; return v; }
    const href = autoHref(v.label, v.value);
    if (href) v.href = href;
    return v;
  }

  // page sections (교수 소개, 홈 소개글, 연구 소개 글, 연락처): one form per block type
  const SB = {};
  SB.profile = function (ctx, b) {
    const F = S.FIELDS.profile;
    const name = tf(ctx, '/name', F.name, { value: b.name, spellcheck: false });
    const degree = tf(ctx, '/degree', F.degree, { value: b.degree, spellcheck: false });
    const position = tf(ctx, '/position', F.position, { value: b.position, spellcheck: false });
    const photo = imageField(ctx, '/photo', F.photo, b.photo);
    const fields = rowsField(ctx, '/fields', F.fields, b.fields, [
      { key: 'label', def: F.fieldLabel, opt: { spellcheck: false } },
      { key: 'value', def: F.fieldValue, opt: { spellcheck: false } }
    ], { noun: '연락 정보', add: '연락 정보 추가', grid: 'minmax(0, 9em) minmax(0, 1fr)', build: withHref });
    const linksLabel = tf(ctx, '/linksLabel', F.linksLabel, { value: b.linksLabel, spellcheck: false });
    const links = rowsField(ctx, '/links', F.links, b.links, [
      { key: 'label', def: F.linkLabel, opt: { spellcheck: false } },
      { key: 'url', def: F.linkUrl, opt: { mono: true, spellcheck: false, inputmode: 'url', placeholder: 'https://' } }
    ], { noun: '링크', add: '링크 추가', grid: 'minmax(0, 12em) minmax(0, 1fr)' });
    return {
      sections: [section('이름 · 직위', name.el, gap(), h('div', { class: 'fieldrow' }, degree.el, position.el)), section(null, photo.el),
        section('연락 정보', fields.el), section('프로필 링크', linksLabel.el, gap(), links.el)],
      first: name,
      item() {
        const o = { type: 'profile' };
        put(o, 'name', name.value()); put(o, 'degree', degree.value()); put(o, 'position', position.value()); put(o, 'photo', photo.value());
        o.fields = fields.value();
        put(o, 'linksLabel', linksLabel.value());
        o.links = links.value();
        return o;
      },
      to() { return null; },
      snapshot: () => [photo.snapshot()]
    };
  };
  SB.timeline = function (ctx, b) {
    const F = S.FIELDS.timeline;
    const heading = tf(ctx, '/heading', F.heading, { value: b.heading, spellcheck: false });
    const items = rowsField(ctx, '/items', F.items, b.items, [
      { key: 'date', def: F.date, opt: { spellcheck: false, placeholder: '2023.03 - Present' } },
      { key: 'text', def: F.text, opt: { rows: 2, spellcheck: false } }
    ], { noun: '항목', add: '항목 추가', grid: 'minmax(0, 11em) minmax(0, 1fr)', top: true });
    return {
      sections: [section(null, heading.el), section(null, items.el)],
      first: heading,
      item() {
        const o = { type: 'timeline' };
        put(o, 'heading', heading.value());
        put(o, 'kind', b.kind); // kept as it was (the site's styling key); a new list has none
        o.items = items.value();
        return o;
      },
      to() { return null; },
      snapshot: () => []
    };
  };
  SB.list = function (ctx, b) {
    const F = S.FIELDS.list;
    const heading = tf(ctx, '/heading', F.heading, { value: b.heading, spellcheck: false });
    const items = lf(ctx, '/items', F.items, b.items, { rows: 8 });
    return {
      sections: [section(null, heading.el), section(null, items.el)],
      first: heading,
      item() { const o = { type: 'list' }; put(o, 'heading', heading.value()); o.items = items.value(); return o; },
      to() { return null; },
      snapshot: () => []
    };
  };
  SB.text = function (ctx, b) {
    const F = S.FIELDS.text;
    const id = ctx.col.id;
    const heading = tf(ctx, '/heading', F.heading, { value: b.heading, spellcheck: false });
    const note = id === 'research' ? '비워 두면 사이트에 ‘아직 등록된 내용이 없습니다.’로 보여요.'
      : id === 'intro' ? '첫 문단의 ‘Based on’ 뒤 문장은 연구 소개 화면 맨 위에도 나와요.' : '';
    const paras = lf(ctx, '/paragraphs', F.paragraphs, b.paragraphs, { rows: 10, help: note });
    return {
      sections: [section(null, heading.el), section(null, paras.el)],
      first: heading,
      item() {
        const o = { type: 'text' };
        put(o, 'heading', heading.value());
        o.paragraphs = paras.value();
        if (!o.paragraphs.length) o.empty = true;
        return o;
      },
      to() { return null; },
      snapshot: () => []
    };
  };
  SB.contact = function (ctx, b) {
    const F = S.FIELDS.contact;
    const per = b.person || {};
    const heading = tf(ctx, '/heading', F.heading, { value: b.heading, spellcheck: false });
    const name = tf(ctx, '/person/name', F.name, { value: per.name, spellcheck: false });
    const aff = tf(ctx, '/person/affiliation', F.affiliation, { value: per.affiliation, rows: 2, spellcheck: false });
    const phone = tf(ctx, '/person/phone', F.phone, { value: per.phone, inputmode: 'tel', spellcheck: false });
    const email = tf(ctx, '/person/email', F.email, { value: per.email, inputmode: 'email', spellcheck: false });
    const emailNote = tf(ctx, '/person/emailNote', F.emailNote, { value: per.emailNote, spellcheck: false });
    const locHead = tf(ctx, '/locationsHeading', F.locationsHeading, { value: b.locationsHeading, spellcheck: false });
    const locs = rowsField(ctx, '/locations', F.locations, b.locations, [
      { key: 'campus', def: F.campus, opt: { spellcheck: false } },
      { key: 'address', def: F.address, opt: { rows: 2, spellcheck: false } },
      { key: 'rooms', def: F.rooms, rows: [{ key: 'label', def: F.roomLabel, opt: { spellcheck: false } }, { key: 'value', def: F.roomValue, opt: { spellcheck: false } }],
        o: { noun: '방', add: '방 추가', grid: 'minmax(0, 1fr) minmax(0, 1fr)' } }
    ], { noun: '캠퍼스', add: '캠퍼스 추가', labels: 'all', card: true });
    return {
      sections: [section(null, heading.el),
        section('연락할 사람', name.el, gap(), aff.el, gap(), h('div', { class: 'fieldrow' }, phone.el, email.el), gap(), emailNote.el),
        section('캠퍼스', locHead.el, gap(), locs.el)],
      first: heading,
      item() {
        const o = { type: 'contact' };
        put(o, 'heading', heading.value());
        const p = {};
        put(p, 'name', name.value()); put(p, 'affiliation', aff.value());
        put(p, 'phone', phone.value()); put(p, 'email', email.value()); put(p, 'emailNote', emailNote.value());
        // the links follow the number and the address; unchanged ones stay as they were
        put(p, 'phoneHref', p.phone === per.phone ? per.phoneHref : telOf(p.phone));
        put(p, 'emailHref', p.email === per.email ? per.emailHref : (p.email && S.PATTERNS.email.test(p.email) ? 'mailto:' + p.email : undefined));
        o.person = p;
        put(o, 'locationsHeading', locHead.value());
        o.locations = locs.value();
        return o;
      },
      to() { return null; },
      snapshot: () => []
    };
  };
  B.section = function (ctx, item) {
    const type = (item && item.type) || ctx.o.type;
    return SB[type](ctx, item || { type });
  };
  // the sheet's noun: a professor section says what kind it is
  function nounFor(col, o) {
    if (col.id === 'professor') {
      const t = (o.item && o.item.type) || o.type;
      return t === 'profile' ? '프로필' : (S.SECTION_KO[t] || '소개') + ' 묶음';
    }
    return NOUN[col.id];
  }

  // ------------------------------------------------------------------ open(col, {mode, item, where, errors}) → Promise<{item, to, mediaDelete} | {del: true} | null>
  let active = null;
  function open(col, o) {
    return new Promise((resolve) => {
      const id = col.id, kind = col.def.item;
      const ctx = makeCtx(col, o);
      const builder = B[kind](ctx, o.mode === 'edit' ? clone(o.item) : null);
      const noun = nounFor(col, o);
      const summary = h('div', { class: 'sheet__summary', hidden: true, tabindex: '-1' });
      const del = o.mode === 'edit' && !o.locked ? h('div', { class: 'sheet__danger' }, h('button', { type: 'button', class: 'btn btn--danger-text', on: { click: remove } }, icon('trash'), '이 항목 삭제')) : null;
      let finished = false;
      const snap = () => J([ctx.order.map((p) => { const f = ctx.fields[p]; return f && f.input ? f.input.value : null; }), builder.snapshot()]);
      ctx.check = () => {
        const errs = validate();
        show(errs, false);
        return errs;
      };
      function validate() {
        const item = builder.item();
        let errs = S.validateItem(id, item).map((e) => ({ path: e.path, message: A.yo(e.message), code: e.code }));
        if (builder.mode && builder.mode() === 'standard') {
          errs = errs.filter((e) => !(e.path === '/text' && e.code === 'required')); // the parts carry the required messages
        }
        const to = builder.to();
        if (to && col.def.grouping === 'year') {
          if (to.isNew) {
            if (!to.label) errs.push({ path: '/_group', message: '새 그룹 이름을 적어 주세요.' });
            else if (A.cpLen(to.label) > S.LIMITS.labelMax) errs.push({ path: '/_group', message: '그룹 이름은 ' + S.LIMITS.labelMax + '자까지 쓸 수 있어요.' });
            else if (col.work[0].groups.some((g) => g.label === to.label)) errs.push({ path: '/_group', message: '같은 이름의 그룹이 이미 있어요. 목록에서 골라 주세요.' });
          }
          if (to.label && S.isYearLabel(to.label)) {
            const y = S.yearOf(id, item);
            if (y !== null && y !== Number(to.label)) errs.push({ path: '/_group', message: '연도가 그룹 이름과 맞지 않아요 (그룹: ' + to.label + ', 연도: ' + y + ').' });
          }
        }
        if (col.def.free && !to) errs.push({ path: '/_group', message: '그룹을 골라 주세요.' });
        return errs;
      }
      function show(errs, all) {
        const by = new Map();
        const general = [];
        errs.forEach((e) => {
          const hit = fieldFor(ctx, e.path) || (e.path === '' && ctx.fields[''] ? { f: ctx.fields[''], rest: '' } : null);
          if (!hit) { general.push(e.message); return; }
          let msg = e.message;
          const m = /^\/(\d+)/.exec(hit.rest);
          if (m && hit.f.lines) msg = (Number(m[1]) + 1) + '번째 줄: ' + msg;
          if (!by.has(hit.f)) by.set(hit.f, msg);
        });
        ctx.order.forEach((p) => {
          const f = ctx.fields[p];
          if (!f || !f.setError) return;
          const visible = all || ctx.showAll || ctx.touched.has(p);
          f.setError(visible && by.has(f) ? by.get(f) : '');
        });
        if (all || ctx.showAll) {
          clear(summary);
          if (errs.length) {
            const n = by.size + general.length;
            summary.appendChild(h('div', { class: 'banner banner--bad', role: 'alert' }, icon('alert'),
              h('div', { class: 'banner__text' }, h('b', null, '고칠 곳이 ' + n + '개 있어요'),
                general.length ? h('ul', { class: 'banner__list' }, general.map((g) => h('li', null, g))) : h('p', null, '빨간 글씨를 확인해 주세요.'))));
            summary.hidden = false;
          } else summary.hidden = true;
        }
        return by;
      }
      const initialSnap = { v: null };
      const sh = A.sheet({
        title: (o.mode === 'add' ? noun + ' 추가' : noun + ' 편집'),
        body: [summary, builder.sections, del],
        onDone: done,
        onCancel: cancel,
        initial: () => (builder.first && builder.first.input) || null,
        onClose: () => { if (active && active.sheet === sh) active = null; }
      });
      initialSnap.v = snap();
      active = { sheet: sh, cancel: () => cancel(true) };
      if (o.errors && o.errors.length) {
        ctx.showAll = true;
        show(o.errors.map((e) => ({ path: e.path, message: A.yo(e.message) })), true);
      }
      function uploading() { return ctx.order.some((p) => ctx.fields[p] && ctx.fields[p].uploading && ctx.fields[p].uploading()); }
      function done() {
        if (finished) return;
        if (uploading()) { toast('사진을 올리는 중이에요. 다 올라가면 완료를 눌러 주세요.'); return; }
        ctx.showAll = true;
        const errs = validate();
        const by = show(errs, true);
        if (errs.length) {
          const first = ctx.order.map((p) => ctx.fields[p]).find((f) => f && by.has(f));
          if (first && first.focus) first.focus(); else summary.focus();
          A.announce('고칠 곳이 ' + (by.size || errs.length) + '개 있어요.');
          return;
        }
        finished = true;
        const item = builder.item();
        const to = builder.to();
        const media = ctx.order.map((p) => ctx.fields[p] && ctx.fields[p].mediaDelete && ctx.fields[p].mediaDelete()).filter(Boolean);
        sh.close();
        resolve({ item, to, mediaDelete: media });
      }
      async function cancel(fromRoute) {
        if (finished) return true;
        if (snap() !== initialSnap.v || uploading()) {
          const ok = await A.dialog({
            title: '편집한 내용을 버릴까요?', role: 'alertdialog', dismiss: false,
            actions: [{ label: '계속 편집', value: false }, { label: '버리기', value: true, kind: 'danger' }], initialIndex: 0
          });
          if (!ok) return false;
        }
        finished = true;
        sh.close(fromRoute ? { noFocus: true } : undefined);
        resolve(null);
        return true;
      }
      async function remove() {
        const ok = await A.edit.confirmDelete(col, o.item);
        if (!ok) return;
        finished = true;
        sh.close();
        resolve({ del: true });
      }
    });
  }

  A.forms = { open, get active() { return active; }, citeNodes };
}());
