// Spruced List (sprucedlist.online) — app.js
// GitHub Pages + Firebase (Auth + Firestore). Private lists per user, shared lists by email.

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword,
  signOut, GoogleAuthProvider, signInWithPopup, sendPasswordResetEmail, sendEmailVerification
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore, collection, doc, addDoc, setDoc, updateDoc, deleteDoc, getDocs,
  onSnapshot, query, where
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const VERSION = "1.0.0";
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

/* =========================================================
   Helpers
   ========================================================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : "";
const pad = n => String(n).padStart(2, "0");
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStr = () => ymd(new Date());
const PRIORITIES = ["low", "medium", "high"];   // desktop app: 0 = Low, 1 = Medium, 2 = High
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === "x" ? r : (r & 3 | 8)).toString(16); }));
function isoLocal(ms) {
  if (ms == null || ms === "") return null;
  const d = new Date(ms); if (isNaN(d)) return null;
  const off = -d.getTimezoneOffset(), a = Math.abs(off);
  return `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, "0")}${off >= 0 ? "+" : "-"}${pad(a / 60 | 0)}:${pad(a % 60)}`;
}
function fmtNum(n, decimals) { n = Number(n) || 0; return decimals ? String(Math.round(n * 100) / 100) : String(Math.round(n)); }
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function fmtDue(s) {
  const [y, m, d] = s.split("-").map(Number);
  if (!y || !m || !d) return s;
  const t = todayStr();
  if (s === t) return "today";
  const tm = new Date(); tm.setDate(tm.getDate() + 1);
  if (s === ymd(tm)) return "tomorrow";
  return `${MONTHS[m - 1]} ${d}${y !== new Date().getFullYear() ? ", " + y : ""}`;
}
function fmtDateTime(ms) {
  const d = new Date(ms);
  if (isNaN(d)) return "";
  let h = d.getHours(); const ap = h >= 12 ? "PM" : "AM"; h = h % 12 || 12;
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${h}:${pad(d.getMinutes())} ${ap}`;
}
function safeName(s) { return (s || "listflow").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_") || "listflow"; }
function download(name, text, mime = "application/json") {
  const blob = new Blob([text], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
const pinSvg = `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M16 3l5 5-3 1-4 4 1 5-2 2-4-4-5 5-1-1 5-5-4-4 2-2 5 1 4-4z"/></svg>`;
const shareSvg = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.5 3.3-5.5 6.5-5.5s5.9 2 6.5 5.5"/><circle cx="17" cy="9" r="2.5"/><path d="M17.5 14.5c2.2.3 3.6 2 4 4.5"/></svg>`;

/* =========================================================
   State
   ========================================================= */
const DEFAULT_SETTINGS = {
  defaultPriority: "medium",
  showSolved: false,
  showPriorityLabels: true,
  notifyCompleted: false,
  dailySummary: false,
  autoSolveCounters: true,
  confetti: true,
};
const S = {
  user: null, email: "",
  myLists: new Map(), sharedLists: new Map(),
  tasks: new Map(),          // listId -> Map(taskId -> task)
  taskUnsubs: new Map(),     // listId -> unsubscribe
  unsubs: [],
  settings: { ...DEFAULT_SETTINGS },
  view: { type: "today" },
  filter: "unsolved", search: "",
  firedLocal: new Set(),
  loaded: new Set(),
  retries: new Map(),
  sharedSubscribed: false,
};
const listById = id => S.myLists.get(id) || S.sharedLists.get(id);
const isOwner = l => !!l && l.ownerId === S.user?.uid;
const canEdit = l => !!l && (isOwner(l) || (l.roles || {})[S.email] === "edit");
const tasksOf = id => [...(S.tasks.get(id)?.values() || [])];
const listCol = () => collection(db, "lists");
const taskCol = lid => collection(db, "lists", lid, "tasks");
const imgCol = lid => collection(db, "lists", lid, "images");
const sortLists = m => [...m.values()].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
const sortTasks = arr => arr.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (a.createdAt || 0) - (b.createdAt || 0));
const allAccessibleLists = () => [...sortLists(S.myLists), ...sortLists(S.sharedLists)];

/* =========================================================
   Toasts, notifications, confetti
   ========================================================= */
function toast(msg, opts = {}) {
  const t = document.createElement("div");
  t.className = "toast" + (opts.error ? " err" : "") + (opts.onClick ? " click" : "");
  t.textContent = msg;
  if (opts.onClick) t.onclick = () => { opts.onClick(); t.remove(); };
  $("#toasts").appendChild(t);
  setTimeout(() => t.remove(), opts.ms || 4000);
}
function fail(e, what = "Something went wrong") {
  console.error(e);
  const code = e?.code || "";
  toast(code === "permission-denied" ? `${what}: you don't have permission.` : `${what}${e?.message ? ": " + e.message : ""}`, { error: true, ms: 6000 });
}
function notify(title, body, onClick) {
  toast(`${title}${body ? " — " + body : ""}`, { onClick, ms: 8000 });
  if ("Notification" in window && Notification.permission === "granted") {
    try {
      const n = new Notification(title, { body });
      n.onclick = () => { window.focus(); onClick && onClick(); n.close(); };
    } catch (_) { /* some mobile browsers only allow service-worker notifications */ }
  }
}
function confetti() {
  if (!S.settings.confetti) return;
  const c = $("#confetti"), ctx = c.getContext("2d");
  c.width = innerWidth; c.height = innerHeight;
  const colors = ["#4f8ff7", "#22c55e", "#f59e0b", "#ef4444", "#a855f7", "#ec4899", "#facc15"];
  const ps = Array.from({ length: 170 }, () => ({
    x: innerWidth / 2 + (Math.random() - .5) * 240, y: innerHeight * .4,
    vx: (Math.random() - .5) * 16, vy: -Math.random() * 15 - 5,
    r: Math.random() * 7 + 5, c: colors[Math.random() * colors.length | 0],
    rot: Math.random() * 6, vr: (Math.random() - .5) * .35,
  }));
  const start = performance.now(), dur = 2600;
  (function frame(t) {
    const el = t - start;
    ctx.clearRect(0, 0, c.width, c.height);
    for (const p of ps) {
      p.vy += .38; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.globalAlpha = Math.max(0, 1 - el / dur); ctx.fillStyle = p.c;
      ctx.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); ctx.restore();
    }
    if (el < dur) requestAnimationFrame(frame); else ctx.clearRect(0, 0, c.width, c.height);
  })(start);
}

/* =========================================================
   Modals & menus
   ========================================================= */
function openModal(html, { cls = "", onRequestClose } = {}) {
  closeMenu();
  const wrap = document.createElement("div");
  wrap.className = "modal-backdrop";
  wrap.innerHTML = `<div class="modal ${cls}">${html}</div>`;
  $("#modal-root").appendChild(wrap);
  const el = wrap.querySelector(".modal");
  const close = () => { wrap.remove(); document.removeEventListener("keydown", kd, true); };
  const req = () => onRequestClose ? onRequestClose() : close();
  const kd = e => {
    if (e.key === "Escape" && $("#modal-root").lastElementChild === wrap) { e.stopPropagation(); req(); }
  };
  document.addEventListener("keydown", kd, true);
  let downOnBackdrop = false;
  wrap.addEventListener("mousedown", e => { downOnBackdrop = e.target === wrap; });
  wrap.addEventListener("click", e => { if (e.target === wrap && downOnBackdrop) req(); });
  return { el, close };
}
function promptModal(title, value = "", ok = "Save", placeholder = "") {
  return new Promise(res => {
    const m = openModal(`<div class="modal-pad"><h2>${esc(title)}</h2>
      <input class="field" id="pm-in" value="${esc(value)}" placeholder="${esc(placeholder)}" maxlength="120">
      <div class="modal-actions"><button class="btn" id="pm-c">Cancel</button><button class="btn primary" id="pm-ok">${esc(ok)}</button></div></div>`,
      { onRequestClose: () => { m.close(); res(null); } });
    const inp = $("#pm-in", m.el);
    setTimeout(() => { inp.focus(); inp.select(); }, 30);
    const done = () => { const v = inp.value.trim(); if (!v) { inp.focus(); return; } m.close(); res(v); };
    $("#pm-ok", m.el).onclick = done;
    $("#pm-c", m.el).onclick = () => { m.close(); res(null); };
    inp.onkeydown = e => { if (e.key === "Enter") done(); };
  });
}
function choiceModal(title, msg, buttons) {
  // buttons: [{label, value, cls}]
  return new Promise(res => {
    const m = openModal(`<div class="modal-pad"><h2>${esc(title)}</h2><p>${msg}</p>
      <div class="modal-actions">${buttons.map((b, i) => `<button class="btn ${b.cls || ""}" data-i="${i}">${esc(b.label)}</button>`).join("")}</div></div>`,
      { onRequestClose: () => { m.close(); res(null); } });
    $$("[data-i]", m.el).forEach(b => b.onclick = () => { m.close(); res(buttons[+b.dataset.i].value); });
  });
}
const confirmModal = (title, msg, ok = "Delete", cls = "danger-solid") =>
  choiceModal(title, msg, [{ label: "Cancel", value: false }, { label: ok, value: true, cls }]);

