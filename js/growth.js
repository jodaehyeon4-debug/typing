/* '내 기록' 창: 지난 여덟 주 동안 모드마다 가장 빨랐던 타수를 막대로 보여 준다.
   네 그림은 눈금이 같아서 어느 모드가 빠르고 느린지도 견주어 볼 수 있다 */
'use strict';
const Growth = (() => {
  const WEEKS = 8;
  const IDS = ['runner', 'sing', 'raid', 'fight'];
  const TOPS = [50, 100, 150, 200, 300, 400, 500, 600, 800, 1000, 1500];
  const TINT = { runner: '#217390', sing: '#9f4a7c', raid: '#804fbf', fight: '#b6453b' }; /* 지난 주 막대 색: 모드 색을 어둡게 */
  const when = (n) => (n === 0 ? '이번 주' : n === 1 ? '지난주' : `${n}주 전`);
  /* 이번 주 기록과, 그 앞에서 기록이 있는 가장 가까운 주 */
  function pair(weeks, m) {
    const now = weeks[weeks.length - 1].best[m] || 0;
    const p = weeks.slice(0, -1).reverse().find((w) => w.best[m]);
    return { now, old: p ? p.best[m] : 0, ago: p ? p.ago : 0 };
  }

  /* 맨 위 한 줄: 가장 많이 늘어난 모드, 없으면 조금만 더 하면 되는 모드 */
  function line(weeks) {
    const all = IDS.map((m) => Object.assign({ m }, pair(weeks, m)));
    const both = all.filter((x) => x.now && x.old).sort((a, b) => (b.now - b.old) - (a.now - a.old));
    if (both.length) {
      const x = both[0], g = x.now - x.old, nm = MODES[x.m].name;
      if (g > 0) return `<b>${nm}</b> 속도가 ${when(x.ago)}보다 <b>${g}타</b> 빨라졌어요!`;
      return g === 0 ? `<b>${nm}</b> 속도가 ${when(x.ago)} 기록과 똑같아요. 1타만 더 빨라지면 새 기록이에요.` : `<b>${nm}</b>에서 <b>${-g}타</b>만 더 빨라지면 ${when(x.ago)} 기록과 같아져요.`;
    }
    if (all.some((x) => x.now)) return '이번 주에 첫 기록이 생겼어요. 다음 주에 얼마나 빨라졌는지 여기에서 볼 수 있어요.';
    if (all.some((x) => x.old)) return '이번 주에는 아직 기록이 없어요. 한 판을 마치면 오른쪽 끝에 새 막대가 생겨요.';
    return '아직 기록이 없어요. 한 판을 마칠 때마다 이곳에 기록이 쌓여요.';
  }

  function chart(weeks, m, top) {
    const { now, old, ago } = pair(weeks, m), vals = weeks.map((w) => w.best[m] || 0), best = Math.max(...vals);
    const d = now - old;
    const diff = !now ? (old ? `${when(ago)} 기록은 ${old}타` : '아직 기록이 없어요') : !old ? '첫 기록이에요' : d > 0 ? `▲ ${when(ago)}보다 ${d}타 빨라요` : d < 0 ? `${when(ago)} 기록까지 ${-d}타` : `${when(ago)} 기록과 같아요`;
    const bestAt = vals.lastIndexOf(best);
    const bars = weeks.map((w, i) => {
      const v = vals[i], last = i === weeks.length - 1;
      const tag = v && (last || i === bestAt) ? `<b>${v}</b>` : '';
      return `<span class="gw-s ${last ? 'now' : ''} ${v ? '' : 'no'} ${i < 3 ? 'l' : i > 4 ? 'r' : ''} ${i === weeks.length - 2 ? 'nb' : ''}" data-tip="${when(w.ago)} · ${v ? v + '타' : '기록 없음'}\n${weekSpan(w.ago).join('~')}"><i style="${v ? `height:${(v / top * 100).toFixed(1)}%` : ''}">${tag}</i></span>`;
    }).join('');
    const text = `${MODES[m].name}, 주마다 가장 빠른 타수: ` + weeks.map((w, i) => `${when(w.ago)} ${vals[i] ? vals[i] + '타' : '없음'}`).join(', ');
    return `<figure class="gw-card" style="--c:${MODE_LIST.find((x) => x.id === m).color};--p:${TINT[m]}">
      <figcaption><span>${MODES[m].name}</span><div class="gw-now">${now ? `<b>${now}</b>타` : '<b>—</b>'}<small>이번 주 최고</small></div><div class="gw-diff ${d > 0 && old ? 'up' : ''}">${diff}</div></figcaption>
      <div class="gw-plot" role="img" aria-label="${text}"><u style="bottom:100%"><i>${top}</i></u><u style="bottom:50%"><i>${top / 2}</i></u><div class="gw-bars">${bars}</div></div>
      <div class="gw-x" aria-hidden="true"><span>${when(weeks.length - 1)}</span><b>이번 주</b></div></figure>`;
  }

  function html(weeks, tot, weak) {
    const t = Object.assign({ plays: 0, keys: 0, streak: 0, day: '' }, tot || {});
    const max = Math.max(0, ...weeks.flatMap((w) => IDS.map((m) => w.best[m] || 0)));
    const top = TOPS.find((x) => x >= max) || max;
    /* 어제나 오늘 했을 때만 '연속'이 이어지고 있다 */
    const alive = t.day === dayKey() || t.day === dayKey(new Date(Date.now() - 86400000));
    const wk = weeks[weeks.length - 1];
    const cell = (k, v, u) => `<div><span>${k}</span><b>${v}</b><i>${u}</i></div>`;
    return `<h3>📈 내 기록</h3>
      <p class="gw-line">${line(weeks)}</p>
      <div class="gw-grid">${IDS.map((m) => chart(weeks, m, top)).join('')}</div>
      <div class="gw-low">
        <div class="gw-box gw-tot">${cell('지금까지 한 게임', fmt(t.plays), '판')}${cell('맞게 친 타수', fmt(t.keys), '타')}${cell('연속으로 한 날', alive ? t.streak : 0, '일')}${cell('이번 주 정확도', wk.acc == null ? '—' : Math.round(wk.acc), wk.acc == null ? '' : '%')}</div>
        <div class="gw-box gw-weak"><h4>요즘 자주 틀린 글자</h4>${weak.length ? `<button class="btn btn-alt" data-weak>이 글자로 러너 한 판</button>
          <div class="gw-ws">${weak.map((w) => `<div class="gw-w" title="${esc(w.keys.map((k) => `${k.ch} ${k.text}`).join('\n'))}"><b>${esc(w.ch)}</b><span>${w.keys.map((k) => `<i class="k f${k.f}">${esc(k.ch)}</i>`).join('')}</span></div>`).join('')}</div>` : '<p>자주 틀린 글자가 없어요. 틀린 글자가 생기면 여기에 모아 두고, 그 글자가 든 낱말을 더 자주 내 줘요.</p>'}</div>
      </div>
      <div class="modal-btns"><small class="gw-help">정확도 ${MIN_ACC}%를 넘긴 판에서 가장 빨랐던 타수예요. 막대에 마우스를 올리면 그 주 기록이 보여요.</small><button class="btn btn-hot" data-close data-focus>닫기 <kbd>Esc</kbd></button></div>`;
  }
  return { WEEKS, html };
})();
