import { useEffect, useRef, useState } from 'preact/hooks';
import { parseBackup } from '../core/backup';
import { toCsv } from '../core/csv';
import { disableNotify, enableNotify, notifySupport } from '../data/notify';
import { preloadOcr } from '../scan/ocr';
import { clearAll, exportBackup, restoreBackup } from '../data/repo';
import { refreshDraws, useApp } from '../state/app';
import { confirmDialog, toast } from '../state/feedback';
import { applyUpdate, checkUpdate, install, usePwa } from '../state/pwa';
import { setSettings, useSettings } from '../state/settings';
import { download, fileDate } from '../ui/format';
import { Page, Segmented } from '../ui/parts';

export function Settings() {
  const settings = useSettings();
  const pwa = usePwa();
  const { judged, tickets, latestOfficial, drawUpdatedAt, drawSource, drawStatus } = useApp();
  const [withPhotos, setWithPhotos] = useState(false);
  const [busy, setBusy] = useState(false);
  const [usage, setUsage] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const support = notifySupport();

  useEffect(() => {
    void navigator.storage?.estimate?.().then((e) => setUsage(`${((e.usage ?? 0) / 1_048_576).toFixed(1)}MB`));
  }, [tickets]);

  const guard = (work: () => Promise<void>, failure: string) => async () => {
    setBusy(true);
    try {
      await work();
    } catch (e) {
      toast(e instanceof Error && /[가-힣]/.test(e.message) ? e.message : failure);
    } finally {
      setBusy(false);
    }
  };

  const restore = async (text: string) => {
    const backup = parseBackup(text);
    let mode: 'merge' | 'replace' = 'merge';
    if (tickets.length) {
      const answer = await confirmDialog({
        title: '백업을 어떻게 불러올까요?',
        body: `지금 ${tickets.length}장, 백업에 ${backup.tickets.length}장이 있습니다. 교체하면 지금 기록은 지워집니다.`,
        alternative: '없는 것만 추가',
        action: '교체',
        danger: true,
      });
      if (!answer) return;
      if (answer === 'yes') mode = 'replace';
    }
    const { added, existing } = await restoreBackup(backup, mode);
    toast(`${added}장을 복원했습니다${existing ? `. 이미 있는 ${existing}장은 건너뜀` : ''}${backup.skipped ? `. 잘못된 항목 ${backup.skipped}개 제외` : ''}`);
  };

  return (
    <Page title="설정">
      <section class="group">
        <h2>화면</h2>
        <div class="setting">
          <span>테마</span>
          <Segmented label="테마" value={settings.theme} onChange={(theme) => setSettings({ theme })} options={[['system', '기기 설정'], ['light', '라이트'], ['dark', '다크']]} />
        </div>
      </section>

      <section class="group">
        <h2>등록과 알림</h2>
        <label class="setting">
          <span>
            원본 사진 보관<small>끄면 번호만 저장합니다</small>
          </span>
          <input type="checkbox" role="switch" checked={settings.keepPhotos} onChange={(e) => setSettings({ keepPhotos: e.currentTarget.checked })} />
        </label>
        <label class="setting">
          <span>
            추첨 결과 알림
            <small>{support === 'ok' ? '휴대폰 상태에 따라 늦거나 오지 않을 수 있습니다' : support === 'install-needed' ? '홈 화면에 설치한 뒤 켤 수 있습니다' : '이 브라우저는 지원하지 않습니다. 앱을 열면 결과를 바로 확인합니다'}</small>
          </span>
          <input
            type="checkbox"
            role="switch"
            disabled={support !== 'ok'}
            checked={settings.notify}
            onChange={async (e) => {
              const input = e.currentTarget;
              if (!input.checked) {
                await disableNotify();
                return setSettings({ notify: false });
              }
              const ok = await enableNotify();
              input.checked = ok;
              setSettings({ notify: ok });
              if (!ok) toast('알림을 켜지 못했습니다. 브라우저의 알림 권한을 확인하세요');
            }}
          />
        </label>
        <div class="setting">
          <span>
            글자 인식 미리 받기<small>약 6MB. 받아두면 인터넷 없이도 훼손된 용지를 읽습니다</small>
          </span>
          <button
            class="btn"
            disabled={busy}
            onClick={guard(async () => {
              await preloadOcr();
              toast('글자 인식 파일을 받았습니다');
            }, '받지 못했습니다. 인터넷 연결을 확인하세요')}
          >
            받기
          </button>
        </div>
      </section>

      <section class="group">
        <h2>데이터</h2>
        <p class="hint">기록은 이 기기의 브라우저에만 있습니다. 브라우저 데이터를 지우면 함께 사라지므로 가끔 백업하세요</p>
        <label class="setting">
          <span>백업에 사진 포함</span>
          <input type="checkbox" role="switch" checked={withPhotos} onChange={(e) => setWithPhotos(e.currentTarget.checked)} />
        </label>
        <div class="setting">
          <span>
            백업 파일 저장<small>구매 이력이 암호화 없이 담깁니다. 다른 사람과 공유하지 마세요</small>
          </span>
          <button class="btn" disabled={busy} onClick={guard(async () => download(`lotto-check-backup-${fileDate()}.json`, await exportBackup(withPhotos), 'application/json'), '백업하지 못했습니다')}>
            백업
          </button>
        </div>
        <div class="setting">
          <span>백업 파일 불러오기</span>
          <button class="btn" disabled={busy} onClick={() => file.current?.click()}>
            복원
          </button>
          <input
            ref={file}
            type="file"
            hidden
            accept="application/json,.json"
            data-testid="restore"
            onChange={(e) => {
              const picked = e.currentTarget.files?.[0];
              e.currentTarget.value = '';
              if (picked) void guard(async () => restore(await picked.text()), '복원하지 못했습니다')();
            }}
          />
        </div>
        <div class="setting">
          <span>
            CSV 내보내기<small>엑셀에서 열 수 있습니다</small>
          </span>
          <button class="btn" disabled={!tickets.length} onClick={() => download(`lotto-check-${fileDate()}.csv`, toCsv([...judged].sort((a, b) => a.ticket.round - b.ticket.round)), 'text/csv;charset=utf-8')}>
            내보내기
          </button>
        </div>
        <div class="setting">
          <span>
            전체 데이터 초기화{usage && <small>사용 중인 저장공간 {usage}</small>}
          </span>
          <button
            class="btn btn-quiet-danger"
            onClick={async () => {
              if (!(await confirmDialog({ title: '모든 기록을 지울까요?', body: `복권 ${tickets.length}장, 사진, 저장한 번호가 모두 지워지며 되돌릴 수 없습니다.`, action: '모두 지우기', danger: true, typeToConfirm: '초기화' }))) return;
              await clearAll();
              toast('모든 기록을 지웠습니다');
            }}
          >
            초기화
          </button>
        </div>
      </section>

      <section class="group">
        <h2>앱</h2>
        {!pwa.installed && (
          <div class="setting">
            <span>
              홈 화면에 설치
              {!pwa.canInstall && <small>아이폰은 Safari 공유 버튼에서 “홈 화면에 추가”, 안드로이드는 Chrome 메뉴에서 “홈 화면에 추가”를 누르세요</small>}
            </span>
            {pwa.canInstall && (
              <button class="btn" onClick={() => void install()}>
                설치
              </button>
            )}
          </div>
        )}
        <div class="setting">
          <span>
            버전 {__APP_VERSION__}
            {pwa.updateReady && <small>새 버전이 준비됐습니다</small>}
          </span>
          {pwa.updateReady ? (
            <button class="btn btn-primary" onClick={applyUpdate}>
              업데이트
            </button>
          ) : (
            <button class="btn" disabled={busy} onClick={guard(async () => void ((await checkUpdate()) || toast('최신 버전입니다')), '확인하지 못했습니다. 인터넷 연결을 확인하세요')}>
              업데이트 확인
            </button>
          )}
        </div>
        <div class="setting">
          <span>
            당첨번호 {latestOfficial ? `${latestOfficial}회까지` : '없음'}
            {drawUpdatedAt && (
              <small>
                {new Date(drawUpdatedAt).toLocaleString('ko-KR', { dateStyle: 'medium', timeStyle: 'short' })} 기준, 출처 {drawSource}
              </small>
            )}
          </span>
          <button
            class="btn"
            disabled={drawStatus === 'loading'}
            onClick={async () => {
              await refreshDraws();
              toast('당첨번호를 확인했습니다');
            }}
          >
            새로고침
          </button>
        </div>
        <p class="hint">
          동행복권과 관계없는 개인용 앱입니다. 당첨 여부는 반드시 실물 용지와 공식 발표로 다시 확인하세요. <a href="https://github.com/ngklj11-debug/lotto-check/blob/main/THIRD_PARTY_NOTICES.md" rel="noreferrer">오픈소스 라이선스</a>
        </p>
      </section>
    </Page>
  );
}
