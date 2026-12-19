/* SDAM 사이트 관리: theme and frame guard. Runs synchronously in <head> before the first paint.
   pref = ?theme=light|dark|auto (QA, this load only) || localStorage['sdam-theme'] (shared with the public site) || 'auto'.
   Sets html[data-theme] (light | dark) and html[data-theme-pref]; follows the device while pref is auto. */
(function (doc, win) {
  'use strict';
  var root = doc.documentElement;
  var ok = { light: 1, dark: 1, auto: 1 };
  var media = win.matchMedia ? win.matchMedia('(prefers-color-scheme: dark)') : null;
  var forced = '';
  var m = /[?&]theme=(light|dark|auto)(?:&|$)/.exec(win.location.search);
  if (m) forced = m[1];

  function stored() {
    try { var s = win.localStorage.getItem('sdam-theme'); return ok[s] === 1 ? s : ''; } catch (e) { return ''; }
  }
  function apply() {
    var pref = forced || stored() || 'auto';
    var dark = pref === 'dark' || (pref === 'auto' && !!(media && media.matches));
    var t = dark ? 'dark' : 'light';
    root.setAttribute('data-theme-pref', pref);
    root.setAttribute('data-theme', t);
    root.style.colorScheme = t;
    var tc = doc.querySelector('meta[name="theme-color"]');
    if (tc) tc.setAttribute('content', dark ? '#000000' : '#ffffff');
    return t;
  }
  apply();
  if (media) {
    var onChange = function () { apply(); };
    if (media.addEventListener) media.addEventListener('change', onChange); else if (media.addListener) media.addListener(onChange);
  }
  win.addEventListener('storage', function (e) { if (e.key === 'sdam-theme') apply(); });
  // The admin UI sets the preference through this (내 계정 → 화면 모드).
  win.SDAMTheme = {
    get: function () { return forced || stored() || 'auto'; },
    set: function (pref) {
      if (ok[pref] !== 1) return;
      forced = '';
      try { if (pref === 'auto') win.localStorage.removeItem('sdam-theme'); else win.localStorage.setItem('sdam-theme', pref); } catch (e) { /* storage blocked */ }
      return apply();
    },
    apply: apply
  };

  // Clickjacking guard: CSP frame-ancestors cannot be set from a meta tag, so refuse to run inside a frame.
  if (win.top !== win.self) {
    root.className += ' is-framed';
    win.SDAMFramed = true;
  }
}(document, window));
