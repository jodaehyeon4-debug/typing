/* 등장인물: 모두 이 게임을 위해 새로 만든 캐릭터.
   격투: chain 필살기까지 낱말 수, dmg 낱말 공격, sp 필살기 공격, pow 게이지 차는 빠르기. 레이드: raid 특기
   숫자는 가상의 학생으로 수백 판씩 대결시켜, 누구를 골라도 이길 확률이 비슷하게 맞춘 값이다 */
'use strict';
/* 격투가 16동작 칸 번호 */
const F = { IDLE: [0, 1, 0, 2], WALK: 3, PA: 4, PB: 5, KA: 6, KB: 7, SA: 8, SB: 9, UA: 10, UB: 11, HIT: 12, HEAVY: 13, DOWN: 14, WIN: 15 };
const FX = {
  wind: ['#e8fdff', '#5ee7ff', '#1f8bff', '#2a4bd6'],
  ice: ['#ffffff', '#c8f6ff', '#6ae0ff', '#2a9adf'],
  rock: ['#fff2c0', '#ffc23a', '#ff6a1f', '#a8300f'],
  elec: ['#ffffff', '#fff7a0', '#ffe14a', '#e0a000'],
};
const FIGHTERS = {
  hanbit: {
    id: 'hanbit', name: '한빛', en: 'HANBIT', style: '태권도', color: '#4aa8ff', fx: 'wind', stage: 'rooftop', portrait: 0,
    meta: { cw: 180, ch: 122 }, stats: { 힘: 3, 속도: 4, 기술: 4 }, chain: 3, dmg: 1.065, sp: 1, pow: 1.0,
    raid: { hit: 1.12, t: '글자 공격', n: '+12%' },
    special: '바람 초승달차기', super: '회오리 백열각',
    desc: '빠르고 균형 잡힌 태권도 소년. 발끝에서 파란 바람이 인다.',
    win: '바람은 손끝에서 시작돼. 좋은 승부였어!', cheer: '한 판 더 할래? 이번에는 네가 이길 것 같아.',
  },
  seori: {
    id: 'seori', name: '서리', en: 'SEORI', style: '부채 무예', color: '#6ae0ff', fx: 'ice', stage: 'hanok', portrait: 1,
    meta: { cw: 158, ch: 120 }, stats: { 힘: 2, 속도: 3, 기술: 5 }, chain: 3, dmg: 0.93, sp: 1, pow: 1.25,
    raid: { weak: 1.5, t: '보스 약점 시간', n: '+50%' },
    special: '서리꽃 부채바람', super: '한겨울 눈보라',
    desc: '강철 부채로 얼음 바람을 일으킨다. 얼린 상대는 잠깐 느려지고 게이지가 빨리 찬다.',
    win: '차분한 손이 가장 빠른 손이야.', cheer: '조금만 더 차분하게. 곧 나를 따라잡겠는걸?',
  },
  musoe: {
    id: 'musoe', name: '무쇠', en: 'MUSOE', style: '씨름', color: '#ff8a3d', fx: 'rock', stage: 'market', portrait: 2,
    meta: { cw: 158, ch: 124 }, stats: { 힘: 5, 속도: 2, 기술: 3 }, chain: 4, dmg: 1.01, sp: 1.6, pow: 0.9,
    raid: { line: 1.35, t: '문장 강타', n: '+35%' },
    special: '땅울림 들배지기', super: '백두 뒤집기',
    desc: '힘이 장사인 씨름꾼. 필살기까지 낱말 네 번이 필요하지만 한 방이 무겁다.',
    win: '허허, 낱말 하나하나가 천 근이구먼!', cheer: '어깨에 힘을 빼고 치게나. 그러면 더 세진다네!',
  },
  beongae: {
    id: 'beongae', name: '번개', en: 'BEONGAE', style: '복싱', color: '#ffe14a', fx: 'elec', stage: 'market', portrait: 3,
    meta: { cw: 152, ch: 121 }, stats: { 힘: 3, 속도: 5, 기술: 2 }, chain: 2, dmg: 1.05, sp: 0.87, pow: 1.0,
    raid: { crit: 1.7, t: '급소 공격', n: '+70%' },
    special: '벼락 스트레이트', super: '천둥 연타',
    desc: '번개처럼 빠른 주먹. 낱말 두 번만 맞혀도 필살기가 이어진다.',
    win: '번쩍! 봤지? 이게 번개 타자야!', cheer: '아슬아슬했어! 다음 판에 또 붙자!',
  },
};
const FIGHTER_IDS = ['hanbit', 'seori', 'musoe', 'beongae'];
const STAGES = {
  rooftop: { name: '학교 옥상', img: 'st_rooftop', song: 'fight' },
  hanok: { name: '한옥 마당', img: 'st_hanok', song: 'fight2' },
  market: { name: '밤 장터', img: 'st_market', song: 'fight' },
};
const SINGERS = {
  haram: { id: 'haram', name: '하람', color: '#ff6fae', meta: { cw: 80, ch: 108, cols: 4, rows: 2 }, desc: '반짝이 무대 재킷이 트레이드마크인 노래 요정' },
  doyun: { id: 'doyun', name: '도윤', color: '#3fe0d0', meta: { cw: 72, ch: 108, cols: 4, rows: 2 }, desc: '높은음에 강한 에너지 넘치는 보컬' },
};
const BOSSES = {
  otar: {
    id: 'otar', name: '석판 골렘 오타르', short: '오타르', stage: 'library', color: '#b06aff', meta: { cw: 218, ch: 170, cols: 4, rows: 2 },
    fx: ['#ffffff', '#e6c8ff', '#b06aff', '#6a2ad0'], desc: '틀린 글자를 먹고 자란 돌덩이. 바른 글자에 금이 간다.',
    say: { start: '틀린 글자를 내놓아라!', p1: '내 몸에 금이 가다니!', p2: '돌주먹 맛을 보여 주마!', guard: '크윽, 내 주먹을 막았다고?', hit: '하하, 손이 흔들렸구나!', miss: '냠냠, 틀린 글자는 맛있다!', crit: '으악, 거기는 급소야!', down: '바른 글자는… 정말 단단하구나…' },
  },
  serpent: {
    id: 'serpent', name: '먹물 이무기 먹구름', short: '먹구름', stage: 'palace', color: '#ff4a4a', meta: { cw: 180, ch: 157, cols: 4, rows: 2 },
    fx: ['#ffffff', '#ffd0c0', '#ff4a4a', '#8a0a1e'], desc: '한지 두루마리에서 깨어난 먹물 이무기. 문장을 끝까지 쳐야 흩어진다.',
    say: { start: '글을 모두 먹물로 지워 주마!', p1: '내 먹물이 번지고 있잖아!', p2: '두루마리를 몽땅 적셔 주마!', guard: '내 먹구름을 걷어 내다니!', hit: '먹물 맛이 어떠냐!', miss: '틀린 글자가 나를 키운다!', crit: '앗, 거기는 급소야!', down: '글이… 다시 맑아졌구나…' },
  },
};

