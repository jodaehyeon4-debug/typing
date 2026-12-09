/* 타자 입력기: 한글 조합(IME)을 따라가며 맞음·틀림·진행을 알려 준다 */
'use strict';
const Typer = (() => {
  let el = null;
  let target = '';
  let opts = {};
  let h = {};
  let composing = false;
  let active = false;
  let locked = false;
  let startT = 0;
  let counted = new Set();
  let errors = 0;
  let maxProg = 0;
  let lastDone = 0;
  let lastValue = '';
  let pendingSubmit = 0;
  let st = null;
  const now = () => performance.now();

  function init(input) {
    el = input;
    el.addEventListener('compositionstart', () => { composing = true; });
    el.addEventListener('compositionend', () => { composing = false; setTimeout(onChange, 0); });
    el.addEventListener('input', (e) => {
      if (typeof e.isComposing === 'boolean') composing = e.isComposing;
      onChange();
    });
    el.addEventListener('keydown', onKey);
    el.addEventListener('paste', (e) => e.preventDefault());
    el.addEventListener('drop', (e) => e.preventDefault());
    el.addEventListener('beforeinput', (e) => {
      if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop') e.preventDefault();
    });
    el.addEventListener('blur', () => { if (active && h.blur) h.blur(); });
    el.addEventListener('focus', () => { if (h.focus) h.focus(); });
    el.addEventListener('mousedown', (e) => { e.preventDefault(); el.focus(); });
  }

  function onKey(e) {
    if (!active) return;
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End', 'ArrowUp', 'ArrowDown'].includes(e.key) && !e.isComposing) {
      if (h.key && h.key(e) === true) { e.preventDefault(); return; }
      e.preventDefault();
      return;
    }
    if (e.key === 'Tab' || e.key === 'Escape') {
      e.preventDefault();
      if (h.key) h.key(e);
      return;
    }
    if (!e.repeat && e.key !== 'Shift' && e.key !== 'Control' && e.key !== 'Alt' && e.key !== 'HangulMode' && e.key !== 'Process') {
      if (h.keypress) h.keypress(e);
    } else if (e.key === 'Process' && !e.repeat && h.keypress) {
      h.keypress(e);
    }
    const keys = opts.keys || ['Enter'];
    const isSubmitKey = (e.key === 'Enter' && keys.includes('Enter')) || ((e.key === ' ' || e.code === 'Space') && keys.includes(' '));
    if (isSubmitKey) {
      if (e.key === 'Enter' && !e.isComposing) e.preventDefault();
      clearTimeout(pendingSubmit);
      pendingSubmit = setTimeout(trySubmit, e.isComposing ? 30 : 0);
    } else if (e.key === 'Enter') {
      e.preventDefault();
    }
  }

  function analyze(v) {
    const t = target;
    const n = v.length;
    const chars = [];
    let prog = 0;
    let contiguous = true;
    let bad = false;
    for (let i = 0; i < t.length; i++) {
      let s;
      if (i < n) {
        const last = i === n - 1;
        if (last && composing) {
          if (v[i] === t[i]) s = 'ok';
          else s = Hangul.isPrefix(v[i], t[i], t[i + 1] || '') ? 'comp' : 'bad';
        } else {
          s = v[i] === t[i] ? 'ok' : 'bad';
        }
      } else s = i === n ? 'cur' : 'todo';
      if (s === 'bad') bad = true;
      if (contiguous && s === 'ok') prog = i + 1; else contiguous = false;
      chars.push(s);
    }
    const extra = n > t.length ? v.slice(t.length) : '';
    if (extra && !(opts.keys || []).includes(' ')) bad = true;
    if (extra.trim()) bad = true;
    return { v, chars, prog, bad, extra, composing, n };
  }

  function onChange() {
    if (!active || !el) return;
    if (locked) { if (!composing && el.value) el.value = ''; return; }
    let v = el.value;
    if (!composing && v.length > target.length + (opts.maxExtra || 4)) {
      v = v.slice(0, target.length + (opts.maxExtra || 4));
      el.value = v;
    }
    if (v === lastValue && st) return;
    lastValue = v;
    if (v.length && !startT) { startT = now(); if (h.start) h.start(); }
    st = analyze(v);
    /* 확정된 칸이 처음 틀렸을 때만 오타로 센다 */
    const committedEnd = composing ? v.length - 1 : v.length;
    for (let i = 0; i < Math.min(committedEnd, target.length); i++) {
      if (st.chars[i] === 'bad' && !counted.has(i)) {
        counted.add(i);
        errors++;
        if (h.error) h.error(i);
      }
    }
    if (st.prog > maxProg) {
      for (let i = maxProg; i < st.prog; i++) if (h.char) h.char(i, target[i]);
      maxProg = st.prog;
    }
    if (h.ime) h.ime(Hangul.hasLatin(v) && !Hangul.hasLatin(target));
    if (h.progress) h.progress(st);
    if (opts.submit === 'auto' && !composing && v === target) done(false);
    else if ((opts.keys || []).includes(' ') && !composing && /\s$/.test(v)) trySubmit();
  }

  function trySubmit() {
    if (!active || locked) return;
    const raw = el.value;
    const v = (opts.keys || []).includes(' ') ? raw.replace(/\s+$/, '') : raw;
    if (v === target) { done(false); return; }
    if (opts.allowErrors && v.length >= target.length) { done(true); return; }
    if (v !== raw && !composing) { el.value = v; lastValue = ''; onChange(); }
    if (h.reject) h.reject(st);
  }

  function done(withErrors) {
    const t = now();
    if (t - lastDone < 60) return;
    lastDone = t;
    const v = el.value.replace(/\s+$/, '');
    let okKeys = 0, okChars = 0;
    for (let i = 0; i < target.length; i++) {
      if (v[i] === target[i]) { okKeys += Hangul.keysOf(target[i]); okChars++; }
    }
    const res = {
      target, typed: v, errors, withErrors,
      keys: okKeys, chars: target.length, okChars,
      time: Math.max(250, t - (startT || t)),
      acc: target.length ? clamp(1 - errors / target.length, 0, 1) : 1,
    };
    res.acc = Math.min(res.acc, okChars / Math.max(1, target.length));
    active = false;
    el.value = '';
    lastValue = '';
    if (h.complete) h.complete(res);
  }

  return {
    init,
    set(t, o = {}, handlers) {
      target = t;
      opts = Object.assign({ submit: 'auto', keys: ['Enter'], allowErrors: false, maxExtra: 4 }, o);
      if (handlers) h = handlers;
      counted = new Set(); errors = 0; maxProg = 0; startT = 0; lastValue = ''; st = null;
      active = true;
      locked = false;
      if (el) {
        el.readOnly = false;
        if (!composing) el.value = '';
      }
      st = analyze('');
      if (h.progress) h.progress(st);
    },
    handlers(x) { h = x; },
    stop() { active = false; clearTimeout(pendingSubmit); if (el) el.value = ''; },
    lock(b) {
      locked = b;
      if (!el) return;
      el.readOnly = b;
      el.value = '';
      lastValue = '';
      if (composing && document.activeElement === el) { el.blur(); composing = false; el.focus({ preventScroll: true }); }
      if (!b && active) { st = analyze(''); if (h.progress) h.progress(st); }
    },
    focus() { if (el && document.activeElement !== el) el.focus({ preventScroll: true }); },
    isFocused() { return el && document.activeElement === el; },
    get active() { return active; },
    get locked() { return locked; },
    get target() { return target; },
    get state() { return st; },
    get errors() { return errors; },
    get startedAt() { return startT; },
    get progress() { return maxProg; },
    elapsed() { return startT ? now() - startT : 0; },
  };
})();

