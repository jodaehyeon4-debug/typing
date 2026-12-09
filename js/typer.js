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
  let held = false;
  let holdT = 0;
  let heldComp = false;
  let startT = 0;
  let counted = new Set();
  let fired = new Set();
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
    /* 조합이 끝나면 값이 그대로여도 다시 판정한다(마지막 글자 확정·자동 제출) */
    el.addEventListener('compositionend', () => { composing = false; lastValue = null; setTimeout(onChange, 0); });
    el.addEventListener('input', (e) => {
      if (typeof e.isComposing === 'boolean') composing = e.isComposing;
      onChange();
    });
    el.addEventListener('keydown', onKey);
    /* 화살표·마우스로 커서가 앞으로 가도 늘 끝에서 이어 치게 한다 */
    el.addEventListener('keyup', caretEnd);
    el.addEventListener('select', caretEnd);
    el.addEventListener('paste', (e) => e.preventDefault());
    el.addEventListener('drop', (e) => e.preventDefault());
    el.addEventListener('beforeinput', (e) => {
      if (e.inputType === 'insertFromPaste' || e.inputType === 'insertFromDrop') e.preventDefault();
    });
    el.addEventListener('blur', () => { if (active && h.blur) h.blur(); });
    el.addEventListener('focus', () => { if (h.focus) h.focus(); });
    el.addEventListener('mousedown', (e) => { e.preventDefault(); el.focus(); });
  }

  function caretEnd() {
    if (!el || composing) return;
    const n = el.value.length;
    if (el.selectionStart !== n || el.selectionEnd !== n) el.setSelectionRange(n, n);
  }

  const NAV = ['ArrowLeft', 'ArrowRight', 'Home', 'End', 'ArrowUp', 'ArrowDown'];
  function onKey(e) {
    if (!active) return;
    /* 한글 조합 중에는 key가 'Process'로 오므로 code로도 확인한다 */
    const k = e.key === 'Process' || e.key === 'Unidentified' ? e.code : e.key;
    if (NAV.includes(k)) {
      e.preventDefault();
      if (h.key) h.key({ key: k, code: e.code, isComposing: e.isComposing, repeat: e.repeat });
      return;
    }
    if (e.key === 'Escape') {
      /* 멈춤은 여기서만 처리한다(같은 키가 문서로 올라가 바로 풀리지 않게) */
      e.preventDefault();
      e.stopPropagation();
      if (h.key) h.key(e);
      return;
    }
    if (e.key === 'Tab') {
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
    const isEnter = e.key === 'Enter' || e.code === 'Enter' || e.code === 'NumpadEnter';
    const isSpace = e.key === ' ' || e.code === 'Space';
    const isSubmitKey = (isEnter && keys.includes('Enter')) || (isSpace && keys.includes(' '));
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
    if (!active || !el || held) return;
    if (locked) { if (!composing && el.value) el.value = ''; return; }
    let v = el.value;
    if (!composing && v.length > target.length + (opts.maxExtra || 4)) {
      v = v.slice(0, target.length + (opts.maxExtra || 4));
      el.value = v;
    }
    if (v === lastValue && st && st.composing === composing) return;
    lastValue = v;
    caretEnd();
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
      for (let i = maxProg; i < st.prog; i++) if (!fired.has(i)) { fired.add(i); if (h.char) h.char(i, target[i]); }
      maxProg = st.prog;
    }
    if (opts.allowErrors) {
      /* 긴 글은 한컴 타자처럼 틀린 칸을 두고 계속 칠 수 있으니, 처음 맞힌 칸마다 알려 준다 */
      for (let i = 0; i < Math.min(committedEnd, target.length); i++) {
        if (st.chars[i] === 'ok' && !fired.has(i)) { fired.add(i); if (h.char) h.char(i, target[i]); }
      }
    }
    if (h.ime) h.ime(Hangul.hasLatin(v) && !Hangul.hasLatin(target));
    if (h.progress) h.progress(st);
    if (opts.submit === 'auto' && !composing && v === target) done(false);
    else if ((opts.keys || []).includes(' ') && !composing && /\s$/.test(v)) trySubmit();
  }

  function trySubmit() {
    if (!active || locked || held) return;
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
    /* Space·Enter로 예약해 둔 제출이 다음 낱말에서 다시 돌지 않게 */
    clearTimeout(pendingSubmit); pendingSubmit = 0;
    const v = el.value.replace(/\s+$/, '');
    let okKeys = 0, okChars = 0;
    for (let i = 0; i < target.length; i++) {
      if (v[i] === target[i]) { okKeys += Hangul.keysOf(target[i]); okChars++; }
    }
    /* 첫 글쇠를 누른 순간부터 재므로, 글쇠 n번 사이의 간격 n-1개에 한 칸을 더해 n타 시간으로 맞춘다 */
    const raw = t - (startT || t);
    const res = {
      target, typed: v, errors, withErrors,
      keys: okKeys, chars: target.length, okChars,
      time: Math.max(250, raw + raw / Math.max(1, okKeys - 1)),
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
      clearTimeout(pendingSubmit); pendingSubmit = 0;
      target = t;
      opts = Object.assign({ submit: 'auto', keys: ['Enter'], allowErrors: false, maxExtra: 4 }, o);
      if (handlers) h = handlers;
      counted = new Set(); fired = new Set(); errors = 0; maxProg = 0; startT = 0; lastValue = ''; st = null;
      active = true;
      locked = false;
      if (el) {
        el.readOnly = held;
        if (!composing) el.value = '';
      }
      if (h.ime) h.ime(false);
      st = analyze('');
      if (h.progress) h.progress(st);
    },
    handlers(x) { h = x; },
    stop() { active = false; held = false; clearTimeout(pendingSubmit); pendingSubmit = 0; if (el) { el.value = ''; el.readOnly = false; } if (h.ime) h.ime(false); },
    lock(b) {
      locked = b;
      if (!el) return;
      el.readOnly = b || held;
      el.value = '';
      lastValue = '';
      /* 친 글을 비웠으니 진행도 처음부터 다시 센다 */
      maxProg = 0; fired = new Set(); startT = 0;
      if (h.ime) h.ime(false);
      if (composing && document.activeElement === el) { el.blur(); composing = false; el.focus({ preventScroll: true }); }
      if (!b && active) { st = analyze(''); if (h.progress) h.progress(st); }
    },
    /* 멈춤: 친 글과 진행을 그대로 두고, 멈춘 시간은 타수 시간에서 뺀다 */
    hold(b) {
      if (!el || held === b) return;
      held = b;
      el.readOnly = b || locked;
      if (b) {
        holdT = now();
        heldComp = composing;
        clearTimeout(pendingSubmit); pendingSubmit = 0;
        if (document.activeElement === el) el.blur();
        composing = false;
      } else {
        if (startT) startT += now() - holdT;
        /* 조합하던 글자는 멈출 때 반쪽(ㅇ 등)으로 굳어 버리므로, 다시 시작할 때 지우고 그 글자부터 새로 치게 한다 */
        if (heldComp && el.value) {
          const i = el.value.length - 1;
          if (el.value[i] !== target[i]) el.value = el.value.slice(0, -1);
        }
        heldComp = false;
        lastValue = null;
        if (active && !locked) onChange();
      }
    },
    focus() { if (el && document.activeElement !== el) el.focus({ preventScroll: true }); },
    isFocused() { return el && document.activeElement === el; },
    get active() { return active; },
    get locked() { return locked; },
    get held() { return held; },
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
  let out = '<span class="wd">';
  const chars = st ? st.chars : [];
  for (let i = 0; i < target.length; i++) {
    const s = chars[i] || 'todo';
    const c = target[i];
    let shown = c;
    if (overlay && st && (s === 'bad' || s === 'comp') && st.v[i] !== undefined) shown = st.v[i];
    const sp = c === ' ';
    out += `<span class="ch ${s}${sp ? ' sp' : ''}">${sp && !(overlay && s === 'bad') ? '&nbsp;' : esc(shown)}</span>`;
    if (sp && i < target.length - 1) out += '</span><span class="wd">';
  }
  if (overlay && st && st.extra && st.extra.trim()) out += `<span class="ch bad extra">${esc(st.extra)}</span>`;
  return out + '</span>';
}
/* 친 글자 줄 (한컴 타자처럼 목표 글 아래에 따로 보여 준다) */
function typedHTML(target, st) {
  if (!st || !st.v) return '<span class="caret"></span>';
  let out = '<span class="wd">';
  for (let i = 0; i < st.v.length; i++) {
    const c = st.v[i];
    let s = i < target.length ? st.chars[i] : 'bad';
    if (i === st.v.length - 1 && st.composing && s !== 'bad') s = 'comp';
    out += `<span class="ty ${s}">${c === ' ' ? '&nbsp;' : esc(c)}</span>`;
    if (c === ' ' && i < st.v.length - 1) out += '</span><span class="wd">';
  }
  return out + '<span class="caret"></span></span>';
}
