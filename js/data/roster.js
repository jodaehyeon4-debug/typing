/* 등장인물: 모두 이 게임을 위해 새로 만든 캐릭터.
   격투: chain 필살기까지 낱말 수, dmg 낱말 공격, sp 필살기 공격, pow 게이지 차는 빠르기. 레이드: raid 특기
   combo: 글자마다 차례로 나가는 기술 [준비 칸, 때리는 칸, 맞는 높이(발에서 위로 몇 점)]
   fin: 낱말을 끝내는 한 방. s는 짧은 낱말, l은 긴 낱말, b는 아주 긴 낱말과 레이드 보스. 넷째 값은 뛰어오르는 높이, lift는 들어 메치기
   sw: 때리는 칸마다 손발이 지나간 자리 [바람 모양, 손끝·발끝까지 앞으로, 위로]. cwi·br: 숨 쉬는 장의 칸 너비와 숨 빠르기
   spin: 도는 순간이라 멈춰 서면 어색한 칸
   meta2: 둘째 장. n은 지금 그려진 칸 수, reach는 칸마다 손끝·발끝이 몸 가운데에서 얼마나 앞에 있는지(점)
   숫자는 가상의 학생으로 수백 판씩 대결시켜, 누구를 골라도 이길 확률이 비슷하게 맞춘 값이다 */