let menuEl = null;
function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; document.removeEventListener("mousedown", menuOutside, true); } }
function menuOutside(e) { if (menuEl && !menuEl.contains(e.target)) closeMenu(); }
function showMenu(anchor, items) {
  closeMenu();
  const m = document.createElement("div");
  m.className = "menu";
  m.innerHTML = items.map((it, i) => it === "-" ? `<div class="menu-sep"></div>` :
    `<button data-i="${i}" class="${it.danger ? "danger" : ""}">${esc(it.label)}</button>`).join("");
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  let top = r.bottom + 4, left = r.right - m.offsetWidth;
  if (top + m.offsetHeight > innerHeight - 8) top = r.top - m.offsetHeight - 4;
  m.style.top = Math.max(8, top) + "px"; m.style.left = Math.max(8, left) + "px";
  m.addEventListener("click", e => {
    const b = e.target.closest("button[data-i]"); if (!b) return;
    closeMenu(); items[+b.dataset.i].onClick();
  });
  menuEl = m;
  setTimeout(() => document.addEventListener("mousedown", menuOutside, true));
}

/* =========================================================
   Auth
   ========================================================= */
let authMode = "signin";
function showAuth() {
  $("#app").classList.add("hidden");
  $("#auth").classList.remove("hidden");
}
function authError(e) {
  const map = {
    "auth/invalid-credential": "Wrong email or password.",
    "auth/wrong-password": "Wrong email or password.",
    "auth/user-not-found": "No account with that email.",
    "auth/email-already-in-use": "That email already has an account. Sign in instead.",
    "auth/weak-password": "Password must be at least 6 characters.",
    "auth/invalid-email": "That email doesn't look right.",
    "auth/popup-closed-by-user": "",
    "auth/cancelled-popup-request": "",
    "auth/unauthorized-domain": "This domain isn't authorized in Firebase (Authentication → Settings → Authorized domains).",
    "auth/operation-not-allowed": "That sign-in method isn't enabled in Firebase.",
    "auth/too-many-requests": "Too many attempts. Try again in a few minutes.",
  };
  $("#auth-err").textContent = map[e.code] ?? (e.message || "Sign-in failed.");
}
$("#auth-toggle").onclick = () => {
  authMode = authMode === "signin" ? "signup" : "signin";
  $("#auth-submit").textContent = authMode === "signin" ? "Sign in" : "Create account";
  $("#auth-toggle").textContent = authMode === "signin" ? "Create an account" : "I already have an account";
  $("#auth-pass").autocomplete = authMode === "signin" ? "current-password" : "new-password";
  $("#auth-err").textContent = "";
};
$("#auth-form").onsubmit = async e => {
  e.preventDefault();
  $("#auth-err").textContent = "";
  const email = $("#auth-email").value.trim(), pass = $("#auth-pass").value;
  try {
    if (authMode === "signin") await signInWithEmailAndPassword(auth, email, pass);
    else {
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      try { await sendEmailVerification(cred.user); } catch (_) { }
      toast("Account created. Check your email for a verification link (needed to see lists shared with you).", { ms: 8000 });
    }
  } catch (err) { authError(err); }
};
$("#auth-google").onclick = async () => {
  $("#auth-err").textContent = "";
  try { await signInWithPopup(auth, new GoogleAuthProvider()); } catch (err) { authError(err); }
};
$("#auth-forgot").onclick = async () => {
  const email = $("#auth-email").value.trim();
  if (!email) { $("#auth-err").textContent = "Type your email above first."; return; }
  try { await sendPasswordResetEmail(auth, email); $("#auth-err").textContent = ""; toast("Password reset email sent."); }
  catch (err) { authError(err); }
};

onAuthStateChanged(auth, user => {
  stopAll();
  if (!user) { S.user = null; showAuth(); return; }
  S.user = user;
  S.email = (user.email || "").toLowerCase();
  $("#auth").classList.add("hidden");
  $("#app").classList.remove("hidden");
  start();
});

function stopAll() {
  S.unsubs.forEach(u => u()); S.unsubs = [];
  S.taskUnsubs.forEach(u => u()); S.taskUnsubs.clear();
  S.myLists.clear(); S.sharedLists.clear(); S.tasks.clear(); S.loaded.clear(); S.retries.clear();
  S.sharedSubscribed = false;
  S.view = { type: "today" }; mountedKey = null;
  closeMenu(); $("#modal-root").innerHTML = "";
}

/* =========================================================
   Data subscriptions
   ========================================================= */
function start() {
  const uref = doc(db, "users", S.user.uid);
  setDoc(uref, { email: S.email, name: S.user.displayName || "", lastSeen: Date.now() }, { merge: true }).catch(console.error);
  S.unsubs.push(onSnapshot(uref, snap => {
    const prev = JSON.stringify(S.settings);
    S.settings = { ...DEFAULT_SETTINGS, ...(snap.data()?.settings || {}) };
    if (JSON.stringify(S.settings) !== prev) renderAll();
  }, console.error));

  S.unsubs.push(onSnapshot(query(listCol(), where("ownerId", "==", S.user.uid)), { includeMetadataChanges: true }, snap => {
    applyListChanges(snap, S.myLists);
  }, e => fail(e, "Couldn't load your lists")));

  subscribeShared();
  S.filter = S.settings.showSolved ? "all" : "unsolved";
  renderAll();
}
function subscribeShared() {
  if (S.sharedSubscribed || !S.user.emailVerified) { renderSidebar(); return; }
  S.sharedSubscribed = true;
  S.unsubs.push(onSnapshot(query(listCol(), where("sharedEmails", "array-contains", S.email)), { includeMetadataChanges: true }, snap => {
    applyListChanges(snap, S.sharedLists);
  }, e => { console.error(e); S.sharedSubscribed = false; }));
}
function applyListChanges(snap, map) {
  snap.docChanges().forEach(ch => {
    const id = ch.doc.id;
    if (ch.type === "removed") {
      map.delete(id);
      if (!listById(id)) dropTasks(id);
    } else {
      // _pending = the list was just created here and Firebase hasn't confirmed it yet
      map.set(id, { id, ...ch.doc.data(), _pending: ch.doc.metadata.hasPendingWrites });
    }
  });
  syncTaskSubs();
  renderAll();
}
function syncTaskSubs() {
  for (const l of allAccessibleLists()) {
    if (S.taskUnsubs.has(l.id) || l._pending) continue;   // wait until the list is saved on the server
    const lid = l.id;
    if (!S.tasks.has(lid)) S.tasks.set(lid, new Map());
    S.taskUnsubs.set(lid, onSnapshot(taskCol(lid), snap => {
      const m = S.tasks.get(lid) || new Map();
      snap.docChanges().forEach(ch => {
        if (ch.type === "removed") m.delete(ch.doc.id);
        else m.set(ch.doc.id, { id: ch.doc.id, ...ch.doc.data() });
      });
      S.tasks.set(lid, m);
      S.loaded.add(lid);
      S.retries.delete(lid);
      renderAll();
      checkReminders();
    }, e => {
      console.warn("tasks listener closed", lid, e.code);
      S.taskUnsubs.delete(lid);
      // If we still have access to the list, try again (covers brand-new lists and just-accepted shares)
      const tries = (S.retries.get(lid) || 0) + 1;
      if (listById(lid) && tries <= 6) { S.retries.set(lid, tries); setTimeout(syncTaskSubs, 800 * tries); }
      else { dropTasks(lid); renderAll(); }
    }));
  }
}
function dropTasks(lid) {
  S.taskUnsubs.get(lid)?.();
  S.taskUnsubs.delete(lid);
  S.tasks.delete(lid);
  S.loaded.delete(lid);
  if (S.view.type === "list" && S.view.id === lid && !listById(lid)) go({ type: "today" });
}
function saveSettings(patch) {
  S.settings = { ...S.settings, ...patch };
  setDoc(doc(db, "users", S.user.uid), { settings: S.settings }, { merge: true }).catch(e => fail(e, "Couldn't save settings"));
  renderAll();
}

/* =========================================================
   Rendering
   ========================================================= */
let mountedKey = null;
function go(view) {
  if (view.type === "list" && (S.view.type !== "list" || S.view.id !== view.id)) {
    S.search = "";
    S.filter = S.settings.showSolved ? "all" : "unsolved";
  }
  S.view = view;
  document.body.classList.remove("nav-open");
  $("#main").scrollTop = 0;
  renderAll();
}
function renderAll() {
  if (!S.user) return;
  renderSidebar();
  renderMain();
}

function renderSidebar() {
  const v = S.view;
  $("#nav-today").classList.toggle("active", v.type === "today");
  $("#nav-settings").classList.toggle("active", v.type === "settings");
  const item = (l, shared) => {
    const t = tasksOf(l.id); const solved = t.filter(x => x.solved).length;
    const active = v.type === "list" && v.id === l.id;
    const owner = shared ? `<span class="li-owner">${esc(l.ownerName || l.ownerEmail || "")}</span>` : "";
    const icon = !shared && l.sharedEmails?.length ? `<span class="li-share" title="Shared with ${l.sharedEmails.length}">${shareSvg}</span>` : "";
    return `<button class="list-item ${active ? "active" : ""}" data-list="${l.id}">
      <span class="li-text"><span class="li-name">${esc(l.name)}</span>${owner}</span>
      <span class="badge">${solved}/${t.length}</span>${icon}</button>`;
  };
  $("#my-lists").innerHTML = sortLists(S.myLists).map(l => item(l, false)).join("");

  let sharedHtml = "";
  if (!S.user.emailVerified) {
    sharedHtml = `<div class="verify-box">Verify your email to see lists shared with you.<br>
      <button data-act="resend">Resend email</button><button data-act="recheck">I've verified</button></div>`;
  } else {
    const shared = sortLists(S.sharedLists);
    sharedHtml = shared.length ? shared.map(l => item(l, true)).join("") : `<div class="side-empty">Nothing shared yet</div>`;
  }
  $("#shared-lists").innerHTML = sharedHtml;
}

