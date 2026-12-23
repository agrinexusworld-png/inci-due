# INCI 마감 (INCI Due)

무료 베타: https://agrinexusworld-png.github.io/inci-due/

화장품 전성분을 EU 부속서 II~VI, FDA, 캘리포니아, 워싱턴주 규정과 대조하고 시행일·재고 판매 종료일을 보여 주는 정적 웹앱입니다. 서버와 DB가 없고 처방은 브라우저 밖으로 나가지 않습니다.

    npm run build   # 원자료로 dist/rules.json 생성 (python3 필요)
    npm test
    npm start       # http://localhost:8080

## AI 도구 연결 (MCP)
`npx -y github:agrinexusworld-png/inci-due`로 실행하는 MCP 서버입니다. 성분 검사, 성분 조회, 마감 조회를 제공하고 시작할 때 사이트에서 최신 규정을 받습니다.

## 판매 시작
`src/config.json`에 `checkoutUrl`, `polarOrgId`, `priceText`, `seller`(이름, 이메일, 주소)를 넣습니다. 결제 링크만 있고 나머지가 비어 있으면 빌드가 멈춥니다. 비워 두면 전체 기능이 무료 베타로 열립니다. 키 확인은 브라우저에서 하고 코드가 공개되어 있어 우회할 수 있습니다.
방문자 집계는 `counter`에 GoatCounter 코드를 넣으면 켜지고, 개인정보 안내도 함께 바뀝니다.

## 자동 운영
`.github/workflows/refresh.yml`이 매주 다음을 실행합니다.
1. `ops/refresh.py`: EU 부속서 II~VI 공식 내보내기를 받아 비교합니다. 다운로드가 깨졌거나 목록이 2% 넘게 줄면 기존 버전을 유지합니다.
2. `ops/watch_us.py`: 워싱턴주와 연방 공식 원문을 비교합니다. 바뀌면 `data/checked.json`의 `pending`에 넣어 사이트에 "검토 중"으로 표시합니다. 규정은 자동으로 고치지 않습니다. 검토가 끝나면 `data/us_rules.json`을 고치고 `pending`에서 뺍니다.
3. `ops/build_site.py`: 마감 일정, 성분별 페이지, 달력, 피드, 사이트맵을 다시 만듭니다.
4. 테스트를 통과하면 배포하고, 바뀐 항목이 있으면 이슈로 남깁니다.

캘리포니아 공식 사이트는 자동 접속을 막으므로 사람이나 AI가 검토한 날만 `CA`에 적습니다.

## 자료 출처
- `annex_II~VI.csv`: CosIng 공식 CSV 내보내기, 2026-12-23 직접 내려받음
- `inventory_2019.csv`: CosIng 성분 목록(2019), 517justin/cosing-explorer(MIT) 사본
- `names_beautee.csv`: BEAUTEE Cosmetic Ingredients Dataset (MIT, (c) 2025 BEAUTEE)
- 미국: 21 CFR 700과 250, California HSC §108980, RCW 70A.560, WAC 173-339, OTC M020