'use strict';
/* 격투가 동작 칸 번호. 0~15는 첫째 장(<이름>_a), 16~31은 둘째 장(<이름>_b)에 있다. X: 글자마다 다른 기술 여덟 칸이 시작되는 자리 */
const F = {
  IDLE: [0, 1, 0, 2], WALK: 3, PA: 4, PB: 5, KA: 6, KB: 7, SA: 8, SB: 9, UA: 10, UB: 11, HIT: 12, HEAVY: 13, DOWN: 14, WIN: 15,
  X: 16, RUN: [24, 25, 26, 27], GUARD: 28, GUT: 29, RISE: 30, POSE: 31,
};
/* 둘째 장에 아직 없는 칸(meta2의 n번째부터)이나, 둘째 장을 못 불러왔을 때 16~31번 대신 쓰는 칸 */
const F_ALT = [7, 5, 7, 4, 7, 6, 11, 7, 3, 0, 3, 0, 4, 12, 6, 15];
const FX = {
  wind: ['#e8fdff', '#5ee7ff', '#1f8bff', '#2a4bd6'],
  ice: ['#ffffff', '#c8f6ff', '#6ae0ff', '#2a9adf'],
  rock: ['#fff2c0', '#ffc23a', '#ff6a1f', '#a8300f'],
  elec: ['#ffffff', '#fff7a0', '#ffe14a', '#e0a000'],
  dark: ['#f4e8ff', '#c89aff', '#8a4ae0', '#3a1478'], /* 도장 깨기의 마지막 상대, 그림자 */
};
/* 가만히 선 자세: 셋째 장(<이름>_i)의 여덟 칸이 숨을 쉰다. 32번부터가 셋째 장이다 */
const idleF = (id, t) => 32 + Math.floor(t * FIGHTERS[id].br) % 8;
/* 짧게 치는 기술(올려치기, 곧게 차올리기)은 이만큼 더 다가서야 손끝이 상대에게 닿는다 */
function stepIn(id, f) { const m = FIGHTERS[id].meta2, r = m && m.reach && m.reach[f - 16]; return r ? Math.max(0, 46 - r) : 0; }
const FIGHTERS = {
  hanbit: {
    id: 'hanbit', cwi: 84, br: 9, name: '한빛', style: '태권도', color: '#4aa8ff', fx: 'wind', stage: 'rooftop', portrait: 0,
    meta: { cw: 182, ch: 120, ay: 119 }, meta2: { cw: 118, ch: 118, ay: 117, reach: [46, 53, 51, 35, 45, 26, 23, 45] }, stats: { 힘: 3, 속도: 4, 기술: 4 }, chain: 3, dmg: 1.065, sp: 1, pow: 1.0,
    combo: [[F.PA, F.PB, 76], [F.PA, F.X, 34], [F.KA, F.X + 2, 72], [F.PA, F.X + 1, 52], [F.X + 3, F.X + 4, 96], [F.KA, F.KB, 88], [F.X + 5, F.X + 6, 100]],
    sw: { 5: ['jab', 60, 78], 7: ['up', 64, 92], 16: ['side', 46, 34], 17: ['jab', 53, 50], 18: ['side', 51, 70], 20: ['up', 45, 100], 22: ['up', 23, 112], 23: ['jab', 45, 74] },
    fin: { s: [F.X + 3, F.X + 4, 96, 0], l: [F.X + 5, F.X + 6, 100, 0], b: [F.X + 5, F.X + 7, 70, 16] }, spin: F.X + 3,
    raid: { hit: 1.12, t: '글자 공격', n: '+12%' },
    special: '바람 초승달차기', super: '회오리 백열각',
    desc: '빠르고 균형 잡힌 태권도 소년. 발끝에서 파란 바람이 인다.',
    win: '바람은 손끝에서 시작돼. 좋은 승부였어!', cheer: '한 판 더 할래? 이번에는 네가 이길 것 같아.',
  },
  seori: {
    id: 'seori', cwi: 96, br: 8, name: '서리', style: '부채 무예', color: '#6ae0ff', fx: 'ice', stage: 'hanok', portrait: 1,
    meta: { cw: 156, ch: 113, ay: 112 }, meta2: { cw: 138, ch: 129, ay: 128, reach: [65, 50, 46, 42, 66, 30, 29, 50] }, stats: { 힘: 2, 속도: 3, 기술: 5 }, chain: 3, dmg: 0.93, sp: 1, pow: 1.25,
    combo: [[F.PA, F.X, 66], [F.X + 5, F.X + 1, 28], [F.X + 5, F.X + 2, 100], [F.KA, F.KB, 90], [F.PA, F.PB, 78], [F.X + 3, F.X + 4, 86]],
    sw: { 5: ['side', 72, 78], 7: ['up', 65, 90], 16: ['side', 65, 66], 17: ['low', 50, 28], 18: ['up', 46, 116], 20: ['over', 66, 88], 22: ['up', 29, 120], 23: ['side', 50, 74] },
    fin: { s: [F.X + 3, F.X + 4, 86, 0], l: [F.X + 5, F.X + 6, 96, 18], b: [F.X + 5, F.X + 7, 74, 18] }, spin: F.X + 3,
    raid: { weak: 1.5, t: '보스 약점 시간', n: '+50%' },
    special: '서리꽃 부채바람', super: '한겨울 눈보라',
    desc: '강철 부채로 얼음 바람을 일으킨다. 얼린 상대는 잠깐 느려지고 게이지가 빨리 찬다.',
    win: '차분한 손이 가장 빠른 손이야.', cheer: '조금만 더 차분하게. 곧 나를 따라잡겠는걸?',
  },
  musoe: {
    id: 'musoe', cwi: 86, br: 8, name: '무쇠', style: '씨름', color: '#ff8a3d', fx: 'rock', stage: 'market', portrait: 2,
    meta: { cw: 166, ch: 125, ay: 117 }, meta2: { cw: 120, ch: 115, ay: 114, reach: [58, 33, 38, 36, 51, 45, 39, 24] }, stats: { 힘: 5, 속도: 2, 기술: 3 }, chain: 4, dmg: 1.01, sp: 1.6, pow: 0.9,
    combo: [[F.PA, F.X, 62], [F.X + 5, F.X + 1, 48], [F.PA, F.PB, 84], [F.PA, F.X + 2, 66], [F.KA, F.KB, 88], [F.X + 3, F.X + 4, 40]],
    sw: { 5: ['jab', 67, 84], 7: ['up', 70, 88], 16: ['over', 58, 62], 17: ['up', 33, 48], 18: ['jab', 38, 66], 20: ['jab', 51, 40], 23: ['over', 44, 64] },
    fin: { s: [F.X + 3, F.X + 4, 40, 0], l: [F.X + 5, F.X + 6, 40, 0, 'lift'], b: [F.X + 3, F.X + 7, 64, 24] },
    raid: { line: 1.35, t: '문장 강타', n: '+35%' },
    special: '땅울림 들배지기', super: '백두 뒤집기',
    desc: '힘이 장사인 씨름꾼. 필살기까지 낱말 네 번이 필요하지만 한 방이 무겁다.',
    win: '허허, 낱말 하나하나가 천 근이구먼!', cheer: '어깨에 힘을 빼고 치게나. 그러면 더 세진다네!',
  },
  beongae: {
    id: 'beongae', cwi: 88, br: 11, name: '번개', style: '복싱', color: '#ffe14a', fx: 'elec', stage: 'gym', portrait: 3,
    meta: { cw: 152, ch: 121, ay: 120 }, meta2: { cw: 136, ch: 124, ay: 123, reach: [55, 48, 49, 34, 31, 38, 30, 51] }, stats: { 힘: 3, 속도: 5, 기술: 2 }, chain: 2, dmg: 1.05, sp: 0.87, pow: 1.0,
    combo: [[F.PA, F.X, 84], [F.PA, F.PB, 83], [F.X + 3, F.X + 1, 50], [F.X + 5, F.X + 2, 84], [F.PA, F.X, 84], [F.X + 3, F.X + 4, 100]],
    sw: { 5: ['jab', 52, 83], 7: ['side', 66, 84], 16: ['jab', 55, 84], 17: ['jab', 48, 50], 18: ['side', 49, 84], 20: ['up', 31, 108], 22: ['up', 30, 114], 23: ['jab', 51, 76] },
    fin: { s: [F.X + 3, F.X + 4, 100, 0], l: [F.X + 3, F.X + 6, 104, 20], b: [F.X + 5, F.X + 7, 78, 14] },
    raid: { crit: 1.7, t: '급소 공격', n: '+70%' },
    special: '벼락 스트레이트', super: '천둥 연타',
    desc: '번개처럼 빠른 주먹. 낱말 두 번만 맞혀도 필살기가 이어진다.',
    win: '번쩍! 봤지? 이게 번개 타자야!', cheer: '아슬아슬했어! 다음 판에 또 붙자!',
  },
};
const FIGHTER_IDS = ['hanbit', 'seori', 'musoe', 'beongae'];
/* 무대 (그리는 곳은 stage.js). floor: 바닥이 시작하는 높이
   crowd: 구경꾼 조각(뒷줄 둘, 앞줄 둘, 든 팔). y 놓이는 높이, h 한 줄의 높이, sp 까딱이는 빠르기, hop 들썩이는 높이, arm 팔이 따라갈 무리, snap 사진기가 번쩍일 자리
   lamps: 줄에 매달린 등불 [x, y, 너비, 높이], glow: 불빛 [x, y, 반지름, 깜빡임, 빛깔], steam: 김이 오르는 솥 [x, y, 너비], flames: 화로 [x, y, 너비]
   mist: 땅 위로 흐르는 안개 [y, 높이, 빛깔], leaves: 흩날리는 댓잎의 빛깔, flies: 반딧불이 [왼쪽, 위, 너비, 높이, 몇 마리]
   papers: 떠다니는 종이 [x, y, 너비, 높이], bolts: 번개 [x, 너비, 몇 초마다, 어긋남] */
