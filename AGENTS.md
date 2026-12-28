# 작업 지침

개인용 로또 6/45 확인 PWA. 서버 없이 GitHub Pages로 배포한다. 작업 상태는 `TASKS.md`, 시험 결과는 `TEST_REPORT.md`, 변경 내역은 `CHANGELOG.md`에 기록한다.

## 명령

```sh
npm ci
npm run dev            # 개발 서버 (서비스 워커는 꺼짐)
npm test               # 단위 시험
npm run build          # 타입 검사와 빌드. OCR 파일을 public/ocr 로 복사
npm run test:e2e       # 브라우저 시험. 반드시 build 다음에 실행
npm run data:update    # 당첨번호 갱신
node tests/fixtures/generate.mjs   # 가상 용지 이미지 다시 만들기
node scripts/notices.mjs           # 의존성을 바꾼 뒤 라이선스 안내 갱신
```

내려받은 Chromium 대신 다른 실행 파일을 쓰려면 `PW_CHROMIUM=<경로>`를 지정한다.

## 구조

| 위치 | 역할 |
| --- | --- |
| `src/core` | 화면과 무관한 순수 로직. 판정, QR 해석, 통계, 백업, CSV |
| `src/data` | IndexedDB(Dexie), 당첨번호 받기, 알림. 앱과 서비스 워커가 함께 쓴다 |
| `src/scan` | QR과 OCR. `imaging`은 전처리, `ocrParse`는 글자 해석, `table`은 번호 칸 찾기, `digits`는 숫자 판별기(`digitModel`은 `scripts/digits`로 학습한 가중치), `scan.worker`는 별도 스레드 |
| `src/state` | 화면이 구독하는 상태 |
| `src/ui`, `src/pages` | 공용 부품과 화면 |
| `src/sw.ts` | 오프라인 캐시, 업데이트, 백그라운드 알림 |
| `scripts/update-draws.mjs` | GitHub Actions에서 당첨번호 수집 |

## 지켜야 할 것

- 사진, 번호, 구매 이력을 기기 밖으로 보내는 코드를 넣지 않는다. 배포본의 CSP는 같은 사이트와만 통신하게 막는다(`vite.config.ts`).
- 실제 복권 사진, 백업 파일, 키를 커밋하지 않는다. 시험 이미지는 `tests/fixtures`의 가상 용지만 쓴다.
- QR에 든 주소를 열지 않는다. 번호만 해석한다.
- 저장 구조를 바꿀 때는 `src/data/db.ts`에 새 `version()`을 추가한다. 기존 version을 고치면 사용자 기록이 깨진다.
- 번호는 줄의 순서가 아니라 칸의 위치로 읽는다. 순서로 채우면 한 칸을 놓쳤을 때 뒤 번호가 밀린다.
- `splitCell`을 바꾸면 숫자 판별기를 다시 학습한다.
- OCR 파일 버전을 바꾸면 `src/sw.ts`의 `OCR_CACHE` 숫자를 올린다.
- 인식이 불확실한 번호를 확정된 것처럼 저장하지 않는다. `uncertain`을 유지한다.
- 출현 통계가 당첨 확률을 높인다는 표현을 쓰지 않는다.
- 배포할 버전은 `package.json`의 version과 `CHANGELOG.md`를 함께 올린다.
- 실행하지 않은 시험을 통과했다고 적지 않는다.
- UI 문구는 짧은 평서문. 느낌표와 이모지를 쓰지 않는다. 강조색은 당첨과 이익에만 쓴다.
