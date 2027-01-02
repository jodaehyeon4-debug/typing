/* 모으는 칭호. 한 번 얻으면 계속 가지고, 하나를 골라 이름 옆에 달 수 있다.
   c: 이번 판(mode, tier, kpm, acc, keys, a=모드별 기록, ok=순위 조건 충족) · t: 지금까지 쌓인 기록 */
'use strict';
const bits = (n) => { let k = 0; while (n) { k += n & 1; n >>= 1; } return k; };
const TITLES = [
  /* 모두 */
  { id: 'first', name: '첫 발자국', desc: '아무 모드나 한 판 끝내기', r: 1, ok: (c, t) => t.plays >= 1 },
  { id: 'p10', name: '열 판 도전자', desc: '모두 10판 하기', r: 1, ok: (c, t) => t.plays >= 10, prog: (t) => [t.plays, 10] },
  { id: 'p50', name: '꾸준한 손가락', desc: '모두 50판 하기', r: 2, ok: (c, t) => t.plays >= 50, prog: (t) => [t.plays, 50] },
  { id: 'p100', name: '타자 백전노장', desc: '모두 100판 하기', r: 3, ok: (c, t) => t.plays >= 100, prog: (t) => [t.plays, 100] },
  { id: 'k1k', name: '천 타 돌파', desc: '맞게 친 타수 모두 1,000타', r: 1, ok: (c, t) => t.keys >= 1000, prog: (t) => [t.keys, 1000] },
  { id: 'k10k', name: '만 타 장인', desc: '맞게 친 타수 모두 10,000타', r: 2, ok: (c, t) => t.keys >= 10000, prog: (t) => [t.keys, 10000] },
  { id: 'k50k', name: '오만 타의 전설', desc: '맞게 친 타수 모두 50,000타', r: 3, ok: (c, t) => t.keys >= 50000, prog: (t) => [t.keys, 50000] },
  { id: 's100', name: '백 타 돌파', desc: '한 판 100타 넘기기 (정확도 80% 이상)', r: 1, ok: (c) => c.ok && c.kpm >= 100 },
  { id: 's200', name: '이백 타 질주', desc: '한 판 200타 넘기기 (정확도 80% 이상)', r: 2, ok: (c) => c.ok && c.kpm >= 200 },
  { id: 's300', name: '삼백 타 번개', desc: '한 판 300타 넘기기 (정확도 80% 이상)', r: 3, ok: (c) => c.ok && c.kpm >= 300 },
  { id: 's400', name: '사백 타 괴물', desc: '한 판 400타 넘기기 (정확도 80% 이상)', r: 3, ok: (c) => c.ok && c.kpm >= 400 },
  { id: 'a95', name: '정확한 손', desc: '60타 넘게 치고 정확도 95% 이상', r: 1, ok: (c) => c.keys >= 60 && c.acc >= 95 },
  { id: 'a100', name: '완벽주의자', desc: '60타 넘게 치고 정확도 100%', r: 2, ok: (c) => c.keys >= 60 && c.acc >= 100 },
  { id: 'all4', name: '네 무대 정복', desc: '네 모드를 모두 한 판씩', r: 1, ok: (c, t) => ['runner', 'sing', 'raid', 'fight'].every((m) => (t.m[m] || 0) > 0), prog: (t) => [['runner', 'sing', 'raid', 'fight'].filter((m) => (t.m[m] || 0) > 0).length, 4] },
  { id: 'd3', name: '사흘 연속', desc: '3일 연속 한 판 이상', r: 1, ok: (c, t) => t.streak >= 3, prog: (t) => [t.streak, 3] },
  { id: 'd7', name: '일주일 개근', desc: '7일 연속 한 판 이상', r: 3, ok: (c, t) => t.streak >= 7, prog: (t) => [t.streak, 7] },
  { id: 'd10', name: '열흘의 노력', desc: '서로 다른 날 10일 동안 하기', r: 2, ok: (c, t) => t.days >= 10, prog: (t) => [t.days, 10] },
  { id: 'st1', name: '오늘의 도전자', desc: '오늘의 도전 세 가지를 하루에 모두 마치기', r: 1, ok: (c, t) => t.st >= 1, prog: (t) => [t.st, 1] },
  { id: 'st5', name: '도장 수집가', desc: '오늘의 도전 도장 5개 모으기', r: 2, ok: (c, t) => t.st >= 5, prog: (t) => [t.st, 5] },
  { id: 'st20', name: '도전 챔피언', desc: '오늘의 도전 도장 20개 모으기', r: 3, ok: (c, t) => t.st >= 20, prog: (t) => [t.st, 20] },
  { id: 'c50', name: '콤보 50', desc: '한 판 최고 콤보 50', r: 2, ok: (c) => (c.a.maxCombo || 0) >= 50 },
  { id: 'c100', name: '콤보 100', desc: '한 판 최고 콤보 100', r: 3, ok: (c) => (c.a.maxCombo || 0) >= 100 },
  /* 낱말 러너 */
  { id: 'rn1', name: '첫 결승선', desc: '낱말 러너 완주', r: 1, ok: (c) => c.mode === 'runner' && c.a.clear },
  { id: 'rn_safe', name: '무사고 질주', desc: '한 번도 안 부딪히고 낱말 러너 완주', r: 2, ok: (c) => c.mode === 'runner' && c.a.clear && c.a.crashes === 0 },
  { id: 'rn_clutch', name: '아슬아슬 생존자', desc: '기회를 하나만 남기고 완주', r: 1, ok: (c) => c.mode === 'runner' && c.a.clear && c.a.crashes === 2 },
  { id: 'rn_coin', name: '별 사냥꾼', desc: '별 코인 처음 얻기', r: 1, ok: (c) => c.mode === 'runner' && c.a.coins >= 1 },
  { id: 'rn_coin3', name: '별 세 개', desc: '한 판에 별 코인 모두 얻고 완주', r: 2, ok: (c) => c.mode === 'runner' && c.a.clear && c.a.coins >= c.a.coinMax && c.a.coinMax > 0 },
  { id: 'rn_coin30', name: '별 수집가', desc: '별 코인 모두 30개', r: 3, ok: (c, t) => t.coins >= 30, prog: (t) => [t.coins, 30] },
  { id: 'rn_fever', name: '피버 타임', desc: '낱말 러너에서 피버 켜기', r: 1, ok: (c) => c.mode === 'runner' && c.a.fevers >= 1 },
  { id: 'rn_rainbow', name: '무지개 질주', desc: '한 판에 피버 3번', r: 3, ok: (c) => c.mode === 'runner' && c.a.fevers >= 3 },
  { id: 'rn_hole', name: '블랙홀 탈출', desc: '블랙홀 질주 완주', r: 2, ok: (c) => c.mode === 'runner' && c.a.clear && c.a.level === 2 },
  { id: 'rn_4', name: '4단 러너', desc: '4단 속도로 완주', r: 3, ok: (c) => c.mode === 'runner' && c.a.clear && c.tier === 4 },
  { id: 'rn_perf', name: '박자의 신', desc: '한 판 PERFECT 20번', r: 2, ok: (c) => c.mode === 'runner' && c.a.perfects >= 20 },
  /* 노래 무대 */
  { id: 'sg1', name: '첫 무대', desc: '노래 무대 한 곡 끝내기', r: 1, ok: (c) => c.mode === 'sing' },
  { id: 'sg_enc', name: '앙코르 스타', desc: '노래 무대에서 앙코르 받기', r: 2, ok: (c) => c.mode === 'sing' && c.a.score100 >= 85 },
  { id: 'sg_crowd', name: '관객 열기 100%', desc: '관객 열기를 끝까지 채우기', r: 2, ok: (c) => c.mode === 'sing' && c.a.crowd >= 100 },
  { id: 'sg_pro', name: '프로 가수', desc: '프로 빠르기로 정확도 80% 이상', r: 3, ok: (c) => c.mode === 'sing' && c.tier === 4 && c.ok },
  { id: 'sg_all', name: '전곡 가수', desc: '모든 노래 한 번씩 부르기', r: 2, ok: (c, t) => typeof SING_SONGS !== 'undefined' && bits(t.songs) >= SING_SONGS.length, prog: (t) => [bits(t.songs), typeof SING_SONGS !== 'undefined' ? SING_SONGS.length : 0] },
  { id: 'sg_diva', name: '퍼펙트 디바', desc: '한 곡에 PERFECT 50번', r: 3, ok: (c) => c.mode === 'sing' && c.a.perfects >= 50 },
  /* 보스 레이드 */
  { id: 'rd1', name: '첫 레이드', desc: '보스 레이드 한 판', r: 1, ok: (c) => c.mode === 'raid' },
  { id: 'rd_win', name: '보스 격파', desc: '보스 쓰러뜨리기', r: 2, ok: (c) => c.mode === 'raid' && c.a.win },
  { id: 'rd_win5', name: '보스 사냥꾼', desc: '보스를 모두 5번 쓰러뜨리기', r: 3, ok: (c, t) => t.raidWins >= 5, prog: (t) => [t.raidWins, 5] },
  { id: 'rd_full', name: '상처 하나 없이', desc: '체력이 줄지 않고 보스 격파', r: 3, ok: (c) => c.mode === 'raid' && c.a.win && c.a.hp >= 100 },
  { id: 'rd_hero', name: '우리 반 영웅', desc: '공동 보스에게 준 피해 모두 100,000', r: 2, ok: (c, t) => t.raidDmg >= 100000, prog: (t) => [t.raidDmg, 100000] },
  { id: 'rd_wall', name: '철벽 반격', desc: '한 판에 막고 반격 10번', r: 2, ok: (c) => c.mode === 'raid' && c.a.counters >= 10 },
  { id: 'rd_both', name: '두 보스 정복', desc: '서로 다른 보스 둘을 쓰러뜨리기', r: 3, ok: (c, t) => bits(t.bosses) >= 2, prog: (t) => [bits(t.bosses), 2] },
  { id: 'rd_all', name: '세 보스 정복', desc: '세 보스를 모두 쓰러뜨리기', r: 3, ok: (c, t) => bits(t.bosses) >= 3, prog: (t) => [bits(t.bosses), 3] },
  /* 타자 격투 */
  { id: 'ft1', name: '첫 승리', desc: '타자 격투 이기기', r: 1, ok: (c) => c.mode === 'fight' && c.a.win },
  { id: 'ft_hard', name: '고수 격파', desc: '고급 상대 이기기', r: 2, ok: (c) => c.mode === 'fight' && c.a.win && c.tier === 2 },
  { id: 'ft_perf', name: '퍼펙트 게임', desc: '한 라운드도 안 내주고 이기기', r: 2, ok: (c) => c.mode === 'fight' && c.a.perfect },
  { id: 'ft_super', name: '오의 전수자', desc: '한 판에 초필살기 3번', r: 3, ok: (c) => c.mode === 'fight' && c.a.supers >= 3 },
  { id: 'ft_counter', name: '카운터 마스터', desc: '한 판에 카운터 5번', r: 2, ok: (c) => c.mode === 'fight' && c.a.counters >= 5 },
  { id: 'ft_all', name: '모든 파이터', desc: '네 캐릭터로 모두 이겨 보기', r: 3, ok: (c, t) => bits(t.fighters) >= 4, prog: (t) => [bits(t.fighters), 4] },
  { id: 'ft_tour', name: '도장 깨기', desc: '한 선수로 네 상대를 차례로 꺾고 엔딩 보기', r: 3, ok: (c) => c.mode === 'fight' && c.a.tour },
  { id: 'ft_champ', name: '격투 챔피언', desc: '타자 격투 모두 20승', r: 3, ok: (c, t) => t.fWins >= 20, prog: (t) => [t.fWins, 20] },
];
const TITLE_BY_ID = Object.fromEntries(TITLES.map((x) => [x.id, x]));
const TITLE_RANK = ['', '동', '은', '금'];

