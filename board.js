// board.js：首頁的臺鐵／高鐵「看板」
//   臺鐵：16×16 點陣 LED（canvas，1 個 LED 點 = 1 個 CSS 像素）
//   高鐵：黑底膠囊列，預留「自由座」欄位
//   點選車次可展開停靠站預覽；另含時鐘（橫向）與七段顯示器時間（直向）
(function () {
  const S = window.SITE;
  const PAGE = 6;
  const REDUCED = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const LED = { bg: "#54091b", dim: "#681024", core: "#ffb0b8", mid: "#ff5468", glow: "rgba(255,40,70,.8)" };
  const $e = (h) => { const t = document.createElement("template"); t.innerHTML = h.trim(); return t.content.firstChild; };

  // ---------- 16×16 點陣字型 ----------
  const FONT = {};
  const ready = S.load("led16.json").then(j => {
    for (const [ch, hex] of Object.entries(j.w)) {
      const w = hex.length * 4 / 16, big = BigInt("0x" + hex), mask = (1n << BigInt(w)) - 1n, rows = [];
      for (let y = 0; y < 16; y++) rows.push(Number((big >> BigInt((15 - y) * w)) & mask));
      FONT[ch] = { w, rows };
    }
  }).catch(() => {});
  let probe;
  function fallback(ch) {            // 字型檔沒有的字：用瀏覽器字型畫出 16×16 再轉成點陣
    probe = probe || document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const w = ch.charCodeAt(0) > 0x2e80 ? 16 : 8;
    probe.canvas.width = w; probe.canvas.height = 16;
    probe.fillStyle = "#000"; probe.textAlign = "center"; probe.textBaseline = "alphabetic";
    probe.font = "500 15px 'Microsoft JhengHei','Noto Sans TC',sans-serif";
    probe.fillText(ch, w / 2, 13.5);
    const px = probe.getImageData(0, 0, w, 16).data, rows = [];
    for (let y = 0; y < 16; y++) { let r = 0; for (let x = 0; x < w; x++) r = (r << 1) | (px[(y * w + x) * 4 + 3] > 120 ? 1 : 0); rows.push(r); }
    return { w, rows };
  }
  const glyph = ch => FONT[ch] || (FONT[ch] = fallback(ch));
  function cols(str) {               // 文字 → 欄位陣列（每欄 16 位元，bit y = 第 y 列）
    const out = [];
    for (const ch of str) {
      const g = glyph(ch);
      for (let x = 0; x < g.w; x++) { let c = 0; for (let y = 0; y < 16; y++) c |= ((g.rows[y] >> (g.w - 1 - x)) & 1) << y; out.push(c); }
    }
    return out;
  }
  function fitChars(str, w) {        // 減少動態效果時：截短並加「…」
    let used = 0, out = "";
    for (const ch of str) { const gw = glyph(ch).w; if (used + gw + 8 > w) return out + "…"; out += ch; used += gw; }
    return out;
  }

  // ---------- 臺鐵 LED 列 ----------
  const BASE = [56, 72, 72, 64, 72], GAP = 5, PAD = 3;   // 車次、開往、車種、開車時間、備註（點）
  function layoutFor(W) {
    const f = (W - PAD * 2 - GAP * 4) / 336; let x = PAD;
    const cells = BASE.map((b, i) => { const c = { x, w: Math.max(i ? 40 : 30, Math.round(b * f)), al: i ? "c" : "r" }; x += c.w + GAP; return c; });
    cells[4].w = Math.max(40, W - PAD - cells[4].x);
    return { W, cells, key: W + ":" + cells.map(c => c.w).join(",") };
  }
  const dprNow = () => Math.max(1, Math.min(4, window.devicePixelRatio || 1));
  const MIN_DOTS = 250, P_MAX = 1.4;   // 一列至少 250 個點；LED 燈珠依看板寬度放大，最大 1.4 倍（格子與字一起變大）
  const bgCache = new Map();
  function dot(g, cx, cy, r) { g.beginPath(); g.arc(cx, cy, r, 0, 6.2832); g.fill(); }
  function background(L, s) {        // 沒亮的點與儲存格底色（同樣大小只畫一次）；s = 每個點佔幾個裝置像素
    const key = L.key + "@" + s.toFixed(3);
    if (!bgCache.has(key)) {
      const c = document.createElement("canvas"); c.width = Math.round(L.W * s); c.height = Math.round(18 * s);
      const g = c.getContext("2d"); g.setTransform(s, 0, 0, s, 0, 0);
      for (const cell of L.cells) {
        g.fillStyle = LED.bg; g.fillRect(cell.x, 0, cell.w, 18);
        if (s >= 1.5) { g.fillStyle = LED.dim; for (let y = 0; y < 16; y++) for (let x = 0; x < cell.w; x++) dot(g, cell.x + x + .5, 1 + y + .5, .3); }
      }
      bgCache.set(key, c);
    }
    return bgCache.get(key);
  }
  function paint(cv, L, texts, off, p) {
    const s = (p || 1) * dprNow(), glow = s >= 2.2;
    cv.width = Math.round(L.W * s); cv.height = Math.round(18 * s);
    const g = cv.getContext("2d"); if (!g) return;
    g.drawImage(background(L, s), 0, 0);
    g.setTransform(s, 0, 0, s, 0, 0);
    L.cells.forEach((cell, i) => {
      let c = cols(REDUCED ? fitChars(texts[i], cell.w) : texts[i]);
      const n = c.length, scroll = !REDUCED && n > cell.w, loop = n + 24;
      const shift = scroll ? 0 : ({ l: 0, c: Math.floor((cell.w - n) / 2), r: cell.w - n }[cell.al]);
      const lit = (x) => scroll ? (((x + (off[i] || 0)) % loop) < n ? c[(x + (off[i] || 0)) % loop] : 0) : (x - shift >= 0 && x - shift < n ? c[x - shift] : 0);
      for (const pass of glow ? [0, 1, 2] : [1]) {
        g.shadowColor = LED.glow; g.shadowBlur = pass === 0 ? s * 1.1 : 0;
        g.fillStyle = pass === 2 ? LED.core : LED.mid;
        for (let x = 0; x < cell.w; x++) { const bits = lit(x); if (!bits) continue; for (let y = 0; y < 16; y++) if ((bits >> y) & 1) dot(g, cell.x + x + .5, 1 + y + .5, pass === 2 ? .17 : (glow ? .42 : .48)); }
      }
      g.shadowBlur = 0;
    });
    return L.cells.map((cell, i) => !REDUCED && cols(texts[i]).length > cell.w);
  }
  const marquees = new Set();
  setInterval(() => {
    if (document.hidden) return;
    for (const m of marquees) { m.off = m.off.map((o, i) => m.scroll[i] ? o + 1 : o); paint(m.cv, m.L, m.texts, m.off, m.p); }
  }, 110);

  // ---------- 共用：位置、分頁、時間 ----------
  function where(stops, now) {       // stops: [[id, 到, 開], …]；回傳 { i, between }
    const arr = s => s[1], dep = s => s[2] ?? s[1];
    for (let i = 0; i < stops.length; i++) {
      if (now < arr(stops[i])) return i === 0 ? { i: 0, between: false, wait: true } : { i: i - 1, between: true };
      if (now <= dep(stops[i])) return { i, between: false };
    }
    return { i: stops.length - 1, between: false, done: true };
  }
  const key = n => String(n).trim().replace(/^0+/, "");
  const SEG = { 0: "abcdef", 1: "bc", 2: "abdeg", 3: "abcdg", 4: "bcfg", 5: "acdfg", 6: "acdefg", 7: "abc", 8: "abcdefg", 9: "abcdfg" };
  function sprite() {
    if (document.getElementById("bd-sprite")) return;
    const seg = (id, pts) => `<polygon style="fill-opacity:var(--${id},.1)" points="${pts}"/>`;
    document.body.insertAdjacentHTML("beforeend", `<svg id="bd-sprite" width="0" height="0" style="position:absolute" aria-hidden="true"><defs><symbol id="s7" viewBox="0 0 12 20">` +
      seg("a", "2,1 3,0 9,0 10,1 9,2 3,2") + seg("g", "2,10 3,9 9,9 10,10 9,11 3,11") + seg("d", "2,19 3,18 9,18 10,19 9,20 3,20") +
      seg("f", "1,2 2,3 2,9 1,10 0,9 0,3") + seg("b", "11,2 12,3 12,9 11,10 10,9 10,3") + seg("e", "1,11 2,12 2,17 1,18 0,17 0,12") + seg("c", "11,11 12,12 12,17 11,18 10,17 10,12") +
      `</symbol><symbol id="trn" viewBox="0 0 20 20"><rect x="3" y="2" width="14" height="13" rx="3" fill="#ffd54a"/><rect x="5" y="4.5" width="10" height="5" rx="1" fill="#1b3f9a"/><circle cx="6.5" cy="12.3" r="1.2" fill="#1b3f9a"/><circle cx="13.5" cy="12.3" r="1.2" fill="#1b3f9a"/><path d="M5 18l2-3M15 18l-2-3" stroke="#ffd54a" stroke-width="1.6" stroke-linecap="round"/></symbol></defs></svg>`);
    let css = ""; for (const [d, s] of Object.entries(SEG)) css += `.bz .d${d}{${[...s].map(x => `--${x}:1`).join(";")}}`;
    document.head.insertAdjacentHTML("beforeend", `<style>${css}</style>`);
  }
  function digits(hhmm) {
    const d = n => `<svg class="dg d${n}" viewBox="0 0 12 20"><use href="#s7"/></svg>`;
    return d(hhmm[0]) + d(hhmm[1]) + `<svg class="co" width="6" height="17" viewBox="0 0 8 20"><circle cx="4" cy="6" r="1.8"/><circle cx="4" cy="14" r="1.8"/></svg>` + d(hhmm[3]) + d(hhmm[4]);
  }
  function tick() {                  // 更新所有時鐘
    const m = S.now().min % 1440, h = Math.floor(m / 60), mi = m % 60, txt = S.hm(m);
    document.querySelectorAll(".bz .tm7").forEach(el => { if (el.dataset.t !== txt) { el.dataset.t = txt; el.setAttribute("role", "img"); el.setAttribute("aria-label", txt); el.innerHTML = digits(txt); } });
    const clk = document.getElementById("clk");
    if (clk) {
      if (!clk.firstChild) clk.innerHTML = `<svg width="120" height="120" viewBox="0 0 150 150" role="img" aria-label="時鐘"><circle cx="75" cy="75" r="70" fill="#fff" stroke="#34343a" stroke-width="6"/><circle cx="75" cy="75" r="60" fill="none" stroke="#222" stroke-width="9" stroke-dasharray="2 29.7" transform="rotate(-1 75 75)"/><line id="clh" x1="75" y1="75" x2="75" y2="46" stroke="#111" stroke-width="6" stroke-linecap="round"/><line id="clm" x1="75" y1="75" x2="75" y2="22" stroke="#111" stroke-width="4" stroke-linecap="round"/><circle cx="75" cy="75" r="5" fill="#e8631a"/></svg>`;
      clk.querySelector("#clh").setAttribute("transform", `rotate(${(h % 12) * 30 + mi / 2} 75 75)`);
      clk.querySelector("#clm").setAttribute("transform", `rotate(${mi * 6} 75 75)`);
      clk.querySelector("svg").setAttribute("aria-label", "時鐘 " + txt);
    }
  }

  // ---------- 分頁器（兩種看板共用） ----------
  function pager(el, st, redraw) {
    el.addEventListener("click", e => {
      const b = e.target.closest("[data-a]"); if (!b) return;
      const pages = Math.max(1, Math.ceil(st.rows.length / PAGE));
      if (b.dataset.a === "prev") st.page = (st.page + pages - 1) % pages;
      else if (b.dataset.a === "next") st.page = (st.page + 1) % pages;
      else if (b.dataset.a === "close") st.open = null;
      redraw();
    });
  }
  const pgText = (st) => `第 ${st.page + 1}/${Math.max(1, Math.ceil(st.rows.length / PAGE))} 頁`;
  const trainLink = (sys, n) => `train.html?sys=${sys}&no=${encodeURIComponent(n)}`;

  // ---------- 臺鐵看板 ----------
  const shortType = b => /自強/.test(b) ? "自強" : b.replace(/^區間車$/, "區間").replace(/^(莒光|復興)號$/, "$1");
  function splitLabel(t) {
    const base = String(t).split(/[（(]/)[0].trim(), rest = (String(t).match(/[（(][^）)]*[）)]/g) || []).map(x => x.slice(1, -1)).join(" ");
    return [shortType(base), rest];
  }
  function tra(el) {
    const st = { d: null, id: null, rows: [], page: 0, open: null, nameOf: {}, delays: {} };
    el.classList.add("bz", "a", "tr");
    el.innerHTML = `<div class="in"><div class="hd"><b>開車資訊</b><span>DEPARTURE INFORMATION</span></div><div class="ch"></div><div class="rws"></div><div class="ft"><span class="pgr"><button data-a="prev">上一頁</button><i></i><button data-a="next">下一頁</button></span><span class="tm7"></span></div></div>`;
    const inner = el.querySelector(".in"), rws = el.querySelector(".rws"), ch = el.querySelector(".ch");
    sprite(); tick();
    function build() {
      const d = st.d, now = S.now(); st.rows = []; st.msg = "";
      if (!d) st.msg = "時刻資料載入失敗，請稍後再試。";
      else if (d.date !== now.date) st.msg = `今日時刻表更新中（目前為 ${d.date} 的資料）。`;
      else {
        for (const t of d.trains) {
          const i = t.s.findIndex(s => s[0] === st.id);
          if (i < 0 || i === t.s.length - 1) continue;
          const dep = t.s[i][2] ?? t.s[i][1]; if (dep < now.min) continue;
          const [type, remark] = splitLabel(t.t);
          // 取得 TDX 延誤分鐘數
          const delay = st.delays && st.delays[String(t.n).trim()];
          const delayRemark = Number.isFinite(Number(delay)) && Number(delay) > 0
            ? `晚${Number(delay)}分`
            : "";
          // 保留原備註，並加入延誤資訊
          const finalRemark = [remark, delayRemark].filter(Boolean).join(" ");
          st.rows.push({
            k: t.n,
            no: String(t.n),
            dest: t.e,
            type,
            remark: finalRemark,
            time: S.hm(dep),
            dep,
            t
          });
        }
        st.rows.sort((a, b) => a.dep - b.dep); st.rows = st.rows.slice(0, PAGE * 5);
        if (!st.rows.length) st.msg = "今日已無後續班次。";
      }
    }
    function preview(r) {
      const stops = r.t.s, n = stops.length, p = where(stops, S.now().min);
      const a = Math.max(0, Math.min(p.i, n - 3)), win = stops.slice(a, a + 3), nm = id => st.nameOf[id] || id;
      const at = p.i - a, col = p.between ? 2 + at * 2 : 1 + at * 2;
      let g = "";
      win.forEach((s, j) => {
        g += `<div class="n" style="grid-area:1/${1 + j * 2}">${S.esc(nm(s[0]))}</div><div class="t" style="grid-area:2/${1 + j * 2}">${S.hm(j === 0 ? (s[2] ?? s[1]) : s[1])}</div>`;
        if (j < win.length - 1) g += `<i class="ar" style="grid-area:1/${2 + j * 2}"></i>`;
      });
      g += `<div class="ds" style="grid-area:1/6/3/7">往 ${S.esc(r.dest)}<small>終點站</small></div>` +
        `<svg class="ti" width="20" height="20" viewBox="0 0 20 20" style="grid-area:3/${col}" role="img" aria-label="列車位置"><use href="#trn"/></svg>`;
      return $e(`<div class="pv"><div class="g">${g}</div><div class="lk"><button data-a="close">▲ 收合</button><a href="${trainLink("tra", r.no)}">查看完整停靠站 →</a></div></div>`);
    }
    function draw() {
      build();
      const inW = Math.max(240, Math.floor(inner.clientWidth || 360));
      const p = Math.max(1, Math.min(P_MAX, inW / MIN_DOTS));   // 每個 LED 點佔幾個 CSS 像素
      const W = Math.floor(inW / p), L = layoutFor(W);
      ch.style.width = W * p + "px"; rws.style.width = W * p + "px";
      const heads = [["車次", "TRAIN NO."], ["開往", "DESTINATION"], ["車種", "TYPE"], ["開車時間", "DEPT.TIME"], ["備註", "REMARK"]];
      ch.innerHTML = L.cells.map((c, i) => `<span style="left:${(c.x + c.w / 2) * p}px">${heads[i][0]}<br>${heads[i][1]}</span>`).join("");
      const pages = Math.max(1, Math.ceil(st.rows.length / PAGE)); st.page = Math.min(st.page, pages - 1);
      marquees.forEach(m => { if (m.owner === el) marquees.delete(m); });
      rws.innerHTML = "";
      if (st.msg) rws.innerHTML = `<p class="msg">${S.esc(st.msg)}</p>`;
      for (const r of st.rows.slice(st.page * PAGE, st.page * PAGE + PAGE)) {
        const row = $e(`<div class="rw${st.open === r.k ? " on" : ""}" data-k="${S.esc(r.k)}" role="button" tabindex="0" aria-expanded="${st.open === r.k}"><canvas class="led" role="img" aria-label="${S.esc(`${r.no} 次 往${r.dest} ${r.type} ${r.time} ${r.remark}`)}"></canvas></div>`);
        const cv = row.firstChild; cv.style.width = W * p + "px"; cv.style.height = 18 * p + "px";
        const texts = [r.no, r.dest, r.type, r.time, r.remark], off = [0, 0, 0, 0, 0];
        const scroll = paint(cv, L, texts, off, p);
        if (scroll && scroll.some(Boolean)) marquees.add({ owner: el, cv, L, texts, off, scroll, p });
        rws.appendChild(row);
        if (st.open === r.k) rws.appendChild(preview(r));
      }
      el.querySelector(".pgr i").textContent = pgText(st);
      el.querySelectorAll(".pgr button").forEach(b => { b.disabled = pages < 2; });
      syncHeights();
    }
    const toggle = (row) => { st.open = st.open === row.dataset.k ? null : row.dataset.k; draw(); };
    rws.addEventListener("click", e => { const row = e.target.closest(".rw"); if (row) toggle(row); });
    rws.addEventListener("keydown", e => { const row = e.target.closest(".rw"); if (row && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); toggle(row); } });
    pager(el, st, draw);
    if (window.ResizeObserver) new ResizeObserver(() => { if (st.w !== inner.clientWidth) { st.w = inner.clientWidth; draw(); } }).observe(inner);
    return {
      set(o) {
        st.d = o.d;
        st.id = o.id;
        st.nameOf = o.nameOf || {};
        st.delays = o.delays || {};
        st.page = 0;
        st.open = null;
        ready.then(draw);
      },
      setDelays(delays) {
        st.delays = delays || {};
        ready.then(draw);
      },
      refresh() {
        ready.then(draw);
      },
      state: st
    };
  }

  // ---------- 高鐵看板 ----------
  function thsr(el, stationList) {
    const order = stationList.map(x => x[1]);
    const st = { d: null, id: null, rows: [], page: 0, open: null, name: "" };
    el.classList.add("bz", "b", "th");
    el.innerHTML = `<div class="in"><div class="hd2"><span>高鐵 THSR</span><span class="stn"></span></div><div class="lb"><span>車次</span><span>開往</span><span>開車時間</span><span class="fh"></span></div><div class="rws"></div><div class="ft"><span class="pgr"><button data-a="prev">上一頁</button><i></i><button data-a="next">下一頁</button></span><span class="tm7"></span></div></div>`;
    const rws = el.querySelector(".rws");
    sprite(); tick();
    el.querySelector(".fh").textContent = S.FREE_SEATS ? "自由座" : "";   // 自由座欄位先留空間，API 額度足夠後再開
    const isNorth = (t, d) => {        // 北上＝終點站在起點站的北邊（南港在最北）
      const a = order.indexOf(d.st[t.s[0][0]]), b = order.indexOf(d.st[t.s[t.s.length - 1][0]]);
      return a >= 0 && b >= 0 ? b < a : t.d === 1;
    };
    function build() {
      const d = st.d, now = S.now(); st.rows = []; st.msg = "";
      if (!d) st.msg = "高鐵時刻資料即將開放。";
      else if (d.date !== now.date) st.msg = `今日時刻表更新中（目前為 ${d.date} 的資料）。`;
      else if (d.abnormal) st.msg = "⚠️ 今日高鐵營運異常，暫不顯示時刻，請以高鐵官方公告為準。";
      else {
        const want = d.st && Object.keys(d.st).find(k => d.st[k] === st.name);
        if (!want) st.msg = "此站暫無資料。";
        else {
          for (const t of d.trains) {
            const i = t.s.findIndex(s => s[0] === want);
            if (i < 0 || i === t.s.length - 1) continue;
            const dep = t.s[i][2] ?? t.s[i][1]; if (dep < now.min) continue;
            st.rows.push({ k: t.n, no: key(t.n), dest: t.e, time: S.hm(dep), dep, t, north: isNorth(t, d), fs: S.FREE_SEATS ? (t.f || "") : "" });
          }
          st.rows.sort((a, b) => a.dep - b.dep); st.rows = st.rows.slice(0, PAGE * 5);
          if (!st.rows.length) st.msg = "今日已無後續班次。";
        }
      }
    }
    function preview(r) {
      const d = st.d, now = S.now().min;
      const stops = r.t.s.map(s => ({ name: d.st[s[0]], arr: s[1], dep: s[2] ?? s[1], slot: order.indexOf(d.st[s[0]]) })).filter(x => x.slot >= 0);
      if (stops.length < 2) return $e(`<div class="tp"><p class="msg">這班車沒有可預覽的停靠站。</p></div>`);
      let pos = stops[stops.length - 1].slot;
      for (let i = 0; i < stops.length; i++) {
        if (now < stops[i].arr) { pos = i === 0 ? stops[0].slot : stops[i - 1].slot + (now - stops[i - 1].dep) / (stops[i].arr - stops[i - 1].dep) * (stops[i].slot - stops[i - 1].slot); break; }
        if (now <= stops[i].dep) { pos = stops[i].slot; break; }
      }
      const last = order.length - 1, lo = stops[0].slot, hi = stops[stops.length - 1].slot, north = hi < lo;
      const X = slot => north ? last - slot : slot;          // 北上列車把數線左右翻轉，起點站一律在左邊
      const dlo = X(lo), dhi = X(hi);
      const pr = Math.max(0, Math.min(100, Math.abs(pos - lo) / Math.max(1, Math.abs(hi - lo)) * 100)).toFixed(1);
      const bySlot = new Map(stops.map(s => [s.slot, s]));
      let items = "";
      for (let i = 0; i <= last; i++) {
        const x = (i / last * 100).toFixed(2) + "%", s = bySlot.get(north ? last - i : i);
        if (s) items += `<div class="st${now > s.dep ? " pa" : now >= s.arr ? " cu" : ""}" style="left:${x}"><i></i><b>${S.esc(s.name)}</b><u>${S.hm(s.dep)}</u></div>`;
        else if (i > dlo && i < dhi) items += `<div class="ps" style="left:${x}"></div>`;
      }
      const L = (dlo / last * 100).toFixed(2), Wd = ((dhi - dlo) / last * 100).toFixed(2);
      return $e(`<div class="tp"><div class="nl"><div class="w"><div class="bar" style="left:${L}%;width:${Wd}%;background:linear-gradient(90deg,#4c505c ${pr}%,#6f7cff ${pr}%)"></div>${items}</div></div><div class="lk"><button data-a="close">▲ 收合</button><a href="${trainLink("thsr", r.no)}">查看完整停靠站 →</a></div></div>`);
    }
    function draw() {
      build();
      el.querySelector(".stn").textContent = st.name;
      const pages = Math.max(1, Math.ceil(st.rows.length / PAGE)); st.page = Math.min(st.page, pages - 1);
      rws.innerHTML = st.msg ? `<p class="msg">${S.esc(st.msg)}</p>` : "";
      for (const r of st.rows.slice(st.page * PAGE, st.page * PAGE + PAGE)) {
        rws.appendChild($e(`<div class="r${st.open === r.k ? " on" : ""}" data-k="${S.esc(r.k)}" role="button" tabindex="0" aria-expanded="${st.open === r.k}"><span>${S.esc(r.no)}</span><span class="d${r.north ? " n" : ""}">${S.esc(r.dest)}</span><span>${r.time}</span><span class="fs">${S.esc(r.fs)}</span></div>`));
        if (st.open === r.k) rws.appendChild(preview(r));
      }
      el.querySelector(".pgr i").textContent = pgText(st);
      el.querySelectorAll(".pgr button").forEach(b => { b.disabled = pages < 2; });
      syncHeights();
    }
    const toggle = (row) => { st.open = st.open === row.dataset.k ? null : row.dataset.k; draw(); };
    rws.addEventListener("click", e => { const row = e.target.closest(".r"); if (row) toggle(row); });
    rws.addEventListener("keydown", e => { const row = e.target.closest(".r"); if (row && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); toggle(row); } });
    pager(el, st, draw);
    return { set(o) { st.d = o.d; st.name = o.name; st.page = 0; st.open = null; draw(); }, refresh: draw, state: st };
  }

  const DEFAULT_RG = 6;               // 臺鐵列距（px），要和 site.css 的 --rg 預設值一致
  let baseRg = null;                  // 平常（沒有展開預覽）時，讓臺鐵列剛好填滿看板高度的列距
  function syncHeights() {            // 並排時兩個看板等高；展開預覽時，臺鐵的列不動，多出來的高度留在最下方的藍色區域
    const ins = [...document.querySelectorAll(".deck .bz .in")];
    const wrap = document.querySelector(".deck .bz.tr .rws");
    ins.forEach(e => { e.style.minHeight = ""; });
    const wide = ins.length >= 2 && window.matchMedia && matchMedia("(min-width: 860px)").matches;
    if (!wide) { if (wrap) wrap.style.removeProperty("--rg"); return; }
    const anyOpen = !!document.querySelector(".deck .bz .pv, .deck .bz .tp");
    if (wrap && !anyOpen && wrap.querySelectorAll(".rw").length === PAGE) {
      wrap.style.removeProperty("--rg");                                   // 先用預設列距量出臺鐵的自然高度
      const trH = wrap.closest(".in").offsetHeight, h = Math.max(...ins.map(e => e.offsetHeight));
      baseRg = h > trH ? DEFAULT_RG + (h - trH) / (PAGE - 1) : null;
    }
    if (wrap) { if (baseRg) wrap.style.setProperty("--rg", baseRg + "px"); else wrap.style.removeProperty("--rg"); }
    const h2 = Math.max(...ins.map(e => e.offsetHeight)); if (h2) ins.forEach(e => { e.style.minHeight = h2 + "px"; });
  }
  window.addEventListener("resize", () => requestAnimationFrame(syncHeights));
  function start() {
    sprite(); tick();
    setInterval(tick, 5000);
  }
  window.Board = { tra, thsr, start, tick, ready, _cols: cols, _layout: layoutFor, _where: where, _split: splitLabel };
})();
