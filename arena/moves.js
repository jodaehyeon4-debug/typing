// @ts-check
// 기술표 — 키프레임 애니메이션. 모든 길이는 파이터 키(FH)에 대한 비율.
// 자세 키: h=[앞손u,앞손v,뒷손u,뒷손v]  f=[앞발u,앞발v,뒷발u,뒷발v]  bow(상체 숙임 rad) lean(기울기) cr(웅크림) air(공중) nod(고개)
// keys: [[시각(초), 자세, 이징]]  hit: { t, kind: 'high'|'mid'|'low'|'launch'|'down', push, spark }  go: 앞으로 나가는 거리(FH 비율)

export const GUARD = { h: [0.21, 0.74, 0.12, 0.83], f: [0.15, 0, -0.17, 0], bow: 0.08, lean: 0, cr: 0.05, air: 0, nod: 0 };
const P = (o) => ({ ...GUARD, ...o });

export const MOVES = {
  // ── 손 ──
  jab: { dur: 0.24, go: 0.05, keys: [
    [0, GUARD],
    [0.05, P({ h: [0.14, 0.77, 0.12, 0.83], cr: 0.06 }), 'in'],
    [0.09, P({ h: [0.74, 0.8, 0.1, 0.82], bow: 0.14, f: [0.2, 0, -0.17, 0] }), 'snap'],
    [0.14, P({ h: [0.7, 0.8, 0.1, 0.82], bow: 0.14, f: [0.2, 0, -0.17, 0] })],
    [0.24, GUARD, 'out']], hit: { t: 0.09, kind: 'high', push: 0.06 } },
  straight: { dur: 0.32, go: 0.12, keys: [
    [0, GUARD],
    [0.06, P({ h: [0.22, 0.76, 0.02, 0.8], bow: 0.02, cr: 0.08 }), 'in'],
    [0.11, P({ h: [0.16, 0.8, 0.78, 0.8], bow: 0.24, lean: 0.06, f: [0.26, 0, -0.12, 0] }), 'snap'],
    [0.18, P({ h: [0.16, 0.8, 0.74, 0.8], bow: 0.24, lean: 0.06, f: [0.26, 0, -0.12, 0] })],
    [0.32, GUARD, 'out']], hit: { t: 0.11, kind: 'high', push: 0.1 } },
  hook: { dur: 0.34, go: 0.1, keys: [
    [0, GUARD],
    [0.07, P({ h: [-0.05, 0.82, 0.14, 0.84], bow: -0.05, cr: 0.09 }), 'in'],
    [0.13, P({ h: [0.6, 0.88, 0.1, 0.8], bow: 0.22, lean: 0.04, f: [0.22, 0, -0.15, 0] }), 'snap'],
    [0.2, P({ h: [0.5, 0.86, 0.1, 0.8], bow: 0.2, f: [0.22, 0, -0.15, 0] })],
    [0.34, GUARD, 'out']], hit: { t: 0.13, kind: 'high', push: 0.12 } },
  body: { dur: 0.32, go: 0.1, keys: [
    [0, GUARD],
    [0.06, P({ cr: 0.16, bow: 0.2, h: [0.1, 0.6, 0.1, 0.78] }), 'in'],
    [0.12, P({ cr: 0.16, bow: 0.32, h: [0.66, 0.52, 0.1, 0.76], f: [0.24, 0, -0.18, 0] }), 'snap'],
    [0.32, GUARD, 'out']], hit: { t: 0.12, kind: 'mid', push: 0.1 } },
  uppercut: { dur: 0.5, go: 0.12, keys: [
    [0, GUARD],
    [0.08, P({ cr: 0.2, bow: 0.3, h: [0.12, 0.45, 0.12, 0.7] }), 'in'],
    [0.16, P({ cr: 0, air: 0.14, bow: -0.12, h: [0.38, 1.22, 0.06, 0.78], f: [0.08, 0.12, -0.12, 0.04] }), 'snap'],
    [0.3, P({ air: 0.06, bow: -0.08, h: [0.3, 1.15, 0.06, 0.78] })],
    [0.5, GUARD, 'out']], hit: { t: 0.15, kind: 'launch', push: 0.08 } },
  // ── 발 ──
  lowkick: { dur: 0.34, go: 0.08, keys: [
    [0, GUARD],
    [0.07, P({ f: [0.3, 0.18, -0.17, 0], bow: 0.02 }), 'in'],
    [0.12, P({ f: [0.66, 0.08, -0.15, 0], bow: -0.08, lean: -0.04 }), 'snap'],
    [0.2, P({ f: [0.6, 0.08, -0.15, 0], bow: -0.08 })],
    [0.34, GUARD, 'out']], hit: { t: 0.12, kind: 'low', push: 0.08 } },
  highkick: { dur: 0.46, go: 0.1, keys: [
    [0, GUARD],
    [0.09, P({ f: [0.22, 0.42, -0.17, 0], bow: -0.1, cr: 0.02 }), 'in'],
    [0.17, P({ f: [0.7, 0.8, -0.16, 0], bow: -0.42, lean: -0.06, h: [0.05, 0.86, -0.12, 0.66] }), 'snap'],
    [0.27, P({ f: [0.62, 0.74, -0.16, 0], bow: -0.38, h: [0.05, 0.86, -0.12, 0.66] })],
    [0.46, GUARD, 'out']], hit: { t: 0.17, kind: 'high', push: 0.16 } },
  roundhouse: { dur: 0.58, go: 0.16, keys: [
    [0, GUARD],
    [0.1, P({ f: [0.1, 0, -0.32, 0.36], bow: 0.1, h: [0.2, 0.8, -0.05, 0.86] }), 'in'],
    [0.22, P({ f: [0.16, 0, 0.74, 0.68], bow: -0.48, lean: -0.08, h: [-0.04, 0.86, 0.12, 0.7] }), 'snap'],
    [0.34, P({ f: [0.16, 0, 0.6, 0.6], bow: -0.4 })],
    [0.58, GUARD, 'out']], hit: { t: 0.22, kind: 'down', push: 0.3 } },
  // ── 공중 추가타 (상대가 떠 있을 때) ──
  airpunch: { dur: 0.36, go: 0.08, keys: [
    [0, GUARD],
    [0.06, P({ cr: 0.14, bow: 0.1 }), 'in'],
    [0.14, P({ air: 0.3, cr: 0, h: [0.66, 1.02, 0.1, 0.86], f: [0.12, 0.18, -0.1, 0.24], bow: 0.05 }), 'snap'],
    [0.24, P({ air: 0.26, h: [0.6, 1.0, 0.1, 0.86], f: [0.12, 0.18, -0.1, 0.24] })],
    [0.36, GUARD, 'in']], hit: { t: 0.14, kind: 'air', push: 0.05 } },
  // ── 필살기 마무리 ──
  finisher: { dur: 0.7, go: 0.22, keys: [
    [0, GUARD],
    [0.1, P({ cr: 0.24, bow: 0.36, h: [0.05, 0.4, -0.1, 0.5] }), 'in'],
    [0.2, P({ air: 0.4, cr: 0, bow: -0.2, h: [0.42, 1.3, 0.3, 1.2], f: [0.1, 0.2, -0.1, 0.1] }), 'snap'],
    [0.42, P({ air: 0.3, bow: -0.15, h: [0.4, 1.25, 0.28, 1.15] })],
    [0.7, GUARD, 'in']], hit: { t: 0.2, kind: 'launch', push: 0.1, big: true } },
  // ── 받아치기(패리) ──
  parry: { dur: 0.36, go: 0, keys: [
    [0, GUARD],
    [0.05, P({ h: [0.5, 1.0, 0.36, 0.95], bow: -0.06 }), 'snap'],
    [0.2, P({ h: [0.44, 0.98, 0.3, 0.92] })],
    [0.36, GUARD, 'out']] },
  dash: { dur: 0.18, go: 0.35, keys: [
    [0, GUARD],
    [0.09, P({ bow: 0.22, lean: 0.08, cr: 0.1, f: [0.3, 0.05, -0.3, 0.1] }), 'in'],
    [0.18, GUARD, 'out']] },
  win: { dur: 1.2, loop: true, keys: [
    [0, P({ h: [0.1, 1.3, -0.05, 0.76], bow: -0.05, cr: 0 })],
    [0.3, P({ h: [0.1, 1.34, -0.05, 0.76], bow: -0.08, cr: 0, air: 0.04 }), 'out'],
    [0.6, P({ h: [0.1, 1.3, -0.05, 0.76], bow: -0.05, cr: 0 }), 'in'],
    [1.2, P({ h: [0.1, 1.3, -0.05, 0.76], bow: -0.05, cr: 0 })]] },
};

