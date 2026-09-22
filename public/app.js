/* ==========================================================================
   遊協TCG平台 — 前端應用程式（原生 JavaScript，無框架）
   ========================================================================== */

"use strict";

/* ------------------------------------------------------------------ */
/* 狀態與常數                                                           */
/* ------------------------------------------------------------------ */
const API = "/api";
const TOKEN_KEY = "tcg_token";
const USER_KEY = "tcg_user";

const state = {
  token: localStorage.getItem(TOKEN_KEY) || null,
  user: JSON.parse(localStorage.getItem(USER_KEY) || "null"),
  tournaments: [],
  tournament: null,
  registrations: [],
  registrationsHidden: false,
  registrationCount: 0,
  reserveCount: 0,
  userRegistered: false,
  matches: [],
  bracket: null,
  bracketUi: null,
  bracketsFresh: false,
  detailTab: "overview",
  filter: "all",
  route: "",
  statsLoaded: false,
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/* ------------------------------------------------------------------ */
/* Toast 通知                                                           */
/* ------------------------------------------------------------------ */
function toast(message, type = "info", timeout = 3600) {
  const icons = { success: "✓", error: "✕", warning: "!", info: "ℹ" };
  const el = document.createElement("div");
  el.className = `toast ${type}`;
  el.innerHTML = `<span class="toast-icon">${icons[type] || ""}</span><span>${escapeHtml(message)}</span>`;
  $("#toastStack").appendChild(el);
  setTimeout(() => {
    el.classList.add("leaving");
    el.addEventListener("animationend", () => el.remove());
  }, timeout);
}

function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/* ------------------------------------------------------------------ */
/* 請求輔助函式                                                         */
/* ------------------------------------------------------------------ */
async function api(path, { method = "GET", body, authed = true, raw = false } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (authed && state.token) headers.Authorization = `Bearer ${state.token}`;
  const res = await fetch(`${API}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && state.token) {
    logout(false);
  }
  if (raw) return res;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data.error || "請求失敗";
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  return data;
}

/* ------------------------------------------------------------------ */
/* 視窗控制                                                             */
/* ------------------------------------------------------------------ */
function openModal(id) {
  const el = $("#" + id);
  if (!el) return;
  el.classList.remove("hidden");
  document.body.style.overflow = "hidden";
}
function closeModal(id) {
  const el = $("#" + id);
  if (!el) return;
  el.classList.add("hidden");
  document.body.style.overflow = "";
}
function showGeneric(html) {
  $("#genericModalBody").innerHTML = html;
  openModal("genericModal");
}

/* 事件委派：任何 [data-close-modal]（含動態產生者）關閉所屬視窗 */
document.addEventListener("click", (e) => {
  const closer = e.target.closest("[data-close-modal]");
  if (!closer) return;
  const modal = closer.closest(".modal");
  if (modal) {
    modal.classList.add("hidden");
    document.body.style.overflow = "";
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    $$(".modal:not(.hidden)").forEach((m) => {
      m.classList.add("hidden");
      document.body.style.overflow = "";
    });
  }
});

function deckPreview(name, url) {
  showGeneric(`
    <h2>${escapeHtml(name || "卡組圖片")}</h2>
    <p class="muted small" style="margin-bottom:14px;">${escapeHtml(url || "")}</p>
    <img src="${escapeHtml(url || "")}" alt="${escapeHtml(name || "卡組")}" style="max-height:60vh; margin-inline:auto; border-radius:10px;" onerror="this.parentElement.innerHTML='<p class=&quot;muted&quot;>圖片無法載入。</p>'" />
  `);
}

/* ------------------------------------------------------------------ */
/* 登入／登出                                                           */
/* ------------------------------------------------------------------ */
function saveAuth(token, user) {
  state.token = token;
  state.user = user;
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  renderAuthUI();
}
function logout(showToastMsg = true) {
  state.token = null;
  state.user = null;
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  renderAuthUI();
  refreshTournamentData();
  navigateByHash("#/tournaments");
  if (showToastMsg) toast("已登出", "info");
}

function renderAuthUI() {
  const loggedIn = !!state.token;
  $("#btnLogin").classList.toggle("hidden", loggedIn);
  $("#btnLogout").classList.toggle("hidden", !loggedIn);
  $("#btnProfile").classList.toggle("hidden", !loggedIn);
  $$(".nav-profile").forEach((el) => el.classList.toggle("hidden", !loggedIn));
  const isAdmin = state.user && state.user.role === "admin";
  $$(".nav-admin").forEach((el) => el.classList.toggle("hidden", !isAdmin));
  $("#btnNewTournament").classList.toggle("hidden", !isAdmin);
  $("#btnProfile").textContent = state.user ? `@${state.user.username}` : "個人資料";
}

$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  try {
    const res = await api("/auth/login", { method: "POST", body: data, authed: false });
    saveAuth(res.token, res.user);
    closeModal("authModal");
    e.target.reset();
    toast(`歡迎回來，${res.user.username}！`, "success");
    refreshTournamentData();
    renderAdminIfAdmin();
  } catch (err) {
    toast(err.message, "error");
  }
});

$("#btnLogout").addEventListener("click", () => logout());
$("#btnLogin").addEventListener("click", () => { openModal("authModal"); $("#authModalTitle").textContent = "登入"; });
$("#btnProfile").addEventListener("click", () => navigateByHash("#/profile"));

/* ------------------------------------------------------------------ */
/* 路由                                                                 */
/* ------------------------------------------------------------------ */
function parseHash() {
  const h = location.hash.replace(/^#\/?/, "");
  return h || "tournaments";
}

function navigateByHash(hash) {
  location.hash = hash;
}

window.addEventListener("hashchange", route);
window.addEventListener("popstate", route);

function route() {
  const path = parseHash();
  state.route = path;
  const [page, id] = path.split("/");
  state.detailId = id ? Number(id) : null;

  ["heroSection", "tournamentsSection", "detailSection", "leaderboardSection", "hofSection", "profileSection", "adminSection"].forEach((s) => $(`#${s}`).classList.add("hidden"));
  $("#mainNav").classList.remove("open");
  $("#navToggle").setAttribute("aria-expanded", "false");

  $$(".main-nav a").forEach((a) => a.classList.toggle("active", a.dataset.nav === page || (page === "stats" && a.dataset.nav === "leaderboard")));

  if (page === "leaderboard") renderLeaderboard();
  else if (page === "hall-of-fame" || page === "hof") renderHallOfFame();
  else if (page === "profile") renderProfile();
  else if (page === "admin") renderAdmin();
  else if (page === "tournament") renderDetail();
  else {
    $("#heroSection").classList.remove("hidden");
    $("#tournamentsSection").classList.remove("hidden");
    renderTournamentList();
    if (!state.statsLoaded) loadHeroStats();
  }
}

/* ------------------------------------------------------------------ */
/* 資料載入                                                             */
/* ------------------------------------------------------------------ */
async function refreshTournamentData() {
  try {
    state.tournaments = (await api("/tournaments", { authed: false })).tournaments;
    renderTournamentList();
  } catch (e) {
    console.error(e);
  }
}

async function loadHeroStats() {
  try {
    const t = (await api("/tournaments", { authed: false })).tournaments;
    $("#statTournaments").textContent = t.length;
    const regs = t.reduce((s, x) => s + (Number(x.registrant_count) || 0), 0);
    const matches = t.reduce((s, x) => s + (Number(x.match_count) || 0), 0);
    $("#statMatches").textContent = matches;
    $("#statPlayers").textContent = regs;
    state.statsLoaded = true;
  } catch (e) { /* 忽略 */ }
}

/* ------------------------------------------------------------------ */
/* 預辦賽事列表                                                         */
/* ------------------------------------------------------------------ */
const statusLabel = { upcoming: "即將開始", registration: "開放報名", in_progress: "進行中", completed: "已結束" };
const typeLabel = { individual: "個人賽", team: "隊制賽", three_decks: "BO3 三牌組賽制" };

function renderTournamentList() {
  const grid = $("#tournamentGrid");
  const empty = $("#tournamentEmpty");
  const list = state.tournaments.filter((t) => state.filter === "all" || t.status === state.filter);
  grid.innerHTML = "";

  if (!list.length) {
    empty.classList.remove("hidden");
    grid.innerHTML = "";
    return;
  }
  empty.classList.add("hidden");

  list.forEach((t) => {
    const card = document.createElement("div");
    card.className = "tournament-card";
    card.dataset.id = t.id;
    card.innerHTML = `
      <div class="tc-title"><span>${t.type === "team" ? "🛡" : "⚔"}</span>${escapeHtml(t.title)}</div>
      <div class="tc-meta">
        <span class="badge badge-status-${escapeHtml(t.status)}">${statusLabel[t.status] || t.status}</span>
        <span class="badge badge-type">${escapeHtml(typeLabel[t.type] || t.type)}${t.type === "team" ? ` · ${t.max_team_members}v${t.max_team_members}` : ""}</span>
      </div>
      <div class="tc-footer">
        <span>${Number(t.registrant_count) || 0} 人報名</span>
        <span>${Number(t.match_count) || 0} 場對戰</span>
      </div>`;
    card.addEventListener("click", () => navigateByHash(`#/tournament/${t.id}`));
    grid.appendChild(card);
  });
}

$("#tournamentFilters").addEventListener("click", (e) => {
  const btn = e.target.closest(".pill");
  if (!btn) return;
  $$(".pill", e.currentTarget).forEach((p) => p.classList.toggle("active", p === btn));
  state.filter = btn.dataset.filter;
  renderTournamentList();
});

$("#btnNewTournament").addEventListener("click", () => {
  navigateByHash("#/admin");
  setTimeout(() => $("#adminSection").scrollIntoView({ behavior: "smooth" }), 80);
});

/* ------------------------------------------------------------------ */
/* 預辦賽事詳情                                                         */
/* ------------------------------------------------------------------ */
async function loadTournament(id) {
  const [t, regs, matches] = await Promise.all([
    api(`/tournaments/${id}`, { authed: false }),
    api(`/tournaments/${id}/registrations`, { authed: true }),
    api(`/tournaments/${id}/matches`, { authed: false }),
  ]);
  state.tournament = t.tournament;
  state.registrationsHidden = !!regs.hidden;
  state.registrationCount = Number(regs.count ?? t.tournament.registrant_count) || 0;
  state.reserveCount = Number(regs.reserve_count ?? 0) || 0;
  state.userRegistered = !!regs.user_registered;
  state.registrations = t.tournament.type === "team" ? (regs.teams || []) : (regs.registrations || []);
  state.matches = matches.matches;
}

function renderDetail() {
  const section = $("#detailSection");
  const id = state.detailId;
  renderDetailLoading(section);
  loadTournament(id)
    .then(() => {
      $('#detailSection').classList.remove("hidden");
      renderDetailHead();
      renderDetailPanel();
      startLiveAutoRefresh(id);
    })
    .catch((err) => {
      toast(err.message, "error");
      navigateByHash("#/tournaments");
    });
}

function renderDetailLoading(section) {
  section.classList.remove("hidden");
  $("#detailHead").innerHTML = `<div class="loading"><div class="spinner"></div><p>預辦賽事載入中…</p></div>`;
  renderDetailPanel();
}

function renderDetailHead() {
  const t = state.tournament;
  const cap = t.max_participants ? Number(t.max_participants) : null;
  const capText = cap ? `${state.registrationCount} / ${cap}` : String(state.registrationCount);
  $("#detailHead").innerHTML = `
    <span class="badge badge-status-${escapeHtml(t.status)}">${statusLabel[t.status] || t.status}</span>
    <span class="badge badge-type">${escapeHtml(typeLabel[t.type] || t.type)}${t.type === "team" ? ` · ${t.max_team_members} 人一隊` : ""}</span>
    ${Number(t.is_deck_locked) ? '<span class="badge badge-status-in_progress">卡組已鎖定</span>' : ""}
    <h2>${escapeHtml(t.title)}</h2>
    <p class="muted">由 ${escapeHtml(t.creator_username || "—")} 建立 · ${escapeHtml((t.created_at || "").slice(0, 10))}</p>
    <div class="detail-stats">
      <div class="stat"><span class="stat-num">${capText}</span><span class="stat-label">參賽人數${cap ? `（上限 ${cap}）` : ""}</span></div>
      <div class="stat"><span class="stat-num">${state.reserveCount}</span><span class="stat-label">後備名額</span></div>
      <div class="stat"><span class="stat-num">${state.matches.filter((m) => m.status === "completed").length}</span><span class="stat-label">已完成</span></div>
      <div class="stat"><span class="stat-num">${state.matches.reduce((max, m) => Math.max(max, m.round_number || 0), 0)}</span><span class="stat-label">輪次</span></div>
    </div>
    <div class="hero-actions" style="margin:16px 0 0;">
      ${canRegister() ? '<button class="btn btn-primary" id="btnRegisterNow">立即報名</button>' : ""}
      ${isAdmin() && t.status !== "in_progress" ? `<button class="btn btn-outline" id="btnStartReg">${t.status === "registration" ? "關閉報名" : "開放報名"}</button>` : ""}
      ${isAdmin() && t.status === "in_progress" ? '<button class="btn btn-outline" id="btnRunDraw">進行下一輪抽籤</button>' : ""}
      ${isAdmin() ? `<button class="btn btn-outline" id="btnToggleDecks">${Number(t.show_decks_publicly) ? "隱藏卡組資料" : "公開卡組資料給參賽者"}</button>` : ""}
      ${isAdmin() && (t.status === "registration" || t.status === "in_progress") ? `<button class="btn btn-outline" id="btnToggleLock">${Number(t.is_deck_locked) ? "解除卡組鎖定" : "鎖定卡組修改"}</button>` : ""}
      ${isAdmin() && t.status !== "completed" ? '<button class="btn btn-success" id="btnComplete">標記為已結束</button>' : ""}
      ${isAdmin() ? '<button class="btn btn-outline" id="btnEditTournament">修改比賽資料</button>' : ""}
      ${isAdmin() ? '<button class="btn btn-danger" id="btnDeleteTournament">刪除預辦賽事</button>' : ""}
    </div>`;

  $("#btnRegisterNow")?.addEventListener("click", () => openRegisterModal(t));
  $("#btnStartReg")?.addEventListener("click", async () => {
    const target = t.status === "registration" ? "in_progress" : "registration";
    try {
      await api(`/tournaments/${t.id}`, { method: "PATCH", body: { status: target } });
      toast(target === "registration" ? "報名已開放" : "報名已關閉，正式開打", "success");
      await reloadDetail();
    } catch (err) { toast(err.message, "error"); }
  });
  $("#btnRunDraw")?.addEventListener("click", async () => {
    if (!confirm(`確定要進行第 ${roundCount() + 1} 輪抽籤（隨機配對）嗎？`)) return;
    try {
      const res = await api(`/tournaments/${t.id}/draw`, { method: "POST", body: {} });
      toast(`第 ${res.round} 輪已抽籤完成，共建立 ${res.matches.length} 場對戰`, "success");
      await reloadDetail();
    } catch (err) {
      toast(err.message, "error");
    }
  });
  $("#btnToggleDecks")?.addEventListener("click", async () => {
    const next = Number(t.show_decks_publicly) ? 0 : 1;
    try {
      await api(`/tournaments/${t.id}`, { method: "PATCH", body: { show_decks_publicly: !!next } });
      toast(next ? "卡組資料已公開給參賽者" : "卡組資料已隱藏", "success");
      await reloadDetail();
    } catch (err) { toast(err.message, "error"); }
  });
  $("#btnToggleLock")?.addEventListener("click", async () => {
    const next = !Number(t.is_deck_locked);
    try {
      await api(`/tournaments/${t.id}`, { method: "PATCH", body: { is_deck_locked: next } });
      toast(next ? "卡組修改已鎖定（一般玩家將無法修改卡組）" : "卡組鎖定已解除", "success");
      await reloadDetail();
    } catch (err) { toast(err.message, "error"); }
  });
  $("#btnComplete")?.addEventListener("click", async () => {
    if (!confirm("確定將此預辦賽事標記為已結束？完成後將列入名人堂。")) return;
    try {
      await api(`/tournaments/${t.id}`, { method: "PATCH", body: { status: "completed" } });
      toast("預辦賽事已結束", "success");
      await reloadDetail();
    } catch (err) { toast(err.message, "error"); }
  });
  $("#btnDeleteTournament")?.addEventListener("click", async () => {
    if (!confirm("確定要刪除此預辦賽事與其所有資料？此操作無法復原。")) return;
    try {
      await api(`/tournaments/${t.id}`, { method: "DELETE" });
      toast("預辦賽事已刪除", "info");
      navigateByHash("#/tournaments");
      await refreshTournamentData();
    } catch (err) { toast(err.message, "error"); }
  });
  $("#btnEditTournament")?.addEventListener("click", () => openEditTournamentModal(t));
}

/* ------------------------------------------------------------------ */
/* 修改比賽資料視窗                                                     */
/* ------------------------------------------------------------------ */
function openEditTournamentModal(t) {
  const statusEditable = t.status === "upcoming" || t.status === "registration";
  const statusHtml = statusEditable
    ? `<label>狀態
        <select id="editStatus">
          <option value="upcoming" ${t.status === "upcoming" ? "selected" : ""}>即將開始</option>
          <option value="registration" ${t.status === "registration" ? "selected" : ""}>開放報名</option>
        </select>
      </label>`
    : `<p class="muted small">目前狀態：${statusLabel[t.status] || t.status}（此處不可變更，請回賽事頁面操作）</p>`;

  showGeneric(`
    <h2>修改比賽資料</h2>
    <p class="muted small">${escapeHtml(t.title)} · 建立於 ${escapeHtml((t.created_at || "").slice(0, 10))}</p>
    <div class="form-stack" style="margin-top:14px;">
      <label>賽事名稱
        <input id="editTitle" type="text" value="${escapeHtml(t.title)}" required minlength="2" maxlength="120" />
      </label>
      <label>賽制類型
        <select id="editType">
          <option value="individual" ${t.type === "individual" ? "selected" : ""}>個人賽</option>
          <option value="team" ${t.type === "team" ? "selected" : ""}>隊制賽</option>
          <option value="three_decks" ${t.type === "three_decks" ? "selected" : ""}>BO3 三牌組賽制</option>
        </select>
      </label>
      <div id="editTournamentFields"></div>
      <label class="checkbox-label">
        <input type="checkbox" id="editDecks" ${Number(t.show_decks_publicly) ? "checked" : ""} /> 公開卡組資料給參賽者（預設隱藏）
      </label>
      ${statusHtml}
      <button class="btn btn-primary" id="editTournamentSave">儲存變更</button>
      <button class="btn btn-ghost" data-close-modal>取消</button>
    </div>`);
  openModal("genericModal");

  const fieldsEl = $("#editTournamentFields");
  const renderEditFields = () => {
    const type = $("#editType").value;
    fieldsEl.innerHTML = tournamentFieldsHtml("edit", {
      type,
      max_team_members: t.max_team_members,
      max_participants: t.max_participants,
      reserve_slots: t.reserve_slots,
    });
    bindSwitchReveals(fieldsEl);
  };
  $("#editType").addEventListener("change", renderEditFields);
  renderEditFields();

  $("#editTournamentSave").addEventListener("click", async () => {
    const title = $("#editTitle").value.trim();
    if (!title) return toast("請填寫賽事名稱", "warning");
    const team = $("#editType").value === "team";
    const body = {
      title,
      type: $("#editType").value,
      max_team_members: 1,
      show_decks_publicly: $("#editDecks").checked,
    };
    if (team) {
      const mt = Number($("#editMaxTeam").value);
      body.max_team_members = Number.isFinite(mt) && mt >= 2 ? mt : 3;
    }
    const addNum = (base, min, key, label) => {
      if (!$(`#${base}Switch`).checked) { body[key] = null; return true; }
      const v = Number($(`#${base}Num`).value);
      if (!Number.isFinite(v) || v < min) { toast(`請填寫有效的${label}`, "warning"); return false; }
      body[key] = v;
      return true;
    };
    const cb = team ? "editCapT" : "editCapS";
    const rb = team ? "editResT" : "editResS";
    if (!addNum(cb, 1, "max_participants", "名額上限")) return;
    if (!addNum(rb, 0, "reserve_slots", "後備名額")) return;
    const statusSel = $("#editStatus");
    if (statusSel) body.status = statusSel.value;
    const btn = $("#editTournamentSave");
    btn.disabled = true;
    try {
      await api(`/tournaments/${t.id}`, { method: "PUT", body });
      toast("比賽資料已更新", "success");
      closeModal("genericModal");
      await reloadDetail();
      await refreshTournamentData();
    } catch (err) {
      toast(err.message, "error");
      btn.disabled = false;
    }
  });
}

function canRegister() {
  if (!state.token || isAdmin()) return false;
  const t = state.tournament;
  if (!t) return false;
  if (t.status !== "registration") return false;
  return !state.userRegistered;
}

function isAdmin() {
  return state.user && state.user.role === "admin";
}

function roundCount() {
  return state.matches.reduce((max, m) => Math.max(max, m.round_number || 0), 0);
}

$$("[data-tab]").forEach((btn) => {
  btn.addEventListener("click", () => {
    $$("#detailTabs .tab").forEach((t) => t.classList.toggle("active", t === btn));
    state.detailTab = btn.dataset.tab;
    renderDetailPanel(btn.dataset.tab);
  });
});

function renderDetailPanel(panel = state.detailTab) {
  // 一律先隱藏所有分頁內容，僅顯示選中的分頁容器
  $$("#detailSection .tab-panel").forEach((p) => {
    const isActive = p.id === `panel-${panel}` || p.dataset.panel === panel;
    p.classList.toggle("active", isActive);
  });
  if (panel === "overview") renderPanelOverview();
  else if (panel === "registrations") renderPanelRegistrations();
  else if (panel === "live") renderPanelLive();
  else if (panel === "standings") renderPanelStandings();
  else if (panel === "bracket") renderPanelBracket();
}

function renderPanelOverview() {
  const t = state.tournament;
  const el = $("#panel-overview");
  if (!t) { el.innerHTML = ""; return; }
  const completed = state.matches.filter((m) => m.status === "completed").length;
  const total = state.matches.length;
  el.innerHTML = `
    <div class="card">
      <div class="kv">
        <dt>狀態</dt><dd>${statusLabel[t.status] || t.status}</dd>
        <dt>賽制</dt><dd>${typeLabel[t.type] || t.type}${t.type === "team" ? `（每隊 ${t.max_team_members} 人）` : ""}</dd>
        <dt>參賽人數</dt><dd>${state.registrationCount}</dd>
        <dt>對戰結果</dt><dd>${completed} / ${total} 已完成</dd>
        <dt>輪次</dt><dd>${roundCount()}</dd>
        <dt>建立時間</dt><dd>${escapeHtml((t.created_at || "").slice(0, 10))}</dd>
      </div>
      ${t.status === "registration" && !state.token ? '<p class="muted small">請先登入以報名您的卡組。</p>' : ""}
      ${t.status === "registration" && state.token && !isAdmin() && !canRegister() ? '<p class="muted small">✓ 您已報名此預辦賽事。</p>' : ""}
    </div>`;
}

function renderPanelRegistrations() {
  const el = $("#panel-registrations");
  const t = state.tournament;
  if (!t) return;

  // 卡組資料僅在「管理員」或賽事已公開卡組時顯示
  const decksVisible = isAdmin() || Number(t.show_decks_publicly) === 1;
  const note = decksVisible ? "" : '<p class="muted small">卡組資料已隱藏，參賽者僅能查看玩家名稱與會員ID。</p>';

  if (!state.registrations.length) {
    el.innerHTML = `<div class="empty-state"><p>尚無任何人報名。</p></div>`;
    return;
  }

  const isThreeDeck = t.type === "three_decks";
  const lockedNote = !isAdmin() && Number(t.is_deck_locked) === 1
    ? '<p class="muted small">卡組修改已鎖定，一般玩家目前無法修改卡組。</p>'
    : "";

  if (t.type === "team") {
    el.innerHTML = note + lockedNote + state.registrations.map((team) => {
      const disq = team.status === "disqualified";
      const reserve = team.status === "reserve";
      const statusBadge = disq
        ? `<span class="badge badge-status-disqualified" title="${escapeHtml(team.kicked_reason || "")}">已剔除${team.kicked_reason ? `：${escapeHtml(team.kicked_reason)}` : ""}</span>`
        : reserve
          ? '<span class="badge badge-status-reserve">後備</span>'
          : '<span class="badge badge-status-registration">正常</span>';
      const cols = decksVisible ? "<th>玩家</th><th>卡組</th><th>圖片</th><th>操作</th>" : "<th>玩家</th><th>操作</th>";
      const rows = (team.members || []).map((m) => `
        <tr>
          <td><strong>${escapeHtml(m.username)}</strong>${m.user_id === team.captain_id ? ' <span class="badge badge-type">隊長</span>' : ""}</td>
          ${decksVisible ? `<td>${escapeHtml(m.deck_name || "—")}</td><td>${deckCell(m.deck_name, m.deck_image_url)}</td>` : ""}
          <td>${deckOpsCell(m, disq)}</td>
        </tr>`).join("");
      return `
      <div class="card">
        <h3>${escapeHtml(team.team_name)} ${statusBadge} <span class="muted small">· 隊長 ${escapeHtml(team.captain_username || "")}</span></h3>
        <div class="table-wrap">
          <table>
            <thead><tr>${cols}</tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        ${isAdmin() && !disq && !reserve && team.captain_registration_id ? `<button class="btn btn-danger btn-sm mt" data-kick="${team.captain_registration_id}">剔除此隊</button>` : ""}
      </div>`;
    }).join("");
    bindDeckPreviews(el);
    bindKickButtons(el);
    bindEditDeckButtons(el);
    return;
  }

  const deckCols = isThreeDeck
    ? "<th>卡組 1</th><th>卡組 2</th><th>卡組 3</th>"
    : "<th>卡組</th><th>圖片</th>";
  const cols = decksVisible
    ? `<th>玩家</th>${deckCols}<th>報名時間</th><th>狀態</th><th>操作</th>`
    : "<th>玩家</th><th>報名時間</th><th>狀態</th><th>操作</th>";
  el.innerHTML = note + lockedNote + `<div class="table-wrap"><table>
      <thead><tr>${cols}</tr></thead>
      <tbody>
        ${state.registrations.map((r) => {
          const disq = r.status === "disqualified";
          const reserve = r.status === "reserve";
          const statusBadge = disq
            ? `<span class="badge badge-status-disqualified" title="${escapeHtml(r.kicked_reason || "")}">已剔除</span>`
            : reserve
              ? '<span class="badge badge-status-reserve">後備</span>'
              : '<span class="badge badge-status-registration">正常</span>';
          const deckCells = decksVisible
            ? isThreeDeck
              ? threeDeckCells(r)
              : `<td>${escapeHtml(r.deck_name || "—")}</td><td>${deckCell(r.deck_name, r.deck_image_url)}</td>`
            : "";
          return `
          <tr>
            <td><strong>${escapeHtml(r.username)}</strong></td>
            ${deckCells}
            <td class="muted">${escapeHtml((r.registered_at || "").slice(0, 10))}</td>
            <td>${statusBadge}${disq && r.kicked_reason ? `<span class="muted small block">${escapeHtml(r.kicked_reason)}</span>` : ""}</td>
            ${deckOpsCell(r, disq)}
          </tr>`;
        }).join("")}
      </tbody>
    </table></div>`;
  bindDeckPreviews(el);
  bindKickButtons(el);
  bindEditDeckButtons(el);
}

/* 三牌組賽制：列出卡組 1/2/3 的縮圖欄位 */
function threeDeckCells(r) {
  const decks = Array.isArray(r.decks) ? r.decks : [];
  let html = "";
  for (let i = 1; i <= 3; i++) {
    const d = decks[i - 1] || null;
    html += `<td>${d ? deckCell(d.deck_name, d.deck_image_url, i) : '<span class="deck-thumb-placeholder">未提交</span>'}</td>`;
  }
  return html;
}

/* 操作欄：管理員可修改任何參賽者並保留「剔除」；一般玩家僅能修改自己的卡組（鎖定時隱藏） */
function canEditDeck(r, disq = false) {
  if (disq || r.status === "disqualified") return false;
  if (isAdmin()) return true;
  if (!state.user || Number(r.user_id) !== Number(state.user.id)) return false;
  if (!state.tournament) return false;
  return Number(state.tournament.is_deck_locked) !== 1;
}

function deckOpsCell(r, disq = false) {
  const edit = canEditDeck(r, disq)
    ? `<button class="btn btn-outline btn-sm" data-edit-deck="${r.user_id}">修改卡組</button>`
    : "";
  // 隊員列沒有 r.id，剔除功能統一由隊伍卡片上的「剔除此隊」按鈕負責
  const kick = r.id != null && isAdmin() && !disq && r.status !== "disqualified"
    ? `<button class="btn btn-danger btn-sm" data-kick="${r.id}">剔除</button>`
    : "";
  return `<td>${edit} ${kick}</td>`;
}

function bindEditDeckButtons(root) {
  $$("[data-edit-deck]", root).forEach((btn) => {
    btn.addEventListener("click", () => openEditDeckModal(Number(btn.dataset.editDeck)));
  });
}

/* 找出該用戶的報名資料（隊制賽需跨隊伍查詢成員） */
function findRegistrationForUser(userId) {
  const t = state.tournament;
  if (!t) return null;
  if (t.type === "team") {
    for (const team of state.registrations) {
      const m = (team.members || []).find((x) => Number(x.user_id) === Number(userId));
      if (m) return { user_id: m.user_id, decks: [{ deck_name: m.deck_name, deck_image_url: m.deck_image_url }] };
    }
    return null;
  }
  return state.registrations.find((r) => Number(r.user_id) === Number(userId));
}

function regDecksArray(reg) {
  if (!reg) return [];
  if (Array.isArray(reg.decks) && reg.decks.length) return reg.decks;
  return reg.deck_name || reg.deck_image_url
    ? [{ deck_name: reg.deck_name, deck_image_url: reg.deck_image_url }]
    : [];
}

function deckEditWidgetHtml(slot, name, url, isThreeDeck) {
  const label = isThreeDeck ? `卡組 ${slot}` : "卡組";
  return `
    <div class="registrant">
      <h4>${escapeHtml(label)}</h4>
      <label>卡組名稱
        <input type="text" name="deck_name" required maxlength="100" value="${escapeHtml(name || "")}" placeholder="卡組名稱" />
      </label>
      <label>卡組圖片（必填）
        <div class="upload-preview">
          <img class="img-preview ${url ? "" : "img-preview-drop"}" src="${escapeHtml(url || "")}" alt="${escapeHtml(label)} 預覽" />
          <div class="form-stack" style="flex:1;">
            <input type="file" accept="image/*" ${url ? "" : "required"} ${url ? `data-uploaded="${escapeHtml(url)}"` : ""} />
          </div>
        </div>
      </label>
    </div>`;
}

function openEditDeckModal(userId) {
  const t = state.tournament;
  if (!t) return;
  const reg = findRegistrationForUser(userId);
  if (!reg) return toast("找不到該參賽者的卡組資料", "warning");
  const decks = regDecksArray(reg);
  const isThreeDeck = t.type === "three_decks";
  const count = isThreeDeck ? 3 : 1;
  const blocks = [];
  for (let i = 1; i <= count; i++) {
    const d = decks[i - 1] || {};
    blocks.push(deckEditWidgetHtml(i, d.deck_name, d.deck_image_url, isThreeDeck));
  }
  showGeneric(`
    <h2>修改卡組${isThreeDeck ? "（3 副）" : ""}</h2>
    <p class="muted small">${escapeHtml(t.title)}${isAdmin() ? " · 管理員可代為修改" : (Number(t.is_deck_locked) === 1 ? " · 卡組修改已鎖定" : "")}</p>
    <div class="form-stack" style="margin-top:12px;">
      ${blocks.join("")}
      <button class="btn btn-primary" id="editDeckSave">儲存卡組</button>
      <button class="btn btn-ghost" data-close-modal>取消</button>
    </div>`);
  openModal("genericModal");
  initDeckUploads($("#genericModalBody"));

  $("#editDeckSave").addEventListener("click", async () => {
    const sections = $$(".registrant", $("#genericModalBody"));
    const decks = sections.map((s) => ({
      deck_name: s.querySelector('[name="deck_name"]').value.trim(),
      deck_image_url: getUploadedUrl(s.querySelector(".upload-preview")),
    }));
    for (let i = 0; i < decks.length; i++) {
      if (!decks[i].deck_name) { toast(`卡組 ${i + 1} 的名稱必填`, "warning"); return; }
      if (!decks[i].deck_image_url) { toast(`卡組 ${i + 1} 需上傳卡組圖片`, "warning"); return; }
    }
    if (isThreeDeck && new Set(decks.map((d) => d.deck_name.toLowerCase())).size !== 3) {
      toast("三副卡組名稱需不同", "warning");
      return;
    }
    const btn = $("#editDeckSave");
    btn.disabled = true;
    try {
      await api(`/tournaments/${t.id}/registrations/${userId}`, { method: "PUT", body: { decks } });
      toast("卡組已更新", "success");
      closeModal("genericModal");
      await reloadDetail();
    } catch (err) {
      toast(err.message, "error");
      btn.disabled = false;
    }
  });
}

function bindDeckPreviews(root) {
  $$(".deck-thumb", root).forEach((img) => {
    img.addEventListener("click", () => deckPreview(img.alt, img.src));
  });
}

function bindKickButtons(root) {
  $$("[data-kick]", root).forEach((btn) => {
    btn.addEventListener("click", () => openKickModal(Number(btn.dataset.kick)));
  });
}

function openKickModal(regId) {
  showGeneric(`
    <h2>剔除參賽者</h2>
    <p class="muted small">輸入剔除原因。該參賽者將看到此狀態與原因。</p>
    <div class="form-stack">
      <label>剔除原因（必填）
        <textarea id="kickReason" rows="4" maxlength="200" required placeholder="例如：卡組不符規定、資格審核未通過…"></textarea>
      </label>
      <button class="btn btn-danger" id="kickSave">確認剔除</button>
      <button class="btn btn-ghost" data-close-modal>取消</button>
    </div>`);
  openModal("genericModal");
  $("#kickSave").addEventListener("click", async () => {
    const reason = $("#kickReason").value.trim();
    if (!reason) { toast("請填寫剔除原因", "warning"); return; }
    const btn = $("#kickSave");
    btn.disabled = true;
    try {
      await api(`/tournaments/${state.tournament.id}/registrations/${regId}/kick`, { method: "POST", body: { reason } });
      toast("參賽者已被剔除", "success");
      closeModal("genericModal");
      await reloadDetail();
    } catch (err) {
      toast(err.message, "error");
      btn.disabled = false;
    }
  });
}

function deckCell(name, url, idx = 0) {
  if (!url) return `<span class="deck-thumb-placeholder">無圖片</span>`;
  return `<div class="deck-cell">
    <img class="deck-thumb" src="${escapeHtml(url)}" alt="${escapeHtml(name || "卡組")}" loading="lazy" />
    <span class="muted small">${idx ? `卡組 ${idx} · ` : ""}${escapeHtml((name || "").slice(0, 24))}</span>
  </div>`;
}

function renderPanelLive() {
  const el = $("#panel-live");
  const t = state.tournament;
  if (!t) return;
  const matches = [...state.matches].sort((a, b) => (a.round_number || 0) - (b.round_number || 0) || a.id - b.id);
  if (!matches.length) {
    el.innerHTML = `<div class="empty-state"><p>目前尚無對戰${isAdmin() ? " — 請先進行抽籤以產生對戰組合。" : "。"}</p></div>`;
    return;
  }

  const byRound = {};
  matches.forEach((m) => {
    (byRound[m.round_number] = byRound[m.round_number] || []).push(m);
  });

  el.innerHTML = Object.keys(byRound).sort((a, b) => a - b).map((r) => `
    <div class="card">
      <h3>第 ${escapeHtml(r)} 輪 <span class="live-dot" style="margin-left:8px;"></span></h3>
      ${byRound[r].map((m) => matchCard(m)).join("")}
    </div>`).join("");

  $$('[data-match-result]').forEach((btn) => {
    btn.addEventListener("click", () => recordMatch(Number(btn.dataset.matchResult)));
  });
}

function matchCard(m) {
  const t = state.tournament;
  const isTeam = t && t.type === "team";
  const sideA = isTeam ? { name: m.team_1_name || "待定", id: m.team_1_id, winsKey: m.winner_team_id === m.team_1_id } : { name: m.player_1_username || "待定", id: m.player_1_id, winsKey: m.winner_id === m.player_1_id };
  const sideB = isTeam ? { name: m.team_2_name || "待定", id: m.team_2_id, winsKey: m.winner_team_id === m.team_2_id } : { name: m.player_2_username || "待定", id: m.player_2_id, winsKey: m.winner_id === m.player_2_id };
  const firstId = m.first_player_id;
  const completed = m.status === "completed";

  return `
    <div class="match-card">
      <div class="match-side ${completed && sideA.winsKey ? "winner" : ""}">
        <span class="match-name">${escapeHtml(sideA.name)}</span>
        ${!isTeam && firstId != null && firstId === sideA.id ? '<span class="first-badge">先手</span>' : ""}
      </div>
      <div class="match-center">
        <span class="match-round">第 ${escapeHtml(m.round_number)} 輪</span>
        <div class="match-vs">${completed ? "勝/負" : "VS"}</div>
      </div>
      <div class="match-side ${completed && sideB.winsKey ? "winner" : ""}" style="text-align:right;">
        ${!isTeam && firstId != null && firstId === sideB.id ? '<span class="first-badge">先手</span>' : ""}
        <span class="match-name">${escapeHtml(sideB.name)}</span>
      </div>
    </div>
    ${isAdmin() && !completed ? `<button class="btn btn-outline btn-sm" style="width:100%;margin-top:-8px;margin-bottom:12px;" data-match-result="${m.id}">記錄結果</button>` : ""}
  `;
}

/* 記錄對戰結果：先手與勝方可獨立儲存／更新 → PATCH /api/matches/:id */
async function recordMatch(id) {
  const m = state.matches.find((x) => x.id === id);
  const t = state.tournament;
  if (!m || !t) return;

  const isTeam = t.type === "team";
  const options = isTeam
    ? [{ id: m.team_1_id, label: m.team_1_name || "A 隊" }, { id: m.team_2_id, label: m.team_2_name || "B 隊" }].filter((o) => o.id)
    : [{ id: m.player_1_id, label: m.player_1_username || "玩家 1" }, { id: m.player_2_id, label: m.player_2_username || "玩家 2" }].filter((o) => o.id);
  if (!options.length) {
    toast("此對戰尚未填入參賽者，請先進行抽籤或填入選手。", "warning");
    return;
  }
  const winnerKey = isTeam ? "winner_team_id" : "winner_id";

  showGeneric(`
    <h2>記錄結果 — 第 ${escapeHtml(m.round_number)} 輪</h2>
    <p class="muted small">先手與勝方可分開記錄、隨時更新；尚未決定勝方時請保留「— 未完成 —」。</p>
    <div class="form-stack">
      <label>先手玩家（決定誰先攻）
        <select id="recFirst">
          <option value="">未設定</option>
          ${options.map((o) => `<option value="${o.id}" ${o.id === m.first_player_id ? "selected" : ""}>${escapeHtml(o.label)}</option>`).join("")}
        </select>
      </label>
      <label>勝方
        <select id="recWinner">
          <option value="">— 未完成 —</option>
          ${options.map((o) => `<option value="${o.id}">${escapeHtml(o.label)}</option>`).join("")}
        </select>
      </label>
      <div class="record-actions" style="display:flex;gap:8px;flex-wrap:wrap;">
        <button class="btn btn-primary" id="recSaveAll">儲存全部</button>
        <button class="btn btn-outline" id="recSaveFirst">記錄先手</button>
        <button class="btn btn-outline" id="recSaveWinner">記錄勝負</button>
      </div>
      <button class="btn btn-ghost" data-close-modal>取消</button>
    </div>`);
  openModal("genericModal");

  const patch = (body) => api(`/matches/${id}`, { method: "PATCH", body });
  const done = async (msg) => { toast(msg, "success"); closeModal("genericModal"); await reloadDetail(); };
  const readFirst = () => { const v = $("#recFirst").value; return v === "" ? null : Number(v); };
  const readWinner = () => { const v = $("#recWinner").value; return v === "" ? null : Number(v); };

  // 僅記錄先手：勝方維持「未完成」，不動 status（若已結束仍保留結束狀態）
  $("#recSaveFirst").addEventListener("click", async () => {
    try {
      await patch({ first_player_id: readFirst() });
      await done("先手已記錄");
    } catch (err) { toast(err.message, "error"); }
  });

  // 僅記錄勝負：需選擇勝方，標記為已完成
  $("#recSaveWinner").addEventListener("click", async () => {
    const winner = readWinner();
    if (!winner) { toast("請先選擇勝方", "warning"); return; }
    try {
      await patch({ [winnerKey]: winner, status: "completed" });
      await done("勝負已記錄");
    } catch (err) { toast(err.message, "error"); }
  });

  // 儲存全部：有勝方 → completed；未決定勝方 → 保留原有狀態，僅更新先手
  $("#recSaveAll").addEventListener("click", async () => {
    const winner = readWinner();
    const body = { first_player_id: readFirst(), [winnerKey]: winner };
    if (winner) body.status = "completed";
    try {
      await patch(body);
      await done(winner ? "結果已記錄" : "先手與勝負已儲存");
    } catch (err) { toast(err.message, "error"); }
  });
}

function renderPanelStandings() {
  const el = $("#panel-standings");
  const t = state.tournament;
  if (!t) return;
  const completed = state.matches.filter((m) => m.status === "completed");
  if (!completed.length) {
    el.innerHTML = `<div class="empty-state"><p>尚無已完成的對戰可供排名。</p></div>`;
    return;
  }
  if (t.type === "team") {
    const totals = {};
    completed.forEach((m) => {
      for (const tid2 of [m.team_1_id, m.team_2_id]) {
        if (!tid2) continue;
        const nm = tid2 === m.team_1_id ? (m.team_1_name || `第 ${tid2} 隊`) : (m.team_2_name || `第 ${tid2} 隊`);
        totals[tid2] = totals[tid2] || { name: nm, wins: 0, games: 0 };
        totals[tid2].games++;
      }
      if (m.winner_team_id) {
        totals[m.winner_team_id] = totals[m.winner_team_id] || { name: m.winner_team_name || `第 ${m.winner_team_id} 隊`, wins: 0, games: 0 };
        totals[m.winner_team_id].wins++;
      }
    });
    const sorted = Object.values(totals).sort((a, b) => b.wins - a.wins || a.games - b.games);
    const ranked = withTies(sorted, (s) => `${s.wins}:${s.games}`);
    el.innerHTML = `<div class="card"><h3>排名</h3>` + ranked.map((s) => standingRow(s.rank, s.name, s.wins, s.games - s.wins)).join("") + `</div>`;
    return;
  }
  const totals = {};
  completed.forEach((m) => {
    for (const pid of [m.player_1_id, m.player_2_id]) {
      if (!pid) continue;
      const nm = pid === m.player_1_id ? (m.player_1_username || `玩家 ${pid}`) : (m.player_2_username || `玩家 ${pid}`);
      totals[pid] = totals[pid] || { name: nm, wins: 0, games: 0 };
      totals[pid].games++;
    }
    if (m.winner_id) {
      totals[m.winner_id] = totals[m.winner_id] || { name: m.winner_username || `玩家 ${m.winner_id}`, wins: 0, games: 0 };
      totals[m.winner_id].wins++;
    }
  });
  const sorted = Object.values(totals).sort((a, b) => b.wins - a.wins || a.games - b.games);
  const ranked = withTies(sorted, (s) => `${s.wins}:${s.games}`);
  el.innerHTML = `<div class="card"><h3>排名</h3>` + ranked.map((s) => standingRow(s.rank, s.name, s.wins, s.games - s.wins)).join("") + `</div>`;
}

// 依分組鍵計算「並列名次」：同分者排名相同，下一位依序跳號（1、2、2、4…）
function withTies(items, keyOf) {
  let rank = 0, prev = null;
  return items.map((item, i) => {
    const k = keyOf(item);
    if (prev === null || k !== prev) rank = i + 1;
    prev = k;
    return { ...item, rank };
  });
}

function standingRow(rank, name, wins, losses) {
  const cls = rank === 1 ? "gold" : rank === 2 ? "silver" : rank === 3 ? "bronze" : "";
  const wl = losses ? `<span class="muted small"> · ${wins} 勝 ${losses} 負</span>` : `<span class="muted small"> · ${wins} 勝</span>`;
  return `<div class="standing-row"><span class="standing-rank ${cls}">${rank}</span><span class="standing-name">${escapeHtml(name)}</span><span class="standing-wins">${wins} 勝</span>${wl}</div>`;
}

/* ------------------------------------------------------------------ */
/* 賽程圖像化（賽程樹 + 種子編輯 + 排班表）                               */
/* ------------------------------------------------------------------ */
const BRACKET_LABELS = { round_robin: "循環賽", single_elim: "單敗淘汰", double_elim: "雙敗淘汰" };

function bracketNextPow2(n) {
  let p = 1;
  while (p < n) p <<= 1;
  return p;
}

function bracketMakeUi(b) {
  const P = Math.max(Number(b && b.P) || bracketNextPow2((b.participants || []).length), 2);
  const seed = Array.isArray(b.seed) ? b.seed.slice(0, P) : [];
  while (seed.length < P) seed.push(null);
  const assignments = {};
  const origAssign = {};
  for (const m of b.matches || []) {
    const a = m.table_number != null && m.time_slot ? { table_number: Number(m.table_number), time_slot: String(m.time_slot) } : null;
    assignments[m.id] = a;
    origAssign[m.id] = a;
  }
  return { seed, assignments, origAssign, selectedSlot: null, dirty: false };
}

function bracketByParticipant(b) {
  const map = new Map();
  for (const p of b.participants || []) map.set(Number(p.id), p);
  return map;
}

/* 賽程樹版面：依 bracket_slot 分欄（W/Ln，最後是 GF） */
function parseBracketSlot(slot) {
  const m = /^(W|L)(\d+)\/(\d+)$/.exec(String(slot || ""));
  if (!m) return null;
  return { group: m[1], round: Number(m[2]), idx: Number(m[3]) };
}

function bracketColumns(matches) {
  const map = new Map();
  for (const m of matches) {
    if (m.bracket_slot === "GF") {
      if (!map.has("GF")) map.set("GF", []);
      map.get("GF").push(m);
      continue;
    }
    const p = parseBracketSlot(m.bracket_slot);
    if (!p) continue;
    const key = `${p.group}${p.round}`;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(m);
  }
  const orderVal = (k) => (k === "GF" ? 9999 : k[0] === "W" ? Number(k.slice(1)) : 2000 + Number(k.slice(1)));
  const keys = [...map.keys()].sort((a, b) => orderVal(a) - orderVal(b));
  return keys.map((k) => ({
    key: k,
    title: k === "GF" ? "總決賽" : k[0] === "W" ? `勝部 第 ${k.slice(1)} 輪` : `敗部 第 ${k.slice(1)} 輪`,
    matches: map.get(k).sort((a, b) => (parseBracketSlot(a.bracket_slot) || { idx: 0 }).idx - (parseBracketSlot(b.bracket_slot) || { idx: 0 }).idx),
  }));
}

function bracketSched(summary) {
  return summary.table_number || summary.time_slot
    ? `<span class="muted small"> · 桌 ${escapeHtml(String(summary.table_number || "—"))} · ${escapeHtml(summary.time_slot || "—")}</span>`
    : "";
}

function bracketNodeHtml(m) {
  const t = state.tournament;
  const isTeam = t && t.type === "team";
  const aName = isTeam ? (m.team_1_name || "待定") : (m.player_1_username || "待定");
  const bName = isTeam ? (m.team_2_name || "待定") : (m.player_2_username || "待定");
  const winA = isTeam ? m.winner_team_id === m.team_1_id && m.team_1_id != null : m.winner_id === m.player_1_id && m.player_1_id != null;
  const winB = isTeam ? m.winner_team_id === m.team_2_id && m.team_2_id != null : m.winner_id === m.player_2_id && m.player_2_id != null;
  const done = m.status === "completed";
  const admin = isAdmin();
  return `
    <div class="br-node ${done ? "done" : ""}${admin ? " clickable" : ""}"${admin ? ` data-action="record" data-match-id="${m.id}"` : ""}>
      <div class="br-head muted small">${m.bracket_slot ? escapeHtml(m.bracket_slot) + " · " : ""}第 ${escapeHtml(m.round_number)} 輪${bracketSched(m)}</div>
      <div class="br-side ${done && winA ? "winner" : ""}">${escapeHtml(aName)}</div>
      <div class="br-vs">${done ? "✓" : "VS"}</div>
      <div class="br-side ${done && winB ? "winner" : ""}">${escapeHtml(bName)}</div>
      ${admin ? `<div class="br-record-hint">${done ? "點擊查看／編輯結果" : "點擊記錄結果"}</div>` : ""}
    </div>`;
}

function seedAreaHtml(b, ui) {
  const byId = bracketByParticipant(b);
  const P = ui.seed.length;
  const poolIds = (b.participants || []).filter((p) => !ui.seed.includes(Number(p.id)));
  const slotsHtml = ui.seed.map((v, i) => {
    if (v == null) {
      return `<div class="bseed-slot empty ${ui.selectedSlot === i ? "sel" : ""}" data-slot-idx="${i}"><span class="bseed-empty">空位 ${i + 1}</span></div>`;
    }
    const part = byId.get(Number(v));
    const name = part ? part.label : `#${v}`;
    return `<div class="bseed-slot ${ui.selectedSlot === i ? "sel" : ""}" data-slot-idx="${i}">
      <span class="bseed-chip" draggable="true" data-source="slot:${i}">${escapeHtml(name)}<button class="bseed-x" data-action="clear-slot" data-slot-idx="${i}" title="移回玩家池">×</button></span>
    </div>`;
  }).join("");
  const poolHtml = poolIds
    .map((p) => `<span class="bseed-chip pool" draggable="true" data-source="pool:${p.id}" data-pool-id="${p.id}">${escapeHtml(p.label)}</span>`)
    .join("") || '<span class="muted small">所有玩家都已排入種子位。</span>';
  return `<p class="muted small">種子順序：「顯示位」共 ${P} 個（${(b.participants || []).length} 位玩家，${Math.max(0, P - (b.participants || []).length)} 個輪空）。點擊席位選取後再點另一席位可對調；點擊玩家放入選取席位或第一個空位；亦可直接拖曳。</p>
    <div class="bseed-pool" id="bracketPool">${poolHtml}</div>
    <div class="bseed-slots" id="bracketSlots">${slotsHtml}</div>`;
}

function bracketToolbarHtml(b) {
  const opts = (b.bracket_types || []).map((x) => `<option value="${escapeHtml(x.value)}" ${x.value === b.bracket_type ? "selected" : ""}>${escapeHtml(x.label)}</option>`).join("");
  const P = Number(b.P) || 0;
  return `
  <div class="card">
    <h3>賽程設定</h3>
    <div class="form-row">
      <label>賽制
        <select id="bracketType">${opts}</select>
      </label>
      <label id="bracketSizeWrap" class="${b.bracket_type === "round_robin" ? "hidden" : ""}">種子位數
        <input id="bracketSize" type="number" min="2" max="256" step="1" value="${P || ""}" placeholder="自動" />
      </label>
    </div>
    <div id="bracketSeedArea" class="${b.bracket_type === "round_robin" ? "hidden" : ""}">${seedAreaHtml(b, state.bracketUi)}</div>
    <div class="form-row mt">
      <button class="btn btn-primary" id="bracketSeedBtn">抽籤／填入參賽者</button>
      <button class="btn btn-outline" id="bracketSaveSeed">儲存種子順序</button>
      <button class="btn btn-danger" id="bracketBuild">建立／重建賽程</button>
    </div>
    <p class="muted small">⚠ 「建立／重建賽程」與「抽籤／填入參賽者」會清除此賽事的既有對戰與結果；「儲存種子順序」會將手動調整的席位套用到賽程。尚未有人報名時，仍可先以「待定」預先建立完整賽程骨架。</p>
  </div>`;
}

function schedChip(m, admin) {
  const t = state.tournament;
  const isTeam = t && t.type === "team";
  const lbl = isTeam ? `${m.team_1_name || "?"} vs ${m.team_2_name || "?"}` : `${m.player_1_username || "?"} vs ${m.player_2_username || "?"}`;
  const badge = m.bracket_slot ? `<em class="sched-slot">${escapeHtml(m.bracket_slot)}</em>` : "";
  return `<span class="sched-chip" data-source="match:${m.id}" data-match-id="${m.id}" ${admin ? 'draggable="true"' : ""}>
    ${badge}<span class="sched-tr">第 ${escapeHtml(m.round_number)} 輪</span> ${escapeHtml(lbl)}
    ${admin ? `<button class="sched-x" data-action="unassign" data-match-id="${m.id}" title="取消安排">×</button>` : ""}
  </span>`;
}

function bracketScheduleHtml(b, admin) {
  const tables = Array.isArray(b.schedule.tables) ? b.schedule.tables.map(Number).filter(Number.isFinite) : [];
  const slots = Array.isArray(b.schedule.time_slots) ? b.schedule.time_slots.filter((x) => typeof x === "string" && x.trim()) : [];
  const ui = state.bracketUi;
  const byKey = {};
  const unassigned = [];
  for (const m of b.matches || []) {
    const a = ui.assignments[m.id];
    if (a && a.table_number != null && a.time_slot && tables.includes(Number(a.table_number)) && slots.includes(a.time_slot)) {
      const k = `${a.table_number}:${a.time_slot}`;
      (byKey[k] = byKey[k] || []).push(m);
    } else {
      unassigned.push(m);
    }
  }
  const chipsIn = (m) => schedChip(m, admin);
  const grid = tables.length && slots.length
    ? `<div class="sched-grid" style="grid-template-columns: repeat(${slots.length + 1}, minmax(150px, 1fr));">
        <div class="sched-cell corner">桌 ＼ 時間</div>
        ${slots.map((s) => `<div class="sched-cell head">${escapeHtml(s)}</div>`).join("")}
        ${tables.map((tn) => `<div class="sched-cell tb">桌 ${escapeHtml(String(tn))}</div>${slots.map((s, i) => `<div class="sched-cell" data-tb="${tn}" data-ts="${i}">${(byKey[`${tn}:${s}`] || []).map(chipsIn).join("")}</div>`).join("")}`).join("")}
      </div>`
    : `<p class="muted small">尚未設定桌號與時間段，請先在上方填寫並儲存畫布。</p>`;
  return `
  <div class="card">
    <h3>排班表（桌號 × 時間段）</h3>
    ${admin ? `<div class="form-row">
        <label>桌號<input id="schedTables" value="${escapeHtml(tables.join(","))}" placeholder="1,2,3,4" /></label>
        <label>時間段<input id="schedSlots" value="${escapeHtml(slots.join(","))}" placeholder="09:00,10:00,11:00" /></label>
        <button class="btn btn-outline" id="schedCanvasSave">儲存畫布</button>
      </div>` : ""}
    <div class="sched-grid-wrap">${grid}</div>
    ${admin ? `<div class="form-row mt"><button class="btn btn-primary" id="schedSave">儲存排程變更</button></div>` : ""}
    <h4 class="mt">未排定（${admin ? "拖曳至上方格子，或點「×」移出" : ""}）</h4>
    <div class="sched-pool" id="schedPool">${unassigned.map((m) => chipsIn(m)).join("") || '<span class="muted small">全部對戰都已安排。</span>'}</div>
  </div>`;
}

function bracketTreeHtml(b) {
  const cols = bracketColumns(b.matches || []);
  if (!cols.length) return '<div class="empty-state"><p>尚無對戰。</p></div>';
  return `<div class="card">
    <h3>${escapeHtml(BRACKET_LABELS[b.bracket_type] || b.bracket_type)} 賽程樹</h3>
    <div class="bracket-board">${cols.map((c) => `<div class="bracket-col"><h4 class="bracket-col-title">${c.title}</h4>${c.matches.map(bracketNodeHtml).join("")}</div>`).join("")}</div>
  </div>`;
}

function roundRobinHtml(b) {
  const byRound = {};
  for (const m of b.matches || []) {
    (byRound[m.round_number] = byRound[m.round_number] || []).push(m);
  }
  const html = Object.keys(byRound)
    .sort((a, b) => a - b)
    .map((r) => `<div class="card"><h3>第 ${escapeHtml(r)} 輪</h3>${byRound[r].map(bracketNodeHtml).join("")}</div>`)
    .join("");
  return html || '<div class="empty-state"><p>尚無對戰。</p></div>';
}

function bracketPanelHtml() {
  const b = state.bracket;
  const admin = isAdmin();
  if (!b) return "";
  const hasMatches = (b.matches || []).length > 0;
  const parts = [];
  if (admin) parts.push(bracketToolbarHtml(b));
  if (hasMatches) {
    parts.push(bracketScheduleHtml(b, admin));
    parts.push(b.bracket_type === "round_robin" ? roundRobinHtml(b) : bracketTreeHtml(b));
  } else {
    parts.push(`<div class="empty-state"><p>尚未建立賽程。${admin ? "請在上方選擇賽制並點擊「建立／重建賽程」。" : ""}</p></div>`);
  }
  return parts.join("");
}

function bracketReflow() {
  const el = $("#panel-bracket");
  if (!el) return;
  el.innerHTML = bracketPanelHtml();
  bracketBind(el);
}

function bracketBind(el) {
  if (!el.dataset.bound) {
    el.dataset.bound = "1";
    el.addEventListener("click", (e) => {
      const ui = state.bracketUi;
      if (!ui) return;
      const un = e.target.closest('[data-action="unassign"]');
      if (un) { ui.assignments[Number(un.dataset.matchId)] = null; ui.dirty = true; bracketReflow(); return; }
      const clear = e.target.closest('[data-action="clear-slot"]');
      if (clear) { const i = Number(clear.dataset.slotIdx); ui.seed[i] = null; ui.selectedSlot = null; ui.dirty = true; bracketReflow(); return; }
      const poolChip = e.target.closest("[data-pool-id]");
      if (poolChip) { bracketPoolClick(Number(poolChip.dataset.poolId)); bracketReflow(); return; }
      const slot = e.target.closest("[data-slot-idx]");
      if (slot) { bracketSlotClick(Number(slot.dataset.slotIdx)); bracketReflow(); return; }
      const rec = e.target.closest('[data-action="record"]');
      if (rec) { recordMatch(Number(rec.dataset.matchId)); return; }
    });
    el.addEventListener("dragstart", (e) => {
      const c = e.target.closest("[data-source]");
      if (c) { e.dataTransfer.setData("text/plain", c.dataset.source); e.dataTransfer.effectAllowed = "move"; }
    });
    el.addEventListener("dragover", (e) => {
      const tgt = e.target.closest("[data-slot-idx], .sched-cell");
      if (tgt) { e.preventDefault(); tgt.classList.add("drag-over"); }
    });
    el.addEventListener("dragleave", (e) => {
      const tgt = e.target.closest("[data-slot-idx], .sched-cell");
      if (tgt) tgt.classList.remove("drag-over");
    });
    el.addEventListener("drop", (e) => {
      const slot = e.target.closest("[data-slot-idx]");
      const cell = e.target.closest(".sched-cell[data-tb]");
      if (!slot && !cell) return;
      e.preventDefault();
      const src = e.dataTransfer.getData("text/plain") || "";
      if (slot) { bracketSeedDrop(Number(slot.dataset.slotIdx), src); bracketReflow(); return; }
      if (cell) { bracketSchedDrop(cell, src); bracketReflow(); }
    });
  }
  $("#bracketType")?.addEventListener("change", (e) => {
    const rr = e.target.value === "round_robin";
    const area = $("#bracketSeedArea");
    const sizeWrap = $("#bracketSizeWrap");
    if (area) area.classList.toggle("hidden", rr);
    if (sizeWrap) sizeWrap.classList.toggle("hidden", rr);
  });
  $("#bracketSaveSeed")?.addEventListener("click", bracketSaveSeed);
  $("#bracketSeedBtn")?.addEventListener("click", bracketSeed);
  $("#bracketBuild")?.addEventListener("click", bracketBuild);
  $("#schedCanvasSave")?.addEventListener("click", bracketSchedCanvasSave);
  $("#schedSave")?.addEventListener("click", bracketSchedSave);
}

function bracketSlotClick(i) {
  const ui = state.bracketUi;
  if (ui.selectedSlot === null) { ui.selectedSlot = i; return; }
  if (ui.selectedSlot === i) { ui.selectedSlot = null; return; }
  const a = ui.seed[ui.selectedSlot];
  const b = ui.seed[i];
  ui.seed[ui.selectedSlot] = b;
  ui.seed[i] = a;
  ui.selectedSlot = null;
  ui.dirty = true;
}

function bracketPoolClick(id) {
  const ui = state.bracketUi;
  if (ui.selectedSlot !== null) {
    ui.seed[ui.selectedSlot] = id;
    ui.selectedSlot = null;
    ui.dirty = true;
    return;
  }
  if (ui.seed.includes(id)) return;
  const i = ui.seed.findIndex((v) => v == null);
  if (i >= 0) { ui.seed[i] = id; ui.dirty = true; }
}

function bracketSeedDrop(idx, src) {
  const ui = state.bracketUi;
  const pool = /^pool:(\d+)$/.exec(src);
  if (pool) { ui.seed[idx] = Number(pool[1]); ui.selectedSlot = null; ui.dirty = true; return; }
  const slot = /^slot:(\d+)$/.exec(src);
  if (slot) {
    const i = Number(slot[1]);
    if (i === idx) return;
    const t = ui.seed[idx];
    ui.seed[idx] = ui.seed[i];
    ui.seed[i] = t;
    ui.dirty = true;
  }
}

function bracketSchedDrop(cell, src) {
  const m = /^match:(\d+)$/.exec(src);
  if (!m) return;
  const tid = Number(m[1]);
  const ts = (state.bracket.schedule.time_slots || [])[Number(cell.dataset.ts)];
  if (ts == null) return;
  state.bracketUi.assignments[tid] = { table_number: Number(cell.dataset.tb), time_slot: String(ts) };
  state.bracketUi.dirty = true;
}

function renderPanelBracket() {
  const el = $("#panel-bracket");
  if (!el) return;
  const t = state.tournament;
  if (!t) { el.innerHTML = ""; return; }
  if (state.bracketsFresh) {
    state.bracketsFresh = false;
    el.innerHTML = bracketPanelHtml();
    bracketBind(el);
    return;
  }
  if (!state.bracket) {
    el.innerHTML = `<div class="card"><div class="loading"><div class="spinner"></div><p>賽程圖像化載入中…</p></div></div>`;
  }
  api(`/tournaments/${t.id}/bracket`, { authed: false })
    .then((d) => {
      state.bracket = d;
      state.bracketUi = bracketMakeUi(d);
      el.innerHTML = bracketPanelHtml();
      bracketBind(el);
    })
    .catch((err) => {
      el.innerHTML = `<div class="empty-state"><p>${escapeHtml(err.message)}</p></div>`;
    });
}

async function bracketSaveSeed() {
  const t = state.tournament;
  if (!t || !state.bracketUi) return;
  const type = $("#bracketType").value;
  try {
    await api(`/tournaments/${t.id}/bracket`, { method: "PUT", body: { bracket_type: type, seed: state.bracketUi.seed } });
    state.bracket.bracket_type = type;
    state.bracketUi.dirty = false;
    if (type === "round_robin") {
      toast("種子順序已儲存", "success");
      return;
    }
    await bracketApplySeed(false);
  } catch (err) {
    toast(err.message, "error");
  }
}

/* 填入參賽者：random = true 時隨機抽籤；false 時依當前（手動調整後）種子順序套用 */
async function bracketApplySeed(random) {
  const t = state.tournament;
  if (!t || !state.bracket) return;
  if (random && (state.bracket.participants || []).length === 0) {
    toast("尚無已報名的參賽者，待報名後再進行抽籤。", "warning");
    return;
  }
  const label = random ? "抽籤／填入參賽者" : "套用種子順序";
  const completed = (state.bracket.matches || []).filter((m) => m.status === "completed").length;
  if (completed > 0 && !confirm(`${label}將重建賽程，並清除 ${completed} 場已記錄的結果，確定繼續？`)) return;
  const btn = random ? $("#bracketSeedBtn") : $("#bracketSaveSeed");
  if (btn) btn.disabled = true;
  try {
    const body = { random };
    const sizeEl = $("#bracketSize");
    const sizeVal = sizeEl ? Number(sizeEl.value) : 0;
    if (sizeVal >= 2) body.size = sizeVal;
    const res = await api(`/tournaments/${t.id}/bracket/seed`, { method: "POST", body });
    await refreshBracketData();
    toast(`${label}完成：共 ${res.created} 場對戰`, "success");
  } catch (err) {
    toast(err.message, "error");
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function bracketSeed() {
  await bracketApplySeed(true);
}

async function bracketBuild() {
  const t = state.tournament;
  if (!t || !state.bracketUi) return;
  const type = $("#bracketType").value;
  const count = (state.bracket.matches || []).length;
  if (!confirm(`建立／重建賽程將清除此賽事的既有對戰與結果（共 ${count} 場），確定繼續？`)) return;
  const btn = $("#bracketBuild");
  btn.disabled = true;
  try {
    const body = { bracket_type: type, seed: state.bracketUi.seed };
    const sizeEl = $("#bracketSize");
    const sizeVal = sizeEl ? Number(sizeEl.value) : 0;
    if (sizeVal >= 2) body.size = sizeVal;
    const res = await api(`/tournaments/${t.id}/bracket/build`, { method: "POST", body });
    await refreshBracketData();
    toast(`賽程已建立：${res.created} 場對戰`, "success");
  } catch (err) {
    toast(err.message, "error");
  } finally {
    btn.disabled = false;
  }
}

async function bracketSchedCanvasSave() {
  const t = state.tournament;
  if (!t) return;
  const tables = $("#schedTables").value.split(",").map((s) => Number(s.trim())).filter(Number.isFinite);
  const slots = $("#schedSlots").value.split(",").map((s) => s.trim()).filter(Boolean);
  if (!tables.length || !slots.length) return toast("桌號與時間段不可為空白", "warning");
  try {
    const res = await api(`/tournaments/${t.id}/schedule`, { method: "PUT", body: { tables, time_slots: slots } });
    state.bracket.schedule = res.schedule;
    bracketReflow();
    toast("排班畫布已儲存", "success");
  } catch (err) {
    toast(err.message, "error");
  }
}

async function bracketSchedSave() {
  const t = state.tournament;
  if (!t || !state.bracketUi) return;
  const updates = [];
  for (const m of state.bracket.matches || []) {
    const cur = state.bracketUi.assignments[m.id];
    const orig = state.bracketUi.origAssign[m.id];
    const same = (cur && orig && cur.table_number === orig.table_number && cur.time_slot === orig.time_slot) || (!cur && !orig);
    if (same) continue;
    updates.push({
      id: m.id,
      round_number: Number(m.round_number),
      table_number: cur && cur.table_number != null ? cur.table_number : null,
      time_slot: cur && cur.time_slot ? cur.time_slot : null,
    });
  }
  if (!updates.length) return toast("沒有需要儲存的排程變更", "info");
  try {
    await api(`/tournaments/${t.id}/matches/schedule`, { method: "PUT", body: { updates } });
    await refreshBracketData();
    toast(`排程已儲存（${updates.length} 場）`, "success");
  } catch (err) {
    toast(err.message, "error");
  }
}

async function refreshBracketData() {
  const d = await api(`/tournaments/${state.detailId}/bracket`, { authed: false });
  state.bracket = d;
  state.bracketUi = bracketMakeUi(d);
  await loadTournament(state.detailId);
  state.bracketsFresh = true;
  renderDetailHead();
  renderPanelOverview();
  renderPanelRegistrations();
  renderPanelLive();
  renderPanelStandings();
  renderPanelBracket();
}

/* 即時對戰自動更新（於詳情頁每 12 秒輪詢） */
let liveTimer = null;
function startLiveAutoRefresh(id) {
  if (liveTimer) clearInterval(liveTimer);
  liveTimer = setInterval(() => {
    if (document.hidden) return;
    if (parseHash().startsWith("tournament/")) {
      api(`/tournaments/${id}/matches`, { authed: false })
        .then((d) => {
          if (!document.hidden) {
            state.matches = d.matches;
            if (state.detailTab === "live") renderPanelLive();
            if (state.detailTab === "standings") renderPanelStandings();
            if (state.detailTab === "bracket" && !(state.bracketUi && state.bracketUi.dirty)) {
              api(`/tournaments/${id}/bracket`, { authed: false })
                .then((bd) => {
                  if (!document.hidden) {
                    state.bracket = bd;
                    state.bracketUi = bracketMakeUi(bd);
                    state.bracketsFresh = true;
                    renderPanelBracket();
                  }
                })
                .catch(() => {});
            }
            renderDetailHead();
          }
        })
        .catch(() => {});
    }
  }, 12000);
}

async function reloadDetail() {
  await loadTournament(state.detailId);
  if (state.detailTab === "bracket" && state.bracket && !(state.bracketUi && state.bracketUi.dirty)) {
    try {
      const d = await api(`/tournaments/${state.detailId}/bracket`, { authed: false });
      state.bracket = d;
      state.bracketUi = bracketMakeUi(d);
    } catch {}
  }
  renderDetailHead();
  renderPanelOverview();
  renderPanelRegistrations();
  renderPanelLive();
  renderPanelStandings();
  renderPanelBracket();
}

/* ------------------------------------------------------------------ */
/* 報名視窗（卡組名稱 + 必填的卡組圖片檔案上傳）                           */
/* ------------------------------------------------------------------ */
function openRegisterModal(t) {
  $("#registerModalTitle").textContent = `報名 — ${t.title}`;
  const cap = t.max_participants ? Number(t.max_participants) : null;
  const reserve = Number(t.reserve_slots) || 0;
  const capInfo = cap ? `名額上限 ${cap} 人${reserve ? `（後備 ${reserve} 人）` : ""}` : (reserve ? `後備名額 ${reserve} 人` : "名額不限");
  $("#registerModalSubtitle").textContent = t.type === "team"
    ? `隊制賽 · 每隊剛好 ${t.max_team_members} 名玩家（您將擔任隊長）。${capInfo}。`
    : t.type === "three_decks"
      ? `三牌組賽制（BO3）· 需提交 3 副不同卡組，各附卡組名稱與圖片。${capInfo}。`
      : `請填寫卡組名稱，並上傳清晰的卡組清單圖片（必需）。${capInfo}。`;
  const form = $("#registerForm");
  form.dataset.tournamentId = t.id;
  form.dataset.type = t.type;

  if (t.type === "individual") {
    form.innerHTML = individualFormHtml();
  } else if (t.type === "three_decks") {
    form.innerHTML = threeDecksFormHtml();
  } else {
    form.innerHTML = teamFormHtml(t.max_team_members);
    initTeamBuilder(t.max_team_members);
  }
  openModal("registerModal");
  initDeckUploads(form);
}

function threeDecksFormHtml() {
  let html = `<p class="muted small" style="margin:0 0 12px;">每位玩家需提交 3 副不同的卡組（BO3 依序使用）。所有卡組名稱與圖片均為必填。</p>`;
  for (let i = 1; i <= 3; i++) {
    html += `
      <div class="registrant">
        <h4>卡組 ${i}</h4>
        <label>卡組名稱
          <input type="text" name="deck_name" data-slot="${i}" required maxlength="100" placeholder="卡組 ${i} 名稱" />
        </label>
        <label>卡組圖片（必填） <span class="field-help">請上傳清晰的卡組清單照片。</span>
          <div class="upload-preview">
            <img class="img-preview img-preview-drop" alt="卡組 ${i} 預覽" />
            <div class="form-stack" style="flex:1;">
              <input type="file" accept="image/*" required />
            </div>
          </div>
        </label>
      </div>`;
  }
  return html + `<button class="btn btn-primary" type="submit">確認報名</button>`;
}

function individualFormHtml() {
  return `
    <label>卡組名稱
      <input type="text" name="deck_name" required maxlength="100" placeholder="例如：紅快攻 v2" />
    </label>
    <label>卡組圖片（必填） <span class="field-help">請上傳清晰的卡組清單照片。</span>
      <div class="upload-preview">
        <img class="img-preview img-preview-drop" id="indPreview" alt="卡組預覽" />
        <div class="form-stack" style="flex:1;">
          <input type="file" accept="image/*" required />
        </div>
      </div>
    </label>
    <button class="btn btn-primary" type="submit">確認報名</button>`;
}

function teamFormHtml(maxMembers) {
  const teammates = maxMembers - 1;
  let html = `
    <label>隊伍名稱
      <input type="text" name="team_name" required minlength="2" maxlength="60" placeholder="例如：青眼白龍軍團" />
    </label>
    <div class="player-fields">
      <h4 style="margin-bottom:10px;">您的卡組（隊長）</h4>
      <label>卡組名稱
        <input type="text" name="deck_name" required maxlength="100" placeholder="您的卡組名稱" />
      </label>
      <label>卡組圖片（必填） <span class="field-help">請上傳清晰的卡組清單照片。</span>
        <div class="upload-preview">
          <img class="img-preview img-preview-drop" alt="預覽" />
          <div class="form-stack" style="flex:1;">
            <input type="file" accept="image/*" required />
          </div>
        </div>
      </label>
    </div>
    <div class="teammate-fields">
      <h4 style="margin-bottom:10px;">隊友的卡組（${teammates}）</h4>
      <div id="teammates"></div>
    </div>
    <button class="btn btn-primary" type="submit">確認報名</button>`;
  for (let i = 0; i < teammates; i++) {
    html += `
      <template data-teammate>
        <div class="registrant">
          <strong class="muted small">隊友 ${i + 1}</strong>
          <label>用戶名稱
            <input type="text" name="username" required placeholder="隊友的用戶名稱" autocomplete="off" />
          </label>
          <label>卡組名稱
            <input type="text" name="deck_name" required maxlength="100" placeholder="隊友的卡組名稱" />
          </label>
          <label>卡組圖片（必填） <span class="field-help">請上傳清晰的卡組清單照片。</span>
            <div class="upload-preview">
              <img class="img-preview img-preview-drop" alt="預覽" />
              <div class="form-stack" style="flex:1;">
                <input type="file" accept="image/*" required />
              </div>
            </div>
          </label>
        </div>
      </template>`;
  }
  return html;
}

function initTeamBuilder(maxMembers) {
  const target = $("#teammates");
  target.innerHTML = "";
  const count = maxMembers - 1;
  $$("template[data-teammate]", $("#registerForm")).forEach((tpl, i) => {
    const node = document.importNode(tpl.content, true);
    node.querySelector(".registrant strong").textContent = `隊友 ${i + 1} / ${count}`;
    target.appendChild(node);
  });
}

function initDeckUploads(root) {
  $$('input[type="file"]', root).forEach((fileInput) => {
    const preview = fileInput.closest(".upload-preview").querySelector(".img-preview");
    fileInput.addEventListener("change", async () => {
      const file = fileInput.files && fileInput.files[0];
      delete fileInput.dataset.uploaded;
      if (!file) { preview.classList.add("img-preview-drop"); preview.removeAttribute("src"); return; }
      preview.src = URL.createObjectURL(file);
      preview.classList.remove("img-preview-drop");
      try {
        const fd = new FormData();
        fd.append("file", file);
        const res = await fetch(`${API}/upload`, { method: "POST", body: fd });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "上傳失敗");
        fileInput.dataset.uploaded = data.url;
        toast("卡組圖片已上傳", "success", 2200);
      } catch (err) {
        toast("圖片上傳失敗：" + err.message, "error");
        delete fileInput.dataset.uploaded;
        preview.classList.add("img-preview-drop");
        preview.removeAttribute("src");
      }
    });
  });
}

/* 從檔案上傳框讀取已上傳的圖片網址；未上傳則回傳空字串 */
function getUploadedUrl(previewEl) {
  const file = previewEl.querySelector('input[type="file"]');
  return file && file.dataset.uploaded ? file.dataset.uploaded : "";
}

$("#registerForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const form = e.target;
  const tid = Number(form.dataset.tournamentId);
  const type = form.dataset.type;
  const btn = form.querySelector('button[type="submit"]');
  btn.disabled = true;

  try {
    if (type === "individual") {
      const deck_name = form.querySelector('[name="deck_name"]').value.trim();
      if (!deck_name) throw new Error("請填寫卡組名稱");
      const deck_image_url = getUploadedUrl(form.querySelector(".upload-preview"));
      if (!deck_image_url) throw new Error("請先上傳您的卡組圖片（必填）");
      await api(`/tournaments/${tid}/register`, { method: "POST", body: { deck_name, deck_image_url } });
      toast("報名成功！祝你好運！", "success");
    } else if (type === "three_decks") {
      const sections = $$(".registrant", form);
      if (sections.length !== 3) throw new Error("三牌組賽制需提交恰好 3 副卡組");
      const decks = sections.map((sec) => ({
        deck_name: sec.querySelector('[name="deck_name"]').value.trim(),
        deck_image_url: getUploadedUrl(sec.querySelector(".upload-preview")),
      }));
      for (let i = 0; i < decks.length; i++) {
        if (!decks[i].deck_name) throw new Error(`卡組 ${i + 1} 的名稱必填`);
        if (!decks[i].deck_image_url) throw new Error(`卡組 ${i + 1} 需上傳卡組圖片（必填）`);
      }
      if (new Set(decks.map((d) => d.deck_name.toLowerCase())).size !== 3) throw new Error("三副卡組名稱需不同");
      await api(`/tournaments/${tid}/register`, { method: "POST", body: { decks } });
      toast("報名成功！已提交 3 副卡組", "success");
    } else {
      const team_name = form.querySelector('[name="team_name"]').value.trim();
      if (!team_name) throw new Error("請填寫隊伍名稱");
      const deck_name = form.querySelector('.player-fields [name="deck_name"]').value.trim();
      if (!deck_name) throw new Error("請填寫您的卡組名稱");
      const deck_image_url = getUploadedUrl(form.querySelector(".player-fields .upload-preview"));
      if (!deck_image_url) throw new Error("請先上傳您的卡組圖片（必填）");
      const members = $$(".registrant", form).map((r) => ({
        username: r.querySelector('[name="username"]').value.trim(),
        deck_name: r.querySelector('[name="deck_name"]').value.trim(),
        deck_image_url: getUploadedUrl(r.querySelector(".upload-preview")),
      }));
      for (const m of members) {
        if (!m.username) throw new Error("請填寫每位隊友的用戶名稱");
        if (!m.deck_name) throw new Error(`隊友「${m.username}」的卡組名稱必填`);
        if (!m.deck_image_url) throw new Error(`隊友「${m.username}」需上傳卡組圖片（必填）`);
      }
      await api(`/tournaments/${tid}/register`, { method: "POST", body: { team_name, deck_name, deck_image_url, members } });
      toast(`隊伍「${team_name}」報名成功！`, "success");
    }
    closeModal("registerModal");
    form.reset();
    await reloadDetail();
  } catch (err) {
    toast(err.message, "error");
  } finally {
    btn.disabled = false;
  }
});

/* ------------------------------------------------------------------ */
/* 榮譽榜                                                               */
/* ------------------------------------------------------------------ */
async function renderLeaderboard() {
  $("#leaderboardSection").classList.remove("hidden");
  const body = $("#leaderboardBody");
  body.innerHTML = `<div class="loading"><div class="spinner"></div></div>`;
  try {
    const data = await api("/leaderboard", { authed: false });
    const ranked = withTies(data.leaderboard, (p) => `${p.wins}:${p.played}`);
    body.innerHTML = `<table>
      <thead><tr><th>#</th><th>玩家</th><th>勝場</th><th>敗場</th><th>已賽局數</th><th></th></tr></thead>
      <tbody>
        ${ranked.map((p) => `
          <tr>
            <td>${p.rank}</td>
            <td><strong>${escapeHtml(p.username)}</strong></td>
            <td>${Number(p.wins) || 0}</td>
            <td>${Math.max(Number(p.played) - Number(p.wins), 0)}</td>
            <td>${p.played}</td>
            <td><button class="btn btn-ghost btn-sm" data-user="${p.id}">查看資料 →</button></td>
          </tr>`).join("") ||
          `<tr><td colspan="6" class="muted center">尚無玩家。</td></tr>`}
      </tbody>
    </table>`;
    $$("[data-user]", body).forEach((b) => b.addEventListener("click", () => viewProfile(Number(b.dataset.user))));
  } catch (err) {
    body.innerHTML = `<p class="muted center">無法載入榮譽榜。</p>`;
  }
}

function viewProfile(id) {
  state.viewUserId = id;
  navigateByHash("#/profile");
}

/* ------------------------------------------------------------------ */
/* 名人堂                                                               */
/* ------------------------------------------------------------------ */
async function renderHallOfFame() {
  $("#hofSection").classList.remove("hidden");
  const list = $("#hofList");
  const empty = $("#hofEmpty");
  list.innerHTML = `<div class="loading"><div class="spinner"></div></div>`;
  empty.classList.add("hidden");
  try {
    const data = await api("/hall-of-fame", { authed: false });
    if (!data.results.length) {
      empty.classList.remove("hidden");
      list.innerHTML = "";
      return;
    }
    list.innerHTML = data.results.map((r) => {
      const t = r.tournament;
      const stand = r.standings;
      const winners = [0, 1, 2].map((idx) => stand[idx]).filter(Boolean);
      return `
        <div class="card hoftour">
          <h3 style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            ${escapeHtml(t.title)}
            <span class="badge badge-status-completed">已結束</span>
            <span class="badge badge-type">${escapeHtml(typeLabel[t.type] || t.type)}</span>
          </h3>
          ${winners.length ? podiumHtml(winners) : '<p class="muted small">尚未決出冠軍。</p>'}
        </div>`;
    }).join("");
    $$(".podium-deck img").forEach((img) => {
      img.addEventListener("click", () => deckPreview(img.alt, img.src));
    });
  } catch (err) {
    list.innerHTML = `<p class="muted center">無法載入名人堂。</p>`;
  }
}

function podiumHtml(winners) {
  const rankCls = ["podium-1", "podium-2", "podium-3"];
  return `<div class="podium">
    ${winners.map((w, i) => `
      <div class="${rankCls[i]}">
        <div class="podium-rank">#${i + 1}</div>
        ${w.deck_image_url ? `<div class="podium-deck"><img src="${escapeHtml(w.deck_image_url)}" alt="${escapeHtml(w.deck_name || w.team_name || w.username || "獲勝者")}" loading="lazy" /></div>` : ""}
        <div class="podium-name">${escapeHtml(w.username || w.team_name || "—")}</div>
        <div class="muted small">${escapeHtml(w.deck_name || "")}</div>
      </div>`).join("")}
  </div>`;
}

/* ------------------------------------------------------------------ */
/* 個人資料                                                             */
/* ------------------------------------------------------------------ */
async function renderProfile() {
  $("#profileSection").classList.remove("hidden");
  const card = $("#profileCard");
  const stats = $("#profileStats");

  if (!state.token) {
    card.innerHTML = `<div class="empty-state"><p><button class="btn btn-primary" id="profileLoginBtn">登入</button> 後即可查看個人資料。</p></div>`;
    $("#profileLoginBtn")?.addEventListener("click", () => { openModal("authModal"); });
    $("#profileMatches").innerHTML = "";
    $("#profileTournaments").innerHTML = "";
    $("#profileDisqualified").classList.add("hidden");
    $("#profileSecurity").classList.add("hidden");
    return;
  }
  card.innerHTML = `<div class="loading"><div class="spinner"></div></div>`;
  stats.innerHTML = "";

  const id = state.viewUserId || state.user.id;
  try {
    const data = await api(`/users/${id}`, { authed: false });
    const u = data.user;
    const mine = !state.viewUserId || state.viewUserId === state.user.id;
    $("#profileSecurity").classList.toggle("hidden", !mine);
    card.innerHTML = `
      <h3>${escapeHtml(u.username)}</h3>
      <p class="muted small">加入於 ${escapeHtml((u.created_at || "").slice(0, 10))}</p>
    `;

    stats.innerHTML = `
      <h3>戰績</h3>
      <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(96px,1fr));">
        <div class="record record-wins"><span class="record-num">${Number(data.stats.wins) || 0}</span><span class="record-label">勝場</span></div>
        <div class="record record-losses"><span class="record-num">${Number(data.stats.losses) || 0}</span><span class="record-label">敗場</span></div>
        <div class="record record-games"><span class="record-num">${(Number(data.stats.wins) || 0) + (Number(data.stats.losses) || 0)}</span><span class="record-label">總場次</span></div>
      </div>`;

    const matchesEl = $("#profileMatches");
    const tEmpty = $("#profileMatchesEmpty");
    if (data.matches.length) {
      tEmpty.classList.add("hidden");
      matchesEl.innerHTML = `<table>
        <thead><tr><th>預辦賽事</th><th>輪次</th><th>對手</th><th>結果</th></tr></thead>
        <tbody>
          ${data.matches.map((m) => {
            const opp = m.player_1_name === u.username ? m.player_2_name : m.player_1_name;
            const won = m.winner_id === u.id || (m.winner_team_id && (m.player_1_id === u.id || m.player_2_id === u.id));
            const result = m.status !== "completed" ? '<span class="badge badge-type">待定</span>' : (won ? '<span class="badge badge-status-completed">勝</span>' : '<span class="badge badge-status-in_progress">負</span>');
            return `<tr>
              <td>${escapeHtml(m.tournament_title || "—")}</td>
              <td>${escapeHtml(m.round_number ?? "")}</td>
              <td>${escapeHtml(opp || "—")}</td>
              <td>${result}</td>
            </tr>`;
          }).join("")}
        </tbody></table>`;
    } else {
      matchesEl.innerHTML = "";
      tEmpty.classList.remove("hidden");
    }

    const trn = $("#profileTournaments");
    const trnEmpty = $("#profileTournamentsEmpty");
    if (data.tournaments.length) {
      trnEmpty.classList.add("hidden");
      trn.innerHTML = `<table>
        <thead><tr><th>預辦賽事</th><th>狀態</th><th>賽制</th><th>隊伍</th></tr></thead>
        <tbody>
          ${data.tournaments.map((t) => {
            const regBadge = t.registration_status === "disqualified"
              ? `<span class="badge badge-status-disqualified" title="${escapeHtml(t.kicked_reason || "")}">已剔除：${escapeHtml(t.kicked_reason || "無原因")}</span>`
              : `<span class="badge badge-status-${escapeHtml(t.status)}">${statusLabel[t.status] || t.status}</span>`;
            return `
            <tr>
              <td><a href="#/tournament/${t.id}">${escapeHtml(t.title)}</a></td>
              <td>${regBadge}</td>
              <td>${escapeHtml(typeLabel[t.type] || t.type)}</td>
              <td>${escapeHtml(t.team_name || "—")}</td>
            </tr>`;
          }).join("")}
        </tbody></table>`;
    } else {
      trn.innerHTML = "";
      trnEmpty.classList.remove("hidden");
    }

    const dqCard = $("#profileDisqualified");
    const dqBody = $("#profileDisqualifiedBody");
    const dqs = data.disqualifications || [];
    if (dqs.length) {
      dqCard.classList.remove("hidden");
      dqBody.innerHTML = `<table>
        <thead><tr><th>預辦賽事</th><th>隊伍</th><th>原因</th><th>日期</th></tr></thead>
        <tbody>
          ${dqs.map((x) => `
            <tr>
              <td>${escapeHtml(x.tournament_title)}</td>
              <td>${escapeHtml(x.team_name || "—")}</td>
              <td><span class="badge badge-status-disqualified">${escapeHtml(x.kicked_reason || "—")}</span></td>
              <td class="muted">${escapeHtml((x.registered_at || "").slice(0, 10))}</td>
            </tr>`).join("")}
        </tbody></table>`;
    } else {
      dqCard.classList.add("hidden");
      dqBody.innerHTML = "";
    }
  } catch (err) {
    card.innerHTML = `<p class="muted">無法載入個人資料。</p>`;
  }
}

/* ------------------------------------------------------------------ */
/* 管理後台                                                             */
/* ------------------------------------------------------------------ */
async function renderAdmin() {
  const section = $("#adminSection");
  if (!isAdmin()) {
    section.classList.remove("hidden");
    $("#adminContent").classList.add("hidden");
    $("#adminDenied").classList.remove("hidden");
    return;
  }
  section.classList.remove("hidden");
  $("#adminContent").classList.remove("hidden");
  $("#adminDenied").classList.add("hidden");

  const statusForm = $("#adminStatusForm");
  const drawForm = $("#adminDrawForm");
  const matchForm = $("#adminMatchForm");
  const all = (await api("/tournaments", { authed: false })).tournaments;
  const active = all.filter((t) => t.status === "in_progress");

  statusForm.innerHTML = `
    <label>選擇預辦賽事
      <select id="adminStatusSelect">${all.map((t) => `<option value="${t.id}">${escapeHtml(t.title)}（${statusLabel[t.status]}）</option>`).join("")}</select>
    </label>
    <label>設定狀態
      <select id="adminStatusNext">
        <option value="upcoming">即將開始</option>
        <option value="registration">開放報名</option>
        <option value="in_progress">進行中</option>
        <option value="completed">已結束</option>
      </select>
    </label>
    <button class="btn btn-outline" id="adminStatusApply">套用狀態</button>`;

  drawForm.innerHTML = `
    <label>選擇要進行配對的預辦賽事
      <select id="adminDrawSelect">
        ${active.length ? active.map((t) => `<option value="${t.id}">${escapeHtml(t.title)}（${statusLabel[t.status]}）</option>`).join("") : '<option value="">目前沒有可配對的預辦賽事</option>'}
      </select>
    </label>
    <button class="btn btn-primary" id="adminDrawApply" ${active.length ? "" : "disabled"}>執行抽籤</button>`;

  matchForm.innerHTML = `
    <label>預辦賽事
      <select id="adminMatchSelect">${all.map((t) => `<option value="${t.id}">${escapeHtml(t.title)}</option>`).join("")}</select>
    </label>
    <label>輪次
      <input type="number" id="adminMatchRound" min="1" value="1" />
    </label>
    <div class="form-row">
      <label>玩家 1（用戶編號）
        <input type="number" id="adminMatchP1" placeholder="用戶編號" />
      </label>
      <label>玩家 2（用戶編號）
        <input type="number" id="adminMatchP2" placeholder="用戶編號" />
      </label>
    </div>
    <label>先手玩家
      <input type="number" id="adminMatchFirst" placeholder="誰先攻（用戶編號）" />
    </label>
    <button class="btn btn-outline" id="adminMatchAdd">手動建立對戰</button>`;

  $("#adminStatusApply").addEventListener("click", async () => {
    const id = Number($("#adminStatusSelect").value);
    const status = $("#adminStatusNext").value;
    if (!id) return toast("請選擇預辦賽事", "warning");
    try {
      await api(`/tournaments/${id}`, { method: "PATCH", body: { status } });
      toast(`狀態已變更為「${statusLabel[status]}」`, "success");
      await refreshTournamentData();
      renderAdmin();
    } catch (err) { toast(err.message, "error"); }
  });
  $("#adminDrawApply").addEventListener("click", async () => {
    const id = Number($("#adminDrawSelect").value);
    if (!id) return toast("請選擇預辦賽事", "warning");
    if (!confirm("確定要建立新一輪的隨機對戰組合嗎？")) return;
    try {
      const res = await api(`/tournaments/${id}/draw`, { method: "POST", body: {} });
      toast(`第 ${res.round} 輪已完成：共建立 ${res.matches.length} 場對戰`, "success");
      await refreshTournamentData();
    } catch (err) { toast(err.message, "error"); }
  });
  $("#adminMatchAdd").addEventListener("click", async () => {
    const tid = Number($("#adminMatchSelect").value);
    const round_number = Number($("#adminMatchRound").value) || 1;
    const player_1_id = Number($("#adminMatchP1").value) || null;
    const player_2_id = Number($("#adminMatchP2").value) || null;
    const first_player_id = Number($("#adminMatchFirst").value) || null;
    if (!tid || !player_1_id || !player_2_id) return toast("預辦賽事、玩家 1 與玩家 2 皆為必填", "warning");
    try {
      await api(`/tournaments/${tid}/matches`, { method: "POST", body: { round_number, player_1_id, player_2_id, first_player_id } });
      toast("對戰已建立", "success");
    } catch (err) { toast(err.message, "error"); }
  });
}

function renderAdminIfAdmin() {
  if (isAdmin()) renderAdmin();
}

/* ------------------------------------------------------------------ */
/* 受保護的會員資料庫（需管理員專用 PIN）                                */
/* ------------------------------------------------------------------ */
function renderMemberDirectory(members) {
  const body = $("#memberDirectoryBody");
  if (!members.length) {
    body.innerHTML = `<p class="muted small">尚無任何會員。</p>`;
    return;
  }
  body.innerHTML = `<div class="table-wrap"><table>
    <thead><tr><th>ID</th><th>用戶名稱</th><th>會員ID</th><th>角色</th><th>報名數</th><th>勝場</th><th>局數</th><th>剔除次數</th><th>加入日期</th><th>操作</th></tr></thead>
    <tbody>
      ${members.map((m) => `<tr>
        <td>${m.id}</td>
        <td><strong>${escapeHtml(m.username)}</strong></td>
        <td>${escapeHtml(m.member_id)}</td>
        <td>${m.role === "admin" ? '<span class="badge badge-type">管理員</span>' : "玩家"}</td>
        <td>${Number(m.active_entries) || 0}</td>
        <td>${Number(m.wins) || 0}</td>
        <td>${Number(m.games) || 0}</td>
        <td>${Number(m.disqualified_entries) || 0}</td>
        <td class="muted">${escapeHtml((m.created_at || "").slice(0, 10))}</td>
        <td><button class="btn btn-outline btn-sm" data-edit-user="${m.id}">編輯</button></td>
      </tr>`).join("")}
    </tbody></table></div>`;
  $$("[data-edit-user]", body).forEach((b) => b.addEventListener("click", () => openEditUserModal(Number(b.dataset.editUser))));
}

let directoryMembers = [];
let directoryPinUsed = "";

function openEditUserModal(id) {
  const m = directoryMembers.find((x) => Number(x.id) === id);
  if (!m) return;
  showGeneric(`
    <h2>編輯會員 — ${escapeHtml(m.username)}</h2>
    <p class="muted small">用戶名稱 ${escapeHtml(m.member_id)} · 可在此變更用戶名稱或重設密碼。</p>
    <div class="form-stack">
      <label>用戶名稱
        <input id="editUsername" type="text" value="${escapeHtml(m.username)}" minlength="3" maxlength="30" pattern="[a-zA-Z0-9_]+" required autocomplete="off" />
      </label>
      <label>新密碼（留空則不變更）
        <input id="editPassword" type="password" minlength="8" maxlength="72" autocomplete="new-password" placeholder="至少 8 個字元" />
      </label>
      <button class="btn btn-primary" id="editUserSave">儲存變更</button>
      <button class="btn btn-ghost" data-close-modal>取消</button>
    </div>`);
  openModal("genericModal");
  $("#editUserSave").addEventListener("click", async () => {
    const username = $("#editUsername").value.trim();
    const password = $("#editPassword").value;
    if (!username) return toast("請填寫用戶名稱", "warning");
    const btn = $("#editUserSave");
    btn.disabled = true;
    try {
      const body = { username };
      if (password) body.password = password;
      const res = await api(`/admin/users/${id}`, { method: "PATCH", body });
      toast(res.message || "用戶資料已更新", "success");
      closeModal("genericModal");
      if (directoryPinUsed) await unlockDirectory(directoryPinUsed);
    } catch (err) {
      toast(err.message, "error");
      btn.disabled = false;
    }
  });
}

async function unlockDirectory(pin) {
  const res = await api("/admin/members", { method: "POST", body: { pin } });
  directoryMembers = res.members;
  directoryPinUsed = pin;
  renderMemberDirectory(res.members);
  $("#directoryLock").classList.remove("hidden");
}

$("#directoryUnlock").addEventListener("click", async () => {
  const pin = $("#directoryPin").value.trim();
  if (!pin) return toast("請輸入會員資料庫 PIN", "warning");
  const btn = $("#directoryUnlock");
  btn.disabled = true;
  try {
    await unlockDirectory(pin);
    toast("已解鎖會員資料庫", "success", 2600);
  } catch (err) {
    toast(err.message, "error");
  } finally {
    btn.disabled = false;
  }
});
$("#directoryLock").addEventListener("click", () => {
  $("#memberDirectoryBody").innerHTML = `<p class="muted small">已鎖定。</p>`;
  $("#directoryLock").classList.add("hidden");
  $("#directoryPin").value = "";
  directoryPinUsed = "";
});

/* ------------------------------------------------------------------ */
/* 建立預辦賽事表單（動態欄位：隊制／個人、上限與後備開關）                */
/* ------------------------------------------------------------------ */
function switchBlock({ idBase, label, inputLabel, placeholder, min, value }) {
  const has = value != null && value !== "";
  return `
    <label class="switch-label">
      <span class="switch-text">${label}</span>
      <span class="switch">
        <input type="checkbox" id="${idBase}Switch" data-reveal="#${idBase}Wrap" ${has ? "checked" : ""} />
        <span class="switch-track"></span><span class="switch-thumb"></span>
      </span>
    </label>
    <div class="switch-reveal" id="${idBase}Wrap" ${has ? "" : "hidden"}>
      <label>${inputLabel}
        <input type="number" id="${idBase}Num" min="${min}" max="100000" value="${has ? escapeHtml(value) : ""}" placeholder="${placeholder}" />
      </label>
    </div>`;
}

function tournamentFieldsHtml(prefix, values = {}) {
  const type = values.type || "individual";
  const team = type === "team";
  const maxTeam = values.max_team_members != null && values.max_team_members !== "" ? Number(values.max_team_members) : 3;
  const cap = values.max_participants != null && values.max_participants !== "" ? Number(values.max_participants) : null;
  const reserve = values.reserve_slots != null && values.reserve_slots !== "" ? Number(values.reserve_slots) : 0;

  return `
    <div class="form-group" id="${prefix}GroupTeam" data-role="team" ${team ? "" : "hidden"}>
      <label>每隊人數 <span class="field-help">（含隊長）</span>
        <input type="number" id="${prefix}MaxTeam" min="2" max="10" value="${maxTeam}" required />
      </label>
      ${switchBlock({ idBase: `${prefix}CapT`, label: "限制隊伍數量", inputLabel: "隊伍數量上限", placeholder: "例如：16", min: 1, value: team ? cap : null })}
      ${switchBlock({ idBase: `${prefix}ResT`, label: "後備隊伍名額", inputLabel: "後備隊伍名額", placeholder: "例如：4", min: 0, value: team ? (reserve || null) : null })}
    </div>
    <div class="form-group" id="${prefix}GroupSolo" data-role="solo" ${team ? "hidden" : ""}>
      ${switchBlock({ idBase: `${prefix}CapS`, label: "限制參賽人數", inputLabel: "參賽人數上限", placeholder: "例如：16", min: 1, value: !team ? cap : null })}
      ${switchBlock({ idBase: `${prefix}ResS`, label: "後備個人名額", inputLabel: "後備個人名額", placeholder: "例如：4", min: 0, value: !team ? (reserve || null) : null })}
    </div>`;
}

/* 讓每個開關控制其名額輸入框的顯示／隱藏 */
function bindSwitchReveals(root) {
  $$("[data-reveal]", root).forEach((cb) => {
    const target = $(cb.dataset.reveal, root);
    if (!target) return;
    const sync = () => { target.hidden = !cb.checked; };
    cb.addEventListener("change", sync);
    sync();
  });
}

function renderCreateFields() {
  const fields = $("#createTournamentFields");
  const team = $("#createTType").value === "team";
  fields.innerHTML = tournamentFieldsHtml("create", { type: team ? "team" : "individual", max_team_members: 3 });
  bindSwitchReveals(fields);
}

$("#createTType").addEventListener("change", renderCreateFields);
renderCreateFields();

$("#createTournamentForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  const team = $("#createTType").value === "team";
  const body = {
    title: data.title,
    type: $("#createTType").value,
    max_team_members: 1,
    max_participants: undefined,
    reserve_slots: 0,
    show_decks_publicly: data.show_decks_publicly === "1",
    status: data.status,
  };
  if (team) {
    const mt = Number($("#createMaxTeam").value);
    if (!Number.isFinite(mt) || mt < 2) return toast("請填寫每隊人數（至少 2 人）", "warning");
    body.max_team_members = mt;
  }
  const addNum = (base, min, key, label) => {
    if (!$(`#${base}Switch`).checked) return true;
    const v = Number($(`#${base}Num`).value);
    if (!Number.isFinite(v) || v < min) { toast(`請填寫有效的${label}`, "warning"); return false; }
    body[key] = v;
    return true;
  };
  const cb = team ? "createCapT" : "createCapS";
  const rb = team ? "createResT" : "createResS";
  if (!addNum(cb, 1, "max_participants", "名額上限")) return;
  if (!addNum(rb, 0, "reserve_slots", "後備名額")) return;

  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true;
  try {
    await api("/tournaments", { method: "POST", body });
    toast(`預辦賽事「${data.title}」已建立`, "success");
    e.target.reset();
    renderCreateFields();
    await refreshTournamentData();
  } catch (err) {
    toast(err.message, "error");
  } finally {
    btn.disabled = false;
  }
});

/* ------------------------------------------------------------------ */
/* 管理員建立帳號                                                       */
/* ------------------------------------------------------------------ */
$("#createUserForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true;
  try {
    const res = await api("/admin/users", { method: "POST", body: data });
    toast(`帳號已建立：${res.user.username}（${res.user.member_id}）`, "success", 4200);
    e.target.reset();
  } catch (err) {
    toast(err.message, "error");
  } finally {
    btn.disabled = false;
  }
});

