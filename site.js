// ===== 站台設定：只需要改這一區 =====
window.SITE = {
  BOT_NAME: "明日號",
  INVITE_URL: "https://discord.com/oauth2/authorize?client_id=1559143569757835384",   // Discord 邀請連結；留空時首頁的按鈕會停用
  CONTACT: "",      // 聯絡信箱或 Discord 帳號；留空時頁尾不顯示，條款頁會改寫成請透過 Discord 聯繫
  FREE_SEATS: false, // 高鐵「自由座」欄位：目前先留空間；API 額度足夠、資料檔有 f 欄位後改成 true
  ICON: "favicon.png",  // 網站圖示（放在儲存庫根目錄）；標題列會顯示它，留空則改用 🚆
  UPDATED: "2026-12-07",   // 服務條款與隱私權政策的「最後更新」日期
  POPUP: {
    // 進站彈窗（服務條款與隱私權政策頁本身不會彈出，避免擋住內容）：
    //   "beta"  測試階段提醒：每次載入頁面都彈出（目前使用）
    //   "terms" 請詳閱服務條款與隱私權政策：同一位使用者只彈出一次（網站完善後改成這個）
    //   ""      不顯示
    entry: "beta",
    // 只對 "beta" 有效："page" 每載入一頁就彈出；"visit" 同一個分頁只在第一次進站時彈出
    entryScope: "visit",
  },
};
// ====================================