function renderMain() {
  const v = S.view;
  const key = v.type === "list" ? "list:" + v.id : v.type;
  if (key !== mountedKey) { mountedKey = key; mountView(v); }
  updateView(v);
}

function mountView(v) {
  const root = $("#view");
  if (v.type === "today") {
    const d = new Date();
    root.innerHTML = `<div class="date-line">${d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</div>
      <div class="view-head"><h1 class="view-title">Today</h1></div>
      <div class="tasks" id="task-container"></div>`;
  } else if (v.type === "list") {
    root.innerHTML = `
      <div class="view-head"><h1 class="view-title" id="list-title"></h1><div class="head-actions" id="head-actions"></div></div>
      <div class="share-line hidden" id="share-line"></div>
      <div class="toolbar">
        <input class="search" id="search" placeholder="Search tasks..." autocomplete="off">
        <button class="btn primary add" id="add-btn" data-act="add-task">+ Add task</button>
        <div class="spacer"></div>
        <div class="filters">
          <button class="btn" data-act="filter" data-f="unsolved">Unsolved</button>
          <button class="btn" data-act="filter" data-f="all">All</button>
          <button class="btn" data-act="filter" data-f="solved">Solved</button>
        </div>
      </div>
      <div class="tasks" id="task-container"></div>`;
    const s = $("#search");
    s.value = S.search;
    s.oninput = () => { S.search = s.value; updateView(S.view); };
  } else if (v.type === "settings") {
    root.innerHTML = settingsHtml();
    bindSettings();
  }
}

function updateView(v) {
  if (v.type === "today") return updateToday();
  if (v.type === "list") return updateList(v.id);
  if (v.type === "settings") return updateSettings();
}

function taskRow(lid, t, { showList = false } = {}) {
  const l = listById(lid); const ro = !canEdit(l);
  const pr = PRIORITIES.includes(t.priority) ? t.priority : "medium";
  const td = todayStr();
  let dueCls = "", dueTxt = "Due";
  if (t.dueDate) {
    dueTxt = "Due " + fmtDue(t.dueDate);
    dueCls = "set" + (!t.solved && t.dueDate < td ? " overdue" : t.dueDate === td ? " today" : "");
  }
  const c = t.counter?.enabled ? t.counter : null;
  return `<div class="task ${t.solved ? "solved" : ""}" data-list="${lid}" data-task="${t.id}">
    <button class="dot p-${pr}" data-act="solve" title="${t.solved ? "Mark unsolved" : "Mark solved"}" ${ro ? "disabled" : ""}></button>
    <div class="task-main" data-act="open">
      <div class="task-title">${t.pinned ? pinSvg : ""}<span>${esc(t.title || "Untitled")}</span></div>
      <div class="task-meta">
        ${S.settings.showPriorityLabels ? `<span class="pl p-${pr}">${cap(pr)}</span>` : ""}
        <span class="due ${dueCls}">${esc(dueTxt)}</span>
        ${showList ? `<span class="meta-list">${esc(l?.name || "")}</span>` : ""}
        ${t.reminderAt && !t.reminderFired ? `<span>⏰ ${esc(fmtDateTime(t.reminderAt))}</span>` : ""}
        ${t.solved && t.completionNote ? `<span title="${esc(t.completionNote)}">✓ ${esc(t.completionNote.length > 60 ? t.completionNote.slice(0, 60) + "…" : t.completionNote)}</span>` : ""}
        ${t.notes?.length ? `<span>💬 ${t.notes.length}</span>` : ""}
        ${t.imageCount ? `<span>🖼 ${t.imageCount}</span>` : ""}
      </div>
    </div>
    ${c ? `<div class="counter"><button data-act="dec" ${ro ? "disabled" : ""}>−</button><span>${fmtNum(c.count, c.allowDecimals)}${c.goal ? "/" + fmtNum(c.goal, c.allowDecimals) : ""}${c.unit ? " " + esc(c.unit) : ""}</span><button data-act="inc" ${ro ? "disabled" : ""}>+</button></div>` : ""}
    <button class="more" data-act="menu" title="More">•••</button>
  </div>`;
}

function updateToday() {
  const td = todayStr();
  const due = [], overdue = [];
  for (const l of allAccessibleLists()) {
    for (const t of tasksOf(l.id)) {
      if (!t.dueDate) continue;
      if (t.dueDate === td && (!t.solved || S.settings.showSolved || t.solvedAt > Date.now() - 864e5)) due.push([l.id, t]);
      else if (t.dueDate < td && !t.solved) overdue.push([l.id, t]);
    }
  }
  const sortFn = (a, b) => (b[1].pinned ? 1 : 0) - (a[1].pinned ? 1 : 0) || (a[1].solved ? 1 : 0) - (b[1].solved ? 1 : 0) || PRIORITIES.indexOf(b[1].priority) - PRIORITIES.indexOf(a[1].priority);
  due.sort(sortFn); overdue.sort((a, b) => a[1].dueDate.localeCompare(b[1].dueDate));
  let html = "";
  if (overdue.length) html += `<div class="group-head">OVERDUE</div>` + overdue.map(([l, t]) => taskRow(l, t, { showList: true })).join("");
  if (due.length) html += (overdue.length ? `<div class="group-head">DUE TODAY</div>` : "") + due.map(([l, t]) => taskRow(l, t, { showList: true })).join("");
  if (!html) html = `<div class="empty">Nothing due today. 🎉</div>`;
  $("#task-container").innerHTML = html;
}

function updateList(lid) {
  const l = listById(lid);
  if (!l) { $("#task-container").innerHTML = `<div class="loading">Loading…</div>`; return; }
  const owner = isOwner(l), edit = canEdit(l);
  $("#list-title").textContent = l.name;
  $("#head-actions").innerHTML = owner
    ? `<button class="btn" data-act="share">Share${l.sharedEmails?.length ? ` (${l.sharedEmails.length})` : ""}</button>
       <button class="btn" data-act="rename">Rename</button>
       <button class="btn danger" data-act="delete-list">Delete list</button>`
    : `<button class="btn danger" data-act="leave">Leave list</button>`;
  const sl = $("#share-line");
  if (!owner) {
    sl.classList.remove("hidden");
    sl.textContent = `Shared by ${l.ownerName || l.ownerEmail} · ${edit ? "You can edit" : "View only"}`;
  } else if (l.sharedEmails?.length) {
    sl.classList.remove("hidden");
    sl.textContent = `Shared with ${l.sharedEmails.join(", ")}`;
  } else sl.classList.add("hidden");
  $("#add-btn").disabled = !edit;
  $$(".filters .btn").forEach(b => b.classList.toggle("on", b.dataset.f === S.filter));

  const q = S.search.trim().toLowerCase();
  let ts = sortTasks(tasksOf(lid));
  const total = ts.length;
  if (S.filter === "unsolved") ts = ts.filter(t => !t.solved);
  if (S.filter === "solved") ts = ts.filter(t => t.solved);
  if (q) ts = ts.filter(t => (t.title || "").toLowerCase().includes(q) || (t.description || "").toLowerCase().includes(q));
  let html = ts.map(t => taskRow(lid, t)).join("");
  if (!html) {
    html = `<div class="empty">${!total ? "No tasks yet." : q ? "No matching tasks." : S.filter === "unsolved" ? "All caught up. 🎉" : "Nothing here."}</div>`;
  }
  $("#task-container").innerHTML = html;
}

/* =========================================================
   Sidebar & main events
   ========================================================= */
$("#nav-today").onclick = () => go({ type: "today" });
$("#nav-settings").onclick = () => go({ type: "settings" });
$("#menu-btn").onclick = () => document.body.classList.toggle("nav-open");
document.addEventListener("click", e => {
  if (document.body.classList.contains("nav-open") && !e.target.closest("#sidebar") && !e.target.closest("#menu-btn")) document.body.classList.remove("nav-open");
});
$("#sidebar").addEventListener("click", async e => {
  const li = e.target.closest("[data-list]");
  if (li) return go({ type: "list", id: li.dataset.list });
  const act = e.target.closest("[data-act]")?.dataset.act;
  if (act === "resend") {
    try { await sendEmailVerification(S.user); toast("Verification email sent."); } catch (err) { fail(err, "Couldn't send email"); }
  } else if (act === "recheck") {
    await S.user.reload();
    if (auth.currentUser.emailVerified) {
      await auth.currentUser.getIdToken(true);
      S.user = auth.currentUser;
      toast("Email verified.");
      subscribeShared(); renderAll();
    } else toast("Not verified yet. Click the link in the email first.", { error: true });
  }
});
$("#new-list").onclick = async () => {
  const name = await promptModal("New list", "", "Create", "List name");
  if (!name) return;
  try {
    const ref = await addDoc(listCol(), {
      name, uuid: newId(), type: 0, ownerId: S.user.uid, ownerEmail: S.email, ownerName: S.user.displayName || "",
      sharedEmails: [], roles: {}, createdAt: Date.now(),
    });
    go({ type: "list", id: ref.id });
  } catch (err) { fail(err, "Couldn't create list"); }
};

