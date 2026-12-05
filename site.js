// ===== 站台設定：只需要改這一區 =====
window.SITE = {
  BOT_NAME: "明日號",
  INVITE_URL: "",   // Discord 邀請連結；留空時首頁的按鈕會停用
  CONTACT: "",      // 聯絡信箱或 Discord 帳號；留空時頁尾不顯示，條款頁會改寫成請透過 Discord 聯繫
  UPDATED: "2026-12-05",   // 服務條款與隱私權政策的「最後更新」日期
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

document.addEventListener("DOMContentLoaded", () => {
  // 條款與隱私權政策頁面中的 data-site 欄位
  const fill = { contact: SITE.CONTACT || "機器人管理者（請透過 Discord 與管理者聯繫）", botname: SITE.BOT_NAME, updated: SITE.UPDATED };
  document.querySelectorAll("[data-site]").forEach(el => { el.textContent = fill[el.dataset.site] ?? ""; });
  const cur = location.pathname.split("/").pop() || "index.html";
  const links = [["index.html", "首頁"], ["special.html", "特殊車次"], ["terms.html", "服務條款"], ["privacy.html", "隱私權政策"]];
  document.body.insertAdjacentHTML("afterbegin",
    `<header class="top"><a class="brand" href="index.html">🚆 ${SITE.esc(SITE.BOT_NAME)}</a><nav>` +
    links.map(([h, t]) => `<a href="${h}"${h === cur ? ' aria-current="page"' : ""}>${t}</a>`).join("") + `</nav></header>`);
  document.body.insertAdjacentHTML("beforeend",
    `<footer><p>資料來源：交通部 TDX 運輸資料流通服務平臺。時刻僅供參考，請以臺鐵、高鐵的公告為準。` +
    `本站為個人專案，並非臺鐵、高鐵或 Discord 的官方網站。` +
    (SITE.CONTACT ? ` 聯絡方式：${SITE.esc(SITE.CONTACT)}` : "") + `</p></footer>`);
});
