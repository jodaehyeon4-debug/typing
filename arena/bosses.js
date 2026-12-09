// 주마다 바뀌는 레이드 보스 (그림: assets/px/b/<id>/)
export const BOSSES = [
  { id: 'b1', name: '돌 수호신 오타르', desc: '사당을 지키던 돌 거인. 두 주먹으로 땅을 내리찍어요.', rgb: '255,180,90', rage: '255,60,40',
    attacks: { slam: '내려찍기', sweep: '팔 휘두르기', rocks: '돌 비', stomp: '땅 울리기', laser: '문양 광선' } },
  { id: 'b2', name: '이무기 청린', desc: '용이 되지 못한 거대 뱀. 여의주 빛을 쏘아요.', rgb: '120,255,200', rage: '200,255,120',
    attacks: { slam: '머리 박치기', sweep: '꼬리 휘두르기', rocks: '물줄기 비', stomp: '똬리 조이기', laser: '여의주 광선' } },
  { id: 'b3', name: '쇠먹는 불가사리', desc: '쇠를 먹고 자라는 괴물. 배 속 화로가 끓어요.', rgb: '255,140,60', rage: '255,90,30',
    attacks: { slam: '앞발 찍기', sweep: '코 휘두르기', rocks: '쇳조각 비', stomp: '몸통 박치기', laser: '화로 불길' } },
  { id: 'b4', name: '도깨비 대장 불뚝', desc: '방망이를 든 도깨비 왕. 장난이 아니라 진심이에요.', rgb: '255,120,160', rage: '255,60,90',
    attacks: { slam: '방망이 내리치기', sweep: '방망이 휘두르기', rocks: '금은보화 비', stomp: '발 구르기', laser: '도깨비불' } },
];

/** ISO 주차로 이번 주 보스 번호 */
export function bossOfWeek(date = new Date()) {
  const kst = new Date(date.getTime() + 9 * 3600e3);
  const d = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const week = Math.ceil(((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400e3 + 1) / 7);
  return week % BOSSES.length;
}
