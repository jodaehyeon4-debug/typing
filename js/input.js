// 한글 입력기(IME)를 안전하게 다루는 입력창 도우미
import { sfx } from './sfx.js?v=11';

/**
 * opt.onChange(value) — 글자가 바뀔 때마다
 * opt.onSubmit(value) — Enter(또는 낱말 모드에서 띄어쓰기)로 제출
 * opt.spaceSubmits — true면 띄어쓰기도 제출
 */
export class TypingInput {
  constructor(el, opt) {
    this.el = el; this.opt = opt; this.composing = false; this.pendingSubmit = false;
    this.keyCount = 0;
    this.h = {
      compStart: () => { this.composing = true; },
      compEnd: () => {
        this.composing = false;
        if (this.clearing) return;
        if (this.pendingSubmit) { this.pendingSubmit = false; setTimeout(() => this.submit(), 0); }
      },
      input: () => {
        if (this.clearing) return;
        let v = this.el.value;
        if (this.opt.spaceSubmits && /\s/.test(v)) {
          const word = v.replace(/\s+/g, '');
          this.el.value = word;
          if (word) { this.submit(); return; }
        }
        // 줄바꿈 문자 제거
        if (/[\r\n]/.test(v)) { v = v.replace(/[\r\n]/g, ''); this.el.value = v; }
        this.opt.onChange && this.opt.onChange(this.el.value);
      },
      keydown: e => {
        const isEnter = e.key === 'Enter' || (e.code === 'Enter' || e.code === 'NumpadEnter') && (e.key === 'Process' || e.keyCode === 229);
        if (isEnter) {
          e.preventDefault();
          if (e.isComposing || this.composing) this.pendingSubmit = true;
          else this.submit();
          return;
        }
        if (e.key.length === 1 || e.key === 'Process' || e.key === 'Backspace') {
          this.keyCount++;
          if (e.key !== 'Backspace') sfx.key();
          this.opt.onKey && this.opt.onKey(e);
        }
      },
      block: e => { e.preventDefault(); this.opt.onCheat && this.opt.onCheat(); },
      before: e => {
        if (/^insertFrom(Paste|Drop|Yank)/.test(e.inputType || '')) { e.preventDefault(); this.opt.onCheat && this.opt.onCheat(); return; }
        // 자동완성·매크로처럼 한 번에 여러 글자가 들어오는 입력 막기(한글 조합은 한 글자씩)
        if (e.inputType === 'insertText' && e.data && e.data.length > 2) { e.preventDefault(); this.opt.onCheat && this.opt.onCheat(); }
      },
      blur: () => { if (this.active && !this.clearing) setTimeout(() => this.active && this.el.focus(), 30); }
    };
    el.addEventListener('compositionstart', this.h.compStart);
    el.addEventListener('compositionend', this.h.compEnd);
    el.addEventListener('input', this.h.input);
    el.addEventListener('keydown', this.h.keydown);
    el.addEventListener('beforeinput', this.h.before);
    for (const ev of ['paste', 'drop', 'copy', 'cut', 'contextmenu']) el.addEventListener(ev, this.h.block);
    el.addEventListener('blur', this.h.blur);
    el.setAttribute('autocomplete', 'off'); el.setAttribute('autocorrect', 'off');
    el.setAttribute('autocapitalize', 'off'); el.setAttribute('spellcheck', 'false');
    this.active = true;
    el.value = '';
    setTimeout(() => el.focus(), 50);
  }
  submit() {
    if (this.clearing) return;
    // 입력기에 따라 조합 끝과 Enter가 겹쳐 두 번 들어오는 경우 막기
    const now = performance.now();
    if (this.lastSubmitAt && now - this.lastSubmitAt < 80) return;
    this.lastSubmitAt = now;
    const v = this.el.value;
    this.opt.onSubmit && this.opt.onSubmit(v);
  }
  clear(then) {
    this.pendingSubmit = false;
    // 조합이 끝난 상태면 그냥 비운다(포커스를 빼면 크롬북 한글 입력기가 끊김)
    if (!this.composing) { this.el.value = ''; then && then(); return; }
    // 조합 중에 지우면 마지막 글자가 남는 브라우저가 있어 한 박자 뒤에 비운다
    this.clearing = true;
    this.el.blur(); this.el.value = '';
    setTimeout(() => {
      this.el.value = ''; this.clearing = false; this.composing = false;
      if (this.active) this.el.focus();
      then && then();
    }, 0);
  }
  destroy() {
    this.active = false;
    const el = this.el, h = this.h;
    el.removeEventListener('compositionstart', h.compStart);
    el.removeEventListener('compositionend', h.compEnd);
    el.removeEventListener('input', h.input);
    el.removeEventListener('keydown', h.keydown);
    el.removeEventListener('beforeinput', h.before);
    for (const ev of ['paste', 'drop', 'copy', 'cut', 'contextmenu']) el.removeEventListener(ev, h.block);
    el.removeEventListener('blur', h.blur);
  }
}