const ASSETS = {
  hanbit: 'assets/fighters/hanbit.png', seori: 'assets/fighters/seori.png', musoe: 'assets/fighters/musoe.png', beongae: 'assets/fighters/beongae.png',
  st_rooftop: 'assets/stages/rooftop.png', st_hanok: 'assets/stages/hanok.png', st_market: 'assets/stages/market.png',
  otar: 'assets/raid/otar.png', serpent: 'assets/raid/serpent.png', library: 'assets/raid/library.png', palace: 'assets/raid/palace.png',
  haram: 'assets/sing/haram.png', doyun: 'assets/sing/doyun.png', concert: 'assets/sing/concert.png',
  haram_b: 'assets/sing/haram-b.png', doyun_b: 'assets/sing/doyun-b.png',
  neon: 'assets/runner/neon.png', space: 'assets/runner/space.png', hole: 'assets/runner/hole.png',
  near_city: 'assets/runner/near-city.png', near_space: 'assets/runner/near-space.png', parts: 'assets/runner/parts.png',
  elem: 'assets/fx/elem.png', fx_wind: 'assets/fx/wind.png', fx_ice: 'assets/fx/ice.png', fx_rock: 'assets/fx/rock.png',
  fx_elec: 'assets/fx/elec.png', fx_dark: 'assets/fx/dark.png', fx_red: 'assets/fx/red.png',
  portraits: 'assets/ui/portraits.png', portraits_cut: 'assets/ui/portraits-cut.png', keyvisual: 'assets/ui/keyvisual.png',
};
function defineSheets() {
  for (const id of FIGHTER_IDS) G.defSheet(id, Object.assign({ img: id }, FIGHTERS[id].meta));
  for (const id of Object.keys(SINGERS)) {
    G.defSheet(id, Object.assign({ img: id }, SINGERS[id].meta));
    G.defSheet(id + '_b', { img: id + '_b', cw: 88, ch: 112, cols: 4, rows: 2 });
  }
  for (const id of Object.keys(BOSSES)) G.defSheet(id, Object.assign({ img: id }, BOSSES[id].meta));
}
/* 초상화에서 얼굴 자리 (52×52 칸의 왼쪽 위) */
const FACE = { hanbit: [48, 30], seori: [52, 36], musoe: [40, 16], beongae: [50, 28] };
function drawFace(c, id, x, y, size = 52, flip = false) {
  const im = G.img.portraits;
  if (!im) return;
  const f = FIGHTERS[id];
  const [fx, fy] = FACE[id];
  const inset = Math.floor((52 - size) / 2);
  const sx = f.portrait * 112 + fx + inset, sy = fy + inset + (id === 'musoe' && size < 52 ? 4 : 0);
  c.save();
  if (flip) { c.translate(x + size, y); c.scale(-1, 1); c.drawImage(im, sx, sy, size, size, 0, 0, size, size); }
  else c.drawImage(im, sx, sy, size, size, x, y, size, size);
  c.restore();
}
/* 선택 화면 초상화(세로 112×224 네 칸). o.cut: 배경을 뺀 그림 */
function drawPortrait(c, idx, x, y, w, h, o = {}) {
  const im = o.cut ? G.img.portraits_cut : G.img.portraits;
  if (!im) return;
  const pw = 112;
  const sx = idx * pw + (o.sx || 0), sy = o.sy || 0;
  const sw = o.sw || pw, sh = o.sh || 224;
  c.save();
  if (o.flip) { c.translate(x + w, y); c.scale(-1, 1); c.drawImage(im, sx, sy, sw, sh, 0, 0, w, h); }
  else c.drawImage(im, sx, sy, sw, sh, x, y, w, h);
  c.restore();
}
