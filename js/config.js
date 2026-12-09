/* Firebase 설정값 (선생님이 한 번만 채워 넣는다).
   비워 두면 '연습 모드'로 돌아가며 기록은 이 기기에만 저장된다. */
window.CONFIG = {
  firebase: {
    apiKey: '',
    authDomain: '',
    projectId: '',
    storageBucket: '',
    messagingSenderId: '',
    appId: '',
  },
  /* teacher.html에 로그인할 선생님 이메일 (Firebase Authentication에 만든 계정) */
  TEACHER_EMAIL: '',
  /* 반 이름 (화면 위쪽과 코드 쪽지에 보인다) */
  CLASS_NAME: '우리 반',
  /* 주간 공동 보스 체력 (0이면 자동: 연습 모드 60,000 · 반 순위전 400,000) */
  RAID_HP: 0,
};
