/* 「올해의 역사책」 투표 — 로직(app.js)
 * 학생: 시작 → 책 한 권 고르기(내 독서기록장 책 / 선생님 목록 / 직접 쓰기) → 추천 까닭 두 칸 → 투표(고쳐서 다시 내기 가능, 마지막 표만 셈)
 * 2차(2026-11-30 v2): 1차 화면 «2차 · 모둠 대표 책 투표» 또는 ?round=2 → 우리 반 1차 추천 책 가운데 칠판의 모둠 대표 책 한 권(게임명 CONFIG.GAME_NAME_GROUP)
 * 칠판(?board=1[&ban=N][&round=2]): 반별·2학년 전체 결과, 회차 탭(1차 개인 추천 / 2차 모둠 대표). 백엔드 GET mode=bookVote(이름 없이 책·표 수만, history26_backend 86_book_vote.gs)
 * 면제: 패들렛 — 추천 까닭 두 칸은 패들렛에 올릴 글이 아니라 투표에 붙는 짧은 메모(결과는 칠판 화면으로 나눔).
 * 문구는 data.js. 2026-11-30 효니 «반마다 한 권, 학년 전체 합계, 후보는 본인들이 읽은 책 중에서, 1인 1표». */
const CONFIG = {
  SHEET_WEBAPP_URL: "https://script.google.com/macros/s/AKfycbyXSjCfWY_HiZFqW_OBR-FQDoIfF1z_STqyKWUI31MacHeY3u7hbirFSFDvW-5yuUHaJQ/exec",
  /* 포털 커리큘럼 관리에 이 id 하나로 활동을 등록한다(백엔드 BOOK_VOTE_GAME과 같아야 집계됨) */
  GAME_NAME: "독서_올해의역사책",
  /* 2차 «모둠 대표 책» 투표(2026-11-30 v2) — 1차와 따로 센다. 백엔드 BOOK_VOTE_GAME_GROUP(v200)과 같아야 한다. 커리큘럼 등록은 안 함(1차 카드 안에서 넘어감) */
  GAME_NAME_GROUP: "독서_올해의역사책_모둠"
};

const S = {
  sid: "", name: "", grade: 0, ban: 0, preview: false,
  pick: null, // {title, author, from}
  sending: false, submitted: false,
  pick2: null, sending2: false, startRound: 1 // 2차 투표
};
const B = { ban: 0, round: 1, reveal: false, data: null, timer: 0 };

