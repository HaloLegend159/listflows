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

const VERSION = "2.0.0";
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
const addDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
const trunc = (s, n) => s.length > n ? s.slice(0, n - 1) + "…" : s;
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
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function fmtDue(s) {
  const [y, m, d] = s.split("-").map(Number);
  if (!y || !m || !d) return s;
  if (s === todayStr()) return "Today";
  if (s === addDays(1)) return "Tomorrow";
  if (s === addDays(-1)) return "Yesterday";
  const dt = new Date(y, m - 1, d);
  const diff = (dt - new Date(new Date().toDateString())) / 864e5;
  if (diff > 1 && diff < 7) return DAYS[dt.getDay()];
  return `${MONTHS[m - 1]} ${d}${y !== new Date().getFullYear() ? ", " + y : ""}`;
}
function fmtDateTime(ms) {
  const d = new Date(ms);
  if (isNaN(d)) return "";
  let h = d.getHours(); const ap = h >= 12 ? "PM" : "AM"; h = h % 12 || 12;
  const day = ymd(d) === todayStr() ? "Today" : ymd(d) === addDays(1) ? "Tomorrow" : `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  return `${day}, ${h}:${pad(d.getMinutes())} ${ap}`;
}
function ago(ms) {
  if (!ms) return "";
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  const d = new Date(ms);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}${d.getFullYear() !== new Date().getFullYear() ? ", " + d.getFullYear() : ""}`;
}
function toLocalInput(ms) { const x = new Date(ms); return `${ymd(x)}T${pad(x.getHours())}:${pad(x.getMinutes())}`; }
function safeName(s) { return (s || "spruced-list").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_") || "spruced-list"; }
function download(name, text, mime = "application/json") {
  const blob = new Blob([text], { type: mime });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
function autosize(t) { t.style.height = "auto"; t.style.height = t.scrollHeight + "px"; }
const typing = el => el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
const initial = s => (s || "?").trim()[0]?.toUpperCase() || "?";

/* ---------- icons (single stroke set) ---------- */
const P = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4h12l-2 4.5L17 13H5"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01"/>',
  note: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  dots: '<circle cx="5" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="19" cy="12" r="1.2" fill="currentColor"/>',
  pin: '<path d="M12 17v5"/><path d="M9 3h6l-1 7 4 4H6l4-4z"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.5 3.3-5.5 6.5-5.5s5.9 2 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18.5 14.8c1.7.6 2.8 2.3 3 5.2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  move: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
  hash: '<path d="M4 9h16M4 15h16M10 3 8 21M16 3l-2 18"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  minus: '<path d="M5 12h14"/>',
  inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  printer: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>',
  sort: '<path d="M3 6h12M3 12h8M3 18h4"/><path d="M18 5v14M15 16l3 3 3-3"/>',
  filter: '<path d="M3 5h18l-7 8.5V19l-4 2v-7.5z"/>',
  checkSquare: '<rect x="3" y="3" width="18" height="18" rx="4"/><path d="m8 12 3 3 5-6"/>',
  blank: '',
  folder: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.2h7.5A2.5 2.5 0 0 1 21 9.7v7.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/>',
  folderPlus: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.2h7.5A2.5 2.5 0 0 1 21 9.7v7.8a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/><path d="M12 11v5M9.5 13.5h5"/>',
  chev: '<path d="m9 6 6 6-6 6"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
};
const ic = (name, size = 16, sw = 1.8) => `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ""}</svg>`;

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
  pinnedLists: [],     // list ids pinned to the top of the sidebar
  sortBy: {},          // listId -> sort key
  folders: [],         // [{ id, name, collapsed }] personal folders in the sidebar
  listFolder: {},      // listId -> folderId
};
const S = {
  user: null, email: "",
  myLists: new Map(), sharedLists: new Map(),
  tasks: new Map(),          // listId -> Map(taskId -> task)
  taskUnsubs: new Map(),     // listId -> unsubscribe
  unsubs: [],
  settings: { ...DEFAULT_SETTINGS },
  view: { type: "today" },
  filter: "open", search: "",
  firedLocal: new Set(),
  loaded: new Set(),
  retries: new Map(),
  sharedSubscribed: false,
  lastAddList: null,
  justDone: new Map(),   // tasks just checked off stay visible for a moment
  drafts: {},            // unsent "Add a task" text, per list
  fpri: new Set(), fdue: null,     // filters for the current list
  selMode: false, sel: new Set(), lastPick: null,   // multi-select
};
const listById = id => S.myLists.get(id) || S.sharedLists.get(id);
const isOwner = l => !!l && l.ownerId === S.user?.uid;
const canEdit = l => !!l && (isOwner(l) || (l.roles || {})[S.email] === "edit");
const tasksOf = id => [...(S.tasks.get(id)?.values() || [])];
const taskOf = (lid, tid) => S.tasks.get(lid)?.get(tid);
const listCol = () => collection(db, "lists");
const taskCol = lid => collection(db, "lists", lid, "tasks");
const taskRef = (lid, tid) => doc(db, "lists", lid, "tasks", tid);
const imgCol = lid => collection(db, "lists", lid, "images");
const sortLists = m => [...m.values()].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
const sortTasks = arr => arr.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (a.createdAt || 0) - (b.createdAt || 0));
const allAccessibleLists = () => [...sortLists(S.myLists), ...sortLists(S.sharedLists)];
const editableLists = () => allAccessibleLists().filter(canEdit);
const myName = () => S.user?.displayName || S.email;

/* =========================================================
   Toasts, notifications, confetti
   ========================================================= */
function toast(msg, opts = {}) {
  const t = document.createElement("div");
  t.className = "toast" + (opts.error ? " err" : "") + (opts.onClick ? " click" : "");
  t.innerHTML = `<span class="msg"></span>${opts.action ? `<button class="act">${esc(opts.action.label)}</button>` : ""}`;
  $(".msg", t).textContent = msg;
  if (opts.onClick) t.onclick = e => { if (!e.target.closest(".act")) { opts.onClick(); t.remove(); } };
  if (opts.action) $(".act", t).onclick = () => { t.remove(); opts.action.fn(); };
  const box = $("#toasts");
  while (box.children.length >= 3) box.firstElementChild.remove();
  box.appendChild(t);
  setTimeout(() => t.remove(), opts.ms || (opts.action ? 6000 : 3500));
}
function fail(e, what = "Something went wrong") {
  console.error(e);
  const code = e?.code || "";
  toast(code === "permission-denied" ? `${what}: you don't have permission.` : `${what}${e?.message ? ": " + e.message : ""}`, { error: true, ms: 6000 });
}
function notify(title, body, onClick) {
  toast(`${title}${body ? " · " + body : ""}`, { onClick, ms: 8000 });
  if ("Notification" in window && Notification.permission === "granted") {
    try {
      const n = new Notification(title, { body });
      n.onclick = () => { window.focus(); onClick && onClick(); n.close(); };
    } catch (_) { /* some mobile browsers only allow service-worker notifications */ }
  }
}
function confetti() {
  if (!S.settings.confetti) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const c = $("#confetti"), ctx = c.getContext("2d");
  c.width = innerWidth; c.height = innerHeight;
  const colors = ["#3ea57a", "#5fc497", "#e39b37", "#e5484d", "#6c8cff", "#e9b44c"];
  const ps = Array.from({ length: 140 }, () => ({
    x: innerWidth / 2 + (Math.random() - .5) * 240, y: innerHeight * .4,
    vx: (Math.random() - .5) * 15, vy: -Math.random() * 14 - 5,
    r: Math.random() * 6 + 4, c: colors[Math.random() * colors.length | 0],
    rot: Math.random() * 6, vr: (Math.random() - .5) * .35,
  }));
  const start = performance.now(), dur = 2400;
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
  wrap.className = "modal-back";
  wrap.innerHTML = `<div class="modal ${cls}" role="dialog" aria-modal="true">${html}</div>`;
  $("#modal-root").appendChild(wrap);
  const el = wrap.querySelector(".modal");
  const close = () => { wrap.remove(); document.removeEventListener("keydown", kd, true); };
  const req = () => onRequestClose ? onRequestClose() : close();
  const kd = e => {
    if (e.key === "Escape" && $("#modal-root").lastElementChild === wrap) { e.stopPropagation(); e.preventDefault(); req(); }
  };
  document.addEventListener("keydown", kd, true);
  let downOnBack = false;
  wrap.addEventListener("mousedown", e => { downOnBack = e.target === wrap; });
  wrap.addEventListener("click", e => { if (e.target === wrap && downOnBack) req(); });
  return { el, close };
}
function promptModal(title, value = "", ok = "Save", placeholder = "") {
  return new Promise(res => {
    const m = openModal(`<div class="modal-in"><h2>${esc(title)}</h2>
      <input class="input" id="pm-in" value="${esc(value)}" placeholder="${esc(placeholder)}" maxlength="120">
      <div class="modal-actions"><button class="btn" id="pm-c">Cancel</button><button class="btn primary" id="pm-ok">${esc(ok)}</button></div></div>`,
      { onRequestClose: () => { m.close(); res(null); } });
    const inp = $("#pm-in", m.el);
    setTimeout(() => { inp.focus(); inp.select(); }, 20);
    const done = () => { const v = inp.value.trim(); if (!v) { inp.focus(); return; } m.close(); res(v); };
    $("#pm-ok", m.el).onclick = done;
    $("#pm-c", m.el).onclick = () => { m.close(); res(null); };
    inp.onkeydown = e => { if (e.key === "Enter") done(); };
  });
}
function choiceModal(title, msg, buttons) {
  return new Promise(res => {
    const m = openModal(`<div class="modal-in"><h2>${esc(title)}</h2><p>${msg}</p>
      <div class="modal-actions">${buttons.map((b, i) => `<button class="btn ${b.cls || ""}" data-i="${i}">${esc(b.label)}</button>`).join("")}</div></div>`,
      { onRequestClose: () => { m.close(); res(null); } });
    $$("[data-i]", m.el).forEach(b => b.onclick = () => { m.close(); res(buttons[+b.dataset.i].value); });
    setTimeout(() => $$("[data-i]", m.el).pop()?.focus(), 20);
  });
}
const confirmModal = (title, msg, ok = "Delete", cls = "danger") =>
  choiceModal(title, msg, [{ label: "Cancel", value: false }, { label: ok, value: true, cls }]);