/* rim: 그 무대의 바탕 빛이 사람 몸 테두리에 닿는 모양 [빛깔, 빛이 오는 쪽 x, y, 세기] */
const STAGES = {
  rooftop: { name: '학교 옥상', img: 'st_rooftop', song: 'fight', floor: 180, rim: ['#ffb27a', -0.8, -1, 0.5], birds: true, crowd: { img: 'cr_rooftop', y: 84, h: 44, sp: 5, hop: 3, arm: 2, snap: [104, 330, 112] } },
  hanok: { name: '한옥 마당', img: 'st_hanok', song: 'fight2', floor: 178, rim: ['#ffe0c0', 0.8, -1, 0.45], crowd: { img: 'cr_hanok', y: 90, h: 46, sp: 2.4, hop: 2, arm: 2 } },
  market: {
    name: '밤 장터', img: 'st_market', song: 'fight', floor: 172, rim: ['#ff9a4a', 0, -1, 0.6], crowd: { img: 'cr_market', y: 90, h: 51, sp: 4, hop: 3, arm: 1 },
    lamps: [[125, 3, 22, 32], [155, 11, 20, 29], [182, 20, 21, 27], [212, 28, 20, 26], [240, 33, 19, 24], [326, 29, 20, 24], [356, 22, 22, 28], [389, 14, 22, 31], [423, 4, 24, 36]],
    glow: [[36, 87, 30, 0], [126, 97, 28, 0], [381, 99, 28, 0], [435, 97, 28, 0], [97, 157, 20, 1], [410, 136, 22, 1]],
    steam: [[78, 128, 16], [405, 130, 10]],
  },
  gym: {
    name: '동네 체육관', img: 'st_gym', song: 'fight2', floor: 192, rim: ['#ffd890', 0, -1, 0.5], crowd: { img: 'cr_gym', y: 114, h: 44, sp: 4, hop: 3, arm: 1, snap: [132, 160, 118] },
    bags: { img: 'bags_gym', at: [[40, 0, 28, 165, 0], [80, 12, 22, 144, 1.9]] },
    glow: [[114, 20, 30, 0, '255,190,90'], [335, 20, 30, 0, '255,190,90'], [150, 54, 22, 0, '255,190,90'], [297, 54, 22, 0, '255,190,90'], [171, 75, 16, 0, '255,190,90'], [277, 75, 16, 0, '255,190,90'], [366, 90, 12, 1, '200,90,255'], [381, 80, 14, 0, '200,90,255']],
  },
  library: {
    name: '잠든 도서관', img: 'library', rim: ['#c88aff', 0.8, -1, 0.5],
    papers: { img: 'paper', y: 40, at: [[179, 56, 16, 11], [209, 83, 19, 10], [154, 87, 14, 7], [166, 113, 21, 13], [217, 112, 13, 6], [347, 42, 18, 11], [361, 96, 23, 13]] },
    glow: [[235, 34, 30, 0, '255,160,90'], [247, 73, 16, 0, '255,160,90'], [306, 90, 36, 0, '255,170,120'], [39, 106, 34, 1, '190,80,255'], [415, 106, 34, 1, '190,80,255'], [242, 124, 14, 1, '220,150,255'], [279, 118, 14, 1, '220,150,255'], [334, 118, 14, 1, '220,150,255']],
    flames: [[38, 116, 20], [415, 117, 20]], flameCols: ['#fff0f4', '#e08aff', '#8a2ad8'],
  },
  palace: { name: '번개 치는 궁궐', img: 'palace', rim: ['#9ab0ff', 0.8, -1, 0.5], glow: [[338, 25, 38, 0, '110,140,255']], bolts: { img: 'bolt_off', h: 98, at: [[0, 142, 5.3, 1.2], [180, 94, 4.1, 3.1], [392, 56, 6.7, 5]] } },
  grove: { name: '달빛 대숲', img: 'grove', rim: ['#a0e8ff', 0.3, -1, 0.5], glow: [[95, 155, 20, 1, '255,170,80'], [277, 118, 26, 1, '255,170,80'], [344, 132, 34, 0, '255,180,90'], [369, 145, 14, 1, '255,190,90'], [224, 34, 44, 0, '190,220,230']], mist: [148, 34, '#b8e6e0'], leaves: ['#6fc48a', '#3f9a72', '#b6e08a'], flies: [20, 70, 400, 90, 12] },
};
const SINGERS = {
  haram: { id: 'haram', name: '하람', color: '#ff6fae', meta: { cw: 80, ch: 108, cols: 4, rows: 2 }, desc: '반짝이 무대 재킷이 트레이드마크인 노래 요정' },
  doyun: { id: 'doyun', name: '도윤', color: '#3fe0d0', meta: { cw: 72, ch: 108, cols: 4, rows: 2 }, desc: '높은음에 강한 에너지 넘치는 보컬' },
};
const BOSSES = {
  otar: {
    id: 'otar', name: '석판 골렘 오타르', short: '오타르', stage: 'library', color: '#b06aff', meta: { cw: 220, ch: 181, ay: 176, cols: 4, rows: 2 },
    sheet: 'fx_dark', shot: 'quake', big: 'purple', fx: ['#ffffff', '#e6c8ff', '#b06aff', '#6a2ad0'], desc: '틀린 글자를 먹고 자란 돌덩이. 바른 글자에 금이 간다.',
    say: { start: '틀린 글자를 내놓아라!', p1: '내 몸에 금이 가다니!', p2: '돌주먹 맛을 보여 주마!', guard: '크윽, 내 주먹을 막았다고?', hit: '하하, 손이 흔들렸구나!', miss: '냠냠, 틀린 글자는 맛있다!', crit: '으악, 거기는 급소야!', down: '바른 글자는… 정말 단단하구나…' },
  },
  serpent: {
    id: 'serpent', name: '먹물 이무기 먹구름', short: '먹구름', stage: 'palace', color: '#ff4a4a', meta: { cw: 196, ch: 155, ay: 149, cols: 4, rows: 2 },
    sheet: 'fx_red', shot: 'ink', big: 'red', fx: ['#ffffff', '#ffd0c0', '#ff4a4a', '#8a0a1e'], desc: '한지 두루마리에서 깨어난 먹물 이무기. 문장을 끝까지 쳐야 흩어진다.',
    say: { start: '글을 모두 먹물로 지워 주마!', p1: '내 먹물이 번지고 있잖아!', p2: '두루마리를 몽땅 적셔 주마!', guard: '내 먹구름을 걷어 내다니!', hit: '먹물 맛이 어떠냐!', miss: '틀린 글자가 나를 키운다!', crit: '앗, 거기는 급소야!', down: '글이… 다시 맑아졌구나…' },
  },
  fox: {
    id: 'fox', name: '붓꼬리 여우 말꼬리', short: '말꼬리', stage: 'grove', color: '#3fe0a0', lift: 30, meta: { cw: 178, ch: 159, ay: 153, cols: 4, rows: 2 },
    sheet: 'fx_fox', shot: 'wisp', big: 'green', fx: ['#ffffff', '#c8ffe8', '#3fe0a0', '#0a7a5a'], desc: '문장의 끝말만 훔쳐 가는 여우. 끝까지 맺은 문장 앞에서는 꼬리를 내린다.',
    say: { start: '네 글의 끝말은 내가 가져갈게!', p1: '앗, 내 붓꼬리가 엉켰잖아!', p2: '여우불로 몽땅 태워 버릴 테다!', guard: '내 여우불을 꺼 버리다니!', hit: '어때, 여우불 맛이?', miss: '틀린 글자는 내 간식이야!', crit: '아야, 꼬리는 안 돼!', down: '끝말은… 다 돌려줄게…' },
  },
};