$("#main").addEventListener("click", async e => {
  const el = e.target.closest("[data-act]");
  if (!el) return;
  const act = el.dataset.act;
  const row = el.closest(".task");
  if (row) {
    const lid = row.dataset.list, tid = row.dataset.task;
    const t = S.tasks.get(lid)?.get(tid);
    if (!t) return;
    if (act === "open") openTask(lid, tid);
    else if (act === "solve") toggleSolved(lid, t);
    else if (act === "inc" || act === "dec") bumpCounter(lid, t, act === "inc" ? 1 : -1);
    else if (act === "menu") taskMenu(el, lid, t);
    return;
  }
  const lid = S.view.id;
  const l = listById(lid);
  if (act === "filter") { S.filter = el.dataset.f; updateView(S.view); }
  else if (act === "add-task" && l) openTask(lid, null);
  else if (act === "rename" && l) {
    const name = await promptModal("Rename list", l.name, "Rename");
    if (name && name !== l.name) updateDoc(doc(db, "lists", lid), { name }).catch(err => fail(err, "Couldn't rename"));
  } else if (act === "delete-list" && l) {
    const ok = await confirmModal("Delete list?", `“${esc(l.name)}” and all ${tasksOf(lid).length} of its tasks will be deleted${l.sharedEmails?.length ? ", including for everyone it's shared with" : ""}. This can't be undone.`);
    if (ok) deleteListDeep(lid);
  } else if (act === "share" && l) openShare(lid);
  else if (act === "leave" && l) {
    const ok = await confirmModal("Leave list?", `You'll lose access to “${esc(l.name)}” until ${esc(l.ownerName || l.ownerEmail)} shares it again.`, "Leave");
    if (!ok) return;
    const roles = { ...(l.roles || {}) }; delete roles[S.email];
    try {
      await updateDoc(doc(db, "lists", lid), { sharedEmails: (l.sharedEmails || []).filter(x => x !== S.email), roles });
      go({ type: "today" });
    } catch (err) { fail(err, "Couldn't leave list"); }
  }
});

/* =========================================================
   Task actions
   ========================================================= */
async function toggleSolved(lid, t) {
  const solved = !t.solved;
  try {
    await updateDoc(doc(db, "lists", lid, "tasks", t.id), { solved, solvedAt: solved ? Date.now() : null, updatedAt: Date.now() });
    if (solved) confetti();
  } catch (err) { fail(err, "Couldn't update task"); }
}
async function bumpCounter(lid, t, delta) {
  const c = { ...t.counter };
  const step = Number(c.step) > 0 ? Number(c.step) : 1;
  c.count = Math.max(0, (Number(c.count) || 0) + delta * step);
  c.count = c.allowDecimals ? Math.round(c.count * 100) / 100 : Math.round(c.count);
  const patch = { counter: c, updatedAt: Date.now() };
  const goal = Number(c.goal) || 0;
  if (c.autoSolve && goal > 0 && c.count >= goal && !t.solved) { patch.solved = true; patch.solvedAt = Date.now(); }
  if (c.autoSolve && goal > 0 && c.count < goal && t.solved) { patch.solved = false; patch.solvedAt = null; }
  try {
    await updateDoc(doc(db, "lists", lid, "tasks", t.id), patch);
    if (patch.solved) confetti();
  } catch (err) { fail(err, "Couldn't update counter"); }
}
function taskMenu(anchor, lid, t) {
  const l = listById(lid); const edit = canEdit(l);
  const items = [{ label: edit ? "Open details" : "View details", onClick: () => openTask(lid, t.id) }];
  if (edit) {
    items.push(
      { label: t.solved ? "Mark unsolved" : "Mark solved", onClick: () => toggleSolved(lid, t) },
      { label: t.pinned ? "Unpin" : "Pin", onClick: () => updateDoc(doc(db, "lists", lid, "tasks", t.id), { pinned: !t.pinned }).catch(err => fail(err)) },
      ...PRIORITIES.filter(p => p !== t.priority).map(p => ({ label: `Priority: ${cap(p)}`, onClick: () => updateDoc(doc(db, "lists", lid, "tasks", t.id), { priority: p }).catch(err => fail(err)) })),
      "-",
      { label: "Duplicate", onClick: () => copyTask(lid, t, lid, { titleSuffix: " (copy)" }).catch(err => fail(err, "Couldn't duplicate")) },
    );
  }
  const targets = allAccessibleLists().filter(x => x.id !== lid && canEdit(x));
  if (targets.length) {
    if (edit) items.push({ label: "Move to list…", onClick: () => moveCopyDialog(lid, t, true) });
    items.push({ label: "Copy to list…", onClick: () => moveCopyDialog(lid, t, false) });
  }
  if (edit) items.push("-", { label: "Delete task", danger: true, onClick: () => deleteTaskConfirm(lid, t) });
  showMenu(anchor, items);
}
async function deleteTaskConfirm(lid, t) {
  const ok = await confirmModal("Delete task?", `“${esc(t.title)}” will be deleted. This can't be undone.`);
  if (!ok) return false;
  try { await deleteTaskDeep(lid, t.id); return true; } catch (err) { fail(err, "Couldn't delete task"); return false; }
}
async function deleteTaskDeep(lid, tid) {
  const imgs = await getDocs(query(imgCol(lid), where("taskId", "==", tid)));
  await Promise.all(imgs.docs.map(d => deleteDoc(d.ref)));
  await deleteDoc(doc(db, "lists", lid, "tasks", tid));
}
async function copyTask(srcLid, t, dstLid, { titleSuffix = "" } = {}) {
  const { id, ...data } = t;
  const ref = doc(taskCol(dstLid), newId());
  const now = Date.now();
  await setDoc(ref, { ...data, title: (data.title || "") + titleSuffix, createdAt: now, updatedAt: now, createdBy: S.user.uid });
  if (t.imageCount) {
    const imgs = await getDocs(query(imgCol(srcLid), where("taskId", "==", id)));
    await Promise.all(imgs.docs.map(d => addDoc(imgCol(dstLid), { ...d.data(), taskId: ref.id })));
  }
  return ref.id;
}
async function moveCopyDialog(lid, t, move) {
  const targets = allAccessibleLists().filter(x => x.id !== lid && canEdit(x));
  const m = openModal(`<div class="modal-pad"><h2>${move ? "Move" : "Copy"} task</h2>
    <p>“${esc(t.title)}”</p>
    <select class="field" id="mc-sel">${targets.map(x => `<option value="${x.id}">${esc(x.name)}${isOwner(x) ? "" : " (shared)"}</option>`).join("")}</select>
    <div class="modal-actions"><button class="btn" id="mc-c">Cancel</button><button class="btn primary" id="mc-ok">${move ? "Move" : "Copy"}</button></div></div>`);
  $("#mc-c", m.el).onclick = m.close;
  $("#mc-ok", m.el).onclick = async () => {
    const dst = $("#mc-sel", m.el).value;
    m.close();
    try {
      await copyTask(lid, t, dst);
      if (move) await deleteTaskDeep(lid, t.id);
      toast(`${move ? "Moved" : "Copied"} to ${listById(dst)?.name || "list"}.`);
    } catch (err) { fail(err, `Couldn't ${move ? "move" : "copy"} task`); }
  };
}
async function deleteListDeep(lid) {
  try {
    go({ type: "today" });
    const [ts, imgs] = await Promise.all([getDocs(taskCol(lid)), getDocs(imgCol(lid))]);
    const refs = [...ts.docs, ...imgs.docs].map(d => d.ref);
    for (let i = 0; i < refs.length; i += 20) await Promise.all(refs.slice(i, i + 20).map(r => deleteDoc(r)));
    await deleteDoc(doc(db, "lists", lid));
    toast("List deleted.");
  } catch (err) { fail(err, "Couldn't delete list"); }
}

/* =========================================================
   Task Details
   ========================================================= */
function compressImage(file) {
  return new Promise((res, rej) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      let w = img.naturalWidth, h = img.naturalHeight; const max = 1400;
      if (w > max || h > max) { const r = Math.min(max / w, max / h); w = Math.round(w * r); h = Math.round(h * r); }
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); ctx.drawImage(img, 0, 0, w, h);
      let q = .82, data = c.toDataURL("image/jpeg", q);
      while (data.length > 850000 && q > .3) { q -= .1; data = c.toDataURL("image/jpeg", q); }
      URL.revokeObjectURL(url);
      data.length > 950000 ? rej(new Error("Image is too large even after compressing.")) : res(data);
    };
    img.onerror = () => { URL.revokeObjectURL(url); rej(new Error("Couldn't read that image.")); };
    img.src = url;
  });
}