/* 이번 판으로 쌓인 기록을 고친다 */
function titleTally(t, c) {
  t = Object.assign({ plays: 0, keys: 0, m: {}, day: '', streak: 0, days: 0, coins: 0, raidWins: 0, raidDmg: 0, bosses: 0, songs: 0, fWins: 0, fighters: 0, st: 0 }, t || {});
  t.m = Object.assign({}, t.m);
  t.plays++;
  t.keys += Math.max(0, Math.round(((c.keys || 0) * (c.acc || 0)) / 100));
  t.m[c.mode] = (t.m[c.mode] || 0) + 1;
  const today = dayKey();
  if (t.day !== today) {
    const yest = dayKey(new Date(Date.now() - 86400000));
    t.streak = t.day === yest ? t.streak + 1 : 1;
    t.days++;
    t.day = today;
  }
  const a = c.a || {};
  if (c.mode === 'runner') t.coins += a.coins || 0;
  if (c.mode === 'raid') {
    t.raidDmg += a.dmg || 0;
    if (a.win) { t.raidWins++; t.bosses |= { serpent: 2, fox: 4 }[a.boss] || 1; }
  }
  if (c.mode === 'sing' && a.song != null) t.songs |= 1 << a.song;
  if (c.mode === 'fight' && a.win) {
    t.fWins++;
    const i = typeof FIGHTER_IDS !== 'undefined' ? FIGHTER_IDS.indexOf(a.fighter) : -1;
    if (i >= 0) t.fighters |= 1 << i;
  }
  return t;
}
