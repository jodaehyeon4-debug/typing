/* 노래 무대: 노랫말(짧은 글)과 반주·가락 생성기. 곡은 모두 이 게임에서 새로 만든다 */
'use strict';
const SING_SONGS = [
  { id: 'namwon', title: '우리 고장 남원 노래', sub: '지역', lines: TEXTS.short.지역.slice(0, 6), bpm: 100, key: 'G', prog: ['I', 'V', 'vi', 'IV'], style: 'ballad', color: '#ff7ab8' },
  { id: 'space', title: '우주와 날씨 노래', sub: '과학', lines: TEXTS.short.과학.slice(0, 6), bpm: 116, key: 'C', prog: ['vi', 'IV', 'I', 'V'], style: 'pop', color: '#6ad7ff' },
  { id: 'history', title: '역사 탐험 노래', sub: '역사', lines: TEXTS.short.역사.slice(0, 6), bpm: 108, key: 'D', prog: ['I', 'vi', 'IV', 'V'], style: 'pop', color: '#ffc04a' },
  { id: 'hangul', title: '한글 사랑 노래', sub: '국어', lines: TEXTS.short.국어.slice(0, 6), bpm: 112, key: 'F', prog: ['I', 'iii', 'IV', 'V'], style: 'pop', color: '#9dff6a' },
  { id: 'heart', title: '마음 튼튼 노래', sub: '도덕', lines: TEXTS.short.도덕.slice(0, 6), bpm: 96, key: 'A', prog: ['IV', 'V', 'iii', 'vi'], style: 'ballad', color: '#ff9e6a' },
  { id: 'eco', title: '숲과 바다 노래', sub: '생태', lines: TEXTS.short.생태.slice(0, 6), bpm: 120, key: 'E', prog: ['I', 'V', 'IV', 'V'], style: 'pop', color: '#4affc8' },
  { id: 'land', title: '우리 땅 노래', sub: '사회', lines: TEXTS.short.사회.slice(0, 6), bpm: 104, key: 'Bb', prog: ['I', 'IV', 'vi', 'V'], style: 'ballad', color: '#c08bff' },
  { id: 'prov1', title: '속담 랩 ①', sub: '속담', lines: TEXTS.proverbs.slice(0, 8), bpm: 92, key: 'A', prog: ['vi', 'vi', 'IV', 'V'], style: 'hiphop', color: '#ffe14a' },
  { id: 'prov2', title: '속담 랩 ②', sub: '속담', lines: TEXTS.proverbs.slice(8, 16), bpm: 94, key: 'D', prog: ['vi', 'IV', 'vi', 'V'], style: 'hiphop', color: '#ff5f5f' },
  { id: 'prov3', title: '속담 랩 ③', sub: '속담', lines: TEXTS.proverbs.slice(16, 24), bpm: 96, key: 'G', prog: ['vi', 'V', 'IV', 'V'], style: 'hiphop', color: '#6aa0ff' },
  { id: 'sijo', title: '옛 시조 가락', sub: '옛글', lines: lineify(TEXTS.long.find((x) => x.title === '옛 시조 세 수').t, 40).slice(0, 6), bpm: 84, key: 'D', prog: ['I', 'vi', 'IV', 'I'], style: 'gugak', color: '#ffb36a' },
];
const SING_LEVELS = [
  { name: '입문', kpm: 70 },
  { name: '쉬움', kpm: 110 },
  { name: '보통', kpm: 170 },
  { name: '어려움', kpm: 240 },
  { name: '프로', kpm: 320 },
];