function openTask(lid, taskId) {
  const l = listById(lid); if (!l) return;
  const ro = !canEdit(l);
  const isNew = !taskId;
  const existing = taskId ? S.tasks.get(lid)?.get(taskId) : null;
  if (taskId && !existing) return;
  const d = existing ? JSON.parse(JSON.stringify(existing)) : {
    title: "New task", description: "", solved: false, pinned: false,
    priority: S.settings.defaultPriority || "medium", dueDate: null, reminderAt: null, reminderFired: false,
    counter: null, notes: [], imageCount: 0,
  };
  d.notes = Array.isArray(d.notes) ? d.notes : [];
  const tid = taskId || newId();
  let images = [];          // {id, data, isNew}
  const removedImages = [];
  let priority = PRIORITIES.includes(d.priority) ? d.priority : "medium";
  let dirty = false;

  const remLocal = d.reminderAt ? (() => { const x = new Date(d.reminderAt); return `${ymd(x)}T${pad(x.getHours())}:${pad(x.getMinutes())}`; })() : "";
  const ctr = { enabled: false, count: 0, goal: 10, autoSolve: S.settings.autoSolveCounters, step: 1, unit: "", allowDecimals: false, history: [], ...(d.counter || {}) };
  const dis = ro ? "disabled" : "";

  const m = openModal(`
    <div class="modal-bar"><span>Task Details${ro ? "" : isNew ? " · New" : ""}</span><button class="x" id="td-x" title="Close">×</button></div>
    <div class="td">
      ${ro ? `<div class="td-ro">View only. ${esc(l.ownerName || l.ownerEmail)} shared this list with you as a viewer.</div>` : ""}
      <input class="field td-title" id="td-title" value="${esc(d.title)}" maxlength="200" ${dis}>
      <textarea class="field td-desc" id="td-desc" placeholder="" ${dis}>${esc(d.description || "")}</textarea>
      <div class="td-checks">
        <label><input type="checkbox" id="td-solved" ${d.solved ? "checked" : ""} ${dis}> Solved</label>
        <label><input type="checkbox" id="td-pinned" ${d.pinned ? "checked" : ""} ${dis}> Pinned</label>
      </div>
      <textarea class="field ${d.solved ? "" : "hidden"}" id="td-cnote" placeholder="Completion note (how it got solved)" style="margin-top:10px;min-height:56px;resize:vertical" ${dis}>${esc(d.completionNote || "")}</textarea>
      <div class="sec-label">PRIORITY</div>
      <div class="seg" id="td-pri">${PRIORITIES.map(p => `<button data-p="${p}" class="${p === priority ? "on" : ""}" ${dis}>${cap(p)}</button>`).join("")}</div>
      <div class="td-box">
        <label><input type="checkbox" id="td-rem-on" ${d.reminderAt ? "checked" : ""} ${dis}> Follow-up reminder</label>
        <input type="datetime-local" class="field ${d.reminderAt ? "" : "hidden"}" id="td-rem" value="${remLocal}" ${dis}>
        <label><input type="checkbox" id="td-due-on" ${d.dueDate ? "checked" : ""} ${dis}> Due date</label>
        <input type="date" class="field ${d.dueDate ? "" : "hidden"}" id="td-due" value="${esc(d.dueDate || "")}" ${dis}>
        <label><input type="checkbox" id="td-ctr-on" ${ctr.enabled ? "checked" : ""} ${dis}> Counter</label>
        <div class="td-ctr ${ctr.enabled ? "" : "hidden"}" id="td-ctr">
          Count <input type="number" id="td-ctr-count" min="0" step="any" value="${Number(ctr.count) || 0}" ${dis}>
          Goal <input type="number" id="td-ctr-goal" min="0" step="any" value="${Number(ctr.goal) || 0}" title="0 = no goal" ${dis}>
          Step <input type="number" id="td-ctr-step" min="0" step="any" value="${Number(ctr.step) || 1}" ${dis}>
          Unit <input type="text" id="td-ctr-unit" value="${esc(ctr.unit || "")}" maxlength="20" style="width:80px;background:#171c28;border:1px solid var(--line);border-radius:6px;padding:8px 10px;outline:none" ${dis}>
          <label><input type="checkbox" id="td-ctr-dec" ${ctr.allowDecimals ? "checked" : ""} ${dis}> Allow decimals</label>
          <label><input type="checkbox" id="td-ctr-auto" ${ctr.autoSolve ? "checked" : ""} ${dis}> Auto-solve on goal met</label>
        </div>
      </div>
      <div class="sec-label">IMAGES</div>
      <div class="td-images" id="td-images"></div>
      ${ro ? "" : `<button class="btn td-attach" id="td-attach">+ Attach image</button><input type="file" id="td-file" accept="image/*" multiple hidden>`}
      <div class="sec-label">NOTES</div>
      <div id="td-notes"></div>
      ${ro ? "" : `<div class="td-note-add"><textarea class="field" id="td-note-in"></textarea><button class="btn primary" id="td-note-btn">Add note</button></div>`}
      <div class="td-footer">
        ${ro ? `<button class="btn primary" id="td-close">Close</button>` :
      `${isNew ? "" : `<button class="btn danger" id="td-del">Delete task</button>`}<button class="btn primary" id="td-save">Save and close</button>`}
      </div>
    </div>`, { cls: "task-modal", onRequestClose: () => requestClose() });
  const E = id => $("#" + id, m.el);
  m.el.addEventListener("input", () => { dirty = true; });
  m.el.addEventListener("change", () => { dirty = true; });

  if (!ro) {
    const ti = E("td-title");
    setTimeout(() => { ti.focus(); if (isNew) ti.select(); }, 40);
    ti.addEventListener("keydown", e => { if (e.key === "Enter") save(); });
    E("td-pri").onclick = e => {
      const b = e.target.closest("[data-p]"); if (!b) return;
      priority = b.dataset.p; dirty = true;
      $$("#td-pri button", m.el).forEach(x => x.classList.toggle("on", x === b));
    };
    E("td-rem-on").onchange = e => {
      E("td-rem").classList.toggle("hidden", !e.target.checked);
      if (e.target.checked && !E("td-rem").value) {
        const x = new Date(Date.now() + 3600e3); x.setMinutes(0);
        E("td-rem").value = `${ymd(x)}T${pad(x.getHours())}:00`;
      }
      if (e.target.checked && "Notification" in window && Notification.permission === "default") Notification.requestPermission();
    };
    E("td-due-on").onchange = e => {
      E("td-due").classList.toggle("hidden", !e.target.checked);
      if (e.target.checked && !E("td-due").value) E("td-due").value = todayStr();
    };
    E("td-ctr-on").onchange = e => E("td-ctr").classList.toggle("hidden", !e.target.checked);
    E("td-solved").addEventListener("change", e => E("td-cnote").classList.toggle("hidden", !e.target.checked));
    E("td-attach").onclick = () => E("td-file").click();
    E("td-file").onchange = async e => {
      for (const f of [...e.target.files]) {
        try { images.push({ id: "new_" + Math.random().toString(36).slice(2), data: await compressImage(f), isNew: true }); dirty = true; }
        catch (err) { toast(err.message, { error: true }); }
      }
      e.target.value = ""; drawImages();
    };
    E("td-note-btn").onclick = addNote;
    E("td-note-in").addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) addNote(); });
    E("td-save").onclick = save;
    if (!isNew) E("td-del").onclick = async () => { if (await deleteTaskConfirm(lid, { id: tid, title: d.title })) m.close(); };
  } else {
    E("td-close").onclick = m.close;
  }
  E("td-x").onclick = () => requestClose();

  function addNote() {
    const inp = E("td-note-in"); const text = inp.value.trim();
    if (!text) return;
    d.notes.push({ id: newId(), text, at: Date.now(), updatedAt: Date.now(), by: S.user.displayName || S.email });
    inp.value = ""; dirty = true; drawNotes();
  }
  function drawNotes() {
    E("td-notes").innerHTML = d.notes.map((n, i) => `<div class="note">
      <div class="note-text">${esc(n.text)}</div>
      <div class="note-meta">${esc(n.by || "")}${n.by ? " · " : ""}${esc(fmtDateTime(n.at))}</div>
      ${ro ? "" : `<button class="rm" data-i="${i}" title="Delete note">✕</button>`}</div>`).join("");
    $$(".note .rm", m.el).forEach(b => b.onclick = () => { d.notes.splice(+b.dataset.i, 1); dirty = true; drawNotes(); });
  }
  function drawImages() {
    E("td-images").innerHTML = images.map((im, i) => `<div class="thumb" data-i="${i}"><img src="${im.data}" alt="">${ro ? "" : `<button class="rm" data-rm="${i}" title="Remove">✕</button>`}</div>`).join("");
    $$(".thumb", m.el).forEach(th => th.onclick = e => {
      const rm = e.target.closest("[data-rm]");
      if (rm) { e.stopPropagation(); const [im] = images.splice(+rm.dataset.rm, 1); if (!im.isNew) removedImages.push(im.id); dirty = true; drawImages(); return; }
      const lb = openModal(`<div class="modal-bar"><span>Image</span><button class="x">×</button></div><div class="modal-pad"><img src="${images[+th.dataset.i].data}" alt=""></div>`, { cls: "lightbox" });
      $(".x", lb.el).onclick = lb.close;
    });
  }
  drawNotes();
  if (!isNew && d.imageCount) {
    E("td-images").innerHTML = `<span style="color:var(--muted);font-size:13px">Loading images…</span>`;
    getDocs(query(imgCol(lid), where("taskId", "==", tid))).then(snap => {
      images = snap.docs.map(x => ({ id: x.id, data: x.data().data, isNew: false }));
      drawImages();
    }).catch(err => { E("td-images").innerHTML = ""; fail(err, "Couldn't load images"); });
  }

  function requestClose() {
    if (ro) return m.close();
    if (isNew && !dirty) return m.close();   // nothing typed → discard the blank new task
    save();                                   // otherwise closing saves, like the desktop app
  }

  let saving = false;
  async function save() {
    if (saving) return; saving = true;
    const now = Date.now();
    const title = E("td-title").value.trim() || "Untitled";
    const remOn = E("td-rem-on").checked && E("td-rem").value;
    const reminderAt = remOn ? new Date(E("td-rem").value).getTime() : null;
    const dueDate = E("td-due-on").checked && E("td-due").value ? E("td-due").value : null;
    let solved = E("td-solved").checked;
    let counter = null;
    if (E("td-ctr-on").checked) {
      const dec = E("td-ctr-dec").checked;
      const rnd = n => dec ? Math.round(n * 100) / 100 : Math.round(n);
      counter = { enabled: true, count: rnd(Math.max(0, +E("td-ctr-count").value || 0)), goal: rnd(Math.max(0, +E("td-ctr-goal").value || 0)),
        step: Math.max(0, +E("td-ctr-step").value || 1) || 1, unit: E("td-ctr-unit").value.trim(), allowDecimals: dec,
        autoSolve: E("td-ctr-auto").checked, history: ctr.history || [] };
      if (counter.autoSolve && counter.goal > 0 && counter.count >= counter.goal) solved = true;
    }
    const wasSolved = !!existing?.solved;
    const data = {
      title, description: E("td-desc").value, solved, pinned: E("td-pinned").checked, priority,
      dueDate, reminderAt,
      reminderFired: reminderAt && reminderAt === existing?.reminderAt ? !!existing.reminderFired : false,
      reminderBy: reminderAt ? (reminderAt === existing?.reminderAt ? existing.reminderBy || S.user.uid : S.user.uid) : null,
      counter, notes: d.notes, imageCount: images.length,
      completionNote: solved ? (E("td-cnote").value.trim() || null) : null,
      dueAt: dueDate && d.dueAt && toYmd(d.dueAt) === dueDate ? d.dueAt : null,
      hidden: !!d.hidden, notifyOnDue: !!d.notifyOnDue, notifyOnFollowUp: reminderAt ? true : !!d.notifyOnFollowUp,
      solvedAt: solved ? (wasSolved ? existing.solvedAt || now : now) : null,
      createdAt: existing?.createdAt || now, createdBy: existing?.createdBy || S.user.uid, updatedAt: now,
    };
    try {
      for (const im of images.filter(x => x.isNew)) await addDoc(imgCol(lid), { taskId: tid, data: im.data, addedAt: now, addedBy: S.user.uid });
      await Promise.all(removedImages.map(id => deleteDoc(doc(db, "lists", lid, "images", id))));
      await setDoc(doc(db, "lists", lid, "tasks", tid), data);
      m.close();
      if (solved && !wasSolved) confetti();
    } catch (err) { saving = false; fail(err, "Couldn't save task"); }
  }
}