let menuEl = null;
function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; document.removeEventListener("mousedown", menuOutside, true); } }
function menuOutside(e) { if (menuEl && !menuEl.contains(e.target)) closeMenu(); }
function showMenu(anchor, items, { align = "right" } = {}) {
  closeMenu();
  const m = document.createElement("div");
  m.className = "menu"; m.setAttribute("role", "menu");
  m.innerHTML = items.map((it, i) => it === "-" ? `<div class="menu-sep"></div>` :
    it.heading ? `<div class="menu-label">${esc(it.heading)}</div>` :
    `<button data-i="${i}" role="menuitem" class="${it.danger ? "danger" : ""}">${it.icon ? ic(it.icon, 15) : ""}<span>${esc(it.label)}</span>${it.k ? `<span class="k">${esc(it.k)}</span>` : ""}</button>`).join("");
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  let top = r.bottom + 4, left = align === "left" ? r.left : r.right - m.offsetWidth;
  if (top + m.offsetHeight > innerHeight - 8) top = r.top - m.offsetHeight - 4;
  m.style.top = Math.max(8, top) + "px"; m.style.left = Math.min(innerWidth - m.offsetWidth - 8, Math.max(8, left)) + "px";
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
let authMode = "signup";   // most visitors on the landing page are new
const LANDING_TITLE = document.title;
const yr = $("#yr"); if (yr) yr.textContent = new Date().getFullYear();
function showAuth() {
  $("#app").classList.add("hidden");
  $("#auth").classList.remove("hidden");
  document.documentElement.classList.remove("authed");
  document.body.classList.add("landing-ready");
  document.body.classList.remove("app-ready");
  document.title = LANDING_TITLE;
  try { localStorage.removeItem("sl_signed_in"); } catch (_) { }
}
function authError(e) {
  const map = {
    "auth/invalid-credential": "Wrong email or password.",
    "auth/wrong-password": "Wrong email or password.",
    "auth/user-not-found": "No account with that email.",
    "auth/email-already-in-use": "That email already has an account. Sign in instead.",
    "auth/weak-password": "Password must be at least 6 characters.",
    "auth/invalid-email": "Enter a valid email address.",
    "auth/missing-password": "Enter your password.",
    "auth/popup-closed-by-user": "",
    "auth/cancelled-popup-request": "",
    "auth/unauthorized-domain": "This domain isn't authorized in Firebase (Authentication → Settings → Authorized domains).",
    "auth/operation-not-allowed": "That sign-in method isn't enabled in Firebase.",
    "auth/too-many-requests": "Too many attempts. Try again in a few minutes.",
  };
  $("#auth-err").textContent = map[e.code] ?? (e.message || "Sign-in failed.");
}
function setAuthMode(mode) {
  authMode = mode;
  const up = mode === "signup";
  $("#auth-title").textContent = up ? "Create your free account" : "Welcome back";
  $("#auth-sub").textContent = up ? "Your lists stay private until you share them." : "Sign in to your lists.";
  $("#auth-submit").textContent = up ? "Create account" : "Sign in";
  $("#auth-toggle").textContent = up ? "I already have an account" : "Create an account";
  $("#auth-forgot").classList.toggle("hidden", up);
  $("#auth-pass").autocomplete = up ? "new-password" : "current-password";
  $("#auth-err").textContent = "";
}
$("#auth-toggle").onclick = () => setAuthMode(authMode === "signin" ? "signup" : "signin");
$$("[data-auth]").forEach(b => b.addEventListener("click", () => {
  setAuthMode(b.dataset.auth);
  const card = $("#auth-card");
  card.scrollIntoView({ behavior: "smooth", block: "center" });
  const box = $(".auth-box", card); box.classList.remove("flash"); void box.offsetWidth; box.classList.add("flash");
  setTimeout(() => $("#auth-email").focus({ preventScroll: true }), 350);
}));
$("#auth-form").onsubmit = async e => {
  e.preventDefault();
  $("#auth-err").textContent = "";
  const email = $("#auth-email").value.trim(), pass = $("#auth-pass").value;
  const btn = $("#auth-submit"); btn.disabled = true;
  try {
    if (authMode === "signin") await signInWithEmailAndPassword(auth, email, pass);
    else {
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      try { await sendEmailVerification(cred.user); } catch (_) { }
      toast("Account created. Check your email for a verification link.", { ms: 7000 });
    }
  } catch (err) { authError(err); }
  btn.disabled = false;
};
$("#auth-google").onclick = async () => {
  $("#auth-err").textContent = "";
  try { await signInWithPopup(auth, new GoogleAuthProvider()); } catch (err) { authError(err); }
};
$("#auth-forgot").onclick = async () => {
  const email = $("#auth-email").value.trim();
  if (!email) { $("#auth-err").textContent = "Enter your email above, then click Forgot password."; return; }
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
  document.body.classList.add("app-ready");
  try { localStorage.setItem("sl_signed_in", "1"); } catch (_) { }
  start();
});

function stopAll() {
  S.unsubs.forEach(u => u()); S.unsubs = [];
  S.taskUnsubs.forEach(u => u()); S.taskUnsubs.clear();
  S.myLists.clear(); S.sharedLists.clear(); S.tasks.clear(); S.loaded.clear(); S.retries.clear();
  S.sharedSubscribed = false;
  S.view = { type: "today" }; mountedKey = null;
  closeMenu(); $("#modal-root").innerHTML = "";
  closeDrawer(true);
}

/* =========================================================
   Data subscriptions
   ========================================================= */