SITE.now = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei", hourCycle: "h23", year: "numeric", month: "2-digit",
    day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(new Date()).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
};
SITE.load = async url => {
  const r = await fetch(url, { cache: "no-cache" });
  if (!r.ok) throw new Error(r.status);
  return r.json();
};
SITE.hm = m => { m %= 1440; return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0"); };
SITE.esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ===== 車站選擇器：輸入後跳出候選；未輸入時優先顯示附近車站與最近查詢 =====
SITE.where = null;   // 使用者位置：只放在記憶體，不儲存、不傳送
SITE.locate = () => new Promise((ok, no) => {
  if (!navigator.geolocation) return no(new Error("不支援定位"));
  navigator.geolocation.getCurrentPosition(p => { SITE.where = { lat: p.coords.latitude, lon: p.coords.longitude }; ok(SITE.where); }, no, { timeout: 8000, maximumAge: 300000 });
});
SITE.hist = {   // 查詢紀錄：只存在這個瀏覽器；各系統最多 8 筆，可刪除單筆或全部
  read() { try { return JSON.parse(localStorage.getItem("hist2") || "{}"); } catch { return {}; } },
  get(key) { const a = this.read()[key]; return Array.isArray(a) ? a : []; },
  write(key, list) { const all = this.read(); all[key] = list; try { localStorage.setItem("hist2", JSON.stringify(all)); } catch {} },
  add(key, id) { this.write(key, [id, ...this.get(key).filter(x => x !== id)].slice(0, 8)); },
  remove(key, id) { this.write(key, this.get(key).filter(x => x !== id)); },
  clear(key) { this.write(key, []); },
};
SITE.picker = (root, o) => {
  const name = Object.fromEntries(o.list), esc = SITE.esc;
  const norm = s => String(s).trim().replace(/臺/g, "台");
  const km = (a, b) => { const r = Math.PI / 180, h = Math.sin((b[0] - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b[0] * r) * Math.sin((b[1] - a.lon) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(h)); };
  root.classList.add("picker");
  root.innerHTML = `<input type="text" role="combobox" aria-expanded="false" autocomplete="off" spellcheck="false" placeholder="輸入站名或代碼"><ul role="listbox" hidden></ul>`;
  const input = root.querySelector("input"), ul = root.querySelector("ul");
  let cur = o.value, typed = false, active = -1, timer;
  const setCur = id => { cur = id; input.value = name[id] || ""; };
  setCur(cur);

  const row = (id, extra = "", del = false) => `<li role="option" data-id="${id}"><span>${esc(name[id])}</span><small>${id}${extra}</small>` +
    (del ? `<button type="button" class="x" data-del="${id}" aria-label="刪除「${esc(name[id])}」的紀錄">✕</button>` : "") + `</li>`;
  const grp = t => `<li class="grp">${t}</li>`;
  function html() {
    const q = typed ? norm(input.value) : "";
    if (q) {
      const hit = o.list.map(([id, n]) => { const k = norm(n);
        const rank = k.startsWith(q) ? 0 : k.includes(q) ? 1 : (/^\d+$/.test(q) && (id.startsWith(q) || id.replace(/^0+/, "").startsWith(q.replace(/^0+/, "")))) ? 2 : -1;
        return [rank, id]; }).filter(x => x[0] >= 0).sort((a, b) => a[0] - b[0]).slice(0, 40);
      return hit.length ? hit.map(x => row(x[1])).join("") : grp("找不到符合的車站");
    }
    let out = "";
    const pos = o.positions && o.positions();
    if (pos) {
      if (!SITE.where) out += `<li class="grp"><button type="button" data-act="loc">📍 顯示附近車站</button></li>`;
      else {
        const near = o.list.filter(([id]) => pos[id]).map(([id]) => [id, km(SITE.where, pos[id])]).filter(x => x[1] <= 30).sort((a, b) => a[1] - b[1]).slice(0, 3);
        out += near.length ? grp("附近車站") + near.map(([id, d]) => row(id, `・約 ${d.toFixed(1)} 公里`)).join("") : grp("附近 30 公里內沒有車站");
      }
    }
    if (SITE.locError) out += grp("無法取得位置，請確認瀏覽器已允許定位");
    const h = SITE.hist.get(o.key).filter(id => name[id]);
    if (h.length) out += grp("最近查詢") + h.map(id => row(id, "", true)).join("") + `<li class="grp"><button type="button" data-act="clear">清除全部查詢紀錄</button></li>`;
    return out + grp("所有車站") + o.list.map(([id]) => row(id)).join("");
  }
  const show = () => {
    if (SITE._closeOther && SITE._closeOther !== close) SITE._closeOther();   // 一次只開一個候選清單
    SITE._closeOther = close;
    ul.innerHTML = html(); ul.hidden = false; active = -1; input.setAttribute("aria-expanded", "true");
  };
  const close = () => { ul.hidden = true; typed = false; setCur(cur); input.setAttribute("aria-expanded", "false"); };
  const pick = id => { setCur(id); SITE.hist.add(o.key, id); close(); input.blur(); o.onPick(id); };
  const opts = () => [...ul.querySelectorAll("li[data-id]")];
  const mark = i => { const l = opts(); if (!l.length) return; active = (i + l.length) % l.length; l.forEach((x, n) => x.classList.toggle("on", n === active)); l[active].scrollIntoView?.({ block: "nearest" }); };

  input.addEventListener("focus", () => { clearTimeout(timer); typed = false; input.select(); show(); });
  input.addEventListener("input", () => { typed = true; show(); });
  input.addEventListener("blur", () => { timer = setTimeout(close, 150); });
  input.addEventListener("keydown", e => {
    if (e.key === "ArrowDown") { e.preventDefault(); ul.hidden && show(); mark(active + 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); mark(active - 1); }
    else if (e.key === "Enter") { e.preventDefault(); const l = opts(); const t = l[active] || (typed ? l[0] : null); if (t) pick(t.dataset.id); }
    else if (e.key === "Escape") { close(); input.blur(); }
  });
  ul.addEventListener("mousedown", e => e.preventDefault());   // 點選候選時不要讓輸入框失去焦點
  ul.addEventListener("click", e => {
    const d = e.target.closest("[data-del]"), a = e.target.closest("[data-act]"), li = e.target.closest("li[data-id]");
    if (d) { SITE.hist.remove(o.key, d.dataset.del); show(); }
    else if (a && a.dataset.act === "clear") { SITE.hist.clear(o.key); show(); }
    else if (a && a.dataset.act === "loc") { SITE.locError = false; SITE.locate().catch(() => { SITE.locError = true; }).finally(() => { if (!ul.hidden) show(); }); }
    else if (li) pick(li.dataset.id);
  });
  // 瀏覽器已授權定位時，直接取得位置（不會跳出詢問）
  if (o.positions && !SITE._auto) {
    SITE._auto = true;
    navigator.permissions?.query({ name: "geolocation" }).then(r => { if (r.state === "granted") SITE.locate().catch(() => {}); }).catch(() => {});
  }
  return { set: setCur };
};

document.addEventListener("DOMContentLoaded", () => {
  // 條款與隱私權政策頁面中的 data-site 欄位
  const fill = { contact: SITE.CONTACT || "機器人管理者（請透過 Discord 與管理者聯繫）", botname: SITE.BOT_NAME, updated: SITE.UPDATED };
  document.querySelectorAll("[data-site]").forEach(el => { el.textContent = fill[el.dataset.site] ?? ""; });
  const cur = location.pathname.split("/").pop() || "index.html";
  // 服務條款與隱私權政策屬於「機器人介紹」：頂端導覽只列一個入口，進去後再用分頁籤切換
  const BOT_TABS = [["bot.html", "機器人介紹"], ["terms.html", "服務條款"], ["privacy.html", "隱私權政策"]];
  const inBot = BOT_TABS.some(([h]) => h === cur);
  const links = [["index.html", "首頁"], ["train.html", "找車次"], ["special.html", "特殊車次"], ["bot.html", "機器人介紹"]];
  const logo = SITE.ICON ? `<img src="${SITE.esc(SITE.ICON)}" alt="" width="24" height="24" onerror="this.replaceWith(document.createTextNode('🚆'))">` : "🚆";
  document.body.insertAdjacentHTML("afterbegin",
    `<header class="top"><a class="brand" href="index.html">${logo} ${SITE.esc(SITE.BOT_NAME)}</a><nav>` +
    links.map(([h, t]) => `<a href="${h}"${(h === cur || (inBot && h === "bot.html")) ? ' aria-current="page"' : ""}>${t}</a>`).join("") + `</nav></header>`);
  const main = document.querySelector("main");
  if (inBot && main) main.insertAdjacentHTML("afterbegin",
    `<nav class="subtabs" aria-label="機器人介紹">` +
    BOT_TABS.map(([h, t]) => `<a href="${h}"${h === cur ? ' aria-current="page"' : ""}>${t}</a>`).join("") + `</nav>`);
  document.body.insertAdjacentHTML("beforeend",
    `<footer><p>資料來源：交通部 TDX 運輸資料流通服務平臺。時刻僅供參考，請以臺鐵、高鐵的公告為準。` +
    `本站為個人專案，並非臺鐵、高鐵或 Discord 的官方網站。` +
    (SITE.CONTACT ? ` 聯絡方式：${SITE.esc(SITE.CONTACT)}` : "") + `</p></footer>`);
});


// ===================== 彈窗 =====================
// 用法：SITE.modal({ title, html, buttons: [{ text, kind: "primary" | "ghost", value, href }] })
//   - 回傳 Promise，解析為被按下的按鈕的 value；按 Esc 或點背景關閉則為 ""。
//   - 有 href 的按鈕會做成連結（在新分頁開啟），這樣不會被瀏覽器的彈出視窗封鎖擋下。
//   - 使用瀏覽器內建的 <dialog>：自動處理焦點、Esc、背景遮罩；很舊的瀏覽器會改用一般顯示。
SITE.modal = ({ title, html, buttons }) => new Promise(resolve => {
  const dlg = document.createElement("dialog");
  dlg.className = "modal";
  dlg.setAttribute("aria-labelledby", "modal-title");
  dlg.innerHTML = `<div class="mbox"><h2 id="modal-title">${title}</h2><div class="mbody">${html}</div><div class="mbtn"></div></div>`;
  let finished = false;
  const finish = v => {
    if (finished) return; finished = true;
    dlg.remove(); document.documentElement.classList.remove("modal-open"); resolve(v);
  };
  const close = v => { if (typeof dlg.close === "function" && dlg.open) dlg.close(v); else finish(v); };
  const row = dlg.querySelector(".mbtn");
  buttons.forEach((b, i) => {
    const el = document.createElement(b.href ? "a" : "button");
    el.className = "btn" + (b.kind === "ghost" ? " ghost" : "");
    el.textContent = b.text;
    if (b.href) { el.href = b.href; el.target = "_blank"; el.rel = "noopener"; } else el.type = "button";
    if (i === buttons.length - 1) el.setAttribute("autofocus", "");
    el.addEventListener("click", () => close(b.value ?? ""));
    row.appendChild(el);
  });
  dlg.addEventListener("close", () => finish(dlg.returnValue || ""));
  dlg.addEventListener("click", e => { if (e.target === dlg) close(""); });   // 點背景關閉
  document.body.appendChild(dlg);
  document.documentElement.classList.add("modal-open");
  if (typeof dlg.showModal === "function") dlg.showModal();
  else { dlg.setAttribute("open", ""); dlg.classList.add("nomodal"); }
});

// ---- 彈窗的文字：想改內容就改這裡 ----
const LEGAL = `<a href="terms.html" target="_blank" rel="noopener">服務條款</a>與<a href="privacy.html" target="_blank" rel="noopener">隱私權政策</a>`;
SITE.TEXT = {
  beta: () => ({
    title: "🚧 網站測試中",
    html: `<p>本網站目前仍在<b>測試階段</b>，功能與資料可能隨時調整，也可能出現錯誤或暫時無法使用。</p>` +
          `<p>列車時刻僅供參考，實際乘車請以臺鐵、高鐵的官方公告為準。</p>` +
          (SITE.CONTACT ? `<p class="note">發現問題歡迎回報：${SITE.esc(SITE.CONTACT)}</p>` : ""),
    buttons: [{ text: "我知道了", kind: "primary", value: "ok" }],
  }),
  terms: () => ({
    title: "使用前請先詳閱",
    html: `<p>使用本網站與 Discord 機器人前，請先詳閱${LEGAL}（會在新分頁開啟）。</p><p>繼續使用即表示你已閱讀並同意其內容。</p>`,
    buttons: [{ text: "我已詳閱", kind: "primary", value: "ok" }],
  }),
  invite: () => ({
    title: "邀請前請先詳閱",
    html: `<p>邀請機器人前，請先詳閱${LEGAL}（會在新分頁開啟）。</p><p>按下「我已詳閱，前往邀請」即表示你已閱讀並同意其內容。</p>`,
    buttons: [{ text: "取消", kind: "ghost", value: "" }, { text: "我已詳閱，前往邀請", kind: "primary", value: "go", href: SITE.INVITE_URL }],
  }),
};

// 邀請按鈕：每次點擊都彈出（沒有設定邀請連結時，按鈕本來就是停用的）
SITE.bindInvite = el => el.addEventListener("click", e => {
  if (el.classList.contains("off") || !SITE.INVITE_URL) return;
  e.preventDefault();
  SITE.modal(SITE.TEXT.invite());
});

// 進站彈窗
document.addEventListener("DOMContentLoaded", () => {
  const page = location.pathname.split("/").pop() || "index.html";
  if (page === "terms.html" || page === "privacy.html") return;
  const mode = SITE.POPUP && SITE.POPUP.entry;
  if (mode === "beta") {
    if (SITE.POPUP.entryScope === "visit") {
      try { if (sessionStorage.getItem("beta_seen")) return; sessionStorage.setItem("beta_seen", "1"); } catch {}
    }
    SITE.modal(SITE.TEXT.beta());
  } else if (mode === "terms") {
    let seen = null; try { seen = localStorage.getItem("terms_ok"); } catch {}
    if (seen === SITE.UPDATED) return;            // 已讀過這一版；條款更新（UPDATED 改變）後會再彈一次
    SITE.modal(SITE.TEXT.terms()).then(v => { if (v === "ok") try { localStorage.setItem("terms_ok", SITE.UPDATED); } catch {} });
  }
});