/* 목표 글자와 입력 상태를 글자 칸 HTML로.
   overlay: 틀린 칸·조합 중인 칸에 친 글자를 겹쳐 보여 준다(낱말용) */
function charsHTML(target, st, overlay = false) {
  let out = '';
  const chars = st ? st.chars : [];
  for (let i = 0; i < target.length; i++) {
    const s = chars[i] || 'todo';
    const c = target[i];
    let shown = c;
    if (overlay && st && (s === 'bad' || s === 'comp') && st.v[i] !== undefined) shown = st.v[i];
    const sp = c === ' ';
    out += `<span class="ch ${s}${sp ? ' sp' : ''}">${sp && !(overlay && s === 'bad') ? '&nbsp;' : esc(shown)}</span>`;
  }
  if (overlay && st && st.extra && st.extra.trim()) out += `<span class="ch bad extra">${esc(st.extra)}</span>`;
  return out;
}
/* 친 글자 줄 (한컴 타자처럼 목표 글 아래에 따로 보여 준다) */
function typedHTML(target, st) {
  if (!st || !st.v) return '<span class="caret"></span>';
  let out = '';
  for (let i = 0; i < st.v.length; i++) {
    const c = st.v[i];
    let s = i < target.length ? st.chars[i] : 'bad';
    if (i === st.v.length - 1 && st.composing && s !== 'bad') s = 'comp';
    out += `<span class="ty ${s}">${c === ' ' ? '&nbsp;' : esc(c)}</span>`;
  }
  return out + '<span class="caret"></span>';
}
