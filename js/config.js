/* Firebase 설정값 (선생님이 한 번만 채워 넣는다).
   비워 두면 '연습 모드'로 돌아가며 기록은 이 기기에만 저장된다. */
window.CONFIG = {
  firebase: {
    apiKey: 'AIzaSyB9hRSrswpWYuSfnrYyBDd-qDDVOeKN3Js',
    authDomain: 'tadadak-typing.firebaseapp.com',
    projectId: 'tadadak-typing',
    storageBucket: 'tadadak-typing.firebasestorage.app',
    messagingSenderId: '487436239587',
    appId: '1:487436239587:web:190c32e28b01ca50dffbd6',
  },
  /* teacher.html에 로그인할 선생님 이메일 (Firebase Authentication에 만든 계정) */
  TEACHER_EMAIL: 'jodaehyeon4@gmail.com',
  /* 반 이름 (화면 위쪽과 코드 쪽지에 보인다) */
  CLASS_NAME: '5학년 우리 반',
  /* 주간 공동 보스 체력 (0이면 자동: 연습 모드 60,000 · 반 순위전 400,000) */
  RAID_HP: 0,
};