const ASSETS = {
  hanbit: 'assets/fighters/hanbit_a.png', seori: 'assets/fighters/seori_a.png', musoe: 'assets/fighters/musoe_a.png', beongae: 'assets/fighters/beongae_a.png',
  hanbit_i: 'assets/fighters/hanbit_i.png', seori_i: 'assets/fighters/seori_i.png', musoe_i: 'assets/fighters/musoe_i.png', beongae_i: 'assets/fighters/beongae_i.png',
  hanbit_b: 'assets/fighters/hanbit_b.png', seori_b: 'assets/fighters/seori_b.png', musoe_b: 'assets/fighters/musoe_b.png', beongae_b: 'assets/fighters/beongae_b.png',
  st_rooftop: 'assets/stages/rooftop.png', st_hanok: 'assets/stages/hanok.png', st_market: 'assets/stages/market.png', st_gym: 'assets/stages/gym.png',
  cr_rooftop: 'assets/stages/rooftop-crowd.png', cr_hanok: 'assets/stages/hanok-crowd.png', cr_market: 'assets/stages/market-crowd.png', cr_gym: 'assets/stages/gym-crowd.png', bags_gym: 'assets/stages/gym-bags.png',
  otar: 'assets/raid/golem.png', serpent: 'assets/raid/imugi.png', fox: 'assets/raid/fox.png', grove: 'assets/raid/grove.png', library: 'assets/raid/library.png', palace: 'assets/raid/palace.png', paper: 'assets/raid/library-paper.png', bolt_off: 'assets/raid/palace-dark.png',
  otar_i: 'assets/raid/golem_i.png', serpent_i: 'assets/raid/imugi_i.png', fox_i: 'assets/raid/fox_i.png',
  haram: 'assets/sing/haram.png', doyun: 'assets/sing/doyun.png', rd_books: 'assets/raid/books.png', rd_case: 'assets/raid/bookcase.png', sg_jackets: 'assets/sing/jackets.png', sg_shelf: 'assets/sing/shelf.png', concert: 'assets/sing/concert.png',
  haram_b: 'assets/sing/haram-b.png', doyun_b: 'assets/sing/doyun-b.png',
  hero: 'assets/runner/hero.png', parts: 'assets/runner/parts.png', hole: 'assets/runner/hole.png', rn_rocks: 'assets/runner/rocks.png',
  rn_town: 'assets/runner/town.png', rn_window: 'assets/runner/window.png', rn_desk: 'assets/runner/near-desk.png', rn_paper: 'assets/runner/paper.png', rn_mobile: 'assets/runner/near-paper.png',
  elem: 'assets/fx/elem.png', fx_wind: 'assets/fx/wind.png', fx_ice: 'assets/fx/ice.png', fx_rock: 'assets/fx/rock.png',
  fx_elec: 'assets/fx/elec.png', fx_dark: 'assets/fx/dark.png', fx_red: 'assets/fx/red.png', fx_fox: 'assets/fx/fox.png',
  portraits: 'assets/ui/portraits.png', portraits_cut: 'assets/ui/portraits-cut.png', keyvisual: 'assets/ui/keyvisual.png',
};
/* 다른 색 옷(1)과 그림자(2): 격투에 처음 들어올 때 한 번만 받는다 */
let skinsReady = null;
function loadSkins() {
  if (skinsReady) return skinsReady;
  const list = {};
  for (const k of [1, 2]) {
    list['portraits_' + k] = `assets/ui/portraits-${k}.png`; list['portraits_cut_' + k] = `assets/ui/portraits-cut-${k}.png`;
    for (const id of FIGHTER_IDS) for (const p of 'abi') list[`${id}_s${k}_${p}`] = `assets/fighters/skin/${id}${k}_${p}.png`;
  }
  return (skinsReady = G.load(list).then(() => {
    for (const k of [1, 2]) for (const id of FIGHTER_IDS) {
      const n = `${id}_s${k}`, f = FIGHTERS[id];
      if (!G.img[n + '_a']) continue;
      const more = G.defSheet(n + '_b', Object.assign({ img: n + '_b' }, f.meta2)), idle = G.defSheet(n + '_i', { img: n + '_i', cols: 8, rows: 1, cw: f.cwi, ch: f.meta.ch, ay: f.meta.ay });
      G.defSheet(n, Object.assign({ img: n + '_a', more, idle }, f.meta));
    }
  }));
}
/* 그 옷을 입은 격투가의 그림. 아직 못 받았으면 본디 옷 */
const skinSheet = (id, skin) => (skin && G.sheets[`${id}_s${skin}`]) || G.sheets[id];
/* 도장 깨기를 마친 뒤의 이야기 */
const ENDINGS = {
  hanbit: ['옥상에 다시 바람이 불었다.', '망설이던 그림자도 이제는 내 발끝을 따라 달린다.', '“다음에는 누구랑 겨뤄 볼까?”'],
  seori: ['마당에 내린 서리가 햇살에 녹았다.', '서두르던 마음까지 부채에 고이 접어 넣었다.', '“천천히, 그리고 정확하게.”'],
  musoe: ['장터에 한바탕 잔치가 벌어졌다.', '이긴 사람도 진 사람도 한 상에 둘러앉았다.', '“힘은 나눠 써야 제맛이지!”'],
  beongae: ['체육관의 불은 오늘도 가장 늦게 꺼졌다.', '제 그림자보다 빨라지려고 또 한 번 줄을 넘는다.', '“내일은 오늘보다 딱 한 글자 더!”'],
};
function defineSheets() {
  for (const id of FIGHTER_IDS) {
    const more = G.defSheet(id + '_b', Object.assign({ img: id + '_b' }, FIGHTERS[id].meta2));
    const idle = G.defSheet(id + '_i', { img: id + '_i', cols: 8, rows: 1, cw: FIGHTERS[id].cwi, ch: FIGHTERS[id].meta.ch, ay: FIGHTERS[id].meta.ay });
    G.defSheet(id, Object.assign({ img: id, more, idle }, FIGHTERS[id].meta));
  }
  for (const id of Object.keys(SINGERS)) {
    G.defSheet(id, Object.assign({ img: id }, SINGERS[id].meta));
    G.defSheet(id + '_b', { img: id + '_b', cw: 88, ch: 112, cols: 4, rows: 2 });
  }
  /* 보스의 숨 쉬는 장: 윗줄 여덟 칸은 가만히(32~39), 아랫줄은 힘을 모을 때(40~47) */
  for (const id of Object.keys(BOSSES)) { const m = BOSSES[id].meta, idle = G.defSheet(id + '_i', { img: id + '_i', cols: 8, rows: 2, cw: m.cw, ch: m.ch, ay: m.ay }); G.defSheet(id, Object.assign({ img: id, idle }, m)); }
}
/* 초상화에서 얼굴 자리 (52×52 칸의 왼쪽 위) */
const FACE = { hanbit: [48, 30], seori: [52, 36], musoe: [40, 16], beongae: [50, 28] };
function drawFace(c, id, x, y, size = 52, flip = false, skin = 0) {
  const im = (skin && G.img['portraits_' + skin]) || G.img.portraits;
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
  const im = (o.skin && G.img[(o.cut ? 'portraits_cut_' : 'portraits_') + o.skin]) || (o.cut ? G.img.portraits_cut : G.img.portraits);
  if (!im) return;
  const pw = 112;
  const sx = idx * pw + (o.sx || 0), sy = o.sy || 0;
  const sw = o.sw || pw, sh = o.sh || 224;
  c.save();
  if (o.flip) { c.translate(x + w, y); c.scale(-1, 1); c.drawImage(im, sx, sy, sw, sh, 0, 0, w, h); }
  else c.drawImage(im, sx, sy, sw, sh, x, y, w, h);
  c.restore();
}
