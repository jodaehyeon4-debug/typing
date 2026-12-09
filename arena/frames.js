// @ts-check
// 스프라이트 프레임 목록 — 굽기(sheet.js)와 재생(game) 둘 다 이 목록을 쓴다.
// 동작마다 키프레임과 그 사이 중간 장면을 한 장씩 굽고, 게임은 시간에 맞춰 그 장을 보여 준다(킹오파식).
import { MOVES, REACT, GUARD, sample, blank, mix } from './moves.js?v=3';

const P = (o) => ({ ...GUARD, ...o });
const clipFrames = (clip) => {
  const ts = [];
  const K = clip.keys;
  for (let i = 0; i < K.length; i++) {
    ts.push(K[i][0]);
    if (i < K.length - 1) ts.push((K[i][0] + K[i + 1][0]) / 2);
  }
  return [...new Set(ts.map((t) => Math.round(t * 1000) / 1000))].sort((a, b) => a - b);
};

/** 쉬기(숨쉬듯 출렁) */
const IDLE = { dur: 0.8, loop: true, keys: [
  [0, P({ cr: 0.07 })], [0.2, P({ cr: 0.09, h: [0.21, 0.73, 0.12, 0.82] })], [0.4, P({ cr: 0.1, h: [0.21, 0.72, 0.12, 0.81] })], [0.6, P({ cr: 0.08 })], [0.8, P({ cr: 0.07 })]] };
/** 걷기 */
const WALK = { dur: 0.6, loop: true, keys: [
  [0, P({ f: [0.24, 0.04, -0.2, 0] })], [0.15, P({ f: [0.15, 0.07, -0.1, 0], cr: 0.06 })], [0.3, P({ f: [0.08, 0, -0.26, 0.04] })],
  [0.45, P({ f: [0.2, 0, -0.14, 0.07], cr: 0.06 })], [0.6, P({ f: [0.24, 0.04, -0.2, 0] })]] };

/** 반응 동작들을 클립 꼴로 */
const AIR = { dur: 0.3, loop: true, keys: [[0, REACT.air], [0.15, P({ ...REACT.air, h: [-0.3, 1.0, -0.2, 0.9], f: [0.3, 0.3, 0.05, 0.36] })], [0.3, REACT.air]] };
const DOWN = { dur: 0.2, keys: [[0, REACT.down], [0.2, REACT.down]] };
const GETUP = { dur: 0.42, keys: [[0, REACT.down], [0.2, { ...GUARD, cr: 0.3, bow: 0.4 }, 'out'], [0.42, GUARD, 'io']] };

export const CLIPS = {
  idle: IDLE, walk: WALK, air: AIR, down: DOWN, getup: GETUP,
  ...MOVES,
  high: REACT.high, mid: REACT.mid, low: REACT.low, block: REACT.block, stagger: REACT.stagger,
};

/** 굽는 장면 목록: [{ anim, i, t, pose, legs }] */
export function frameList() {
  const out = [];
  for (const [anim, clip] of Object.entries(CLIPS)) {
    const ts = anim === 'down' ? [0] : clipFrames(clip).filter((t) => !(clip.loop && t >= clip.dur - 1e-6));
    ts.forEach((t, i) => {
      const pose = sample(clip, t, blank());
      out.push({ anim, i, t, pose, legs: anim === 'down' ? 'sit' : 'free' });
    });
  }
  return out;
}

/** 재생: 이 동작의 t초에 보여 줄 장 번호 */
export function frameAt(meta, anim, t) {
  const a = meta[anim];
  if (!a) return 0;
  if (a.loop) t = t % a.dur;
  let k = 0;
  for (let i = 0; i < a.ts.length; i++) if (a.ts[i] <= t + 1e-6) k = i;
  return k;
}
export { mix };