const $ = id => document.getElementById(id);
const val = id => $(id).value.trim();
/* 교사 미리보기(?preview=1)에서는 필수 활동을 안 해도 넘어간다(효니 2026-10-29). */
const skip = () => S.preview;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function parseSid(sid) {
  if (!/^\d{5}$/.test(sid)) return null;
  return { grade: Number(sid[0]), ban: Number(sid.slice(1, 3)), num: Number(sid.slice(3)) };
}
function bookLabel(b) { return b ? b.title + (b.author ? " (" + b.author + ")" : "") : ""; }
function normKey(t) { return String(t || "").replace(/\(.*?\)|\[.*?\]/g, "").replace(/[\s·,.!?'"「」『』《》<>:;~\-]/g, "").toLowerCase(); }
function toast(msg) {
  const t = $("toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, 2600);
}
function show(id) {
  ["s0", "s1", "s2", "s3", "s4", "s5"].forEach(s => { $(s).hidden = s !== id; $(s).classList.remove("rise"); });
  void $(id).offsetWidth; $(id).classList.add("rise");
  if (id === "s2" || id === "s3") renderPins();
  window.scrollTo(0, 0);
}

/* ── 시트 전송 ── */
/* v183 (2026-11-17) 저장 재시도 — history26 snippets/submit_retry.js 원본을 복사(설명은 원본에). */
async function postWithRetry(url, payload) {
  const body = Object.assign({}, payload);
  const canRetry = !body.action;
  if (canRetry && !body.clientId) body.clientId = newClientId();
  let lastErr = null;
  for (let i = 0; i < (canRetry ? 3 : 1); i++) {
    if (i) await new Promise(r => setTimeout(r, 1000 + submitRand() * 2000));
    const ctl = typeof AbortController === "function" ? new AbortController() : null;
    const timer = ctl ? setTimeout(() => ctl.abort(), 30000) : null;
    try {
      const res = await fetch(url, { method: "POST", body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined });
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch (e) { /* 구글 오류 화면(HTML) */ }
      if (res.ok && json && typeof json === "object") return json;
      lastErr = new Error("서버가 붐벼 저장하지 못했어. 잠시 뒤 다시 눌러 줘.");
    } catch (e) {
      lastErr = new Error("인터넷 연결이 불안정해 저장하지 못했어. 잠시 뒤 다시 눌러 줘.");
    } finally {
      if (timer) clearTimeout(timer);
    }
  }
  throw lastErr;
}
function newClientId() {
  try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) { /* 아래로 */ }
  let s = "c" + Date.now().toString(36);
  for (let i = 0; i < 3; i++) s += Math.floor(submitRand() * 4294967296).toString(36);
  return s;
}
function submitRand() {
  try { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; } catch (e) { return (Date.now() % 1000) / 1000; }
}
async function postToSheet(payload) {
  if (S.preview) return { result: "success", preview: true };
  const json = await postWithRetry(CONFIG.SHEET_WEBAPP_URL, payload);
  if (json.result !== "success") {
    const err = new Error(json.message || "저장 실패");
    err.locked = !!json.locked;
    if (json.needLogin) { err.locked = true; err.message = TEXT.needLogin; } // 로그인 세션이 없으면 «인터넷 확인» 대신 로그인 안내
    throw err;
  }
  return json;
}

/* ── 책 고르기 ── */
/* 내 독서기록장 책 + 내 학년 선생님 목록. readingMine은 로그인 세션이 필요(portal_auth.js가 자동으로 붙임). */
async function loadBooks() {
  $("mineMsg").textContent = TEXT.loading;
  if (S.preview) {
    renderBooks([{ title: "난중일기", author: "이순신" }], [{ title: "역사란 무엇인가", author: "E. H. 카" }, { title: "징비록", author: "류성룡" }]);
    $("mineMsg").textContent = "";
    return;
  }
  try {
    const u = CONFIG.SHEET_WEBAPP_URL + "?mode=readingMine&studentId=" + encodeURIComponent(S.sid) + "&name=" + encodeURIComponent(S.name);
    const j = await (await fetch(u)).json();
    if (j.needLogin) { renderBooks([], []); $("mineMsg").textContent = TEXT.needLogin; return; }
    if (j.result !== "success") throw new Error(j.message || "");
    const seen = {};
    const mine = [];
    (j.records || []).forEach(r => {
      const k = normKey(r.title);
      if (!k || seen[k]) return;
      seen[k] = 1; mine.push({ title: String(r.title).trim(), author: String(r.author || "").trim() });
    });
    const list = (j.books || []).filter(b => b.title && !seen[normKey(b.title)]).map(b => ({ title: String(b.title).trim(), author: String(b.author || "").trim() }));
    renderBooks(mine, list);
    $("mineMsg").textContent = mine.length ? "" : TEXT.mineEmpty;
  } catch (e) {
    renderBooks([], []);
    $("mineMsg").textContent = TEXT.loadFail;
  }
}
function renderBooks(mine, list) {
  fillGrid("mineList", mine, "mine");
  fillGrid("listList", list, "list");
  $("mineGroup").hidden = !mine.length;
  $("listGroup").hidden = !list.length;
  markPicked();
}
function fillGrid(id, books, from) {
  const box = $(id);
  box.textContent = "";
  books.forEach(b => {
    const btn = el("button", "book");
    btn.type = "button";
    btn.dataset.key = normKey(b.title);
    btn.appendChild(el("b", "", b.title));
    if (b.author) btn.appendChild(el("small", "", b.author));
    btn.addEventListener("click", () => { setPick({ title: b.title, author: b.author, from: from }); });
    box.appendChild(btn);
  });
}
function setPick(p) {
  S.pick = p;
  $("s1Err").textContent = "";
  markPicked();
}
function markPicked() {
  const k = S.pick ? normKey(S.pick.title) : "";
  document.querySelectorAll("#mineList .book, #listList .book").forEach(b => b.setAttribute("aria-pressed", k && b.dataset.key === k && S.pick.from !== "typed" ? "true" : "false")); // 2차 목록(.r2book)은 markPick2가
  $("pickPin").hidden = !S.pick;
  $("pickPin").textContent = S.pick ? "고른 책: " + bookLabel(S.pick) : "";
}
function useTyped() {
  const t = val("typeTitle");
  if (!t) { $("s1Err").textContent = TEXT.typeErr; $("typeTitle").focus(); return; }
  setPick({ title: t.slice(0, 60), author: val("typeAuthor").slice(0, 40), from: "typed" });
  toast("고른 책: " + bookLabel(S.pick));
}
function renderPins() {
  const txt = S.pick ? "📚 " + bookLabel(S.pick) : "";
  $("reasonPin").textContent = txt;
  $("donePin").textContent = txt;
}

/* ── 투표 ── */
async function submitVote() {
  if (S.sending) return;
  const a = val("q1"), b = val("q2");
  if ((a.length < TEXT.minChars || b.length < TEXT.minChars) && !skip()) { $("s2Err").textContent = TEXT.reasonErr; return; }
  if (!S.pick && !skip()) { show("s1"); $("s1Err").textContent = TEXT.pickErr; return; }
  const pick = S.pick || { title: "(미리보기)", author: "", from: "typed" };
  $("s2Err").textContent = "";
  S.sending = true; $("submitBtn").disabled = true; $("submitBtn").textContent = TEXT.sending;
  const payload = {
    studentId: S.sid, studentName: S.name, gameName: CONFIG.GAME_NAME,
    choiceSummary: "추천: " + bookLabel(pick),
    diffSummary: "",
    reflection: "기억에 남는 것: " + a + "\n추천하는 까닭: " + b, // 시트 G열
    choicesJson: JSON.stringify({ title: pick.title, author: pick.author, from: pick.from, q1: a, q2: b, ban: S.ban, ts: new Date().toISOString() })
  };
  Object.assign(payload, FocusGuard.payload());
  try {
    await postToSheet(payload);
  } catch (e) {
    $("s2Err").textContent = e.locked ? e.message : TEXT.sendErr;
    S.sending = false; $("submitBtn").disabled = false; $("submitBtn").textContent = TEXT.submit;
    return;
  }
  S.sending = false; S.submitted = true;
  $("submitBtn").disabled = false; $("submitBtn").textContent = TEXT.submit;
  if (!S.preview && window.DraftGuard) DraftGuard.clear(); // 저장 성공 → 임시저장 삭제(공용 태블릿)
  $("doneLead").textContent = S.preview ? "미리보기라 저장하지 않았어." : TEXT.doneLead;
  show("s3");
}

/* ── 2차: 모둠 대표 책 투표 (2026-11-30 v2) ──
 * 실제 수업: 모둠 4명이 2분씩 소개 → 모둠 대표 책을 칠판에 적음 → 반 전체가 대표 책에 1인 1표(우리 모둠 책도 됨).
 * 대표 책은 모둠원이 1차에 추천한 책이라 후보는 «우리 반 1차 투표에 나온 책»(공개 집계, 표 수는 안 보여 줌) + 직접 쓰기. */
function openRound2() {
  show("s4");
  loadRound2Books();
}
async function loadRound2Books() {
  $("r2Msg").textContent = ROUND2.loading;
  if (S.preview) {
    fillRound2([{ title: "난중일기", author: "이순신" }, { title: "징비록", author: "류성룡" }, { title: "역사란 무엇인가", author: "E. H. 카" }]);
    $("r2Msg").textContent = "";
    return;
  }
  try {
    const u = CONFIG.SHEET_WEBAPP_URL + "?mode=bookVote&grade=2&ban=" + S.ban;
    const j = await (await fetch(u)).json();
    if (j.result !== "success") throw new Error("");
    const books = ((j.ban && j.ban.books) || []).map(b => ({ title: String(b.title || "").trim(), author: String(b.author || "").trim() })).filter(b => b.title);
    books.sort((a, b) => a.title.localeCompare(b.title, "ko")); // 표 많은 순이 드러나지 않게 가나다순
    fillRound2(books);
    $("r2Msg").textContent = books.length ? "" : ROUND2.empty;
  } catch (e) {
    fillRound2([]);
    $("r2Msg").textContent = ROUND2.loadFail;
  }
}
function fillRound2(books) {
  const box = $("r2List");
  box.textContent = "";
  books.forEach(b => {
    const btn = el("button", "book r2book");
    btn.type = "button";
    btn.dataset.key = normKey(b.title);
    btn.appendChild(el("b", "", b.title));
    if (b.author) btn.appendChild(el("small", "", b.author));
    btn.addEventListener("click", () => setPick2({ title: b.title, author: b.author, from: "class" }));
    box.appendChild(btn);
  });
  $("r2Group").hidden = !books.length;
  markPick2();
}
function setPick2(p) {
  S.pick2 = p;
  $("s4Err").textContent = "";
  markPick2();
}
function markPick2() {
  const k = S.pick2 && S.pick2.from !== "typed" ? normKey(S.pick2.title) : "";
  document.querySelectorAll(".r2book").forEach(b => b.setAttribute("aria-pressed", k && b.dataset.key === k ? "true" : "false"));
  $("r2Pin").hidden = !S.pick2;
  $("r2Pin").textContent = S.pick2 ? "고른 대표 책: " + bookLabel(S.pick2) : "";
}
function useTyped2() {
  const t = val("r2TypeTitle");
  if (!t) { $("s4Err").textContent = TEXT.typeErr; $("r2TypeTitle").focus(); return; }
  setPick2({ title: t.slice(0, 60), author: val("r2TypeAuthor").slice(0, 40), from: "typed" });
  toast("고른 대표 책: " + bookLabel(S.pick2));
}
async function submitRound2() {
  if (S.sending2) return;
  if (!S.pick2 && !skip()) { $("s4Err").textContent = ROUND2.pickErr; return; }
  const pick = S.pick2 || { title: "(미리보기)", author: "", from: "typed" };
  const why = val("q3").slice(0, 200);
  $("s4Err").textContent = "";
  S.sending2 = true; $("r2Submit").disabled = true; $("r2Submit").textContent = TEXT.sending;
  const payload = {
    studentId: S.sid, studentName: S.name, gameName: CONFIG.GAME_NAME_GROUP,
    choiceSummary: "모둠 대표 책 투표: " + bookLabel(pick),
    diffSummary: "",
    reflection: why ? "고른 까닭: " + why : "",
    choicesJson: JSON.stringify({ title: pick.title, author: pick.author, from: pick.from, q3: why, ban: S.ban, round: 2, ts: new Date().toISOString() })
  };
  Object.assign(payload, FocusGuard.payload());
  try {
    await postToSheet(payload);
  } catch (e) {
    $("s4Err").textContent = e.locked ? e.message : TEXT.sendErr;
    S.sending2 = false; $("r2Submit").disabled = false; $("r2Submit").textContent = ROUND2.submit;
    return;
  }
  S.sending2 = false;
  $("r2Submit").disabled = false; $("r2Submit").textContent = ROUND2.submit;
  $("r2DonePin").textContent = "📚 " + bookLabel(pick);
  $("r2DoneLead").textContent = S.preview ? "미리보기라 저장하지 않았어." : ROUND2.doneLead;
  show("s5");
}

/* ── 시작 ── */
function startApp() {
  const sid = val("sid"), name = val("sname");
  const p = parseSid(sid);
  if (!p) { $("startErr").textContent = "학번은 숫자 5자리로 써 줘. (예: 20512)"; return; }
  if (!name) { $("startErr").textContent = "이름을 써 줘."; return; }
  if (p.grade !== 2 && !S.preview) { show("s0"); $("startErr").textContent = TEXT.gradeOnly; return; } // 집계는 2학년만 센다
  $("startErr").textContent = "";
  S.sid = sid; S.name = name; S.grade = p.grade; S.ban = p.ban;
  FocusGuard.start({ key: CONFIG.GAME_NAME + ":" + sid }); // 작성 중 화면 이탈·붙여넣기 기록
  if (window.DraftGuard) DraftGuard.start({ key: CONFIG.GAME_NAME, sid: sid }); // 글 칸 임시저장
  loadBooks(); // 2차로 바로 와도 1차로 돌아가면 쓰도록 미리 불러 둠
  if (S.startRound === 2) { openRound2(); return; }
  show("s1");
}

/* ── 칠판 화면 ── */
async function loadBoard() {
  const ban = B.ban || BOARD_BANS[0];
  try {
    const round = B.round;
    const u = CONFIG.SHEET_WEBAPP_URL + "?mode=bookVote&grade=2&ban=" + ban + (round === 2 ? "&round=2" : "");
    const j = await (await fetch(u)).json();
    if (j.result !== "success") throw new Error("");
    if (round !== B.round) return; // 그사이 회차 탭을 바꿨으면 옛 응답은 버림
    if (round === 2 && j.round !== 2) { $("boardMeta").textContent = BOARD.loadFail; return; } // 옛 백엔드(round 모름)면 1차 숫자를 2차로 보이지 않게
    B.data = j;
    renderBoard();
  } catch (e) {
    $("boardMeta").textContent = BOARD.loadFail;
  }
}
/* 회차 탭(2026-11-30 v2): 1차 개인 추천 / 2차 모둠 대표. 바꾸면 결과는 다시 가린다(새 결과를 칠판에서 같이 열기). */
function renderRoundTabs() {
  const box = $("roundTabs");
  box.textContent = "";
  [{ k: 1, label: BOARD.round1 }, { k: 2, label: BOARD.round2 }].forEach(t => {
    const b = el("button", "tab", t.label);
    b.type = "button"; b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", String(t.k === B.round));
    b.addEventListener("click", () => {
      if (B.round === t.k) return;
      B.round = t.k; B.reveal = false; B.data = null;
      const q = new URLSearchParams(location.search); q.set("round", String(t.k));
      history.replaceState(null, "", "?" + q.toString());
      renderRoundTabs(); renderTabs();
      $("boardBody").textContent = ""; $("boardMeta").textContent = "";
      $("revealBtn").textContent = BOARD.reveal;
      $("boardTitle").textContent = (B.ban === 0 ? "2학년 " : "2-" + B.ban + " ") + (B.round === 2 ? BOARD.r2Title : BOARD.title);
      loadBoard();
    });
    box.appendChild(b);
  });
}
function renderTabs() {
  const box = $("banTabs");
  box.textContent = "";
  const bans = BOARD_BANS.slice();
  ((B.data && B.data.grade && B.data.grade.bans) || []).forEach(x => { if (bans.indexOf(Number(x.ban)) < 0) bans.push(Number(x.ban)); });
  bans.sort((a, b) => a - b);
  bans.map(n => ({ k: n, label: "2-" + n })).concat([{ k: 0, label: BOARD.gradeTab }]).forEach(t => {
    const b = el("button", "tab", t.label);
    b.type = "button"; b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", String(t.k === B.ban));
    b.addEventListener("click", () => {
      B.ban = t.k;
      const q = new URLSearchParams(location.search); q.set("ban", String(t.k));
      history.replaceState(null, "", "?" + q.toString());
      renderTabs(); if (B.data) renderBoard(); loadBoard();
    });
    box.appendChild(b);
  });
}
function barsFrom(books) {
  const max = books.reduce((m, b) => Math.max(m, b.n), 0) || 1;
  const wrap = el("div", "bars");
  books.forEach((b, i) => {
    const row = el("div", "bar-row" + (i === 0 || b.n === books[0].n ? " first" : ""));
    const nm = el("div", "bar-name");
    nm.appendChild(el("b", "", b.title));
    if (b.author) nm.appendChild(el("small", "", b.author));
    const tr = el("div", "bar-track");
    const fill = el("div", "bar-fill");
    tr.appendChild(fill);
    row.appendChild(nm); row.appendChild(tr); row.appendChild(el("div", "bar-n", b.n + BOARD.votes));
    wrap.appendChild(row);
    requestAnimationFrame(() => requestAnimationFrame(() => { fill.style.transform = "scaleX(" + (b.n / max) + ")"; }));
  });
  return wrap;
}
function winnerBox(books, label) {
  const top = books.filter(b => b.n === books[0].n);
  const w = el("div", "winner");
  w.appendChild(el("small", "", label + (top.length > 1 ? " · " + BOARD.tie : "")));
  top.forEach(b => {
    w.appendChild(el("b", "", "📚 " + b.title));
    if (b.author) w.appendChild(el("span", "", b.author));
  });
  return w;
}
function renderBoard() {
  renderTabs();
  const d = B.data, body = $("boardBody");
  body.textContent = "";
  const isGrade = B.ban === 0;
  const part = isGrade ? d.grade : d.ban;
  const r2 = B.round === 2;
  $("boardTitle").textContent = (isGrade ? "2학년 " : "2-" + B.ban + " ") + (r2 ? BOARD.r2Title : BOARD.title);
  $("boardMeta").textContent = part.n + BOARD.voters;
  $("revealBtn").textContent = B.reveal ? BOARD.hide : BOARD.reveal;
  if (!part.n) { body.appendChild(el("div", "cover", BOARD.empty)); return; }
  if (!B.reveal) {
    const c = el("div", "cover");
    c.appendChild(el("strong", "", part.n + BOARD.voters));
    c.appendChild(document.createTextNode(BOARD.hiddenNote));
    body.appendChild(c);
    return;
  }
  body.appendChild(winnerBox(part.books, isGrade ? "2학년 " + (r2 ? "2차 1위" : "올해의 역사책") : "2-" + B.ban + (r2 ? BOARD.r2Winner : " 올해의 역사책")));
  if (isGrade && d.grade.bans && d.grade.bans.length) {
    body.appendChild(el("h2", "sec-head", r2 ? BOARD.r2TopHead : BOARD.topHead));
    const g = el("div", "top-grid");
    d.grade.bans.forEach(x => {
      const c = el("div", "top-card");
      c.appendChild(el("small", "", "2-" + x.ban + " · " + x.n + BOARD.voters + (x.tie ? " · " + BOARD.tie : "")));
      c.appendChild(el("b", "", x.top ? x.top.title : "-"));
      if (x.top) c.appendChild(el("small", "", (x.top.author ? x.top.author + " · " : "") + x.top.n + BOARD.votes));
      g.appendChild(c);
    });
    body.appendChild(g);
    body.appendChild(el("h2", "sec-head", r2 ? BOARD.r2AllHead : BOARD.allHead));
  }
  body.appendChild(barsFrom(part.books));
}
function startBoard(q) {
  $("boardView").hidden = false;
  const b = Number(q.get("ban"));
  B.ban = Number.isInteger(b) && b >= 0 && b <= 20 ? b : BOARD_BANS[0];
  B.round = q.get("round") === "2" ? 2 : 1;
  renderRoundTabs();
  $("revealBtn").addEventListener("click", () => { B.reveal = !B.reveal; if (B.data) renderBoard(); });
  $("boardRefresh").addEventListener("click", loadBoard);
  $("boardTitle").textContent = BOARD.title;
  $("revealBtn").textContent = BOARD.reveal;
  renderTabs();
  loadBoard();
  B.timer = setInterval(() => { if (!document.hidden) loadBoard(); }, 15000); // 투표가 들어오는 동안 숫자만 새로
}

/* ── 부팅 (모든 함수 선언 뒤, 파일 맨 마지막) ── */
function init() {
  const q = new URLSearchParams(location.search);
  if (q.get("board") === "1") { startBoard(q); return; }
  $("studentView").hidden = false;
  S.preview = q.get("preview") === "1";
  let sid = (q.get("sid") || "").trim(), name = (q.get("name") || "").trim();
  if (S.preview) {
    $("previewBar").textContent = "미리보기 모드 — 저장되지 않아 · 활동을 다 안 해도 넘어갈 수 있어";
    $("previewBar").hidden = false;
    if (!sid) sid = "20512";
    if (!name) name = "미리보기";
  }
  $("sid").value = sid; $("sname").value = name;
  $("eyebrow").textContent = INTRO.eyebrow;
  $("appTitle").textContent = INTRO.title;
  $("lead").textContent = INTRO.lead;
  $("pickQ").textContent = TEXT.pickQ;
  $("pickHow").textContent = TEXT.pickHow;
  $("mineHead").textContent = TEXT.mineHead;
  $("listHead").textContent = TEXT.listHead;
  $("typeHead").textContent = TEXT.typeHead;
  $("typeTitle").placeholder = TEXT.typeTitlePh;
  $("typeAuthor").placeholder = TEXT.typeAuthorPh;
  $("typeUse").textContent = TEXT.typeUse;
  $("reasonQ").textContent = TEXT.reasonQ;
  $("q1Label").textContent = TEXT.q1;
  $("q2Label").textContent = TEXT.q2;
  $("q1").placeholder = TEXT.q1Ph;
  $("q2").placeholder = TEXT.q2Ph;
  $("submitBtn").textContent = TEXT.submit;
  $("doneHead").textContent = TEXT.doneHead;
  $("redoBtn").textContent = TEXT.redo;
  $("goR2a").textContent = TEXT.goR2;
  $("goR2b").textContent = TEXT.goR2Done;
  $("backR1").textContent = ROUND2.back;
  $("r2Eyebrow").textContent = ROUND2.eyebrow;
  $("r2Q").textContent = ROUND2.q;
  $("r2How").textContent = ROUND2.how;
  $("r2ListHead").textContent = ROUND2.listHead;
  $("r2TypeHead").textContent = ROUND2.typeHead;
  $("r2TypeTitle").placeholder = TEXT.typeTitlePh;
  $("r2TypeAuthor").placeholder = TEXT.typeAuthorPh;
  $("r2TypeUse").textContent = TEXT.typeUse;
  $("q3Label").textContent = ROUND2.q3;
  $("q3").placeholder = ROUND2.q3Ph;
  $("r2Submit").textContent = ROUND2.submit;
  $("r2DoneHead").textContent = ROUND2.doneHead;
  $("r2Redo").textContent = ROUND2.redo;

  $("startBtn").addEventListener("click", startApp);
  $("typeUse").addEventListener("click", useTyped);
  $("typeTitle").addEventListener("keydown", e => { if (e.key === "Enter") useTyped(); });
  $("s1Next").addEventListener("click", () => {
    if (!S.pick && !skip()) { $("s1Err").textContent = TEXT.pickErr; return; }
    show("s2");
  });
  $("s2Prev").addEventListener("click", () => show("s1"));
  $("submitBtn").addEventListener("click", submitVote);
  $("redoBtn").addEventListener("click", () => { S.submitted = false; show("s1"); });
  $("goR2a").addEventListener("click", openRound2);
  $("goR2b").addEventListener("click", openRound2);
  $("backR1").addEventListener("click", () => show(S.submitted ? "s3" : "s1"));
  $("r2TypeUse").addEventListener("click", useTyped2);
  $("r2TypeTitle").addEventListener("keydown", e => { if (e.key === "Enter") useTyped2(); });
  $("r2Submit").addEventListener("click", submitRound2);
  $("r2Redo").addEventListener("click", openRound2);
  S.startRound = q.get("round") === "2" ? 2 : 1; // ?round=2 로 열면 2차 투표부터

  if (sid && name && parseSid(sid)) startApp(); // 포털에서 학번·이름이 오면 바로 책 고르기로
  else show("s0");
}

init();