/* =========================================================
   Sharing
   ========================================================= */
function openShare(lid) {
  const m = openModal(`<div class="modal-pad"><h2>Share “${esc(listById(lid)?.name)}”</h2>
    <div class="share-add">
      <input class="field" id="sh-email" type="email" placeholder="Email address">
      <select class="field" id="sh-role"><option value="edit">Can edit</option><option value="view">View only</option></select>
      <button class="btn primary" id="sh-add">Share</button>
    </div>
    <div class="people" id="sh-people"></div>
    <div class="hint">They'll see this list under <b>Shared with Me</b> after they sign in to Spruced List with that email (and verify it). Your other lists stay private.</div>
    <div class="modal-actions"><button class="btn" id="sh-done">Done</button></div></div>`);
  const draw = () => {
    const l = listById(lid); if (!l) return m.close();
    const people = l.sharedEmails || [];
    $("#sh-people", m.el).innerHTML = people.length ? people.map(em => `<div class="person">
        <span class="em">${esc(em)}</span>
        <select data-em="${esc(em)}"><option value="edit" ${(l.roles || {})[em] === "edit" ? "selected" : ""}>Can edit</option><option value="view" ${(l.roles || {})[em] !== "edit" ? "selected" : ""}>View only</option></select>
        <button class="rm" data-rm="${esc(em)}" title="Remove">✕</button></div>`).join("")
      : `<div class="hint" style="margin-top:0">Not shared with anyone yet.</div>`;
    $$("select[data-em]", m.el).forEach(s => s.onchange = () => write(l.sharedEmails, { ...(l.roles || {}), [s.dataset.em]: s.value }));
    $$("[data-rm]", m.el).forEach(b => b.onclick = () => {
      const roles = { ...(l.roles || {}) }; delete roles[b.dataset.rm];
      write(people.filter(x => x !== b.dataset.rm), roles);
    });
  };
  const write = async (sharedEmails, roles) => {
    try {
      await updateDoc(doc(db, "lists", lid), { sharedEmails, roles });
      const l = listById(lid); if (l) { l.sharedEmails = sharedEmails; l.roles = roles; }
      draw();
    } catch (err) { fail(err, "Couldn't update sharing"); }
  };
  const add = () => {
    const l = listById(lid);
    const em = $("#sh-email", m.el).value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return toast("Enter a valid email.", { error: true });
    if (em === S.email) return toast("That's you — you already own this list.", { error: true });
    const people = l.sharedEmails || [];
    write(people.includes(em) ? people : [...people, em], { ...(l.roles || {}), [em]: $("#sh-role", m.el).value });
    $("#sh-email", m.el).value = "";
  };
  $("#sh-add", m.el).onclick = add;
  $("#sh-email", m.el).onkeydown = e => { if (e.key === "Enter") add(); };
  $("#sh-done", m.el).onclick = m.close;
  setTimeout(() => $("#sh-email", m.el).focus(), 30);
  draw();
}

/* =========================================================
   Settings
   ========================================================= */
function settingsHtml() {
  const row = (id, t, d, ctrl) => `<div class="s-row"><div><div class="t">${t}</div>${d ? `<div class="d">${d}</div>` : ""}</div>${ctrl}</div>`;
  const cb = id => `<input type="checkbox" data-set="${id}">`;
  return `<div class="settings">
    <h1>Settings</h1>
    <div class="s-sec"><div class="s-label">GENERAL</div>
      ${row("", "Default priority for new tasks", "", `<select class="field" data-set="defaultPriority">${PRIORITIES.map(p => `<option value="${p}">${cap(p)}</option>`).join("")}</select>`)}
      ${row("", "Show solved tasks by default", "Show completed tasks in list views", cb("showSolved"))}
      ${row("", "Show priority labels", "", cb("showPriorityLabels"))}
    </div>
    <div class="s-sec"><div class="s-label">NOTIFICATIONS</div>
      ${row("", "Notify for completed tasks", "Still send notifications even if a task is marked solved", cb("notifyCompleted"))}
      ${row("", "Daily morning summary", "Get a daily notification listing today's tasks", cb("dailySummary"))}
      <div class="d" style="color:var(--muted);font-size:12px;margin-top:6px" id="notif-hint"></div>
    </div>
    <div class="s-sec"><div class="s-label">EXPORT &amp; IMPORT</div>
      <p class="s-intro">Export a list to share with others, or import a file someone shared with you.</p>
      <div class="s-sub">Export</div>
      <div class="s-grid">
        <select class="field" id="ex-list"></select>
        <button class="btn" id="ex-pdf">Export list (PDF/text)</button>
        <button class="btn primary" id="ex-json">Export list (JSON)</button>
      </div>
      <div class="s-grid2">
        <input class="field" id="ex-name" placeholder="File name">
        <button class="btn" id="ex-byname">Export by name (PDF/text)</button>
      </div>
      <button class="btn" id="ex-all">Export ALL lists as JSON</button>
      <div class="s-divider"></div>
      <div class="s-sub">Import</div>
      <p class="s-intro">Import a .json file exported from Spruced List or the ListFlow desktop app. For tasks that already exist, choose whether to replace or merge.</p>
      <button class="btn primary" id="im-btn">Import JSON file...</button>
    </div>
    <div class="s-sec">
      <div class="s-label">COUNTERS</div>
      ${row("", "Auto-solve on goal met (default)", "New counters will auto-solve when they reach their goal", cb("autoSolveCounters"))}
      <div class="s-label" style="margin-top:14px">CELEBRATIONS</div>
      ${row("", "Confetti on solve", "Show a confetti animation when a task or counter is solved", cb("confetti"))}
    </div>
    <div class="s-sec"><div class="s-label">ACCOUNT</div>
      ${row("", `Signed in as ${esc(S.email)}`, S.user.emailVerified ? "Email verified" : "Email not verified — lists shared with you won't appear until you verify", `<button class="btn" id="sign-out">Sign out</button>`)}
    </div>
    <div class="s-sec"><div class="s-label">ABOUT</div>
      <div class="s-about"><div><div class="name">Spruced List</div><div class="ver">Web version ${VERSION}</div></div>
      <button class="btn" id="reload">Check for updates</button></div>
    </div>
  </div>`;
}
function updateSettings() {
  $$("[data-set]").forEach(el => {
    const k = el.dataset.set;
    if (el.type === "checkbox") el.checked = !!S.settings[k]; else el.value = S.settings[k];
  });
  const sel = $("#ex-list"); const cur = sel.value;
  sel.innerHTML = allAccessibleLists().map(l => `<option value="${l.id}">${esc(l.name)}${isOwner(l) ? "" : " (shared)"}</option>`).join("") || `<option value="">No lists</option>`;
  if (cur && listById(cur)) sel.value = cur;
  const hint = $("#notif-hint");
  if (!("Notification" in window)) hint.textContent = "This browser doesn't support notifications. Reminders will show as pop-ups inside Spruced List.";
  else if (Notification.permission === "denied") hint.textContent = "Notifications are blocked for this site in your browser settings. Reminders will show inside Spruced List only.";
  else hint.textContent = "Reminders and summaries fire while Spruced List is open in a browser tab.";
}
function bindSettings() {
  $$("[data-set]").forEach(el => el.onchange = () => {
    const k = el.dataset.set;
    const val = el.type === "checkbox" ? el.checked : el.value;
    if ((k === "dailySummary" || k === "notifyCompleted") && val && "Notification" in window && Notification.permission === "default") {
      Notification.requestPermission().then(() => updateSettings());
    }
    saveSettings({ [k]: val });
  });
  const selected = () => listById($("#ex-list").value);
  $("#ex-json").onclick = () => {
    const l = selected(); if (!l) return;
    download(`${safeName(l.name)}.json`, JSON.stringify(exportPayload([l]), null, 2));
  };
  $("#ex-pdf").onclick = () => { const l = selected(); if (l) exportPdf(l, l.name); };
  $("#ex-byname").onclick = () => {
    const l = selected(); if (!l) return;
    exportPdf(l, $("#ex-name").value.trim() || l.name);
  };
  $("#ex-all").onclick = () => {
    const ls = allAccessibleLists(); if (!ls.length) return toast("No lists to export.", { error: true });
    download(`SprucedList_all_${todayStr()}.json`, JSON.stringify(exportPayload(ls), null, 2));
  };
  $("#im-btn").onclick = () => $("#import-file").click();
  $("#sign-out").onclick = () => signOut(auth);
  $("#reload").onclick = () => location.reload();
}

