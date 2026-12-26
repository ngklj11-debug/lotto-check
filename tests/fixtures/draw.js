// 브라우저 안에서 가상 용지를 그린다. 실제 용지의 배치(제목, 회차, 날짜, 번호 줄, 금액, QR)만 흉내 낸 시험용 그림이다.
window.drawTicket = ({ round, dates, games, qr, damage = 0 }) => {
  const w = 760;
  const h = 560 + games.length * 56;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#fbfaf6';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#1c1c1c';
  const font = (px, bold) => (g.font = `${bold ? 700 : 400} ${px}px "Nanum Gothic Coding"`);
  font(52, true);
  g.fillText('시험용 6/45', 40, 80);
  font(34, true);
  g.fillText(`제 ${round} 회`, 40, 145);
  font(26, false);
  g.fillText(`발 행 일 : ${dates.issued}`, 40, 195);
  g.fillText(`추 첨 일 : ${dates.draw}`, 40, 232);
  g.fillText(`지급기한 : ${dates.deadline}`, 40, 269);
  font(20, false);
  g.fillText('00000 00000 00000 00000 00000', 40, 305);
  g.fillRect(40, 325, w - 80, 2);
  games.forEach((game, i) => {
    const y = 375 + i * 56;
    font(34, true);
    g.fillText('ABCDE'[i], 48, y);
    g.fillText(game.label, 92, y);
    game.numbers.forEach((n, k) => g.fillText(String(n).padStart(2, '0'), 262 + k * 78, y));
  });
  const bottom = 375 + games.length * 56;
  g.fillRect(40, bottom - 28, w - 80, 2);
  font(32, true);
  g.fillText(`금액      ₩${games.length},000`, 40, bottom + 24);
  for (let x = 60, i = 0; x < w - 60; i++) {
    const bar = 2 + ((i * 7) % 5);
    if (i % 2 === 0) g.fillRect(x, bottom + 60, bar, 60);
    x += bar;
  }
  if (qr) {
    const size = 210;
    const cell = size / qr.length;
    const ox = w - size - 40;
    const oy = 40;
    qr.forEach((row, y) => row.forEach((on, x) => on && g.fillRect(ox + x * cell, oy + y * cell, cell + 0.4, cell + 0.4)));
    if (damage) {
      g.fillStyle = '#fbfaf6';
      if (damage >= 1) g.fillRect(ox - 4, oy - 4, size + 8, size + 8);
      else g.fillRect(ox + size * 0.45, oy + size * 0.45, size * damage, size * damage);
    }
  }
  return c;
};

// 촬영 조건을 흉내 낸다: 회전, 원근, 배경, 흐림, 어두움, 그림자, 잡음
window.shoot = (ticket, { rotate = 0, tilt = 0, blur = 0, dim = 1, shadow = false, noise = 6, scale = 1.5, plain = false, landscape = false } = {}) => {
  const W = landscape ? 1920 : Math.round(1000 * scale);
  const H = landscape ? 1080 : Math.round(1333 * scale);
  const stage = document.createElement('div');
  stage.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${H}px;overflow:hidden;perspective:${2200 * scale}px;background:${plain ? '#fbfaf6' : 'linear-gradient(120deg,#4b3d31,#2f2822)'}`;
  const k = (Math.abs(rotate % 180) > 45 && Math.abs(rotate % 180) < 135 ? 0.95 : 1.05) * scale;
  ticket.style.cssText = `position:absolute;left:50%;top:50%;transform:translate(-50%,-50%) scale(${k}) rotateX(${tilt}deg) rotateY(${tilt * 0.6}deg) rotate(${rotate}deg);filter:blur(${blur}px)`;
  stage.append(ticket);
  if (shadow) {
    const s = document.createElement('div');
    s.style.cssText = 'position:absolute;inset:0;background:linear-gradient(105deg,rgba(0,0,0,.55) 0%,rgba(0,0,0,.5) 35%,rgba(0,0,0,0) 60%)';
    stage.append(s);
  }
  stage.style.filter = `brightness(${dim})`;
  if (noise) {
    const n = document.createElement('canvas');
    n.width = W;
    n.height = H;
    const ng = n.getContext('2d');
    const d = ng.createImageData(W, H);
    let seed = 7;
    for (let i = 0; i < d.data.length; i += 4) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      d.data[i] = d.data[i + 1] = d.data[i + 2] = seed & 0x10000 ? 255 : 0;
      d.data[i + 3] = ((seed >> 8) & 255) * (noise / 100);
    }
    ng.putImageData(d, 0, 0);
    n.style.cssText = 'position:absolute;inset:0';
    stage.append(n);
  }
  document.body.replaceChildren(stage);
  return { width: W, height: H };
};
