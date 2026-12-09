// 필살기 컷신 — 화면이 어두워지고 캐릭터 얼굴 띠가 오른쪽에서 확 들어왔다 왼쪽으로 빠진다
export const CUT_LEN = 1.15;
const BAND_Y = 30, BAND_H = 156;

/** @param {CanvasRenderingContext2D} ctx */
export function drawCutin(ctx, cut, W, H, color = '255,210,120') {
  if (!cut) return;
  const t = cut.t;
  if (t >= CUT_LEN) return;
  const inT = 0.12, outT = CUT_LEN - 0.18;
  // 화면 어둡게
  const dark = Math.min(1, t / 0.08) * (t > outT ? Math.max(0, 1 - (t - outT) / 0.18) : 1);
  ctx.fillStyle = `rgba(2,2,8,${0.72 * dark})`; ctx.fillRect(-8, -8, W + 16, H + 16);
  // 띠 위치 (정수 px)
  let x = 0;
  if (t < inT) x = Math.round(W * (1 - t / inT) ** 2);
  else if (t > outT) x = -Math.round(W * ((t - outT) / 0.18) ** 2);
  else x = -Math.round((t - inT) * 8);
  ctx.save();
  ctx.beginPath(); ctx.rect(x, BAND_Y, W + 16, BAND_H); ctx.clip();
  ctx.fillStyle = '#05040a'; ctx.fillRect(x, BAND_Y, W + 16, BAND_H);
  if (cut.img) {
    const im = cut.img, s = Math.max(BAND_H / im.height, W / im.width);
    const k = s >= 1 ? Math.floor(s) || 1 : s;
    const w = Math.round(im.width * k), h = Math.round(im.height * k);
    ctx.drawImage(im, x, BAND_Y + Math.round((BAND_H - h) / 2), w, h);
  }
  // 띠 위를 흐르는 속도선
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 18; i++) {
    const yy = BAND_Y + ((i * 37) % BAND_H), len = 30 + (i * 53) % 70;
    const xx = ((W + 200) - ((t * 900 + i * 97) % (W + 200))) + x;
    ctx.fillStyle = `rgba(255,255,255,${0.18 + (i % 3) * 0.08})`; ctx.fillRect(Math.round(xx), yy, len, 1);
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.restore();
  // 띠 위·아래 굵은 테두리
  ctx.fillStyle = `rgb(${color})`;
  ctx.fillRect(x, BAND_Y - 3, W + 16, 3); ctx.fillRect(x, BAND_Y + BAND_H, W + 16, 3);
  ctx.fillStyle = '#000'; ctx.fillRect(x, BAND_Y - 5, W + 16, 2); ctx.fillRect(x, BAND_Y + BAND_H + 3, W + 16, 2);
  // 들어오는 순간 번쩍
  if (t < 0.1) { ctx.fillStyle = `rgba(255,255,255,${0.9 * (1 - t / 0.1)})`; ctx.fillRect(-8, -8, W + 16, H + 16); }
}