const Melody = (() => {
  const KEY = { C: 0, 'C#': 1, Db: 1, D: 2, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, Ab: 8, A: 9, Bb: 10, B: 11 };
  const DEG = { I: [0, 'M'], ii: [2, 'm'], iii: [4, 'm'], IV: [5, 'M'], V: [7, 'M'], vi: [9, 'm'] };
  const PENTA = [0, 2, 4, 7, 9];

  function chord(root, sym) {
    const [d, q] = DEG[sym];
    const r = root + d;
    return [r, r + (q === 'M' ? 4 : 3), r + 7];
  }
  const nm = (m) => ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'][((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);

  /* 반주 만들기: 4마디 돌림 */
  function backing(song) {
    const k = KEY[song.key] || 0;
    const root = 48 + k; /* C3 근처 */
    const ch = song.prog.map((s) => chord(root, s));
    const bar = (fn) => ch.map((c, i) => fn(c, i)).join(' | ');
    const tr = [];
    const st = song.style;
    if (st === 'hiphop') {
      tr.push({ i: 'kick', p: 'x . . . . . . x . . x . . . . . | x . . . . . . x . . x . . x . .' });
      tr.push({ i: 'snare', p: '. . . . x . . . . . . . x . . .' });
      tr.push({ i: 'hat', p: 'x . x . x . x . x . x . x . x x', v: 0.7 });
      tr.push({ i: 'sub', p: bar((c) => `${nm(c[0] - 12)} - - . . . ${nm(c[0] - 12)} . . . ${nm(c[0] - 12)} - . . . .`) });
      tr.push({ i: 'epiano', p: bar((c) => `${nm(c[0] + 12)}+${nm(c[1] + 12)}+${nm(c[2] + 12)} - - - . . . . . . . . ${nm(c[1] + 12)}+${nm(c[2] + 12)} - . .`), v: 0.8 });
    } else if (st === 'gugak') {
      tr.push({ i: 'janggu', p: 'lo . . . hi . lo . . . hi . lo . hi .' });
      tr.push({ i: 'sub', p: bar((c) => `${nm(c[0] - 12)} - - - - - - - ${nm(c[2] - 12)} - - - - - - -`) });
      tr.push({ i: 'pad', p: bar((c) => `${nm(c[0] + 12)}+${nm(c[2] + 12)} - - - - - - - - - - - - - - -`), v: 0.8 });
      tr.push({ i: 'pluck', p: bar((c) => `${nm(c[0] + 24)} . . . ${nm(c[2] + 12)} . . . ${nm(c[1] + 12)} . . . ${nm(c[2] + 12)} . . .`), v: 0.7 });
    } else if (st === 'ballad') {
      tr.push({ i: 'kick', p: 'x . . . . . . . x . . . . . . .' });
      tr.push({ i: 'snare', p: '. . . . x . . . . . . . x . . .', v: 0.6 });
      tr.push({ i: 'hat', p: 'x . x . x . x . x . x . x . x .', v: 0.45 });
      tr.push({ i: 'sub', p: bar((c) => `${nm(c[0] - 12)} - - - - - - - ${nm(c[0] - 12)} - - - ${nm(c[2] - 12)} - - -`) });
      tr.push({ i: 'epiano', p: bar((c) => `${nm(c[0] + 12)} ${nm(c[1] + 12)} ${nm(c[2] + 12)} ${nm(c[1] + 12)} ${nm(c[0] + 24)} ${nm(c[2] + 12)} ${nm(c[1] + 12)} ${nm(c[2] + 12)} ${nm(c[0] + 12)} ${nm(c[1] + 12)} ${nm(c[2] + 12)} ${nm(c[1] + 12)} ${nm(c[0] + 24)} ${nm(c[2] + 12)} ${nm(c[1] + 12)} ${nm(c[2] + 12)}`), v: 0.65 });
      tr.push({ i: 'pad', p: bar((c) => `${nm(c[0] + 12)}+${nm(c[1] + 12)}+${nm(c[2] + 12)} - - - - - - - - - - - - - - -`), v: 0.6, min: 1 });
    } else {
      tr.push({ i: 'kick', p: 'x . . . x . . . x . . . x . . .' });
      tr.push({ i: 'clap', p: '. . . . x . . . . . . . x . . .', v: 0.8 });
      tr.push({ i: 'hat', p: '. . x . . . x . . . x . . . x .', v: 0.8 });
      tr.push({ i: 'bass', p: bar((c) => `${nm(c[0] - 12)} . ${nm(c[0] - 12)} . ${nm(c[0])} . ${nm(c[0] - 12)} . ${nm(c[0] - 12)} . ${nm(c[0] - 12)} . ${nm(c[0])} . ${nm(c[2] - 12)} .`) });
      tr.push({ i: 'epiano', p: bar((c) => `. . ${nm(c[0] + 12)}+${nm(c[1] + 12)}+${nm(c[2] + 12)} . . . ${nm(c[0] + 12)}+${nm(c[1] + 12)}+${nm(c[2] + 12)} . . . ${nm(c[0] + 12)}+${nm(c[1] + 12)}+${nm(c[2] + 12)} . . . ${nm(c[0] + 12)}+${nm(c[1] + 12)}+${nm(c[2] + 12)} .`), v: 0.7 });
      tr.push({ i: 'arp', p: bar((c) => `${nm(c[0] + 24)} ${nm(c[1] + 24)} ${nm(c[2] + 24)} ${nm(c[1] + 24)} `.repeat(4).trim()), v: 0.55, min: 1 });
    }
    return { bpm: song.bpm, tracks: tr, chords: ch };
  }

  /* 한 줄의 음절마다 높이 (5음 음계) */
  function line(song, text, li) {
    const rnd = seeded(song.id + '#' + li);
    const syl = [...text].filter((c) => Hangul.isSyl(c));
    const n = syl.length;
    const k = KEY[song.key] || 0;
    const base = 60 + k + (song.style === 'hiphop' ? -5 : 0);
    const scale = [];
    for (let o = -1; o < 2; o++) for (const p of PENTA) scale.push(base + o * 12 + p);
    const mid = 5;
    const out = [];
    const span = song.style === 'hiphop' ? 2 : song.style === 'gugak' ? 4 : 5;
    const shape = li % 4;
    for (let i = 0; i < n; i++) {
      const t = n > 1 ? i / (n - 1) : 0;
      let c;
      if (shape === 0) c = Math.sin(Math.PI * t) * span;
      else if (shape === 1) c = (1 - t) * span * 0.8 + Math.sin(Math.PI * 2 * t) * 1.2;
      else if (shape === 2) c = t * span * 0.9 - (t > 0.8 ? (t - 0.8) * 8 : 0);
      else c = Math.sin(Math.PI * t * 1.5) * span * 0.8;
      c += (rnd() - 0.5) * 2.2;
      let idx = clamp(Math.round(mid + c), 1, scale.length - 2);
      if (i === n - 1) idx = li % 2 ? mid + 2 : mid;
      out.push(scale[idx]);
    }
    return out;
  }
  /* 지금 화음에 어울리게 살짝 당긴다 */
  function fit(note, chordTones) {
    let best = note, bd = 99;
    for (const c of chordTones) {
      for (let o = -24; o <= 24; o += 12) {
        const d = Math.abs(c + o - note);
        if (d < bd) { bd = d; best = c + o; }
      }
    }
    return bd <= 2 ? best : note;
  }
  return { backing, line, fit, nm };
})();
