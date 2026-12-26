import '@fontsource/ibm-plex-mono/latin-500.css';
import { Archive, ChartNoAxesColumn, Dices, House, ScanLine, Settings as Gear } from 'lucide-preact';
import { render } from 'preact';
import { Box } from './pages/Box';
import { CameraScan } from './pages/CameraScan';
import { Draws } from './pages/Draws';
import { Home } from './pages/Home';
import { Pick } from './pages/Pick';
import { ManualEntry, Scan } from './pages/Scan';
import { Settings } from './pages/Settings';
import { Stats } from './pages/Stats';
import { TicketDetail } from './pages/TicketDetail';
import { startApp } from './state/app';
import { Feedback } from './state/feedback';
import { applyUpdate, startPwa, usePwa } from './state/pwa';
import { useRoute } from './state/route';
import { useQueue } from './state/scanQueue';
import { applyTheme } from './state/settings';
import './styles.css';

const TABS = [
  ['home', '홈', House],
  ['pick', '번호 생성', Dices],
  ['scan', '스캔', ScanLine],
  ['box', '보관함', Archive],
  ['stats', '통계', ChartNoAxesColumn],
  ['settings', '설정', Gear],
] as const;
const PARENT: Record<string, string> = { draws: 'home', ticket: 'box', '': 'home' };

function Screen({ route: [name, a, b] }: { route: string[] }) {
  if (name === 'scan') return a === 'camera' ? <CameraScan /> : a === 'manual' ? <ManualEntry /> : <Scan />;
  if (name === 'box') return <Box key={a === 'round' ? b : 'box'} mode={a} value={b} />;
  if (name === 'ticket') return <TicketDetail key={a} id={a ?? ''} />;
  if (name === 'stats') return <Stats />;
  if (name === 'settings') return <Settings />;
  if (name === 'pick') return <Pick />;
  if (name === 'draws') return <Draws round={a} />;
  return <Home />;
}

function App() {
  const route = useRoute();
  const { updateReady } = usePwa();
  const waiting = useQueue().length;
  const active = PARENT[route[0]] ?? route[0];
  // 번호 생성은 넓은 화면의 왼쪽 메뉴에만 나온다. 좁은 화면에서는 홈에서 들어가므로 홈을 강조한다
  const tabClass = (path: string) => (path === 'pick' ? 'wide-only' : path === 'home' && active === 'pick' ? 'narrow-current' : undefined);
  const camera = route[0] === 'scan' && route[1] === 'camera';
  return (
    <>
      {!camera && (
        <nav class="tabs" aria-label="주 메뉴">
          {TABS.map(([path, label, Icon]) => (
            <a key={path} class={tabClass(path)} href={`#/${path}`} aria-current={active === path ? 'page' : undefined}>
              <Icon size={22} strokeWidth={1.75} aria-hidden="true" />
              <span>{label}</span>
              {path === 'scan' && waiting > 0 && <span class="count">{waiting}</span>}
            </a>
          ))}
        </nav>
      )}
      <div class={camera ? '' : 'content'}>
        {updateReady && !camera && (
          <div class="update" role="status">
            <span>새 버전이 있습니다</span>
            <button class="text-btn" onClick={applyUpdate}>
              업데이트
            </button>
          </div>
        )}
        <Screen route={route} />
      </div>
      <Feedback />
    </>
  );
}

applyTheme();
render(<App />, document.getElementById('app')!);
void startApp();
void startPwa();