/* =========================================================
   Export
   ========================================================= */
// Export uses the exact same JSON layout as the ListFlow desktop app, so files go both ways.
function toDesktopTask(t) {
  const c = t.counter?.enabled ? t.counter : null;
  const pi = PRIORITIES.indexOf(t.priority);
  let dueAt = null;
  if (t.dueDate) dueAt = t.dueAt && toYmd(t.dueAt) === t.dueDate ? t.dueAt : isoLocal(new Date(t.dueDate + "T00:00:00").getTime());
  return {
    Id: t.id, Title: t.title || "", Description: t.description || null,
    Priority: pi < 0 ? 1 : pi, Pinned: !!t.pinned, Solved: !!t.solved, Hidden: !!t.hidden,
    FollowUpAt: isoLocal(t.reminderAt), NotifyOnFollowUp: t.reminderAt ? (t.notifyOnFollowUp ?? true) : !!t.notifyOnFollowUp,
    DueAt: dueAt, NotifyOnDue: !!t.notifyOnDue,
    CreatedAt: isoLocal(t.createdAt), UpdatedAt: isoLocal(t.updatedAt || t.createdAt),
    CompletedAt: t.solved ? isoLocal(t.solvedAt) : null, CompletionNote: t.solved ? (t.completionNote || null) : null,
    AllowDecimals: !!c?.allowDecimals, CurrentValue: c ? Number(c.count) || 0 : 0,
    GoalValue: c && Number(c.goal) ? Number(c.goal) : null, AutoSolveOnGoal: !!c?.autoSolve,
    StepSize: c && Number(c.step) ? Number(c.step) : 1, Unit: c?.unit || "",
    Notes: (t.notes || []).map(n => ({ Id: n.id, Body: n.text, CreatedAt: isoLocal(n.at), UpdatedAt: isoLocal(n.updatedAt || n.at) })),
    Images: [], CounterHistory: c?.history || [],
  };
}
function exportPayload(lists) {
  return {
    Version: 1, ExportedAt: isoLocal(Date.now()),
    Lists: lists.map(l => ({ Id: l.uuid || l.id, Name: l.name, Type: l.type ?? 0, Tasks: sortTasks(tasksOf(l.id)).map(toDesktopTask) })),
  };
}
function exportPdf(l, fileName) {
  const tasks = sortTasks(tasksOf(l.id));
  const lines = (t) => {
    const parts = [`${t.solved ? "[x]" : "[ ]"} ${t.title || "Untitled"}`];
    const meta = [cap(t.priority || "medium")];
    if (t.dueDate) meta.push("Due " + t.dueDate);
    if (t.counter?.enabled) meta.push(`Counter ${t.counter.count || 0}/${t.counter.goal || 0}`);
    if (t.pinned) meta.push("Pinned");
    return { head: parts[0], meta: meta.join(" · "), desc: t.description || "", notes: (t.notes || []).map(n => `- ${n.text}`) };
  };
  const jsPDF = window.jspdf?.jsPDF;
  if (!jsPDF) {
    const txt = [`${l.name}`, `Exported ${new Date().toLocaleString()}`, ""].concat(tasks.flatMap(t => {
      const x = lines(t); return [x.head, "    " + x.meta, ...(x.desc ? x.desc.split("\n").map(s => "    " + s) : []), ...x.notes.map(n => "    " + n), ""];
    })).join("\n");
    download(`${safeName(fileName)}.txt`, txt, "text/plain");
    return;
  }
  const pdf = new jsPDF({ unit: "pt", format: "letter" });
  const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight(), M = 54;
  let y = M;
  const need = h => { if (y + h > H - M) { pdf.addPage(); y = M; } };
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(22); pdf.text(l.name, M, y); y += 20;
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(10); pdf.setTextColor(120);
  pdf.text(`${tasks.filter(t => t.solved).length}/${tasks.length} solved · Exported ${new Date().toLocaleString()}`, M, y); y += 26;
  pdf.setTextColor(0);
  if (!tasks.length) { pdf.setFontSize(12); pdf.text("No tasks.", M, y); }
  for (const t of tasks) {
    const x = lines(t);
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(12);
    const head = pdf.splitTextToSize(x.head, W - M * 2);
    need(head.length * 15 + 14);
    pdf.text(head, M, y); y += head.length * 15;
    pdf.setFont("helvetica", "normal"); pdf.setFontSize(9.5); pdf.setTextColor(110);
    pdf.text(x.meta, M + 18, y); y += 13; pdf.setTextColor(0);
    pdf.setFontSize(10.5);
    for (const block of [x.desc, ...x.notes].filter(Boolean)) {
      const ls = pdf.splitTextToSize(block, W - M * 2 - 18);
      for (const ln of ls) { need(13); pdf.text(ln, M + 18, y); y += 13; }
    }
    y += 10;
  }
  pdf.save(`${safeName(fileName)}.pdf`);
}

/* =========================================================
   Import (tolerant of the desktop app's export shape)
   ========================================================= */
