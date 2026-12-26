import { useEffect, useRef } from 'preact/hooks';
import type { Bucket } from '../core/stats';
import { useSettings } from '../state/settings';
import { won, wonAxis, wonShort } from './format';

/** Chart.js는 통계 화면을 열 때만 불러온다 */
export function TrendChart({ buckets }: { buckets: Bucket[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { theme } = useSettings();
  useEffect(() => {
    let destroy = () => {};
    let alive = true;
    void import('chart.js').then(({ Chart, BarController, BarElement, CategoryScale, LinearScale, Tooltip }) => {
      if (!alive || !canvas.current) return;
      Chart.register(BarController, BarElement, CategoryScale, LinearScale, Tooltip);
      const css = getComputedStyle(document.documentElement);
      const color = (name: string) => css.getPropertyValue(name).trim();
      const font = { size: 12, family: css.fontFamily };
      const chart = new Chart(canvas.current, {
        type: 'bar',
        data: {
          labels: buckets.map((b) => b.label),
          datasets: [
            { label: '구매', data: buckets.map((b) => b.spent), backgroundColor: color('--bar'), borderRadius: 3, maxBarThickness: 18 },
            { label: '당첨', data: buckets.map((b) => b.won), backgroundColor: color('--accent'), borderRadius: 3, maxBarThickness: 18 },
          ],
        },
        options: {
          maintainAspectRatio: false,
          animation: false,
          interaction: { mode: 'index', intersect: false },
          plugins: { tooltip: { callbacks: { label: (c) => ` ${c.dataset.label} ${won(Number(c.raw))}` } } },
          scales: {
            x: { grid: { display: false }, border: { color: color('--line') }, ticks: { color: color('--muted'), font, maxRotation: 0, autoSkipPadding: 12 } },
            y: { beginAtZero: true, border: { display: false }, grid: { color: color('--line') }, ticks: { color: color('--muted'), font, maxTicksLimit: 5, precision: 0, callback: (v) => wonAxis(Number(v)) } },
          },
        },
      });
      destroy = () => chart.destroy();
    });
    return () => {
      alive = false;
      destroy();
    };
  }, [buckets, theme]);
  const spent = buckets.reduce((s, b) => s + b.spent, 0);
  const prize = buckets.reduce((s, b) => s + b.won, 0);
  return (
    <>
      <div class="legend">
        <span class="legend-spent">구매 {wonShort(spent)}</span>
        <span class="legend-won">당첨 {wonShort(prize)}</span>
      </div>
      <div class="chart">
        <canvas ref={canvas} role="img" aria-label={`구매 ${won(spent)}, 당첨 ${won(prize)}`} />
      </div>
    </>
  );
}
