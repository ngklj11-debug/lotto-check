// 화면이 그려지기 전에 저장된 테마를 적용한다
try {
  var theme = JSON.parse(localStorage.getItem('lotto-check-settings') || '{}').theme;
  if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
} catch (e) {}