// ── 맞는 쪽 ──
export const REACT = {
  high: { dur: 0.36, keys: [
    [0, P({ h: [0.06, 0.66, -0.06, 0.7], bow: -0.32, lean: -0.08, nod: -0.45, cr: 0.08 }), 'snap'],
    [0.16, P({ h: [0.06, 0.68, -0.06, 0.72], bow: -0.24, nod: -0.3, cr: 0.08 })],
    [0.36, GUARD, 'out']] },
  mid: { dur: 0.4, keys: [
    [0, P({ h: [0.18, 0.5, 0.12, 0.52], bow: 0.48, cr: 0.16, nod: 0.3 }), 'snap'],
    [0.2, P({ h: [0.18, 0.52, 0.12, 0.54], bow: 0.4, cr: 0.14, nod: 0.2 })],
    [0.4, GUARD, 'out']] },
  low: { dur: 0.36, keys: [
    [0, P({ f: [0.02, 0.1, -0.2, 0], bow: 0.22, cr: 0.18, h: [0.1, 0.6, 0.0, 0.64] }), 'snap'],
    [0.36, GUARD, 'out']] },
  block: { dur: 0.3, keys: [
    [0, P({ h: [0.14, 0.98, 0.1, 0.92], bow: 0.12, cr: 0.1, nod: 0.2 }), 'snap'],
    [0.3, GUARD, 'out']] },
  stagger: { dur: 0.6, keys: [
    [0, P({ h: [-0.2, 0.9, -0.3, 0.8], bow: -0.42, lean: -0.1, nod: -0.4, cr: 0.04 }), 'snap'],
    [0.35, P({ h: [-0.1, 0.8, -0.2, 0.74], bow: -0.3, nod: -0.3 })],
    [0.6, GUARD, 'out']] },
  // 공중에 떠 있는 동안의 자세 (몸이 젖혀지고 팔다리가 흔들림)
  air: P({ h: [-0.25, 0.95, -0.35, 0.8], f: [0.25, 0.25, 0.1, 0.4], bow: -0.9, nod: -0.5, cr: 0 }),
  // 누워 있음 / 일어나기
  down: P({ h: [-0.5, 0.2, -0.62, 0.24], f: [0.42, 0, 0.3, 0], bow: -1.42, nod: -0.3, cr: 0.36 }),
};