$("#changePasswordForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true;
  try {
    const res = await api("/user/change-password", { method: "POST", body: data });
    toast(res.message || "密碼已更新", "success");
    e.target.reset();
  } catch (err) {
    toast(err.message, "error");
  } finally {
    btn.disabled = false;
  }
});

$("#changePinForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.target));
  const btn = e.target.querySelector('button[type="submit"]');
  btn.disabled = true;
  try {
    const res = await api("/admin/change-pin", { method: "POST", body: data });
    toast(res.message || "會員資料庫 PIN 已更新", "success");
    e.target.reset();
  } catch (err) {
    toast(err.message, "error");
  } finally {
    btn.disabled = false;
  }
});

/* ------------------------------------------------------------------ */
/* 導覽列與其他綁定                                                     */
/* ------------------------------------------------------------------ */
$("#navToggle").addEventListener("click", () => {
  const nav = $("#mainNav");
  const open = nav.classList.toggle("open");
  $("#navToggle").setAttribute("aria-expanded", String(open));
});
$$("[data-nav='tournaments']").forEach((a) => a.addEventListener("click", () => { $("#heroSection").classList.remove("hidden"); }));
$$("[data-goto-tournaments]").forEach((b) => b.addEventListener("click", () => navigateByHash("#/tournaments")));
$$("[data-goto-hof]").forEach((b) => b.addEventListener("click", () => navigateByHash("#/hof")));
$$("[data-goto-profile]").forEach((b) => b.addEventListener("click", () => { state.viewUserId = null; navigateByHash("#/profile"); }));
$$("[data-nav='profile']").forEach((a) => a.addEventListener("click", () => { state.viewUserId = null; }));

$("#btnBackTournaments").addEventListener("click", () => navigateByHash("#/tournaments"));

/* ------------------------------------------------------------------ */
/* 啟動                                                                 */
/* ------------------------------------------------------------------ */
renderAuthUI();
route();
refreshTournamentData();
setInterval(() => {
  if (document.hidden) return;
  if (parseHash() === "tournaments" || parseHash() === "") refreshTournamentData();
}, 20000);