function draftStoreKey() { return "sl_drafts_" + S.user.uid; }
function loadDrafts() { try { S.drafts = JSON.parse(localStorage.getItem(draftStoreKey()) || "{}") || {}; } catch (_) { S.drafts = {}; } }
function setDraft(key, text) {
  if (text && text.trim()) S.drafts[key] = text; else delete S.drafts[key];
  try { localStorage.setItem(draftStoreKey(), JSON.stringify(S.drafts)); } catch (_) { }
}
function start() {
  loadDrafts();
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
  S.filter = defaultFilter();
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
  // includeMetadataChanges so we also hear when Firebase confirms a brand-new list is saved
  snap.docChanges({ includeMetadataChanges: true }).forEach(ch => {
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
    if (S.taskUnsubs.has(l.id)) continue;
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
      if (listById(lid) && tries <= 10) { S.retries.set(lid, tries); setTimeout(syncTaskSubs, Math.min(500 * tries, 4000)); }
      else {
        if (listById(lid)) toast(`Couldn't load tasks for “${listById(lid).name}” (${e.code || "error"}). Try reloading the page.`, { error: true, ms: 9000 });
        dropTasks(lid); renderAll();
      }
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
const defaultFilter = () => S.settings.showSolved ? "all" : "open";
function go(view) {
  if (!(view.type === "list" && S.view.type === "list" && S.view.id === view.id)) {
    S.fpri = new Set(); S.fdue = null;
    exitSelect(true);
  }
  if (view.type === "list" && (S.view.type !== "list" || S.view.id !== view.id)) {
    S.search = ""; S.filter = defaultFilter();
  }
  if (D.lid && !(view.type === "list" && view.id === D.lid) && view.type !== "today") closeDrawer(true);
  if (D.lid && view.type === "list" && view.id !== D.lid) closeDrawer(true);
  S.view = view;
  document.body.classList.remove("nav-open");
  $("#main").scrollTop = 0;
  renderAll();
}
function renderAll() {
  if (!S.user) return;
  renderSidebar();
  renderMain();
  if (D.tid) renderDrawer();
}

function openCount(lid) { return tasksOf(lid).filter(t => !t.solved).length; }
function todayCount() {
  const td = todayStr(); let n = 0;
  for (const l of allAccessibleLists()) for (const t of tasksOf(l.id)) if (!t.solved && t.dueDate && t.dueDate <= td) n++;
  return n;
}

function renderSidebar() {
  const v = S.view;
  const tc = todayCount();
  $("#nav-today").className = "nav" + (v.type === "today" ? " active" : "");
  $("#nav-today").innerHTML = `${ic("sun")}<span class="name">Today</span>${tc ? `<span class="count">${tc}</span>` : ""}`;
  $("#nav-settings").className = "nav" + (v.type === "settings" ? " active" : "");
  $("#nav-settings").innerHTML = `${ic("gear")}<span class="name">Settings</span>`;
  $("#new-list").innerHTML = ic("plus", 14, 2);
  $("#menu-btn").innerHTML = ic("menu", 18);
  $("#acct-av").textContent = initial(myName());
  $("#acct-em").textContent = S.email;

  const item = (l, shared) => {
    const active = v.type === "list" && v.id === l.id;
    const n = openCount(l.id);
    const icon = !shared && l.sharedEmails?.length ? `<span title="Shared with ${l.sharedEmails.length}" style="color:var(--faint);display:flex">${ic("users", 13)}</span>` : "";
    return `<button class="nav ${shared ? "two" : ""} ${active ? "active" : ""}" data-list="${l.id}" draggable="true">
      <span class="dot"></span>
      <span class="name">${esc(l.name)}${shared ? `<span class="sub">${esc(l.ownerName || l.ownerEmail || "")}</span>` : ""}</span>
      ${icon}${n ? `<span class="count">${n}</span>` : ""}</button>`;
  };
  const pinnedIds = (S.settings.pinnedLists || []).filter(id => listById(id));
  const pinSet = new Set(pinnedIds);
  $("#pinned-wrap").classList.toggle("hidden", !pinnedIds.length);
  $("#pinned-lists").innerHTML = pinnedIds.map(id => item(listById(id), !isOwner(listById(id)))).join("");
  const folders = S.settings.folders || [];
  const unpinned = allAccessibleLists().filter(l => !pinSet.has(l.id));
  const foldersHtml = folders.map(f => {
    const ls = unpinned.filter(l => folderOf(l.id) === f.id);
    const hasActive = v.type === "list" && ls.some(l => l.id === v.id);
    return `<div class="folder ${f.collapsed && !hasActive ? "collapsed" : ""}" data-folder="${f.id}">
      <div class="folder-head" data-drop="${f.id}">
        <button class="folder-toggle" data-act="folder-toggle" aria-expanded="${!(f.collapsed && !hasActive)}"><span class="chev">${ic("chev", 12, 2)}</span>${ic("folder", 15)}<span class="name">${esc(f.name)}</span>${ls.length ? `<span class="count">${ls.length}</span>` : ""}</button>
        <button class="icon-btn folder-more" data-act="folder-menu" aria-label="Folder options">${ic("dots", 14)}</button>
      </div>
      <div class="folder-body" data-drop="${f.id}">${ls.map(l => item(l, !isOwner(l))).join("") || `<div class="side-empty">Drag lists here, or use a list's ••• menu</div>`}</div>
    </div>`;
  }).join("");
  const mine = sortLists(S.myLists).filter(l => !pinSet.has(l.id) && !folderOf(l.id));
  $("#my-lists").innerHTML = foldersHtml + (mine.length ? mine.map(l => item(l, false)).join("") :
    (folders.length || !S.myLists.size ? (S.myLists.size ? "" : `<div class="side-empty">No lists yet</div>`) : `<div class="side-empty">All your lists are pinned</div>`));

  if (!S.user.emailVerified) {
    $("#shared-lists").innerHTML = `<div class="verify">Verify your email to see lists people share with you.
      <div class="links"><button class="link" data-act="resend">Resend email</button><button class="link" data-act="recheck">I've verified</button></div></div>`;
  } else {
    const shared = sortLists(S.sharedLists).filter(l => !pinSet.has(l.id) && !folderOf(l.id));
    $("#shared-lists").innerHTML = shared.length ? shared.map(l => item(l, true)).join("") : `<div class="side-empty">Nothing shared with you yet</div>`;
  }
}

function renderMain() {
  const v = S.view;
  const key = v.type === "list" ? "list:" + v.id : v.type;
  if (key !== mountedKey) { mountedKey = key; mountView(v); }
  updateView(v);
  $("#topbar-title").textContent = v.type === "today" ? "Today" : v.type === "settings" ? "Settings" : (listById(v.id)?.name || "");
  document.title = (v.type === "today" ? "Today" : v.type === "settings" ? "Settings" : (listById(v.id)?.name || "List")) + " · Spruced List";
}

function addRowHtml(today) {
  return `<div class="add-row" id="add-row">${ic("plus", 16, 2)}
    <input id="add-input" placeholder="Add a task" maxlength="300" autocomplete="off" aria-label="Add a task">
    <span class="add-hint">Enter to add</span><span class="draft-hint" title="Not added yet. Click here and press Enter to add it.">Draft</span>
    ${today ? `<select class="input" id="add-list" title="Add to list"></select>` : ""}</div>`;
}

function mountView(v) {
  const root = $("#view");
  if (v.type === "today") {
    const d = new Date();
    root.innerHTML = `<div class="page">
      <div class="head"><div class="head-main">
        <div class="eyebrow">${d.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</div>
        <h1 class="title">Today</h1><div class="subline" id="subline"></div></div></div>
      <div id="rows"></div><div class="rows" style="border-top:none">${addRowHtml(true)}</div></div>`;
    bindAddRow(true);
  } else if (v.type === "list") {
    root.innerHTML = `<div class="page">
      <div class="head">
        <div class="head-main">
          <button class="eyebrow crumb hidden" id="list-crumb" data-act="folder-of-list"></button>
          <input class="title" id="list-title" maxlength="120" aria-label="List name" spellcheck="false">
          <div class="subline" id="subline"></div>
        </div>
        <div class="head-actions" id="head-actions"></div>
      </div>
      <div class="toolbar">
        <div class="tool-left">
          <div class="seg" id="filters" role="tablist">
            <button data-f="open">Open</button><button data-f="all">All</button><button data-f="done">Done</button>
          </div>
          <button class="btn ghost sm" id="sort-btn" data-act="sort-menu"></button>
          <button class="btn ghost sm" id="filter-btn" data-act="filter-menu"></button>
          <button class="btn ghost sm" id="select-btn" data-act="select-toggle"></button>
        </div>
        <div class="search">${ic("search", 14)}<input class="input" id="search" placeholder="Search" autocomplete="off"><kbd>/</kbd></div>
      </div>
      <div class="filter-bar hidden" id="filter-bar"></div>
      <div class="rows" id="rows"></div>
      <div id="add-wrap">${addRowHtml(false)}</div>
    </div>`;
    const s = $("#search");
    s.value = S.search;
    s.oninput = () => { S.search = s.value; updateView(S.view); };
    s.onkeydown = e => { if (e.key === "Escape") { s.value = ""; S.search = ""; s.blur(); updateView(S.view); } };
    $("#filters").onclick = e => { const b = e.target.closest("[data-f]"); if (!b) return; S.filter = b.dataset.f; updateView(S.view); };
    const t = $("#list-title");
    const saveName = () => {
      const l = listById(v.id); if (!l || !isOwner(l)) return;
      const name = t.value.trim();
      if (!name) { t.value = l.name; return; }
      if (name !== l.name) updateDoc(doc(db, "lists", v.id), { name }).catch(err => fail(err, "Couldn't rename"));
    };
    t.onkeydown = e => { if (e.key === "Enter") t.blur(); if (e.key === "Escape") { t.value = listById(v.id)?.name || ""; t.blur(); } };
    t.onblur = saveName;
    bindAddRow(false);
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
  const meta = [];
  if (S.settings.showPriorityLabels && pr !== "low" && !t.solved) meta.push(`<span class="m-pri p-${pr}">${ic("flag", 12)}${cap(pr)}</span>`);
  if (t.dueDate) {
    const cls = !t.solved && t.dueDate < td ? "over" : t.dueDate === td ? "today" : "";
    meta.push(`<span class="m-due ${cls}">${ic("cal", 12)}${esc(fmtDue(t.dueDate))}</span>`);
  }
  if (t.reminderAt && !t.reminderFired && !t.solved) meta.push(`<span>${ic("bell", 12)}${esc(fmtDateTime(t.reminderAt))}</span>`);
  if (showList) meta.push(`<span>${ic("list", 12)}${esc(l?.name || "")}</span>`);
  if (t.notes?.length) meta.push(`<span title="Notes">${ic("note", 12)}${t.notes.length}</span>`);
  if (t.imageCount) meta.push(`<span title="Images">${ic("image", 12)}${t.imageCount}</span>`);
  if (t.description && !t.solved) meta.push(`<span title="Has details">${ic("file", 12)}</span>`);
  if (t.solved && t.completionNote) meta.push(`<span class="m-cnote" title="${esc(t.completionNote)}">${esc(trunc(t.completionNote, 90))}</span>`);
  const c = t.counter?.enabled ? t.counter : null;
  const sel = D.lid === lid && D.tid === t.id;
  const picking = S.selMode && S.view.type === "list";
  const picked = picking && S.sel.has(t.id);
  return `<div class="row ${t.solved ? "done" : ""} ${sel && !picking ? "sel" : ""} ${picked ? "picked" : ""}" data-list="${lid}" data-task="${t.id}">
    ${picking
      ? `<button class="sbox" data-act="pick" aria-label="${picked ? "Deselect" : "Select"}">${ic("check", 11, 3)}</button>`
      : `<button class="chk p-${pr}" data-act="solve" ${ro ? "disabled" : ""} aria-label="${t.solved ? "Mark as not done" : "Mark as done"}">${ic("check", 11, 3)}</button>`}
    <div class="row-body" data-act="open">
      <div class="row-title">${t.pinned ? `<span class="pin" title="Pinned">${ic("pin", 13)}</span>` : ""}<span>${esc(t.title || "Untitled")}</span></div>
      ${meta.length ? `<div class="row-meta">${meta.join("")}</div>` : ""}
    </div>
    ${c ? `<div class="ctr"><button class="icon-btn" data-act="dec" ${ro ? "disabled" : ""} aria-label="Decrease">${ic("minus", 14)}</button><span>${fmtNum(c.count, c.allowDecimals)}${c.goal ? " / " + fmtNum(c.goal, c.allowDecimals) : ""}${c.unit ? " " + esc(c.unit) : ""}</span><button class="icon-btn" data-act="inc" ${ro ? "disabled" : ""} aria-label="Increase">${ic("plus", 14)}</button></div>` : ""}
    <button class="icon-btn row-more" data-act="menu" aria-label="Task options">${ic("dots")}</button>
  </div>`;
}

function emptyHtml(icon, t, d) { return `<div class="empty">${ic(icon, 28, 1.5)}<div class="t">${t}</div>${d ? `<div class="d">${d}</div>` : ""}</div>`; }

function updateToday() {
  const td = todayStr();
  const due = [], overdue = [];
  for (const l of allAccessibleLists()) {
    for (const t of tasksOf(l.id)) {
      if (!t.dueDate) continue;
      if (t.dueDate === td) due.push([l.id, t]);
      else if (t.dueDate < td && !t.solved) overdue.push([l.id, t]);
    }
  }
  const sortFn = (a, b) => (a[1].solved ? 1 : 0) - (b[1].solved ? 1 : 0) || (b[1].pinned ? 1 : 0) - (a[1].pinned ? 1 : 0) ||
    PRIORITIES.indexOf(b[1].priority) - PRIORITIES.indexOf(a[1].priority) || (a[1].createdAt || 0) - (b[1].createdAt || 0);
  due.sort(sortFn); overdue.sort((a, b) => a[1].dueDate.localeCompare(b[1].dueDate));
  const openToday = due.filter(x => !x[1].solved).length;
  $("#subline").textContent = openToday + overdue.length
    ? `${openToday} due today${overdue.length ? ` · ${overdue.length} overdue` : ""}`
    : "";
  let html = "";
  if (overdue.length) html += `<div class="group over">Overdue <span class="n">${overdue.length}</span></div><div class="rows">${overdue.map(([l, t]) => taskRow(l, t, { showList: true })).join("")}</div>`;
  if (due.length) html += `${overdue.length ? `<div class="group">Today <span class="n">${due.length}</span></div>` : ""}<div class="rows">${due.map(([l, t]) => taskRow(l, t, { showList: true })).join("")}</div>`;
  if (!html) html = emptyHtml("checkCircle", "Nothing due today", "Tasks with today's due date show up here. Add one below.");
  $("#rows").innerHTML = html;

  const sel = $("#add-list"), lists = editableLists();
  $("#add-row").classList.toggle("hidden", !lists.length);
  const cur = sel.value || S.lastAddList;
  sel.innerHTML = lists.map(l => `<option value="${l.id}">${esc(l.name)}</option>`).join("");
  if (cur && lists.some(l => l.id === cur)) sel.value = cur;
}

function updateList(lid) {
  const l = listById(lid);
  if (!l) { $("#rows").innerHTML = `<div class="loading">Loading…</div>`; return; }
  const owner = isOwner(l), edit = canEdit(l);
  const t = $("#list-title");
  t.readOnly = !owner;
  t.title = owner ? "Click to rename" : "";
  if (document.activeElement !== t) t.value = l.name;
  const fid = folderOf(lid), crumb = $("#list-crumb");
  crumb.classList.toggle("hidden", !fid);
  if (fid) crumb.innerHTML = `${ic("folder", 12)}${esc(folderById(fid)?.name || "")}`;

  const all = tasksOf(lid);
  const open = all.filter(x => !x.solved).length, done = all.length - open;
  let sub = `<span>${open} open${done ? ` · ${done} done` : ""}</span>`;
  if (!owner) sub += `<span class="pill">${ic("users", 12)}Shared by ${esc(l.ownerName || l.ownerEmail)}</span>${edit ? "" : `<span class="pill warn">${ic("eye", 12)}View only</span>`}`;
  else if (l.sharedEmails?.length) sub += `<span class="pill" title="${esc(l.sharedEmails.join(", "))}">${ic("users", 12)}Shared with ${l.sharedEmails.length === 1 ? esc(l.sharedEmails[0]) : l.sharedEmails.length + " people"}</span>`;
  $("#subline").innerHTML = sub;

  $("#head-actions").innerHTML = (owner ? `<button class="btn" data-act="share">${ic("users", 15)}Share</button>` : "") +
    `<button class="icon-btn" data-act="list-menu" aria-label="List options" style="width:32px;height:32px">${ic("dots")}</button>`;
  $$("#filters [data-f]").forEach(b => b.classList.toggle("on", b.dataset.f === S.filter));

  const q = S.search.trim().toLowerCase();
  const sortKey = getSort(lid);
  let ts = applySort(all.slice(), sortKey);
  if (S.filter === "open") ts = ts.filter(x => !x.solved || S.justDone.has(x.id));
  if (S.filter === "done") { ts = ts.filter(x => x.solved); if (sortKey === "manual") ts.sort((a, b) => (b.solvedAt || 0) - (a.solvedAt || 0)); }
  if (q) ts = ts.filter(x => (x.title || "").toLowerCase().includes(q) || (x.description || "").toLowerCase().includes(q));
  const filtering = S.fpri.size || S.fdue;
  if (filtering) ts = ts.filter(passesFilters);

  // toolbar state
  $("#sort-btn").innerHTML = `${ic("sort", 14)}${sortKey === "manual" ? "Sort" : esc(SORTS[sortKey])}`;
  $("#sort-btn").classList.toggle("on", sortKey !== "manual");
  const nf = S.fpri.size + (S.fdue ? 1 : 0);
  $("#filter-btn").innerHTML = `${ic("filter", 14)}Filter${nf ? ` <span class="badge-n">${nf}</span>` : ""}`;
  $("#filter-btn").classList.toggle("on", !!nf);
  $("#select-btn").innerHTML = S.selMode ? `${ic("x", 14)}Cancel` : `${ic("checkSquare", 14)}Select`;
  $("#select-btn").classList.toggle("on", S.selMode);
  const fb = $("#filter-bar");
  if (filtering) {
    const parts = [...PRIORITIES].reverse().filter(p => S.fpri.has(p)).map(cap);
    fb.innerHTML = `<span>Showing ${parts.length ? parts.join(", ") + " priority" : "all priorities"}${S.fdue ? " · " + DUE_FILTERS[S.fdue].toLowerCase() : ""}</span><span class="n">${ts.length} task${ts.length === 1 ? "" : "s"}</span><button class="link" data-act="clear-filters">Clear filters</button>`;
    fb.classList.remove("hidden");
  } else fb.classList.add("hidden");
  $("#view").classList.toggle("selmode", S.selMode);

  let html = ts.map(x => taskRow(lid, x)).join("");
  if (!html) {
    if (q) html = emptyHtml("search", "No matching tasks", `Nothing in this list matches “${esc(S.search.trim())}”.`);
    else if (filtering) html = emptyHtml("filter", "No tasks match these filters", `<button class="link" data-act="clear-filters">Clear filters</button>`);
    else if (!all.length) html = edit ? "" : emptyHtml("inbox", "This list is empty");
    else if (S.filter === "open") html = emptyHtml("checkCircle", "All done", `${done} completed task${done === 1 ? "" : "s"}. Switch to Done to see ${done === 1 ? "it" : "them"}.`);
    else html = emptyHtml("inbox", "No completed tasks yet");
  }
  $("#rows").innerHTML = html;
  $("#add-wrap").classList.toggle("hidden", !edit || S.filter === "done" || !!q || !!filtering || S.selMode);
  const inp = $("#add-input");
  inp.placeholder = all.length ? "Add a task" : "Add your first task";
  renderBulk();
}

/* ---------- sorting & filtering ---------- */
const SORTS = { manual: "Order added", due: "Due date", priority: "Priority", name: "Name (A–Z)", newest: "Newest first", updated: "Recently updated" };
const DUE_FILTERS = { overdue: "Overdue", today: "Due today", week: "Due in the next 7 days", none: "No due date" };
const getSort = lid => S.settings.sortBy?.[lid] || "manual";
function applySort(arr, key) {
  const pri = t => PRIORITIES.indexOf(t.priority);
  const noDue = t => t.dueDate ? 0 : 1;
  const cmp = {
    manual: (a, b) => (a.createdAt || 0) - (b.createdAt || 0),
    due: (a, b) => noDue(a) - noDue(b) || (a.dueDate || "").localeCompare(b.dueDate || "") || pri(b) - pri(a),
    priority: (a, b) => pri(b) - pri(a) || noDue(a) - noDue(b) || (a.dueDate || "").localeCompare(b.dueDate || "") || (a.createdAt || 0) - (b.createdAt || 0),
    name: (a, b) => (a.title || "").localeCompare(b.title || "", undefined, { numeric: true, sensitivity: "base" }),
    newest: (a, b) => (b.createdAt || 0) - (a.createdAt || 0),
    updated: (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0),
  }[key] || ((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  return arr.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || cmp(a, b));
}
function passesFilters(t) {
  if (S.fpri.size && !S.fpri.has(PRIORITIES.includes(t.priority) ? t.priority : "medium")) return false;
  const td = todayStr();
  switch (S.fdue) {
    case "overdue": return !!t.dueDate && t.dueDate < td && !t.solved;
    case "today": return t.dueDate === td;
    case "week": return !!t.dueDate && t.dueDate <= addDays(6) && (t.dueDate >= td || !t.solved);
    case "none": return !t.dueDate;
  }
  return true;
}
function sortMenu(anchor) {
  const lid = S.view.id, cur = getSort(lid);
  showMenu(anchor, [{ heading: "Sort tasks by" }, ...Object.entries(SORTS).map(([k, label]) => ({
    label, icon: k === cur ? "check" : "blank",
    onClick: () => saveSettings({ sortBy: { ...(S.settings.sortBy || {}), [lid]: k } }),
  })), { heading: "Pinned tasks always stay on top" }], { align: "left" });
}
function filterMenu(anchor) {
  const again = () => { updateView(S.view); setTimeout(() => filterMenu($("#filter-btn")), 0); };
  const items = [{ heading: "Priority" },
    ...[...PRIORITIES].reverse().map(p => ({ label: cap(p), icon: S.fpri.has(p) ? "check" : "blank", onClick: () => { S.fpri.has(p) ? S.fpri.delete(p) : S.fpri.add(p); again(); } })),
    "-", { heading: "Due date" },
    { label: "Any time", icon: !S.fdue ? "check" : "blank", onClick: () => { S.fdue = null; again(); } },
    ...Object.entries(DUE_FILTERS).map(([k, label]) => ({ label, icon: S.fdue === k ? "check" : "blank", onClick: () => { S.fdue = S.fdue === k ? null : k; again(); } })),
  ];
  if (S.fpri.size || S.fdue) items.push("-", { label: "Clear filters", icon: "x", onClick: () => { S.fpri.clear(); S.fdue = null; updateView(S.view); } });
  showMenu(anchor, items, { align: "left" });
}

/* ---------- multi-select ---------- */
function enterSelect(tid) {
  if (S.view.type !== "list") return;
  if (D.tid) closeDrawer(true);
  S.selMode = true;
  if (tid) { S.sel.add(tid); S.lastPick = tid; }
  document.body.classList.add("selecting");
  updateView(S.view);
}
function exitSelect(silent = false) {
  if (!S.selMode && !S.sel.size) return;
  S.selMode = false; S.sel.clear(); S.lastPick = null;
  document.body.classList.remove("selecting");
  $("#bulk")?.classList.add("hidden");
  if (!silent && S.user) updateView(S.view);
}
function visibleTaskIds() { return $$("#rows .row").map(r => r.dataset.task); }
function pickRow(tid, range = false) {
  if (range && S.lastPick) {
    const ids = visibleTaskIds(); const a = ids.indexOf(S.lastPick), b = ids.indexOf(tid);
    if (a >= 0 && b >= 0) { for (let i = Math.min(a, b); i <= Math.max(a, b); i++) S.sel.add(ids[i]); }
  } else if (S.sel.has(tid)) S.sel.delete(tid);
  else S.sel.add(tid);
  S.lastPick = tid;
  updateView(S.view);
}
function pickedTasks() { const lid = S.view.id; return [...S.sel].map(id => taskOf(lid, id)).filter(Boolean); }
function renderBulk() {
  const bar = $("#bulk");
  if (!S.selMode || S.view.type !== "list") { bar.classList.add("hidden"); return; }
  for (const id of [...S.sel]) if (!taskOf(S.view.id, id)) S.sel.delete(id);
  const n = S.sel.size, edit = canEdit(listById(S.view.id));
  const ts = pickedTasks();
  const allDone = n && ts.every(t => t.solved), allPinned = n && ts.every(t => t.pinned);
  const dis = !n ? "disabled" : "", edis = !n || !edit ? "disabled" : "";
  const vis = visibleTaskIds();
  const allPicked = vis.length && vis.every(id => S.sel.has(id));
  bar.innerHTML = `<span class="n">${n ? `${n} selected` : "Select tasks"}</span>
    <button data-b="all">${allPicked ? "Deselect all" : "Select all"}</button><span class="sep"></span>
    <button data-b="done" ${edis}>${ic("check", 14)}${allDone ? "Not done" : "Done"}</button>
    <button data-b="pri" ${edis}>${ic("flag", 14)}Priority</button>
    <button data-b="due" ${edis}>${ic("cal", 14)}Due</button>
    <button data-b="pin" ${edis}>${ic("pin", 14)}${allPinned ? "Unpin" : "Pin"}</button>
    <button data-b="move" ${edis}>${ic("move", 14)}Move</button>
    <button data-b="copy" ${dis}>${ic("copy", 14)}Copy</button>
    <button data-b="dup" ${edis}>${ic("copy", 14)}Duplicate</button>
    <button data-b="del" class="danger" ${edis}>${ic("trash", 14)}Delete</button><span class="sep"></span>
    <button data-b="x" aria-label="Exit selection" title="Exit selection (Esc)">${ic("x", 14)}</button>`;
  bar.classList.remove("hidden");
}
async function inChunks(items, fn) { for (let i = 0; i < items.length; i += 20) await Promise.all(items.slice(i, i + 20).map(fn)); }
$("#bulk").addEventListener("click", async e => {
  const b = e.target.closest("button[data-b]"); if (!b || b.disabled) return;
  const lid = S.view.id, ts = pickedTasks(), n = ts.length;
  const plural = `${n} task${n === 1 ? "" : "s"}`;
  switch (b.dataset.b) {
    case "x": return exitSelect();
    case "all": {
      const vis = visibleTaskIds();
      if (vis.every(id => S.sel.has(id))) S.sel.clear(); else vis.forEach(id => S.sel.add(id));
      return updateView(S.view);
    }
    case "done": {
      const target = !ts.every(t => t.solved), prev = ts.map(t => [t.id, t.solved, t.solvedAt ?? null]);
      exitSelect();
      await inChunks(ts, t => patchTask(lid, t.id, { solved: target, solvedAt: target ? Date.now() : null }));
      if (target) confetti();
      toast(`Marked ${plural} ${target ? "done" : "not done"}`, { action: { label: "Undo", fn: () => inChunks(prev, ([id, sv, sa]) => patchTask(lid, id, { solved: sv, solvedAt: sa })) } });
      return;
    }
    case "pri": return showMenu(b, [...PRIORITIES].reverse().map(p => ({ label: cap(p), icon: "flag", onClick: async () => {
      exitSelect(); await inChunks(ts, t => patchTask(lid, t.id, { priority: p })); toast(`Set ${plural} to ${cap(p)} priority`);
    } })), { align: "left" });
    case "due": return showMenu(b, [
      ["Today", todayStr()], ["Tomorrow", addDays(1)], ["Next week", addDays(7)], ["Remove due date", null],
    ].map(([label, d]) => ({ label, icon: d ? "cal" : "x", onClick: async () => {
      exitSelect(); await inChunks(ts, t => patchTask(lid, t.id, { dueDate: d, dueAt: null })); toast(d ? `Set ${plural} due ${fmtDue(d).toLowerCase()}` : `Removed due dates from ${plural}`);
    } })), { align: "left" });
    case "pin": {
      const target = !ts.every(t => t.pinned);
      exitSelect(); await inChunks(ts, t => patchTask(lid, t.id, { pinned: target }));
      return;
    }
    case "dup":
      exitSelect();
      try { await inChunks(ts, t => copyTask(lid, t, lid, { titleSuffix: " (copy)" })); toast(`Duplicated ${plural}`); }
      catch (err) { fail(err, "Couldn't duplicate"); }
      return;
    case "move": case "copy": return bulkMoveCopy(lid, ts, b.dataset.b === "move");
    case "del": {
      exitSelect();
      try {
        const saved = [];
        await inChunks(ts, async t => {
          const imgs = t.imageCount ? (await getDocs(query(imgCol(lid), where("taskId", "==", t.id)))).docs.map(d => ({ id: d.id, data: d.data() })) : [];
          saved.push({ t: { ...t }, imgs });
          await Promise.all(imgs.map(im => deleteDoc(doc(db, "lists", lid, "images", im.id))));
          await deleteDoc(taskRef(lid, t.id));
        });
        toast(`Deleted ${plural}`, { ms: 8000, action: { label: "Undo", fn: () => inChunks(saved, async ({ t, imgs }) => {
          const { id, ...data } = t;
          await setDoc(taskRef(lid, id), data);
          await Promise.all(imgs.map(im => setDoc(doc(db, "lists", lid, "images", im.id), im.data)));
        }).catch(err => fail(err, "Couldn't restore")) } });
      } catch (err) { fail(err, "Couldn't delete"); }
      return;
    }
  }
});
function bulkMoveCopy(lid, ts, move) {
  const targets = editableLists().filter(x => x.id !== lid);
  if (!targets.length) return toast("Create another list first, then you can move or copy tasks into it.", { error: true });
  const n = ts.length;
  const m = openModal(`<div class="modal-in"><h2>${move ? "Move" : "Copy"} ${n} task${n === 1 ? "" : "s"}</h2>
    <p>Choose where they should go.</p>
    <select class="input" id="mc-sel">${targets.map(x => `<option value="${x.id}">${esc(x.name)}${isOwner(x) ? "" : " (shared)"}</option>`).join("")}</select>
    <div class="modal-actions"><button class="btn" id="mc-c">Cancel</button><button class="btn primary" id="mc-ok">${move ? "Move" : "Copy"}</button></div></div>`);
  $("#mc-c", m.el).onclick = m.close;
  $("#mc-ok", m.el).onclick = async () => {
    const dst = $("#mc-sel", m.el).value;
    m.close(); exitSelect();
    try {
      await inChunks(ts, async t => { await copyTask(lid, t, dst); if (move) await deleteTaskDeep(lid, t.id); });
      toast(`${move ? "Moved" : "Copied"} ${n} task${n === 1 ? "" : "s"} to ${listById(dst)?.name || "list"}`, { action: { label: "Open list", fn: () => go({ type: "list", id: dst }) } });
    } catch (err) { fail(err, `Couldn't ${move ? "move" : "copy"} tasks`); }
  };
}

function bindAddRow(today) {
  const inp = $("#add-input");
  const key = today ? "today" : S.view.id;
  const row = $("#add-row");
  const sync = () => row.classList.toggle("has-draft", !!inp.value.trim());
  inp.value = S.drafts[key] || "";
  sync();
  inp.oninput = () => { setDraft(key, inp.value); sync(); };
  inp.onkeydown = async e => {
    if (e.key === "Escape") { inp.value = ""; setDraft(key, ""); sync(); inp.blur(); return; }
    if (e.key !== "Enter" || e.isComposing) return;
    e.preventDefault();
    const title = inp.value.trim(); if (!title) return;
    const lid = today ? $("#add-list").value : S.view.id;
    if (!lid || !canEdit(listById(lid))) return;
    inp.value = ""; setDraft(key, ""); sync();
    if (today) S.lastAddList = lid;
    try { await quickAdd(lid, title, today ? { dueDate: todayStr() } : {}); }
    catch (err) { inp.value = title; setDraft(key, title); sync(); fail(err, "Couldn't add task"); }
  };
  if (today) $("#add-list").onchange = e => { S.lastAddList = e.target.value; };
}

/* =========================================================
   Sidebar & main events
   ========================================================= */
$("#nav-today").onclick = () => go({ type: "today" });
$("#nav-settings").onclick = () => go({ type: "settings" });
$("#menu-btn").onclick = () => document.body.classList.toggle("nav-open");
$("#scrim").onclick = () => { if (document.body.classList.contains("nav-open")) document.body.classList.remove("nav-open"); else closeDrawer(); };
$("#account-btn").onclick = e => showMenu(e.currentTarget, [
  { heading: S.email },
  { label: "Settings", icon: "gear", onClick: () => go({ type: "settings" }) },
  { label: "Sign out", icon: "logout", onClick: () => signOut(auth) },
], { align: "left" });
$("#sidebar").addEventListener("click", async e => {
  const fAct = e.target.closest('[data-act="folder-toggle"], [data-act="folder-menu"]');
  if (fAct) {
    const fid = fAct.closest("[data-folder]").dataset.folder;
    if (fAct.dataset.act === "folder-menu") return folderMenu(fAct, fid);
    const folders = S.settings.folders || [];
    return saveSettings({ folders: folders.map(f => f.id === fid ? { ...f, collapsed: !f.collapsed } : f) });
  }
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
async function createList(folderId = null) {
  const f = folderId ? folderById(folderId) : null;
  const name = await promptModal(f ? `New list in “${f.name}”` : "New list", "", "Create list", "e.g. Work, Groceries, House projects");
  if (!name) return;
  try {
    const ref = await addDoc(listCol(), {
      name, uuid: newId(), type: 0, ownerId: S.user.uid, ownerEmail: S.email, ownerName: S.user.displayName || "",
      sharedEmails: [], roles: {}, createdAt: Date.now(),
    });
    if (folderId) setListFolder(ref.id, folderId, true);
    go({ type: "list", id: ref.id });
    setTimeout(() => $("#add-input")?.focus(), 50);
  } catch (err) { fail(err, "Couldn't create list"); }
}
$("#new-list").onclick = e => showMenu(e.currentTarget, [
  { label: "New list", icon: "list", onClick: () => createList() },
  { label: "New folder", icon: "folderPlus", onClick: () => createFolder() },
], { align: "left" });

/* =========================================================
   Folders (personal to each account, like pinned lists)
   ========================================================= */
const folderById = id => (S.settings.folders || []).find(f => f.id === id);
const folderOf = lid => { const f = (S.settings.listFolder || {})[lid]; return f && folderById(f) ? f : null; };
function setListFolder(lid, fid, quiet = false) {
  const map = { ...(S.settings.listFolder || {}) };
  if (fid) map[lid] = fid; else delete map[lid];
  const patch = { listFolder: map };
  if (fid) patch.folders = (S.settings.folders || []).map(f => f.id === fid ? { ...f, collapsed: false } : f);
  saveSettings(patch);
  if (!quiet) toast(fid ? `Moved “${listById(lid)?.name || "list"}” to ${folderById(fid)?.name}` : `Removed “${listById(lid)?.name || "list"}” from its folder`);
}
async function createFolder(thenAddList = null) {
  const name = await promptModal("New folder", "", "Create folder", "e.g. Work, Home, Projects");
  if (!name) return null;
  const f = { id: newId(), name, collapsed: false };
  saveSettings({ folders: [...(S.settings.folders || []), f] });
  if (thenAddList) setListFolder(thenAddList, f.id);
  return f.id;
}
function folderPicker(anchor, lid) {
  const cur = folderOf(lid), folders = S.settings.folders || [];
  showMenu(anchor, [
    { heading: "Put this list in" },
    ...folders.map(f => ({ label: f.name, icon: f.id === cur ? "check" : "folder", onClick: () => { if (f.id !== cur) setListFolder(lid, f.id); } })),
    ...(cur ? [{ label: "No folder", icon: "x", onClick: () => setListFolder(lid, null) }] : []),
    ...(folders.length ? ["-"] : []),
    { label: "New folder…", icon: "folderPlus", onClick: () => createFolder(lid) },
  ], { align: "left" });
}
function folderMenu(anchor, fid) {
  const f = folderById(fid); if (!f) return;
  const folders = S.settings.folders || [], i = folders.indexOf(f);
  const move = d => { const arr = folders.slice(); arr.splice(i, 1); arr.splice(i + d, 0, f); saveSettings({ folders: arr }); };
  showMenu(anchor, [
    { label: "New list in this folder", icon: "plus", onClick: () => createList(fid) },
    { label: "Rename…", icon: "edit", onClick: async () => {
      const name = await promptModal("Rename folder", f.name, "Rename");
      if (name && name !== f.name) saveSettings({ folders: folders.map(x => x.id === fid ? { ...x, name } : x) });
    } },
    ...(i > 0 ? [{ label: "Move up", icon: "blank", onClick: () => move(-1) }] : []),
    ...(i < folders.length - 1 ? [{ label: "Move down", icon: "blank", onClick: () => move(1) }] : []),
    "-",
    { label: "Delete folder", icon: "trash", danger: true, onClick: async () => {
      const n = allAccessibleLists().filter(l => folderOf(l.id) === fid).length;
      const ok = await confirmModal("Delete this folder?", `<b>${esc(f.name)}</b> will be removed.${n ? ` Its ${n} list${n === 1 ? "" : "s"} won't be deleted. They'll move back to My lists or Shared with me.` : ""}`, "Delete folder");
      if (!ok) return;
      const map = { ...(S.settings.listFolder || {}) };
      for (const k of Object.keys(map)) if (map[k] === fid) delete map[k];
      saveSettings({ folders: folders.filter(x => x.id !== fid), listFolder: map });
    } },
  ], { align: "left" });
}
// Drag lists onto a folder (or back onto "My lists" / "Shared with me") on desktop
let dragList = null;
$("#sidebar").addEventListener("dragstart", e => {
  const li = e.target.closest("[data-list]"); if (!li) return;
  dragList = li.dataset.list;
  e.dataTransfer.effectAllowed = "move";
  try { e.dataTransfer.setData("text/plain", listById(dragList)?.name || ""); } catch (_) { }
  li.classList.add("dragging");
});
$("#sidebar").addEventListener("dragend", () => { dragList = null; $$(".drop-over, .dragging").forEach(x => x.classList.remove("drop-over", "dragging")); });
$("#sidebar").addEventListener("dragover", e => {
  if (!dragList) return;
  const t = e.target.closest("[data-drop]"); if (!t) return;
  e.preventDefault(); e.dataTransfer.dropEffect = "move";
  const zone = t.closest(".folder")?.querySelector(".folder-head") || t;
  $$(".drop-over").forEach(x => x !== zone && x.classList.remove("drop-over"));
  zone.classList.add("drop-over");
});
$("#sidebar").addEventListener("dragleave", e => {
  const t = e.target.closest("[data-drop]"); if (t && !t.contains(e.relatedTarget)) (t.closest(".folder")?.querySelector(".folder-head") || t).classList.remove("drop-over");
});
$("#sidebar").addEventListener("drop", e => {
  if (!dragList) return;
  const t = e.target.closest("[data-drop]"); if (!t) return;
  e.preventDefault();
  const fid = t.dataset.drop || null;
  if ((folderOf(dragList) || null) !== fid) setListFolder(dragList, fid);
  dragList = null;
  $$(".drop-over, .dragging").forEach(x => x.classList.remove("drop-over", "dragging"));
});

let suppressClick = false;
$("#view").addEventListener("click", async e => {
  if (suppressClick) { suppressClick = false; e.preventDefault(); return; }
  const anyRow = e.target.closest(".row");
  if (anyRow && S.view.type === "list") {
    const onCtl = e.target.closest('[data-act="menu"], [data-act="inc"], [data-act="dec"]');
    if (S.selMode && !onCtl) { pickRow(anyRow.dataset.task, e.shiftKey); return; }
    if (!S.selMode && (e.ctrlKey || e.metaKey) && !onCtl) { e.preventDefault(); enterSelect(anyRow.dataset.task); return; }
  }
  const el = e.target.closest("[data-act]");
  if (!el) return;
  const act = el.dataset.act;
  const row = el.closest(".row");
  if (row) {
    const lid = row.dataset.list, tid = row.dataset.task;
    const t = taskOf(lid, tid);
    if (!t) return;
    if (act === "open") openTask(lid, tid);
    else if (act === "solve") toggleSolved(lid, t);
    else if (act === "inc" || act === "dec") bumpCounter(lid, t, act === "inc" ? 1 : -1);
    else if (act === "menu") taskMenu(el, lid, t);
    return;
  }
  const lid = S.view.id;
  const l = listById(lid);
  if (!l) return;
  if (act === "share") openShare(lid);
  else if (act === "list-menu") listMenu(el, l);
  else if (act === "sort-menu") sortMenu(el);
  else if (act === "filter-menu") filterMenu(el);
  else if (act === "select-toggle") S.selMode ? exitSelect() : enterSelect();
  else if (act === "clear-filters") { S.fpri.clear(); S.fdue = null; updateView(S.view); }
  else if (act === "folder-of-list") folderPicker(el, lid);
});
// Long-press a task on phones to start selecting
let pressTimer = null, pressXY = null;
$("#view").addEventListener("touchstart", e => {
  const row = e.target.closest(".row"); if (!row || S.view.type !== "list" || e.target.closest("button")) return;
  pressXY = [e.touches[0].clientX, e.touches[0].clientY];
  pressTimer = setTimeout(() => {
    pressTimer = null; suppressClick = true;
    if (navigator.vibrate) navigator.vibrate(15);
    S.selMode ? pickRow(row.dataset.task) : enterSelect(row.dataset.task);
  }, 450);
}, { passive: true });
$("#view").addEventListener("touchmove", e => {
  if (pressTimer && pressXY && Math.hypot(e.touches[0].clientX - pressXY[0], e.touches[0].clientY - pressXY[1]) > 10) { clearTimeout(pressTimer); pressTimer = null; }
}, { passive: true });
$("#view").addEventListener("touchend", () => { if (pressTimer) { clearTimeout(pressTimer); pressTimer = null; } });

function togglePinList(lid) {
  const cur = (S.settings.pinnedLists || []).filter(id => listById(id));
  saveSettings({ pinnedLists: cur.includes(lid) ? cur.filter(x => x !== lid) : [...cur, lid] });
}
function listMenu(anchor, l) {
  const lid = l.id;
  const pinned = (S.settings.pinnedLists || []).includes(lid);
  const items = [
    { label: pinned ? "Unpin from sidebar" : "Pin to sidebar", icon: "pin", onClick: () => togglePinList(lid) },
    { label: folderOf(lid) ? "Move to another folder…" : "Add to folder…", icon: "folder", onClick: () => folderPicker(anchor, lid) },
    { label: "Select tasks", icon: "checkSquare", onClick: () => enterSelect() },
    "-"];
  if (isOwner(l)) items.push(
    { label: "Rename", icon: "edit", onClick: () => { const t = $("#list-title"); t.focus(); t.select(); } },
    { label: "Share…", icon: "users", onClick: () => openShare(lid) },
    "-");
  items.push(
    { label: "Export as PDF", icon: "printer", onClick: () => exportPdf(l, l.name) },
    { label: "Export as JSON", icon: "download", onClick: () => download(`${safeName(l.name)}.json`, JSON.stringify(exportPayload([l]), null, 2)) },
    "-");
  if (isOwner(l)) items.push({ label: "Delete list", icon: "trash", danger: true, onClick: async () => {
    const n = tasksOf(lid).length;
    const ok = await confirmModal("Delete this list?", `<b>${esc(l.name)}</b> and its ${n} task${n === 1 ? "" : "s"} will be permanently deleted${l.sharedEmails?.length ? " for everyone it's shared with" : ""}.`, "Delete list");
    if (ok) deleteListDeep(lid);
  } });
  else items.push({ label: "Leave list", icon: "logout", danger: true, onClick: async () => {
    const ok = await confirmModal("Leave this list?", `You'll lose access to <b>${esc(l.name)}</b> until ${esc(l.ownerName || l.ownerEmail)} shares it with you again.`, "Leave");
    if (!ok) return;
    const roles = { ...(l.roles || {}) }; delete roles[S.email];
    try {
      await updateDoc(doc(db, "lists", lid), { sharedEmails: (l.sharedEmails || []).filter(x => x !== S.email), roles });
      go({ type: "today" });
    } catch (err) { fail(err, "Couldn't leave list"); }
  } });
  showMenu(anchor, items);
}

// Keyboard shortcuts
document.addEventListener("keydown", e => {
  if (e.defaultPrevented || $("#modal-root").children.length) return;
  if (e.key === "Escape") {
    if (menuEl) { closeMenu(); return; }
    if (document.body.classList.contains("nav-open")) { document.body.classList.remove("nav-open"); return; }
    if (S.selMode) { exitSelect(); return; }
    if (D.tid) { closeDrawer(); return; }
    return;
  }
  if (S.selMode && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a" && !typing(document.activeElement)) {
    e.preventDefault(); visibleTaskIds().forEach(id => S.sel.add(id)); updateView(S.view); return;
  }
  if (typing(document.activeElement) || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key === "n" || e.key === "N") { const i = $("#add-input"); if (i && i.offsetParent) { e.preventDefault(); i.focus(); i.scrollIntoView({ block: "nearest" }); } }
  else if (e.key === "/") { const s = $("#search"); if (s) { e.preventDefault(); s.focus(); } }
});
// Clicking empty space closes the task panel
document.addEventListener("mousedown", e => {
  if (!D.tid) return;
  const t = e.target;
  if (t.closest("#drawer, .row, .menu, .modal-back, #toasts, .add-row, .topbar, #sidebar, .scrim, #bulk")) return;
  closeDrawer();
});

/* =========================================================
   Task actions
   ========================================================= */
function patchTask(lid, tid, patch) {
  // Show the change immediately, then save. If saving fails, put it back.
  const t = taskOf(lid, tid), now = Date.now();
  let prev = null;
  if (t) {
    prev = {}; for (const k of Object.keys(patch)) prev[k] = t[k];
    Object.assign(t, patch, { updatedAt: now });
    renderSoon();
  }
  return updateDoc(taskRef(lid, tid), { ...patch, updatedAt: now }).catch(err => {
    if (t && prev) { Object.assign(t, prev); renderSoon(); }
    fail(err, "Couldn't save");
  });
}
let renderQueued = false;
function renderSoon() { if (renderQueued) return; renderQueued = true; queueMicrotask(() => { renderQueued = false; renderAll(); }); }
async function quickAdd(lid, title, extra = {}) {
  const now = Date.now(), id = newId();
  const data = {
    title, description: "", solved: false, pinned: false, priority: S.settings.defaultPriority || "medium",
    dueDate: null, dueAt: null, reminderAt: null, reminderFired: false, reminderBy: null, notifyOnFollowUp: false, notifyOnDue: false,
    counter: null, notes: [], imageCount: 0, completionNote: null, hidden: false,
    solvedAt: null, createdAt: now, updatedAt: now, createdBy: S.user.uid, ...extra,
  };
  // Show it right away; the live listener takes over as soon as Firebase answers
  if (!S.tasks.has(lid)) S.tasks.set(lid, new Map());
  S.tasks.get(lid).set(id, { id, ...data });
  if (!S.taskUnsubs.has(lid)) syncTaskSubs();
  renderAll();
  try { await setDoc(taskRef(lid, id), data); }
  catch (err) { S.tasks.get(lid)?.delete(id); renderAll(); throw err; }
}
async function toggleSolved(lid, t) {
  const solved = !t.solved;
  if (solved) { S.justDone.set(t.id, 1); setTimeout(() => { S.justDone.delete(t.id); if (S.user) updateView(S.view); }, 1100); }
  await patchTask(lid, t.id, { solved, solvedAt: solved ? Date.now() : null });
  if (solved) {
    confetti();
    toast(`Completed “${trunc(t.title || "Untitled", 40)}”`, { action: { label: "Undo", fn: () => patchTask(lid, t.id, { solved: false, solvedAt: null }) } });
  }
}
async function bumpCounter(lid, t, delta) {
  const c = { ...t.counter };
  const step = Number(c.step) > 0 ? Number(c.step) : 1;
  c.count = Math.max(0, (Number(c.count) || 0) + delta * step);
  c.count = c.allowDecimals ? Math.round(c.count * 100) / 100 : Math.round(c.count);
  const patch = { counter: c };
  const goal = Number(c.goal) || 0;
  if (c.autoSolve && goal > 0 && c.count >= goal && !t.solved) { patch.solved = true; patch.solvedAt = Date.now(); }
  if (c.autoSolve && goal > 0 && c.count < goal && t.solved) { patch.solved = false; patch.solvedAt = null; }
  await patchTask(lid, t.id, patch);
  if (patch.solved) { confetti(); toast(`Goal reached: “${trunc(t.title || "", 40)}”`); }
}
function taskMenu(anchor, lid, t) {
  const l = listById(lid); const edit = canEdit(l);
  const items = [{ label: edit ? "Open" : "View", icon: "file", onClick: () => openTask(lid, t.id) }];
  if (edit) {
    items.push(
      { label: t.solved ? "Mark as not done" : "Mark as done", icon: "check", onClick: () => toggleSolved(lid, t) },
      { label: t.pinned ? "Unpin" : "Pin to top", icon: "pin", onClick: () => patchTask(lid, t.id, { pinned: !t.pinned }) },
      "-", { heading: "Priority" },
      ...PRIORITIES.slice().reverse().map(p => ({ label: cap(p), icon: p === t.priority ? "check" : "flag", onClick: () => patchTask(lid, t.id, { priority: p }) })),
      "-", { heading: "Due" },
      { label: "Today", icon: "cal", onClick: () => patchTask(lid, t.id, { dueDate: todayStr(), dueAt: null }) },
      { label: "Tomorrow", icon: "cal", onClick: () => patchTask(lid, t.id, { dueDate: addDays(1), dueAt: null }) },
      ...(t.dueDate ? [{ label: "Remove due date", icon: "x", onClick: () => patchTask(lid, t.id, { dueDate: null, dueAt: null }) }] : []),
      "-",
      { label: "Duplicate", icon: "copy", onClick: () => copyTask(lid, t, lid, { titleSuffix: " (copy)" }).catch(err => fail(err, "Couldn't duplicate")) },
    );
  }
  const targets = editableLists().filter(x => x.id !== lid);
  if (targets.length) {
    if (edit) items.push({ label: "Move to…", icon: "move", onClick: () => moveCopyDialog(lid, t, true) });
    items.push({ label: "Copy to…", icon: "copy", onClick: () => moveCopyDialog(lid, t, false) });
  }
  if (edit) items.push("-", { label: "Delete", icon: "trash", danger: true, k: "", onClick: () => deleteTaskWithUndo(lid, t) });
  showMenu(anchor, items);
}
async function deleteTaskWithUndo(lid, t) {
  try {
    const imgs = t.imageCount ? (await getDocs(query(imgCol(lid), where("taskId", "==", t.id)))).docs.map(d => ({ id: d.id, data: d.data() })) : [];
    if (D.tid === t.id) closeDrawer(true);
    await Promise.all(imgs.map(im => deleteDoc(doc(db, "lists", lid, "images", im.id))));
    await deleteDoc(taskRef(lid, t.id));
    const { id, ...data } = t;
    toast(`Deleted “${trunc(t.title || "Untitled", 40)}”`, { ms: 7000, action: { label: "Undo", fn: async () => {
      try {
        await setDoc(taskRef(lid, id), data);
        await Promise.all(imgs.map(im => setDoc(doc(db, "lists", lid, "images", im.id), im.data)));
      } catch (err) { fail(err, "Couldn't restore"); }
    } } });
  } catch (err) { fail(err, "Couldn't delete task"); }
}
async function deleteTaskDeep(lid, tid) {
  const imgs = await getDocs(query(imgCol(lid), where("taskId", "==", tid)));
  await Promise.all(imgs.docs.map(d => deleteDoc(d.ref)));
  await deleteDoc(taskRef(lid, tid));
}
async function copyTask(srcLid, t, dstLid, { titleSuffix = "" } = {}) {
  const { id, ...data } = t;
  const ref = taskRef(dstLid, newId());
  const now = Date.now();
  await setDoc(ref, { ...data, title: (data.title || "") + titleSuffix, createdAt: now, updatedAt: now, createdBy: S.user.uid });
  if (t.imageCount) {
    const imgs = await getDocs(query(imgCol(srcLid), where("taskId", "==", id)));
    await Promise.all(imgs.docs.map(d => addDoc(imgCol(dstLid), { ...d.data(), taskId: ref.id })));
  }
  return ref.id;
}
async function moveCopyDialog(lid, t, move) {
  const targets = editableLists().filter(x => x.id !== lid);
  const m = openModal(`<div class="modal-in"><h2>${move ? "Move" : "Copy"} task</h2>
    <p>${esc(t.title)}</p>
    <select class="input" id="mc-sel">${targets.map(x => `<option value="${x.id}">${esc(x.name)}${isOwner(x) ? "" : " (shared)"}</option>`).join("")}</select>
    <div class="modal-actions"><button class="btn" id="mc-c">Cancel</button><button class="btn primary" id="mc-ok">${move ? "Move" : "Copy"}</button></div></div>`);
  $("#mc-c", m.el).onclick = m.close;
  $("#mc-ok", m.el).onclick = async () => {
    const dst = $("#mc-sel", m.el).value;
    m.close();
    try {
      await copyTask(lid, t, dst);
      if (move) { if (D.tid === t.id) closeDrawer(true); await deleteTaskDeep(lid, t.id); }
      toast(`${move ? "Moved" : "Copied"} to ${listById(dst)?.name || "list"}`, { action: { label: "Open list", fn: () => go({ type: "list", id: dst }) } });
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
   Task panel (opens on the right; every change saves itself)
   ========================================================= */
const D = { lid: null, tid: null, timers: {}, imgCount: -1, images: [] };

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

function schedule(key, fn, ms = 450) {
  clearTimeout(D.timers[key]?.t);
  D.timers[key] = { fn, t: setTimeout(() => { delete D.timers[key]; fn(); }, ms) };
}
function flushDrawer() {
  for (const k of Object.keys(D.timers)) { clearTimeout(D.timers[k].t); const f = D.timers[k].fn; delete D.timers[k]; f(); }
}
function dpatch(patch) { if (D.lid && D.tid) return patchTask(D.lid, D.tid, patch); }

function openTask(lid, tid) {
  const l = listById(lid), t = taskOf(lid, tid);
  if (!l || !t) return;
  if (D.lid === lid && D.tid === tid) return;
  flushDrawer();
  D.lid = lid; D.tid = tid; D.imgCount = -1; D.images = [];
  const ro = !canEdit(l);
  const dr = $("#drawer");
  dr.innerHTML = `
    <div class="dr-head">
      <button class="chk" id="dr-chk" ${ro ? "disabled" : ""}>${ic("check", 11, 3)}</button>
      <span class="crumb" id="dr-crumb"></span>
      <button class="icon-btn" id="dr-more" aria-label="More options">${ic("dots")}</button>
      <button class="icon-btn" id="dr-close" aria-label="Close" title="Close (Esc)">${ic("x")}</button>
    </div>
    <div class="dr-body">
      ${ro ? `<div class="dr-ro">${ic("eye", 14)}View only. ${esc(l.ownerName || l.ownerEmail)} shared this list with you as a viewer.</div>` : ""}
      <textarea class="dr-title" id="dr-title" rows="1" placeholder="Task name" ${ro ? "readonly" : ""} maxlength="300"></textarea>
      <textarea class="dr-desc" id="dr-desc" rows="1" placeholder="${ro ? "" : "Add details…"}" ${ro ? "readonly" : ""}></textarea>
      <div class="props" id="dr-props"></div>
      <div class="sec"><div class="sec-h"><span>Images</span></div><div class="thumbs" id="dr-images"></div></div>
      <div class="sec"><div class="sec-h"><span>Notes</span></div><div id="dr-notes"></div>
        ${ro ? "" : `<div class="composer"><textarea id="dr-note" rows="1" placeholder="Add a note…"></textarea>
          <div class="bar"><span>Enter to post · Shift+Enter for a new line</span><button class="btn primary" id="dr-note-btn">Post</button></div></div>`}
      </div>
      <div class="dr-foot" id="dr-foot"></div>
    </div>`;
  dr.classList.add("open");
  document.body.classList.add("drawer-open");
  bindDrawer(ro);
  renderDrawer();
  updateView(S.view);
}

function closeDrawer(silent = false) {
  if (!D.tid) return;
  flushDrawer();
  D.lid = D.tid = null; D.images = []; D.imgCount = -1;
  const dr = $("#drawer");
  dr.classList.remove("open");
  document.body.classList.remove("drawer-open");
  setTimeout(() => { if (!D.tid) dr.innerHTML = ""; }, 220);
  if (!silent && S.user) updateView(S.view);
}

function propsHtml(t, ro) {
  const dis = ro ? "disabled" : "";
  const pr = PRIORITIES.includes(t.priority) ? t.priority : "medium";
  const row = (icon, label, val) => `<div class="prop"><div class="prop-l">${ic(icon, 15)}${label}</div><div class="prop-v">${val}</div></div>`;
  const out = [];
  out.push(row("flag", "Priority", `<div class="seg">${PRIORITIES.map(p => `<button data-pri="${p}" class="${p === pr ? "on" : ""}" ${dis}>${cap(p)}</button>`).join("")}</div>`));

  let due;
  if (t.dueDate) due = `<input type="date" class="input" data-f="due" value="${esc(t.dueDate)}" ${dis}>${ro ? "" : `<button class="icon-btn x" data-clear="due" title="Remove due date">${ic("x", 14)}</button>`}`;
  else if (ro) due = `<span style="color:var(--faint)">None</span>`;
  else due = `<button class="chip" data-qdue="0">Today</button><button class="chip" data-qdue="1">Tomorrow</button><button class="chip" data-qdue="7">Next week</button>
    <button class="chip" data-pick="due">${ic("cal", 12)}Pick date</button><input type="date" class="input hidden" data-f="due">`;
  out.push(row("cal", "Due date", due));

  let rem;
  if (t.reminderAt) rem = `<input type="datetime-local" class="input" data-f="rem" value="${toLocalInput(t.reminderAt)}" ${dis}>${ro ? "" : `<button class="icon-btn x" data-clear="rem" title="Remove reminder">${ic("x", 14)}</button>`}${t.reminderFired ? `<span style="font-size:12px;color:var(--faint)">Sent</span>` : ""}`;
  else if (ro) rem = `<span style="color:var(--faint)">None</span>`;
  else rem = `<button class="chip" data-qrem="later">Later today</button><button class="chip" data-qrem="tomorrow">Tomorrow 9 AM</button>
    <button class="chip" data-pick="rem">${ic("bell", 12)}Pick time</button><input type="datetime-local" class="input hidden" data-f="rem">`;
  out.push(row("bell", "Reminder", rem));

  out.push(row("pin", "Pinned", `<label class="switch"><input type="checkbox" data-f="pinned" ${t.pinned ? "checked" : ""} ${dis}><span></span></label>`));

  const c = t.counter?.enabled ? t.counter : null;
  if (c) {
    out.push(row("hash", "Counter", `<div class="ctr-grid">
      <span>Count</span><div class="stepper"><button data-cstep="-1" ${dis} aria-label="Decrease">${ic("minus", 13)}</button><input data-c="count" type="number" step="any" min="0" value="${fmtNum(c.count, c.allowDecimals)}" ${dis}><button data-cstep="1" ${dis} aria-label="Increase">${ic("plus", 13)}</button></div>
      <span>Goal</span><input class="input" data-c="goal" type="number" step="any" min="0" placeholder="No goal" value="${c.goal ? fmtNum(c.goal, c.allowDecimals) : ""}" ${dis}>
      <span>Step</span><input class="input" data-c="step" type="number" step="any" min="0" value="${Number(c.step) || 1}" ${dis}>
      <span>Unit</span><input class="input" data-c="unit" maxlength="20" placeholder="e.g. reps, miles" value="${esc(c.unit || "")}" ${dis}>
      <span></span><label class="inline-check"><input type="checkbox" data-c="dec" ${c.allowDecimals ? "checked" : ""} ${dis}>Allow decimals</label>
      <span></span><label class="inline-check"><input type="checkbox" data-c="auto" ${c.autoSolve ? "checked" : ""} ${dis}>Mark done when goal is reached</label>
      ${ro ? "" : `<span></span><div><button class="link" data-act="rm-counter" style="font-size:12px">Remove counter</button></div>`}
    </div>`));
  } else if (!ro) {
    out.push(row("hash", "Counter", `<button class="chip" data-act="add-counter">${ic("plus", 12)}Add counter</button>`));
  }

  if (t.solved) out.push(row("checkCircle", "How it went", `<textarea class="input" data-f="cnote" rows="2" placeholder="Optional: how did this get done?" style="min-height:56px" ${ro ? "readonly" : ""}>${esc(t.completionNote || "")}</textarea>`));
  return out.join("");
}

function notesHtml(t, ro) {
  const notes = t.notes || [];
  if (!notes.length) return ro ? `<div style="color:var(--faint);font-size:13px">No notes.</div>` : "";
  return notes.map((n, i) => `<div class="note">
    <span class="avatar">${esc(initial(n.by || "?"))}</span>
    <div class="note-b"><div class="note-meta">${n.by ? `<b>${esc(n.by)}</b> · ` : ""}${esc(ago(n.at))}</div><div class="note-text">${esc(n.text)}</div></div>
    ${ro ? "" : `<button class="icon-btn" data-rmnote="${i}" title="Delete note">${ic("trash", 13)}</button>`}
  </div>`).join("");
}

function renderDrawer() {
  if (!D.tid) return;
  const l = listById(D.lid), t = taskOf(D.lid, D.tid);
  if (!l || !t) { closeDrawer(true); return; }
  const ro = !canEdit(l);
  const pr = PRIORITIES.includes(t.priority) ? t.priority : "medium";
  const chk = $("#dr-chk");
  chk.className = `chk p-${pr}${t.solved ? " on" : ""}`;
  chk.title = t.solved ? "Mark as not done" : "Mark as done";
  $("#dr-crumb").textContent = l.name + (isOwner(l) ? "" : ` · shared by ${l.ownerName || l.ownerEmail}`);
  const ti = $("#dr-title"), de = $("#dr-desc");
  if (document.activeElement !== ti && !D.timers.title) ti.value = t.title || "";
  if (document.activeElement !== de && !D.timers.desc) de.value = t.description || "";
  autosize(ti); autosize(de);
  const props = $("#dr-props");
  const ae = document.activeElement;
  const editingProp = props.contains(ae) && ((ae.tagName === "INPUT" && !["checkbox", "radio", "button"].includes(ae.type)) || ae.tagName === "TEXTAREA" || ae.tagName === "SELECT");
  if (!editingProp && !D.timers.cnote) {
    const html = propsHtml(t, ro);
    if (props.dataset.last !== html) { props.innerHTML = html; props.dataset.last = html; }
  }
  $("#dr-notes").innerHTML = notesHtml(t, ro);
  const foot = t.createdAt > 1e11 ? [`Created ${ago(t.createdAt)}`] : [];
  if (t.updatedAt && t.updatedAt - (t.createdAt || 0) > 2000) foot.push(`updated ${ago(t.updatedAt)}`);
  if (t.solved && t.solvedAt) foot.push(`completed ${ago(t.solvedAt)}`);
  $("#dr-foot").textContent = foot.join(" · ");
  if (D.imgCount !== (t.imageCount || 0)) loadImages();
}

function loadImages() {
  const t = taskOf(D.lid, D.tid); if (!t) return;
  D.imgCount = t.imageCount || 0;
  if (!D.imgCount) { D.images = []; drawImages(); return; }
  const lid = D.lid, tid = D.tid;
  getDocs(query(imgCol(lid), where("taskId", "==", tid))).then(snap => {
    if (D.tid !== tid) return;
    D.images = snap.docs.map(x => ({ id: x.id, data: x.data().data }));
    drawImages();
  }).catch(err => fail(err, "Couldn't load images"));
}
function drawImages(uploading = 0) {
  const box = $("#dr-images"); if (!box) return;
  const ro = !canEdit(listById(D.lid));
  box.innerHTML = D.images.map((im, i) => `<div class="thumb" data-i="${i}"><img src="${im.data}" alt="">${ro ? "" : `<button class="rm" data-rmimg="${i}" title="Remove image">${ic("x", 12, 2.2)}</button>`}</div>`).join("") +
    (uploading ? `<div class="add-thumb">Uploading…</div>` : "") +
    (ro ? (D.images.length ? "" : `<div style="color:var(--faint);font-size:13px">No images.</div>`) : `<button class="add-thumb" data-act="add-img">${ic("plus", 16)}Add image</button>`);
}

function bindDrawer(ro) {
  const dr = $("#drawer");
  $("#dr-close").onclick = () => closeDrawer();
  $("#dr-chk").onclick = () => { const t = taskOf(D.lid, D.tid); if (t) toggleSolved(D.lid, t); };
  $("#dr-more").onclick = e => { const t = taskOf(D.lid, D.tid); if (t) taskMenu(e.currentTarget, D.lid, t); };
  const ti = $("#dr-title"), de = $("#dr-desc");
  if (!ro) {
    ti.oninput = () => { autosize(ti); schedule("title", () => dpatch({ title: ti.value.trim() || "Untitled" })); };
    ti.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); de.focus(); } };
    ti.onblur = () => { if (!ti.value.trim()) ti.value = "Untitled"; flushKey("title"); };
    de.oninput = () => { autosize(de); schedule("desc", () => dpatch({ description: de.value })); };
    de.onblur = () => flushKey("desc");
    const note = $("#dr-note");
    const post = () => {
      const text = note.value.trim(); if (!text) return;
      const t = taskOf(D.lid, D.tid); if (!t) return;
      dpatch({ notes: [...(t.notes || []), { id: newId(), text, at: Date.now(), updatedAt: Date.now(), by: myName() }] });
      note.value = ""; autosize(note);
    };
    note.oninput = () => autosize(note);
    note.onkeydown = e => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); post(); } };
    $("#dr-note-btn").onclick = post;
  }

  dr.onclick = async e => {
    if (ro && !e.target.closest(".thumb")) return;
    const t = taskOf(D.lid, D.tid); if (!t) return;
    const el = e.target.closest("button, .thumb");
    if (!el) return;
    const ds = el.dataset;
    if (ds.pri) return dpatch({ priority: ds.pri });
    if (ds.qdue != null) return dpatch({ dueDate: addDays(+ds.qdue), dueAt: null });
    if (ds.qrem) {
      const d = new Date();
      if (ds.qrem === "later") { d.setHours(d.getHours() + 3, 0, 0, 0); }
      else { d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); }
      return setReminder(d.getTime());
    }
    if (ds.pick) {
      const inp = $(`[data-f="${ds.pick}"]`, dr);
      inp.classList.remove("hidden");
      try { inp.showPicker(); } catch (_) { inp.focus(); }
      return;
    }
    if (ds.clear === "due") return dpatch({ dueDate: null, dueAt: null });
    if (ds.clear === "rem") return setReminder(null);
    if (ds.cstep) return bumpCounter(D.lid, t, +ds.cstep);
    if (ds.act === "add-counter") return dpatch({ counter: { enabled: true, count: 0, goal: 0, step: 1, unit: "", allowDecimals: false, autoSolve: S.settings.autoSolveCounters, history: [] } });
    if (ds.act === "rm-counter") return dpatch({ counter: null });
    if (ds.rmnote != null) {
      const notes = [...(t.notes || [])]; const [gone] = notes.splice(+ds.rmnote, 1);
      await dpatch({ notes });
      toast("Note deleted", { action: { label: "Undo", fn: () => { const cur = taskOf(D.lid, D.tid); if (cur) dpatch({ notes: [...(cur.notes || []), gone].sort((a, b) => (a.at || 0) - (b.at || 0)) }); } } });
      return;
    }
    if (ds.act === "add-img") return $("#image-file").click();
    if (ds.rmimg != null) {
      e.stopPropagation();
      const [im] = D.images.splice(+ds.rmimg, 1); drawImages();
      try {
        await deleteDoc(doc(db, "lists", D.lid, "images", im.id));
        D.imgCount = Math.max(0, (t.imageCount || 1) - 1);
        await dpatch({ imageCount: D.imgCount });
      } catch (err) { fail(err, "Couldn't remove image"); }
      return;
    }
    if (el.classList.contains("thumb")) {
      const lb = openModal(`<img src="${D.images[+ds.i].data}" alt="">`, { cls: "lightbox" });
      lb.el.onclick = lb.close;
    }
  };

  dr.onchange = e => {
    if (ro) return;
    const el = e.target, t = taskOf(D.lid, D.tid); if (!t) return;
    const f = el.dataset.f, cf = el.dataset.c;
    if (f === "due") return dpatch({ dueDate: el.value || null, dueAt: null });
    if (f === "rem") return setReminder(el.value ? new Date(el.value).getTime() : null);
    if (f === "pinned") return dpatch({ pinned: el.checked });
    if (cf) {
      const c = { ...t.counter };
      if (cf === "unit") c.unit = el.value.trim();
      else if (cf === "dec") c.allowDecimals = el.checked;
      else if (cf === "auto") c.autoSolve = el.checked;
      else {
        let v = Math.max(0, Number(el.value) || 0);
        if (!c.allowDecimals && cf !== "step") v = Math.round(v);
        if (cf === "step") v = v || 1;
        c[cf] = v;
      }
      const patch = { counter: c };
      const goal = Number(c.goal) || 0;
      if (c.autoSolve && goal > 0 && c.count >= goal && !t.solved) { patch.solved = true; patch.solvedAt = Date.now(); }
      dpatch(patch);
      if (patch.solved) confetti();
      el.blur();
    }
  };
  dr.oninput = e => {
    if (ro) return;
    if (e.target.dataset.f === "cnote") { const v = e.target.value; schedule("cnote", () => dpatch({ completionNote: v.trim() || null })); }
  };
  dr.addEventListener("focusout", e => { if (e.target.dataset?.f === "cnote") flushKey("cnote"); });
}
function flushKey(k) { const x = D.timers[k]; if (x) { clearTimeout(x.t); delete D.timers[k]; x.fn(); } }
function setReminder(ms) {
  if (ms && "Notification" in window && Notification.permission === "default") Notification.requestPermission();
  return dpatch({ reminderAt: ms, reminderFired: false, reminderBy: ms ? S.user.uid : null, notifyOnFollowUp: !!ms });
}
$("#image-file").onchange = async e => {
  const files = [...e.target.files]; e.target.value = "";
  if (!files.length || !D.tid) return;
  const lid = D.lid, tid = D.tid;
  drawImages(files.length);
  let added = 0;
  for (const f of files) {
    try {
      const data = await compressImage(f);
      const ref = await addDoc(imgCol(lid), { taskId: tid, data, addedAt: Date.now(), addedBy: S.user.uid });
      if (D.tid === tid) D.images.push({ id: ref.id, data });
      added++;
    } catch (err) { toast(err.message, { error: true }); }
  }
  if (added) {
    const t = taskOf(lid, tid);
    const n = (t?.imageCount || 0) + added;
    if (D.tid === tid) D.imgCount = n;
    await patchTask(lid, tid, { imageCount: n });
  }
  if (D.tid === tid) drawImages();
};

/* =========================================================
   Sharing
   ========================================================= */
function openShare(lid) {
  const m = openModal(`<div class="modal-in"><h2>Share “${esc(listById(lid)?.name)}”</h2>
    <p>People you add can see this list. Your other lists stay private.</p>
    <div class="share-add">
      <input class="input" id="sh-email" type="email" placeholder="name@example.com" autocomplete="off">
      <select class="input" id="sh-role"><option value="edit">Can edit</option><option value="view">Can view</option></select>
      <button class="btn primary" id="sh-add" style="height:34px">Invite</button>
    </div>
    <div class="people" id="sh-people"></div>
    <div class="hint">They'll find it under <b>Shared with me</b> after signing in to Spruced List with that email.</div>
    <div class="modal-actions"><button class="btn" id="sh-done">Done</button></div></div>`);
  const draw = () => {
    const l = listById(lid); if (!l) return m.close();
    const people = l.sharedEmails || [];
    $("#sh-people", m.el).innerHTML = `<div class="person"><span class="avatar">${esc(initial(myName()))}</span><span class="em">${esc(S.email)} <span style="color:var(--faint)">(you)</span></span><span style="font-size:12px;color:var(--muted);padding-right:8px">Owner</span></div>` +
      people.map(em => `<div class="person"><span class="avatar">${esc(initial(em))}</span>
        <span class="em">${esc(em)}</span>
        <select class="input" data-em="${esc(em)}"><option value="edit" ${(l.roles || {})[em] === "edit" ? "selected" : ""}>Can edit</option><option value="view" ${(l.roles || {})[em] !== "edit" ? "selected" : ""}>Can view</option></select>
        <button class="icon-btn" data-rm="${esc(em)}" title="Remove access">${ic("x", 14)}</button></div>`).join("");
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
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return toast("Enter a valid email address.", { error: true });
    if (em === S.email) return toast("That's your own email. You already own this list.", { error: true });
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
  const row = (t, d, ctrl) => `<div class="srow"><div><div class="t">${t}</div>${d ? `<div class="d">${d}</div>` : ""}</div>${ctrl}</div>`;
  const sw = id => `<label class="switch"><input type="checkbox" data-set="${id}"><span></span></label>`;
  return `<div class="page settings">
    <h1>Settings</h1>
    <section class="card"><div class="card-h">General</div>
      ${row("Default priority", "Used for new tasks", `<select class="input" data-set="defaultPriority">${PRIORITIES.map(p => `<option value="${p}">${cap(p)}</option>`).join("")}</select>`)}
      ${row("Show completed tasks", "Open lists on “All” instead of “Open”", sw("showSolved"))}
      ${row("Show priority labels", "Show Medium and High under task names", sw("showPriorityLabels"))}
    </section>
    <section class="card"><div class="card-h">Notifications</div>
      ${row("Remind me about completed tasks", "Still send a task's reminder after it's marked done", sw("notifyCompleted"))}
      ${row("Morning summary", "A daily notification listing what's due today", sw("dailySummary"))}
      <div class="note-line" id="notif-hint"></div>
    </section>
    <section class="card"><div class="card-h">Counters & celebrations</div>
      ${row("Auto-complete counters", "New counters are marked done when they reach their goal", sw("autoSolveCounters"))}
      ${row("Confetti", "Play a short confetti burst when you finish a task", sw("confetti"))}
    </section>
    <section class="card"><div class="card-h">Export & import</div>
      <div class="card-d">Files use the same format as the ListFlow desktop app, so they work in both.</div>
      <div class="ex-grid">
        <div><label for="ex-list">List</label><select class="input" id="ex-list"></select></div>
        <div><label for="ex-name">File name (optional)</label><input class="input" id="ex-name" placeholder="Uses the list name"></div>
      </div>
      <div class="ex-actions">
        <button class="btn" id="ex-pdf">${ic("printer", 15)}Export PDF</button>
        <button class="btn" id="ex-json">${ic("download", 15)}Export JSON</button>
        <button class="btn ghost" id="ex-all">Export all lists</button>
      </div>
      ${row("Import", "Bring in a .json file from Spruced List or the ListFlow desktop app", `<button class="btn" id="im-btn">${ic("upload", 15)}Import file…</button>`)}
    </section>
    <section class="card"><div class="card-h">Account</div>
      ${row(esc(S.email), S.user.emailVerified ? "Email verified" : "Email not verified. Lists shared with you won't appear until you verify.", `<button class="btn" id="sign-out">${ic("logout", 15)}Sign out</button>`)}
    </section>
    <section class="card"><div class="card-h">About</div>
      ${row("Spruced List", `Version ${VERSION} · <a class="link" href="https://ko-fi.com/halolegend159" target="_blank" rel="noopener">Support the project</a>`, `<button class="btn" id="reload">Check for updates</button>`)}
    </section>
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
  if (!("Notification" in window)) hint.textContent = "This browser doesn't support notifications, so reminders appear inside the page.";
  else if (Notification.permission === "denied") hint.textContent = "Notifications are blocked for this site in your browser settings. Reminders will appear inside the page only.";
  else hint.textContent = "Reminders and summaries arrive while Spruced List is open in a browser tab.";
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
  const name = l => $("#ex-name").value.trim() || l.name;
  $("#ex-json").onclick = () => {
    const l = selected(); if (!l) return;
    download(`${safeName(name(l))}.json`, JSON.stringify(exportPayload([l]), null, 2));
  };
  $("#ex-pdf").onclick = () => { const l = selected(); if (l) exportPdf(l, name(l)); };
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
