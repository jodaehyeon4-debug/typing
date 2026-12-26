/* 앱: 시작 → 로그인 → 로비(모드 4개) → 게임 / 순위표 / 설정 */
'use strict';
const MODE_LIST = [
  { id: 'runner', key: '1', tag: '낱말', name: '낱말 러너', color: '#1c988c', desc: '낱말을 치면 글쇠가 장애물을 훌쩍 뛰어넘어요.', get m() { return Runner; } },
  { id: 'sing', key: '2', tag: '짧은글', name: '노래 무대', color: '#d8587f', desc: '노랫말을 치는 대로 가수가 노래를 불러요.', get m() { return Sing; } },
  { id: 'raid', key: '3', tag: '긴글', name: '보스 레이드', color: '#7a62b0', desc: '긴 글을 쳐서 우리 반 공동 보스를 물리쳐요.', get m() { return Raid; } },
  { id: 'fight', key: '4', tag: '낱말+짧은글+긴글', name: '타자 격투', color: '#cf342c', desc: '낱말, 짧은 글, 긴 글을 이어 쳐서 싸워요.', get m() { return Fight; } },
];

const App = (() => {
  let screen = 'login';
  let previewRaf = 0;
  let cards = [];
  let rankMode = 'runner', rankPeriod = 'week', rankTier = {};
  let busy = false;

  function show(name) {
    screen = name;
    $$('.screen').forEach((s) => s.classList.toggle('active', s.id === 'scr-' + name));
    if (name !== 'lobby') stopPreviews();
    document.body.dataset.screen = name;
  }

  /* 단추, 종이, 테 그림은 css에만 적혀 있어 그 화면이 열릴 때에야 받아 온다.
     판이 열리는 순간 글씨만 먼저 뜨지 않게, css에 적힌 이름을 모아 미리 받아 둔다 */
  const uiPics = [];
  function loadUi() {
    const names = new Set();
    for (const sheet of document.styleSheets) {
      try { for (const r of sheet.cssRules) for (const m of r.cssText.matchAll(/assets\/ui\/k\/([\w-]+\.png)/g)) names.add(m[1]); } catch (e) { /* 읽을 수 없는 표는 건너뛴다 */ }
    }
    return Promise.all([...names].map((n) => new Promise((ok) => {
      const pic = new Image();
      pic.onload = pic.onerror = ok; pic.src = 'assets/ui/k/' + n;
      uiPics.push(pic);
    })));
  }

  /* ---------- 시작 ---------- */
  async function boot() {
    document.body.classList.toggle('big-text', !!Settings.get('big'));
    G.init($('#view'));
    Typer.init($('#type-input'));
    const badge = $('#mode-badge');
    badge.textContent = '불러오는 중…';
    const fonts = Promise.all(['12px "Galmuri11"', 'bold 12px "Galmuri11"', '16px "NeoDGM"']
      .map((f) => document.fonts.load(f, '가나다ABC123'))).catch(() => null);
    await Promise.all([fonts, loadUi(), G.load(ASSETS), Store.init()]);
    defineSheets();
    badge.textContent = Store.mode === 'local'
      ? '연습 모드 · 기록은 이 컴퓨터에만 저장돼요 (아무 네 자리 숫자로 들어올 수 있어요)'
      : `${(window.CONFIG && CONFIG.CLASS_NAME) || '우리 반'} 순위전 · 기록이 반 전체 순위표에 올라가요`;
    badge.classList.toggle('online', Store.mode !== 'local');
    setupLogin();
    setupLobby();
    setupRank();
    const saved = SS.get('code');
    if (saved) {
      try { await Store.login(saved); lobby(); return; } catch (e) { SS.del('code'); }
    }
    /* 앞 사람이 로그아웃 없이 창을 닫았다면 그 사람의 로그인 기록을 지운다 */
    Store.forget();
    show('login');
    $('#login-code').focus();
  }

  /* 첫 클릭·키 입력에서 소리 켜기 (브라우저 규칙) */
  const unlock = () => { Sound.ensure(); Sound.loadVoice('ann'); };
  document.addEventListener('pointerdown', unlock, { capture: true });
  document.addEventListener('keydown', unlock, { capture: true });

  /* ---------- 로그인 ---------- */
  function setupLogin() {
    const inp = $('#login-code');
    const boxes = $$('#code-boxes span');
    const msg = $('#login-msg');
    let timer = 0;
    const paint = () => {
      const v = inp.value;
      boxes.forEach((b, i) => {
        b.textContent = v[i] || '';
        b.classList.toggle('filled', !!v[i]);
        b.classList.toggle('cur', i === v.length && document.activeElement === inp);
      });
    };
    inp.addEventListener('input', () => {
      const v = inp.value.replace(/\D/g, '').slice(0, 4);
      if (v !== inp.value) inp.value = v;
      msg.textContent = '';
      paint();
      Sound.sfx.click();
      clearTimeout(timer);
      if (v.length === 4) timer = setTimeout(submit, 220);
    });
    inp.addEventListener('focus', paint);
    inp.addEventListener('blur', paint);
    $('#code-boxes').addEventListener('click', () => inp.focus());
    $('#login-form').addEventListener('submit', (e) => { e.preventDefault(); submit(); });
    async function submit() {
      clearTimeout(timer);
      if (busy) return;
      const v = inp.value;
      if (v.length !== 4) { msg.textContent = '네 자리 숫자를 모두 입력하세요.'; Sound.sfx.error(); return; }
      busy = true;
      msg.textContent = '확인 중…';
      try {
        await Store.login(v);
        SS.set('code', v);
        Sound.sfx.select();
        msg.textContent = '';
        inp.value = '';
        paint();
        lobby();
        Sound.announce('title', 0.3);
      } catch (err) {
        msg.textContent = err.message || '들어가지 못했어요. 다시 해 보세요.';
        Sound.sfx.error();
        $('#login-form').classList.remove('shake'); void $('#login-form').offsetWidth; $('#login-form').classList.add('shake');
        inp.select();
      }
      busy = false;
    }
    paint();
  }

  /* ---------- 로비 ---------- */
  function setupLobby() {
    const grid = $('#mode-grid');
    grid.innerHTML = MODE_LIST.map((m) => `
      <button class="mode-card" data-mode="${m.id}">
        <span class="mc-name">${m.name}</span>
        <canvas width="128" height="96" aria-hidden="true"></canvas><i class="mc-glass"></i>
        <span class="mc-key">${m.key}</span>
        <span class="mc-plate"><span class="mc-desc">${m.desc}</span><span class="mc-best" data-best="${m.id}">—</span></span>
      </button>`).join('');
    cards = $$('.mode-card', grid).map((el) => {
      const cv = $('canvas', el);
      const c = cv.getContext('2d', { alpha: false });
      c.imageSmoothingEnabled = false;
      return { el, c, m: MODE_LIST.find((x) => x.id === el.dataset.mode) };
    });
    grid.addEventListener('click', (e) => {
      const b = e.target.closest('.mode-card');
      if (b) startMode(b.dataset.mode);
    });
    grid.addEventListener('mouseover', (e) => {
      const b = e.target.closest('.mode-card');
      if (b && b !== grid.lastHover) { grid.lastHover = b; Sound.sfx.move(); }
    });
    $('#scr-lobby').addEventListener('click', (e) => {
      const a = e.target.closest('[data-act]');
      if (!a) return;
      const act = a.dataset.act;
      if (act === 'rank') rank();
      if (act === 'titles') titlesBox();
      if (act === 'growth') growthBox();
      if (act === 'settings') settings();
      if (act === 'logout') logout();
    });
    $('#raid-strip').addEventListener('click', () => startMode('raid'));
    $('#qs-list').addEventListener('click', (e) => { const b = e.target.closest('[data-mode]'); if (b) startMode(b.dataset.mode); });
  }
  /* 오늘의 도전 세 가지와 모은 도장 */
  function drawQuests(tot) {
    const now = questNow(tot);
    $('#qs-list').innerHTML = now.map(({ q, v, done }) => {
      const m = MODE_LIST.find((x) => x.id === q.m);
      return `<button class="qs ${done ? 'ok' : ''}" ${m ? `data-mode="${m.id}"` : 'tabindex="-1"'} >
        <span>${esc(q.t)}</span><i><u style="width:${Math.round((v / q.n) * 100)}%"></u></i><b>${done ? '해냈어요' : `${fmt(v)}/${fmt(q.n)}`}</b></button>`;
    }).join('');
    const all = now.every((x) => x.done), n = (tot && tot.st) || 0;
    $('#qs-stamp').innerHTML = all ? `<b>도장 받음!</b> ${n}개` : n ? `도장 <b>${n}</b>개` : '셋 다 하면 도장';
    $('#quest-strip').classList.toggle('all', all);
  }

  function startMode(id, o = {}) {
    const m = MODE_LIST.find((x) => x.id === id);
    if (!m || !m.m) return;
    Sound.ensure();
    Sound.sfx.select();
    Play.start(m.m, o);
    Sound.announce('m_' + id, 0.1);
  }

  async function lobby() {
    show('lobby');
    const u = Store.user;
    $('#me-name').textContent = u ? u.name : '';
    $('#me-title').hidden = true;
    drawQuests(null);
    startPreviews();
    if (Sound.ctx && Sound.ctx.state === 'running' && !Sound.music.playing) Sound.music.play(SONGS.lobby, 0);
    else if (!Sound.music.playing) {
      const once = () => { if (screen === 'lobby' && !Sound.music.playing) Sound.music.play(SONGS.lobby, 0); };
      document.addEventListener('pointerdown', once, { once: true });
      document.addEventListener('keydown', once, { once: true });
    }
    if (Sound.music.song !== SONGS.lobby && Sound.music.playing) Sound.music.play(SONGS.lobby, 0);
    for (const m of MODE_LIST) {
      Store.myBest(m.id).then((b) => {
        if (Store.user !== u) return;
        const el = $(`[data-best="${m.id}"]`);
        if (el) el.innerHTML = b ? `내 최고 <b>${fmt(b)}</b>타` : '아직 기록이 없어요';
      });
    }
    refreshRaid();
    Promise.all([Store.titlesCached(), Store.achLoad()]).then(([ts, a]) => {
      if (screen !== 'lobby' || Store.user !== u) return;
      drawQuests(a && a.tot);
      const mine = ts.filter((t) => u && t.pid === u.pid);
      const el = $('#me-title');
      const parts = mine.map((t) => t.title);
      const T = a && a.sel && TITLE_BY_ID[a.sel];
      if (T) parts.unshift(T.name);
      /* 셋까지만 달고 나머지는 개수로 (이름이 밀려나지 않게) */
      if (parts.length) { el.textContent = parts.slice(0, 3).join(' · ') + (parts.length > 3 ? ` 외 ${parts.length - 3}개` : ''); el.title = parts.join(' · '); el.hidden = false; }
      const n = a ? a.ids.length : 0;
      const b = $('[data-act="titles"] span');
      if (b) b.textContent = `칭호 ${n}/${TITLES.length}`;
    }).catch(() => {});
  }

  async function refreshRaid() {
    const r = await Store.raid();
    const boss = BOSSES[r.boss];
    const left = Math.max(0, 1 - r.dmg / r.max);
    $('#rs-fill').style.width = (left * 100).toFixed(1) + '%';
    $('#raid-strip').dataset.boss = r.boss;
    $('#rs-text').textContent = r.dmg >= r.max
      ? `${boss.name} 격파! 우리 반이 이겼어요`
      : `${boss.name} · 남은 체력 ${Math.ceil(left * 100)}%`;
  }

  /* 오락기 화면에서 움직이는 미리보기 */
  function startPreviews() {
    stopPreviews();
    const t0 = performance.now();
    const loop = (ts) => {
      previewRaf = requestAnimationFrame(loop);
      const t = Math.max(0, (ts - t0) / 1000);
      for (const k of cards) {
        const mod = k.m.m;
        if (mod && mod.preview) {
          try { mod.preview(k.c, t, k.c.canvas.width, k.c.canvas.height); } catch (e) { if (!k.err) { k.err = 1; console.warn(e); } }
        }
      }
    };
    previewRaf = requestAnimationFrame(loop);
  }
  function stopPreviews() { cancelAnimationFrame(previewRaf); previewRaf = 0; }

  function logout() {
    Sound.sfx.back();
    Store.logout();
    SS.del('code');
    Sound.music.stop();
    show('login');
    $('#login-code').focus();
  }

  /* ---------- 순위표 ---------- */
  const PERIODS = { week: '이번 주', month: '이번 달', all: '전체' };
  function periodKey(p) { return p === 'week' ? weekKey() : p === 'month' ? monthKey() : 'all'; }
  function setupRank() {
    $('#rank-mode-tabs').innerHTML = MODE_LIST.map((m) => `<button class="tab" data-m="${m.id}" style="--c:${m.color}">${m.name}</button>`).join('');
    $('#rank-period-tabs').innerHTML = Object.entries(PERIODS).map(([k, v]) => `<button class="tab" data-p="${k}">${v}</button>`).join('');
    $('#scr-rank').addEventListener('click', (e) => {
      const t = e.target.closest('.tab, [data-act], [data-play]');
      if (!t) return;
      if (t.dataset.play) { startMode(t.dataset.play); return; }
      if (t.dataset.act === 'lobby') { Sound.sfx.back(); lobby(); return; }
      if (t.dataset.m) rankMode = t.dataset.m;
      if (t.dataset.p) rankPeriod = t.dataset.p;
      if (t.dataset.t != null) rankTier[rankMode] = t.dataset.t === '' ? null : +t.dataset.t;
      Sound.sfx.move();
      drawRank();
    });
  }
  function rank() { Sound.sfx.select(); show('rank'); drawRank(); }
  let rankReq = 0;
  /* 이번 주 칭호 일곱 자리. 주인이 없어도 무엇을 하면 얻는지는 늘 보인다 */
  const WEEK_TITLES = [
    ...Object.keys(MODES).map((m) => [MODES[m].title, `${MODES[m].name} 이번 주 1등`]),
    ['성장왕', '지난주보다 가장 빨라진 사람'],
    ['꾸준왕', '가장 많이 한 사람 (3판부터)'],
    ['정확왕', '평균 정확도 1등 (5판부터)'],
  ];
  async function drawRank() {
    $$('#rank-mode-tabs .tab').forEach((t) => t.classList.toggle('on', t.dataset.m === rankMode));
    $$('#rank-period-tabs .tab').forEach((t) => t.classList.toggle('on', t.dataset.p === rankPeriod));
    const tiers = TIERS[rankMode];
    const tier = tiers ? (rankTier[rankMode] === undefined ? null : rankTier[rankMode]) : null;
    $('#rank-tier-tabs').innerHTML = tiers
      ? [`<button class="tab ${tier == null ? 'on' : ''}" data-t="">모든 난이도</button>`, ...(TIER_ORDER[rankMode] || tiers.map((n, i) => i)).map((i) => `<button class="tab ${tier === i ? 'on' : ''}" data-t="${i}">${tiers[i]}</button>`)].join('')
      : '<span class="tier-none">보스 레이드는 난이도 없이 한 순위표예요</span>';
    const list = $('#rank-list');
    list.innerHTML = '<li class="empty">불러오는 중…</li>';
    /* 탭을 빨리 바꿔 누르면 늦게 온 옛 결과가 새 탭을 덮지 않게 한다 */
    const req = ++rankReq;
    const [rows, ach] = await Promise.all([Store.board(rankMode, periodKey(rankPeriod), 30, tier), Store.achAll()]);
    if (req !== rankReq) return;
    const me = Store.user && Store.user.pid;
    const tag = (r) => { const a = ach[Store.ownerOf(r)]; const T = a && a.sel && TITLE_BY_ID[a.sel]; return T ? `<i class="tt-chip r${T.r}">${esc(T.name)}</i>` : ''; };
    /* 빈 자리는 줄만 그어 둔다. 오락기 순위 화면처럼 열 줄은 늘 보이게 */
    const blank = (n, from) => Array.from({ length: Math.max(0, n) }, (_, i) => `<li class="none"><span class="rk">${from + i + 1}</span><span class="nm">비어 있어요</span><span class="kp">—</span><span class="ac">—</span></li>`).join('');
    list.dataset.mode = rankMode;
    list.innerHTML = rows.length ? rows.map((r, i) => `
      <li class="${Store.ownerOf(r) === me ? 'me' : ''} ${i < 3 ? 'top top' + (i + 1) : ''}">
        <span class="rk">${i + 1}</span><span class="nm">${tag(r)}${esc(r.name)}</span>
        <span class="kp"><b>${fmt(r.kpm)}</b>타</span><span class="ac">${r.acc}%</span>
      </li>`).join('') + blank(10 - rows.length, rows.length)
      : `<li class="empty"><span>아직 ${PERIODS[rankPeriod]}${tier != null ? ' ' + tiers[tier] : ''} 기록이 없어요. 정확도 ${MIN_ACC}% 이상으로 한 판을 마치면 이곳에 올라가요!</span><button class="btn btn-hot" data-play="${rankMode}">${MODES[rankMode].name} 하러 가기</button></li>` + blank(7, 0);
    const ts = await Store.titlesCached();
    if (req !== rankReq) return;
    $('#titles').innerHTML = '<h3>이번 주 칭호</h3>' + WEEK_TITLES.map(([name, how], i) => {
      const t = ts.find((x) => x.title === name);
      return `<div class="ttl${t ? '' : ' none'}${t && t.pid === me ? ' me' : ''}"><i style="--i:${i}"></i><div><b>${esc(name)}</b><small>${esc(how)}</small></div>
        <div class="own">${t ? `<b>${esc(t.name)}</b><small>${esc(t.val)}</small>` : '<small>주인을 기다려요</small>'}</div></div>`;
    }).join('');
  }

  /* ---------- 모으는 칭호 ---------- */
  async function titlesBox() {
    Sound.sfx.select();
    const a = (await Store.achLoad()) || { ids: [], sel: '', tot: null };
    const tot = a.tot;
    const have = new Set(a.ids);
    const row = (T) => {
      const on = have.has(T.id);
      let pr = '';
      if (!on && T.prog && tot) { const [v, m] = T.prog(Object.assign({ m: {}, songs: 0, bosses: 0, fighters: 0 }, tot)); pr = `<small class="tb-prog">${fmt(Math.min(v, m))} / ${fmt(m)}</small>`; }
      return `<button class="tb-item ${on ? 'on' : ''} ${a.sel === T.id ? 'sel' : ''} r${T.r}" data-tid="${T.id}" ${on ? '' : 'disabled'}>
        <span class="tb-rk" title="${TITLE_RANK[T.r]}메달"></span><b>${esc(T.name)}</b><span class="tb-desc">${esc(T.desc)}</span>${pr}${a.sel === T.id ? '<em>달고 있음</em>' : ''}</button>`;
    };
    modal(`<h3>내 칭호 ${a.ids.length} / ${TITLES.length}</h3>
      <p class="set-help">얻은 칭호를 누르면 내 이름 옆과 순위표에 달려요. 칭호는 한 번 얻으면 계속 가져요.</p>
      <div class="tb-grid">${TITLES.map(row).join('')}</div>
      <div class="modal-btns">${a.sel ? '<button class="btn btn-ghost" data-tid="">칭호 떼기</button>' : ''}<button class="btn btn-hot" data-close>닫기 <kbd>Esc</kbd></button></div>`, (card) => {
      const prev = card.onclick;
      card.onclick = async (e) => {
        if (prev) prev(e);
        const b = e.target.closest('[data-tid]');
        if (!b || b.disabled) return;
        Sound.sfx.coin();
        await Store.equip(b.dataset.tid);
        if (modalClose) modalClose();
        lobby();
      };
      card.classList.add('wide');
    });
  }

  /* ---------- 내 기록 ---------- */
  async function growthBox() {
    if (busy) return;
    busy = true;
    Sound.sfx.select();
    /* 학교 인터넷이 느리면 누른 것이 먹었는지 알 수 있게 */
    const slow = setTimeout(() => toast('기록을 불러오는 중이에요…', 9000), 300);
    let d = null;
    try { d = await Promise.all([Store.growth(Growth.WEEKS), Store.achLoad()]); } catch (e) { console.warn(e); }
    clearTimeout(slow);
    $('#toast').hidden = true;
    busy = false;
    if (screen !== 'lobby' || modalClose) return;
    if (!d) { toast('기록을 불러오지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.', 3200); return; }
    modal(Growth.html(d[0], d[1] && d[1].tot, Coach.weakList()), (card) => {
      const prev = card.onclick;
      card.onclick = (e) => {
        prev(e);
        if (e.target.closest('[data-weak]')) { modalClose(); startMode('runner', { weak: true }); }
      };
      card.classList.add('wide');
    });
  }

  /* ---------- 설정 ---------- */
  function settings() {
    Sound.sfx.select();
    const s = Settings.d;
    modal(`<h3>설정</h3>
      <label class="rng">배경음악 <input type="range" min="0" max="1" step="0.05" data-k="music" value="${s.music}"></label>
      <label class="rng">효과음 <input type="range" min="0" max="1" step="0.05" data-k="sfx" value="${s.sfx}"></label>
      <label class="tog"><input type="checkbox" data-k="shake" ${s.shake ? 'checked' : ''}> 화면 흔들림</label>
      <label class="tog"><input type="checkbox" data-k="flash" ${s.flash ? 'checked' : ''}> 번쩍이는 효과</label>
      <label class="tog"><input type="checkbox" data-k="voice" ${s.voice ? 'checked' : ''}> 심판, 격투가, 보스, 가수 목소리</label>
      <label class="tog"><input type="checkbox" data-k="big" ${s.big ? 'checked' : ''}> 타자 글씨 크게</label>
      <label class="tog"><input type="checkbox" data-k="kbd" ${s.kbd !== false ? 'checked' : ''}> 글쇠 도우미 (다음에 누를 글쇠와 손가락을 알려 줘요)</label>
      <p class="set-help">번쩍임이 불편하면 '번쩍이는 효과'를 끄세요. 설정은 이 컴퓨터에 저장돼요.</p>
      <div class="modal-btns"><button class="btn btn-hot" data-close>닫기 <kbd>Esc</kbd></button></div>`, (card) => {
      card.oninput = (e) => {
        const k = e.target.dataset.k;
        if (!k) return;
        const v = e.target.type === 'checkbox' ? e.target.checked : parseFloat(e.target.value);
        Settings.set(k, v);
        Sound.applyVolume();
        if (k === 'sfx') Sound.sfx.click();
        if (k === 'kbd') Coach.layout();
      };
    });
  }

  let modalClose = null;
  function modal(html, setup) {
    const m = $('#modal'), card = $('#modal-card');
    card.innerHTML = html;
    card.oninput = null;
    m.hidden = false;
    card.classList.remove('wide');
    const close = () => { m.hidden = true; card.innerHTML = ''; card.oninput = null; card.classList.remove('wide'); modalClose = null; };
    modalClose = close;
    card.onclick = (e) => { if (e.target.closest('[data-close]')) { Sound.sfx.back(); close(); } };
    m.onclick = (e) => { if (e.target === m) close(); };
    if (setup) setup(card);
    const f = $('[data-focus]', card) || $('button, input', card);
    if (f) f.focus();
  }

  /* ---------- 키보드 ---------- */
  document.addEventListener('keydown', (e) => {
    if (modalClose) { if (e.key === 'Escape') { e.preventDefault(); modalClose(); } return; }
    if (e.ctrlKey || e.altKey || e.metaKey) return; /* 새로 고침(Ctrl+R) 같은 브라우저 단축키는 그대로 둔다 */
    if (screen === 'lobby') {
      const m = MODE_LIST.find((x) => x.key === e.key);
      if (m && !e.repeat) { e.preventDefault(); startMode(m.id); return; }
      if (e.key === 'r' || e.key === 'R' || e.key === 'ㄱ') { e.preventDefault(); rank(); }
      if (e.key === 'g' || e.key === 'G' || e.key === 'ㅎ') { e.preventDefault(); growthBox(); }
      if (e.key === 't' || e.key === 'T' || e.key === 'ㅅ') { e.preventDefault(); titlesBox(); }
      if (e.key === 's' || e.key === 'S' || e.key === 'ㄴ') { e.preventDefault(); settings(); }
    } else if (screen === 'rank') {
      if (e.key === 'Escape' || e.key === 'Backspace') { e.preventDefault(); Sound.sfx.back(); lobby(); }
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        const ids = MODE_LIST.map((x) => x.id);
        const i = ids.indexOf(rankMode);
        rankMode = ids[(i + (e.key === 'ArrowRight' ? 1 : 3)) % 4];
        Sound.sfx.move();
        drawRank();
      }
    }
  });

  window.addEventListener('DOMContentLoaded', () => { boot().catch((e) => { console.error(e); $('#mode-badge').textContent = '불러오기 실패: 새로 고침해 주세요.'; }); });

  return { show, lobby, modal, startMode, get screen() { return screen; } };
})();
