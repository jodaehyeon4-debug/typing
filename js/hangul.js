/* 한글 자모 분해·타수 계산·조합 중 글자 판정 */
'use strict';
const Hangul = (() => {
  const L = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
  const V = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ', 'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'];
  const T = ['', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ', 'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
  /* 겹모음·겹받침은 두 번 누른다. 쌍자음은 Shift와 함께 한 번 */
  const SPLIT = {
    'ㅘ': ['ㅗ', 'ㅏ'], 'ㅙ': ['ㅗ', 'ㅐ'], 'ㅚ': ['ㅗ', 'ㅣ'], 'ㅝ': ['ㅜ', 'ㅓ'], 'ㅞ': ['ㅜ', 'ㅔ'], 'ㅟ': ['ㅜ', 'ㅣ'], 'ㅢ': ['ㅡ', 'ㅣ'],
    'ㄳ': ['ㄱ', 'ㅅ'], 'ㄵ': ['ㄴ', 'ㅈ'], 'ㄶ': ['ㄴ', 'ㅎ'], 'ㄺ': ['ㄹ', 'ㄱ'], 'ㄻ': ['ㄹ', 'ㅁ'], 'ㄼ': ['ㄹ', 'ㅂ'],
    'ㄽ': ['ㄹ', 'ㅅ'], 'ㄾ': ['ㄹ', 'ㅌ'], 'ㄿ': ['ㄹ', 'ㅍ'], 'ㅀ': ['ㄹ', 'ㅎ'], 'ㅄ': ['ㅂ', 'ㅅ'],
  };
  const isSyl = (c) => { const n = c.charCodeAt(0); return n >= 0xac00 && n <= 0xd7a3; };
  const isJamo = (c) => { const n = c.charCodeAt(0); return n >= 0x3131 && n <= 0x318e; };
  const isHangul = (c) => isSyl(c) || isJamo(c);

  function jamo(c) {
    if (isSyl(c)) {
      const s = c.charCodeAt(0) - 0xac00;
      const l = Math.floor(s / 588), v = Math.floor((s % 588) / 28), t = s % 28;
      return [L[l], V[v], T[t]].filter(Boolean);
    }
    return [c];
  }
  /* 한 글자를 누르는 키 순서 */
  function keySeq(c) {
    const out = [];
    for (const j of jamo(c)) {
      if (SPLIT[j]) out.push(...SPLIT[j]); else out.push(j);
    }
    return out;
  }
  function keysOf(str) {
    let n = 0;
    for (const c of str) n += isHangul(c) ? keySeq(c).length : 1;
    return n;
  }
  /* 조합 중인 글자(partial)가 목표 글자(그리고 다음 글자) 쪽으로 가는 중인지 */
  function isPrefix(partial, target, next = '') {
    if (!partial) return true;
    if (partial === target) return true;
    if (!isHangul(partial)) return false;
    const a = keySeq(partial);
    const b = keySeq(target).concat(next ? keySeq(next) : []);
    if (a.length > b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }
  /* 영문 자판 상태로 친 글자인지 (한/영 안내용) */
  const hasLatin = (s) => /[A-Za-z]/.test(s);
  return { jamo, keySeq, keysOf, isPrefix, isHangul, isSyl, hasLatin };
})();
if (typeof module !== 'undefined') module.exports = Hangul;