function toYmd(v) {
  if (!v) return null;
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  const d = new Date(typeof v === "number" && v < 1e12 ? v * 1000 : v);
  return isNaN(d) ? null : ymd(d);
}
function toMs(v) {
  if (!v) return null;
  if (typeof v === "number") return v < 1e12 ? v * 1000 : v;
  const d = new Date(v); return isNaN(d) ? null : d.getTime();
}
// Case-insensitive key lookup so both the desktop app's "Title" and "title" styles work
function pick(o, ...keys) {
  if (!o || typeof o !== "object") return undefined;
  for (const k of keys) if (o[k] !== undefined) return o[k];
  const lower = {}; for (const k of Object.keys(o)) lower[k.toLowerCase()] = k;
  for (const k of keys) { const real = lower[k.toLowerCase()]; if (real !== undefined && o[real] !== undefined) return o[real]; }
  return undefined;
}
function normImage(im) {
  if (typeof im === "string") {
    if (im.startsWith("data:image")) return im;
    if (im.length > 200 && /^[A-Za-z0-9+/=\s]+$/.test(im)) return "data:image/png;base64," + im.replace(/\s/g, "");
    return null;   // a file path on the PC — the website can't read those
  }
  if (im && typeof im === "object") {
    const v = pick(im, "DataUrl", "Data", "Base64", "Content", "Bytes");
    if (typeof v === "string") return normImage(v);
  }
  return null;
}
function normTask(t) {
  if (typeof t === "string") t = { Title: t };
  let pr = pick(t, "Priority", "prio");
  if (typeof pr === "number" || /^\d+$/.test(String(pr ?? ""))) pr = PRIORITIES[Math.min(2, Math.max(0, Number(pr)))];
  pr = String(pr ?? "").toLowerCase();
  if (!PRIORITIES.includes(pr)) pr = S.settings.defaultPriority || "medium";
  const solved = !!(pick(t, "Solved", "done", "completed", "isSolved", "checked") ?? false);

  let notes = pick(t, "Notes", "comments") ?? [];
  if (typeof notes === "string") notes = notes ? [notes] : [];
  notes = (Array.isArray(notes) ? notes : []).map(n => typeof n === "string"
    ? { id: newId(), text: n, at: Date.now(), updatedAt: Date.now(), by: "" }
    : { id: String(pick(n, "Id") || newId()), text: String(pick(n, "Body", "text", "note") ?? ""),
        at: toMs(pick(n, "CreatedAt", "at", "date")) || Date.now(), updatedAt: toMs(pick(n, "UpdatedAt")) || toMs(pick(n, "CreatedAt", "at")) || Date.now(),
        by: pick(n, "by", "author") || "" })
    .filter(n => n.text);

  // Counter: desktop uses CurrentValue / GoalValue / StepSize / Unit / AllowDecimals / AutoSolveOnGoal
  const webC = pick(t, "counter");
  const goal = pick(t, "GoalValue", "goal");
  const cur = Number(pick(t, "CurrentValue", "count")) || 0;
  const history = pick(t, "CounterHistory");
  let counter = null;
  if (webC && typeof webC === "object") counter = { enabled: true, step: 1, unit: "", allowDecimals: false, history: [], ...webC };
  else if (goal != null || cur !== 0 || (Array.isArray(history) && history.length)) {
    counter = {
      enabled: true, count: cur, goal: Number(goal) || 0,
      step: Number(pick(t, "StepSize")) || 1, unit: String(pick(t, "Unit") || ""),
      allowDecimals: !!pick(t, "AllowDecimals"),
      autoSolve: pick(t, "AutoSolveOnGoal", "autoSolve") ?? S.settings.autoSolveCounters,
      history: Array.isArray(history) ? history : [],
    };
  }

  const rem = toMs(pick(t, "FollowUpAt", "reminderAt", "reminder"));
  const dueRaw = pick(t, "DueAt", "dueDate", "due");
  const images = (pick(t, "Images") || []);
  const imgData = (Array.isArray(images) ? images : []).map(normImage);
  return {
    srcId: pick(t, "Id") != null ? String(pick(t, "Id")) : null,
    title: String(pick(t, "Title", "name", "text") ?? "Untitled"),
    description: String(pick(t, "Description", "desc", "details") ?? ""),
    solved, pinned: !!pick(t, "Pinned"), hidden: !!pick(t, "Hidden"), priority: pr,
    dueDate: toYmd(dueRaw), dueAt: typeof dueRaw === "string" && dueRaw.includes("T") ? dueRaw : null,
    notifyOnDue: !!pick(t, "NotifyOnDue"),
    reminderAt: rem, reminderFired: rem ? rem < Date.now() : false, reminderBy: rem ? S.user.uid : null,
    notifyOnFollowUp: !!pick(t, "NotifyOnFollowUp"),
    counter, notes, imageCount: 0,
    createdAt: toMs(pick(t, "CreatedAt", "created")) || Date.now(),
    updatedAt: toMs(pick(t, "UpdatedAt")) || Date.now(),
    solvedAt: solved ? (toMs(pick(t, "CompletedAt", "solvedAt")) || Date.now()) : null,
    completionNote: solved ? (pick(t, "CompletionNote", "completionNote") || null) : null,
    createdBy: S.user.uid,
    _images: imgData.filter(Boolean),
    _skippedImages: imgData.filter(x => !x).length,
  };
}
function normImport(data) {
  let lists = pick(data, "Lists");
  if (!Array.isArray(lists)) {
    if (Array.isArray(data)) lists = data.length && pick(data[0], "Tasks", "items") ? data : [{ Name: "Imported", Tasks: data }];
    else if (data && Array.isArray(pick(data, "Tasks", "items"))) lists = [data];
  }
  if (!lists?.length) throw new Error("No lists found in that file.");
  return lists.map(l => ({
    srcId: pick(l, "Id") != null ? String(pick(l, "Id")) : null,
    name: String(pick(l, "Name", "title") ?? "Imported list"),
    type: Number(pick(l, "Type")) || 0,
    tasks: (pick(l, "Tasks", "items") ?? []).map(normTask),
  }));
}
async function dataUrlToCompressed(url) {
  const blob = await (await fetch(url)).blob();
  return compressImage(blob);
}
$("#import-file").onchange = async e => {
  const file = e.target.files[0]; e.target.value = "";
  if (!file) return;
  let lists;
  try { lists = normImport(JSON.parse(await file.text())); }
  catch (err) { return toast("Couldn't read that file: " + err.message, { error: true, ms: 7000 }); }
  const taskCount = lists.reduce((n, l) => n + l.tasks.length, 0);
  const mode = await choiceModal("Import",
    `Found <b>${lists.length}</b> list${lists.length === 1 ? "" : "s"} with <b>${taskCount}</b> task${taskCount === 1 ? "" : "s"}.<br><br>
     Lists are matched to your existing lists by name; unmatched lists are created new.
     For tasks that already exist (same title), do you want to <b>replace</b> them with the imported version, or <b>merge</b> (keep yours, add any new notes)?`,
    [{ label: "Cancel", value: null }, { label: "Merge", value: "merge" }, { label: "Replace", value: "replace", cls: "primary" }]);
  if (!mode) return;
  toast("Importing…");
  try {
    let added = 0, replaced = 0, merged = 0, newLists = 0, imgs = 0, skippedImgs = 0;
    const validId = id => id && !id.includes("/") && id.length <= 200;
    for (const il of lists) {
      const nm = il.name.trim().toLowerCase();
      const target = allAccessibleLists().find(x => canEdit(x) && (x.id === il.srcId || (il.srcId && x.uuid === il.srcId))) ||
                     allAccessibleLists().find(x => canEdit(x) && x.name.trim().toLowerCase() === nm);
      let lid = target?.id;
      if (!lid) {
        const ref = await addDoc(listCol(), { name: il.name, uuid: validId(il.srcId) ? il.srcId : newId(), type: il.type, ownerId: S.user.uid, ownerEmail: S.email, ownerName: S.user.displayName || "", sharedEmails: [], roles: {}, createdAt: Date.now() + newLists });
        lid = ref.id; newLists++;
      }
      const existing = target ? tasksOf(lid) : [];
      const ops = [];
      for (const t of il.tasks) {
        const { srcId, _images, _skippedImages, ...data } = t;
        skippedImgs += _skippedImages;
        const match = existing.find(x => srcId && x.id === srcId) ||
                      existing.find(x => (x.title || "").trim().toLowerCase() === data.title.trim().toLowerCase());
        let writeId = null, writeImages = false;
        if (!match) {
          writeId = validId(srcId) ? srcId : newId();
          data.imageCount = _images.length;
          ops.push(() => setDoc(doc(db, "lists", lid, "tasks", writeId), data)); added++; writeImages = true;
        } else if (mode === "replace") {
          writeId = match.id;
          const keepImgs = !_images.length;
          data.imageCount = keepImgs ? (match.imageCount || 0) : _images.length;
          ops.push(async () => {
            if (!keepImgs) {
              const old = await getDocs(query(imgCol(lid), where("taskId", "==", match.id)));
              await Promise.all(old.docs.map(x => deleteDoc(x.ref)));
            }
            await setDoc(doc(db, "lists", lid, "tasks", match.id), data);
          });
          replaced++; writeImages = !keepImgs;
        } else {
          const haveIds = new Set((match.notes || []).map(n => n.id));
          const haveTxt = new Set((match.notes || []).map(n => n.text));
          const extra = data.notes.filter(n => !haveIds.has(n.id) && !haveTxt.has(n.text));
          const patch = {};
          if (extra.length) patch.notes = [...(match.notes || []), ...extra];
          if (!match.description && data.description) patch.description = data.description;
          if (!match.completionNote && data.completionNote) patch.completionNote = data.completionNote;
          if (Object.keys(patch).length) { patch.updatedAt = Date.now(); ops.push(() => updateDoc(doc(db, "lists", lid, "tasks", match.id), patch)); merged++; }
        }
        if (writeImages && _images.length) {
          const tid = writeId;
          ops.push(async () => {
            for (const url of _images) {
              try { await addDoc(imgCol(lid), { taskId: tid, data: await dataUrlToCompressed(url), addedAt: Date.now(), addedBy: S.user.uid }); imgs++; }
              catch (_) { skippedImgs++; }
            }
          });
        }
      }
      for (let i = 0; i < ops.length; i += 20) await Promise.all(ops.slice(i, i + 20).map(f => f()));
    }
    toast(`Import done: ${added} added${replaced ? `, ${replaced} replaced` : ""}${merged ? `, ${merged} merged` : ""}${newLists ? ` · ${newLists} new list${newLists === 1 ? "" : "s"}` : ""}${imgs ? ` · ${imgs} image${imgs === 1 ? "" : "s"}` : ""}.`, { ms: 8000 });
    if (skippedImgs) toast(`${skippedImgs} image${skippedImgs === 1 ? "" : "s"} couldn't be imported (the file only had a PC file path, not the picture itself).`, { error: true, ms: 9000 });
  } catch (err) { fail(err, "Import failed"); }
};

/* =========================================================
   Reminders & daily summary (run while the site is open)
   ========================================================= */
function checkReminders() {
  if (!S.user) return;
  const now = Date.now();
  for (const [lid, m] of S.tasks) {
    const l = listById(lid); if (!l) continue;
    for (const t of m.values()) {
      if (!t.reminderAt || t.reminderFired || t.reminderAt > now) continue;
      if (t.reminderBy && t.reminderBy !== S.user.uid) continue;
      const key = lid + "/" + t.id + "/" + t.reminderAt;
      if (S.firedLocal.has(key)) continue;
      S.firedLocal.add(key);
      if (!t.solved || S.settings.notifyCompleted) notify(`Reminder: ${t.title}`, l.name, () => openTask(lid, t.id));
      if (canEdit(l)) updateDoc(doc(db, "lists", lid, "tasks", t.id), { reminderFired: true }).catch(() => { });
    }
  }
  if (S.settings.dailySummary && new Date().getHours() >= 7) {
    const k = `lf_summary_${S.user.uid}`;
    let last = null; try { last = localStorage.getItem(k); } catch (_) { }
    const td = todayStr();
    const ls = allAccessibleLists();
    if (last !== td && ls.length && ls.every(l => S.loaded.has(l.id))) {
      try { localStorage.setItem(k, td); } catch (_) { }
      const due = [];
      for (const l of allAccessibleLists()) for (const t of tasksOf(l.id)) if (t.dueDate === td && !t.solved) due.push(t.title);
      notify(due.length ? `Today: ${due.length} task${due.length === 1 ? "" : "s"} due` : "Nothing due today 🎉",
        due.slice(0, 6).join(", ") + (due.length > 6 ? "…" : ""), () => go({ type: "today" }));
    }
  }
}
setInterval(checkReminders, 30000);
// Re-render at midnight so "Today" and due labels stay correct
let lastDay = todayStr();
setInterval(() => { if (todayStr() !== lastDay) { lastDay = todayStr(); mountedKey = null; renderAll(); } }, 60000);