// 이징
export const EASE = {
  lin: (k) => k,
  in: (k) => k * k,
  out: (k) => 1 - (1 - k) * (1 - k),
  snap: (k) => 1 - Math.pow(1 - k, 4),            // 공격이 '탁' 하고 뻗는 느낌
  io: (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2),
};

/** 키프레임 사이를 이어 자세 하나를 만든다 */
export function sample(clip, t, out) {
  const K = clip.keys;
  if (clip.loop) t = t % clip.dur;
  let i = 0;
  while (i < K.length - 1 && K[i + 1][0] <= t) i++;
  const a = K[i], b = K[Math.min(K.length - 1, i + 1)];
  const span = b[0] - a[0], k = span > 0 ? Math.min(1, Math.max(0, (t - a[0]) / span)) : 1;
  const e = (EASE[b[2] || 'io'] || EASE.io)(k);
  mix(a[1], b[1], e, out);
  return out;
}
export function mix(A, B, k, out) {
  for (let j = 0; j < 4; j++) { out.h[j] = A.h[j] + (B.h[j] - A.h[j]) * k; out.f[j] = A.f[j] + (B.f[j] - A.f[j]) * k; }
  out.bow = A.bow + (B.bow - A.bow) * k; out.lean = A.lean + (B.lean - A.lean) * k;
  out.cr = A.cr + (B.cr - A.cr) * k; out.air = A.air + (B.air - A.air) * k; out.nod = A.nod + (B.nod - A.nod) * k;
  return out;
}
export const blank = () => ({ h: [0, 0, 0, 0], f: [0, 0, 0, 0], bow: 0, lean: 0, cr: 0, air: 0, nod: 0 });
export const copy = (src, out) => mix(src, src, 0, out);

// 콤보 루트 — 맞힌 낱말 수와 낱말 길이(힘)로 다음 기술을 고른다
const LIGHT = ['jab', 'jab', 'straight'], MED = ['hook', 'lowkick', 'body', 'highkick'], HEAVY = ['roundhouse', 'highkick', 'uppercut'];
/** @param {number} n 이번 콤보에서 몇 번째 타격인가(1부터) @param {number} power 1 약 · 2 중 · 3 강 @param {boolean} foeAir 상대가 떠 있나 */
export function pickMove(n, power, foeAir) {
  if (foeAir) return 'airpunch';
  if (n > 0 && n % 6 === 0) return 'uppercut';          // 여섯 번째마다 띄우기 → 공중 추가타
  if (n > 0 && n % 10 === 0) return 'roundhouse';
  const set = power >= 3 ? HEAVY : power === 2 ? MED : LIGHT;
  return set[(n - 1) % set.length];
}
