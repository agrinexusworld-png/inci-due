# INCI 마감 (INCI Due)

무료 베타: https://agrinexusworld-png.github.io/inci-due/

화장품 전성분을 EU 부속서 II~VI, FDA, 캘리포니아, 워싱턴주 규정과 대조하고 시행일·재고 판매 종료일을 보여 주는 정적 웹앱입니다. 서버와 DB가 없고 처방은 브라우저 밖으로 나가지 않습니다.

    npm run build   # 원자료로 dist/rules.json 생성 (python3 필요)
    npm test && python3 test/test_refresh.py
    npm start       # http://localhost:8080

## 판매 시작
`src/config.js`에 Polar 결제 링크와 조직 ID를 넣고 다시 빌드합니다. 비워 두면 전체 기능이 무료 베타로 열립니다. 키 확인은 브라우저에서 하므로 우회할 수 있습니다. 매출이 생기면 서버 확인으로 바꾸세요.

## 자동 운영
`.github/workflows/refresh.yml`이 매주 EU 부속서 II~VI 공식 내보내기를 받아 비교, 테스트, 배포하고 바뀐 항목을 이슈로 남깁니다. 다운로드가 깨졌거나 목록이 2% 넘게 줄면 기존 버전을 유지합니다.
2026-12-23에 GitHub에서 수동으로 실행해 EU 자료 비교, 테스트, 배포까지 확인했습니다. 공개 저장소에 60일 동안 활동이 없으면 GitHub가 예약 실행을 멈추므로 Actions 화면에서 다시 켜야 합니다. 미국 규정(`data/us_rules.json`)은 자동 갱신 대상이 아닙니다.

## 자료 출처
- `annex_II~VI.csv`: CosIng 공식 CSV 내보내기, 2026-12-23 직접 내려받음
- `inventory_2019.csv`: CosIng 성분 목록(2019), 517justin/cosing-explorer(MIT) 사본
- `names_beautee.csv`: BEAUTEE Cosmetic Ingredients Dataset (MIT, (c) 2025 BEAUTEE)
- 미국: FDA, California HSC §108980, WAC 173-339, OTC M020
