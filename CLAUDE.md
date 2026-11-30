# book-vote — 올해의 역사책 투표

2학년 교과 독서 시간용 개별 웹앱(정적 파일). 1·2학기에 읽은 책 가운데 친구에게 추천하고 싶은 한 권에 1인 1표, 고른 까닭 두 칸. 결과는 반마다 한 권 + 2학년 전체 합계(2026-11-30 효니 «반마다 한권, 학년 전체 합계 필요», «후보는 본인들이 읽은 책 중에서»).
배포: https://hyonnie-t.github.io/book-vote/ (GitHub Pages, public). 칠판 결과 화면: `?board=1&ban=1`(반 탭·«2학년 전체» 탭, «결과 열기»를 누르기 전엔 표 수만).

## 구조
- `index.html` / `app.js`(학생 흐름·칠판 화면) / `data.js`(문구, 칠판 기본 반 `BOARD_BANS`) / `style.css` / `fonts/`(Pretendard·고운바탕 Bold, OFL)
- `debate.html`(2026-11-30): 칠판용 «추천 토론판» — 과정안(도입 → 모둠 예선 → 반 결선 → 투표·정리) 단계, 기준 3개 + 질문 틀 4개, 결선 후보 칸(이 기기 localStorage `bv_debate_cands_<반>`만, 서버 저장 없음), 1분·30초·2분 타이머. 칠판 결과 화면 머리의 «토론판 ↗»에서 연다(출처: 효니 말 «응 만들어줘 웹앱에 넣어두는 게 좋지 않겠어?»).
- `focus_guard.js`·`draft_guard.js`: history26 `snippets/` 복사본
- 활동 id: `CONFIG.GAME_NAME` = `독서_올해의역사책` — 백엔드 `86_book_vote.gs`의 `BOOK_VOTE_GAME`, 포털 커리큘럼 id와 같아야 집계된다.
- 후보 책: `mode=readingMine`(포털 독서기록장 내 기록 + 내 학년 선생님 추천 목록, 로그인 세션 필요) + 직접 쓰기.
- 결과: `mode=bookVote&grade=2&ban=N`(공개, 이름·학번 없이 책·표 수만). 학번마다 마지막 제출만 센다.

## 규칙
- 백엔드는 `history26_backend`. URL·ID·토큰을 새로 적지 않는다.
- 추천 까닭은 패들렛에 올리는 글이 아니라 `app.js` 머리에 «면제: 패들렛» 주석(vibe check).
- 태블릿·폰 대응 기본. 푸시는 작업 브랜치에만, PR 병합은 클로드가 한다.

## 막히는 곳
