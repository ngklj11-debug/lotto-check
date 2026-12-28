// 숫자 판별기의 학습 그림을 만든다. 공개 글꼴로 두 자리 수를 그려 촬영 상태를 흉내 낸 뒤 앱의 splitCell로 자른다.
//   npx vite --port 5199 &   (앱 코드를 그대로 쓰기 위한 개발 서버)
//   node scripts/digits/generate.mjs <글꼴 폴더> <출력.bin> [글꼴당 그림 수]
//   python3 scripts/digits/train.py <출력.bin>
// 글꼴 폴더는 따로 만든 폴더에서 npm i @fontsource/... 로 받은 node_modules/@fontsource 이다.
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const [, , fontDir, out, perFont = '260'] = process.argv;
const N = Number(perFont);
const root = fontDir.replace(/\/?$/, '/');
// 성능 비교에만 쓰고 학습에서는 뺀 글꼴
const held = new Set([
  'vt323',
  'share-tech-mono',
  'dotgothic16',
  'courier-prime',
  'inconsolata',
  'roboto-mono',
  'oswald',
  'noto-sans-kr',
  'nanum-gothic',
  'b612-mono',
  'roboto-condensed',
  'cousine',
]);
const fams = (await readdir(root)).filter((f) => !held.has(f));
const faces = [];
for (const f of fams) {
  const fs = await readdir(root + f + '/files');
  for (const w of [400, 500, 700]) {
    const n = fs.find((x) => x === `${f}-latin-${w}-normal.woff2`) ?? fs.find((x) => new RegExp(`-${w}-normal.woff2$`).test(x) && x.includes('latin'));
    if (n) faces.push([`${f}-${w}`, (await readFile(root + f + '/files/' + n)).toString('base64')]);
  }
}
console.log('faces', faces.length);
const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined });
const p = await b.newPage();
p.on('pageerror', (e) => console.log(e.message));
await p.goto('http://localhost:5199/lotto-check/');
const all = [];
for (let i = 0; i < faces.length; i += 30) {
  const res = await p.evaluate(
    async ([faces, N]) => {
      const { splitCell } = await import('/lotto-check/src/scan/table.ts');
      const rnd = (a, b) => a + Math.random() * (b - a);
      const out = [];
      for (const [name, b64] of faces) {
        const ff = new FontFace('X' + name, `url(data:font/woff2;base64,${b64})`);
        try {
          await ff.load();
        } catch {
          continue;
        }
        document.fonts.add(ff);
        for (let k = 0; k < N; k++) {
          const H = 64,
            c = new OffscreenCanvas(260, 130),
            g = c.getContext('2d', { willReadFrequently: true });
          g.fillStyle = '#fff';
          g.fillRect(0, 0, 260, 130);
          const a = Math.floor(rnd(0, 10)),
            d = Math.floor(rnd(0, 10));
          g.fillStyle = '#000';
          g.font = `${H}px "X${name}"`;
          g.textAlign = 'center';
          g.letterSpacing = rnd(-1, 6) + 'px';
          g.setTransform(1, rnd(-0.05, 0.05), rnd(-0.1, 0.1), 1, 130, 85);
          const sx = rnd(0.8, 1.15);
          g.scale(sx, 1);
          g.fillText(`${a}${d}`, 0, 0);
          if (Math.random() < 0.25) {
            g.lineWidth = rnd(0.5, 3);
            g.strokeText(`${a}${d}`, 0, 0);
          }
          // 화면 해상도로 줄이고 흐림·잡음·대비를 바꾼다
          const s = Math.random() < 0.35 ? rnd(0.16, 0.3) : rnd(0.3, 0.9);
          const W2 = Math.round(260 * s),
            H2 = Math.round(130 * s);
          const c2 = new OffscreenCanvas(W2, H2),
            g2 = c2.getContext('2d', { willReadFrequently: true });
          g2.fillStyle = '#fff';
          g2.fillRect(0, 0, W2, H2);
          g2.imageSmoothingQuality = 'high';
          g2.filter = Math.random() < 0.6 ? `blur(${rnd(0, H * s * 0.055)}px)` : 'none';
          g2.drawImage(c, rnd(-0.5, 0.5), rnd(-0.5, 0.5), W2, H2);
          const im = g2.getImageData(0, 0, W2, H2);
          const data = new Uint8ClampedArray(W2 * H2);
          const lo = rnd(0, 70),
            noise = rnd(0, 35),
            gain = rnd(1, 2.2),
            fade = Math.random() < 0.2 ? rnd(0.1, 0.35) : 0;
          let up = 1e9,
            dn = 0,
            lf = 1e9,
            rt = 0;
          for (let q = 0; q < data.length; q++) {
            let v = 255 - (255 - im.data[q * 4]) * gain;
            v = Math.max(lo, v) + rnd(-noise, noise);
            if (fade && Math.random() < fade) v = v + (255 - v) * rnd(0.2, 0.8);
            data[q] = v;
          }
          for (let y = 0; y < H2; y++)
            for (let x = 0; x < W2; x++)
              if (im.data[(y * W2 + x) * 4] < 150) {
                up = Math.min(up, y);
                dn = Math.max(dn, y);
                lf = Math.min(lf, x);
                rt = Math.max(rt, x);
              }
          if (dn - up < 6) continue;
          const j = () => rnd(0, 2);
          const r = splitCell({ data, width: W2, height: H2 }, { x0: lf - j() * 2, x1: rt + 1 + j() * 2, y0: up - j(), y1: dn + 1 + j() });
          if (!r) continue;
          out.push(a, ...r[0], d, ...r[1]);
        }
        document.fonts.delete(ff);
      }
      let s = '';
      const u = Uint8Array.from(out);
      for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
      return btoa(s);
    },
    [faces.slice(i, i + 30), N],
  );
  all.push(Buffer.from(res, 'base64'));
  console.log(i, all.at(-1).length / 321);
}
await writeFile(out, Buffer.concat(all));
await b.close();
