(() => {
  "use strict";

  // ===== Stockage persistant (navigateur) ===============================
  const STORE_KEY = "askari-tirage-noel-v2";
  const OLD_KEY = "askari-tirage-noel-v1";
  const DAYS = 25;
  const ICONS = ["🎁", "🎄", "⭐", "❄️", "🔔", "🧦", "🕯️", "🍪", "☃️", "🦌"];
  const DEFAULT_NAMES = [
    "Khal'Naïr", "Voix-du-Sable", "Gardien-du-Souffle", "Ombre-du-Vent",
    "Maître-des-Cendres", "Askari-Primus", "Pisteur", "Porte-Poussière",
    "Enfant-de-la-Dune", "Bouftou-de-Noël", "Sadida-Sapin", "Iop-Givré",
  ];

  const freshState = () => ({ version: 2, names: DEFAULT_NAMES.slice(), draws: {}, removeWinners: true, recordDraws: true, sound: true });

  function sanitize(s) {
    if (!s || typeof s !== "object" || !Array.isArray(s.names)) return null;
    const names = s.names.filter((n) => typeof n === "string" && n.trim()).map((n) => n.trim());
    const draws = {};
    if (s.draws && typeof s.draws === "object") {
      for (const [k, v] of Object.entries(s.draws)) {
        const day = Number(k);
        if (Number.isInteger(day) && day >= 1 && day <= DAYS && v && typeof v.name === "string" && v.name.trim()) {
          draws[day] = { name: v.name.trim(), at: typeof v.at === "string" ? v.at : null, manual: !!v.manual };
        }
      }
    } else if (Array.isArray(s.winners)) {
      s.winners.slice(0, DAYS).forEach((w, i) => {
        if (typeof w === "string" && w.trim()) draws[i + 1] = { name: w.trim(), at: null, manual: false };
      });
    }
    return {
      version: 2, names, draws,
      removeWinners: s.removeWinners !== false,
      recordDraws: s.recordDraws !== false,
      sound: s.sound !== false,
    };
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORE_KEY) || localStorage.getItem(OLD_KEY);
      return raw ? sanitize(JSON.parse(raw)) : null;
    } catch { return null; }
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* ignore */ }
  }

  const state = load() || freshState();
  save();
  try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch { /* ignore */ }

  // ===== Aléatoire équitable =============================================
  function randInt(max) {
    if (window.crypto && crypto.getRandomValues) {
      const buf = new Uint32Array(1);
      const limit = Math.floor(0x100000000 / max) * max;
      let x;
      do { crypto.getRandomValues(buf); x = buf[0]; } while (x >= limit);
      return x % max;
    }
    return Math.floor(Math.random() * max);
  }

  // ===== DOM =============================================================
  const $ = (id) => document.getElementById(id);
  const board = $("board");
  const drawBtn = $("drawBtn");
  const gearBtn = $("gearBtn");
  const calendar = $("calendar");
  const tabDraw = $("tab-draw");
  const tabCal = $("tab-cal");
  const viewDraw = $("view-draw");
  const viewCal = $("view-cal");
  const settings = $("settings");
  const namesInput = $("names");
  const saveBtn = $("saveBtn");
  const removeWinners = $("removeWinners");
  const testMode = $("testMode");
  const soundBox = $("sound");
  const shuffleBtn = $("shuffleBtn");
  const resetBtn = $("resetBtn");
  const dialog = $("winnerDialog");
  const winnerName = $("winnerName");
  const dialogDay = $("dialogDay");
  const dialogTest = $("dialogTest");
  const dialogRewards = $("dialogRewards");
  const copyImgBtn = $("copyImgBtn");
  const copyStatus = $("copyStatus");
  const winnerCard = $("winnerCard");

  let drawing = false;
  let highlightName = null;

  const norm = (s) => s.trim().toLocaleLowerCase("fr");

  function parseNames(text) {
    const seen = new Set();
    return text.split(/[\n,;]+/).map((s) => s.trim()).filter((s) => {
      if (!s) return false;
      const k = norm(s);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }

  function winnerDays() {
    const m = new Map();
    for (const [d, v] of Object.entries(state.draws)) {
      const k = norm(v.name);
      if (!m.has(k)) m.set(k, []);
      m.get(k).push(Number(d));
    }
    return m;
  }

  const isOut = (name, wd) => state.removeWinners && wd.has(norm(name));

  function eligibleIndexes() {
    const wd = winnerDays();
    const out = [];
    state.names.forEach((n, i) => { if (!isOut(n, wd)) out.push(i); });
    return out;
  }

  function todayNumber() {
    const now = new Date();
    return now.getMonth() === 11 && now.getDate() <= DAYS ? now.getDate() : null;
  }

  // Jour attribué au prochain tirage : aujourd'hui s'il est libre, sinon le premier jour libre.
  function drawDay() {
    const today = todayNumber();
    if (today && !state.draws[today]) return today;
    for (let d = 1; d <= DAYS; d++) if (!state.draws[d]) return d;
    return null;
  }

  // ===== Rendu ===========================================================
  function renderBoard() {
    const wd = winnerDays();
    board.innerHTML = "";
    state.names.forEach((name, i) => {
      const days = wd.get(norm(name));
      const cell = document.createElement("div");
      cell.className = "cell" + (isOut(name, wd) ? " out" : "");
      if (highlightName && norm(highlightName) === norm(name)) cell.className = "cell winner";
      cell.setAttribute("role", "listitem");

      const ico = document.createElement("span");
      ico.className = "ico";
      ico.textContent = ICONS[i % ICONS.length];
      const label = document.createElement("span");
      label.className = "name";
      label.textContent = name;
      cell.append(ico, label);

      if (days) {
        const b = document.createElement("span");
        b.className = "badge";
        b.textContent = days.sort((a, c) => a - c).map((d) => "J" + d).join(" ");
        cell.append(b);
      }
      board.append(cell);
    });

    const day = drawDay();
    if (day && (window.REWARDS || {})[day]) {
      const prize = document.createElement("div");
      prize.className = "prize" + (window.REWARDS[day].surprise ? " prize-surprise" : "");
      const title = document.createElement("div");
      title.className = "prize-title";
      title.textContent = `Lot du ${day === 1 ? "1er" : day} décembre`;
      prize.append(title, rewardsEl(day), noteEl(day));
      board.append(prize);
    }
    const n = eligibleIndexes().length;
    const label = document.getElementById("drawLabel");
    if (!state.recordDraws) label.textContent = "Tirage d'essai";
    else label.textContent = day ? `Tirage du ${day === 1 ? "1er" : day} déc.` : "Calendrier complet";
    drawBtn.classList.toggle("test", !state.recordDraws);
    drawBtn.disabled = drawing || n === 0 || (state.recordDraws && !day);
  }

  // Icônes des récompenses d'un jour (rewards.js)
  function rewardsEl(d) {
    const box = document.createElement("span");
    box.className = "rewards";
    const r = (window.REWARDS || {})[d];
    if (!r) return box;
    if (r.surprise) {
      box.append(surpriseEl());
    }
    r.items.forEach((it) => {
      const w = document.createElement("span");
      w.className = "reward" + (it.unknown ? " unknown" : "");
      w.title = it.n + (it.q ? " " + it.q : "");
      const img = document.createElement("img");
      img.src = it.src;
      img.alt = it.n;
      img.loading = "lazy";
      w.append(img);
      if (it.q) {
        const q = document.createElement("span");
        q.className = "qty";
        q.textContent = it.q;
        w.append(q);
      }
      box.append(w);
    });
    return box;
  }

  // Texte du jour (ex. « Collection DIM »), affiché en bas de la case
  function noteEl(d) {
    const r = (window.REWARDS || {})[d];
    const n = document.createElement("span");
    n.className = "reward-note";
    n.textContent = r && r.note ? r.note : "";
    n.hidden = !(r && r.note);
    return n;
  }

  // Case du 25 : rayons qui tournent, lettres en vague, étincelles
  function surpriseEl() {
    const wrap = document.createElement("span");
    wrap.className = "surprise";
    const rays = document.createElement("span");
    rays.className = "sp-rays";
    const word = document.createElement("span");
    word.className = "sp-word";
    [..."SURPRISE !"].forEach((ch, i) => {
      const l = document.createElement("span");
      l.textContent = ch === " " ? " " : ch;
      l.style.setProperty("--i", i);
      word.append(l);
    });
    wrap.append(rays, word);
    for (let i = 0; i < 9; i++) {
      const sp = document.createElement("span");
      sp.className = "sp-spark";
      sp.textContent = ["✦", "✧", "★", "❄"][i % 4];
      sp.style.left = (8 + Math.random() * 84) + "%";
      sp.style.top = (6 + Math.random() * 80) + "%";
      sp.style.setProperty("--d", (1 + Math.random() * 1.5).toFixed(2) + "s");
      sp.style.setProperty("--delay", (-Math.random() * 2).toFixed(2) + "s");
      wrap.append(sp);
    }
    return wrap;
  }

  // Lot du jour en liste : icône + nom de l'objet + quantité (fenêtre du gagnant)
  function rewardsListEl(d) {
    const r = (window.REWARDS || {})[d];
    const ul = document.createElement("ul");
    ul.className = "reward-list";
    if (!r) return ul;
    if (r.surprise) {
      const li = document.createElement("li");
      li.className = "reward-list-surprise";
      li.append(surpriseEl());
      ul.append(li);
    }
    r.items.forEach((it) => {
      const li = document.createElement("li");
      const img = document.createElement("img");
      img.src = it.src;
      img.alt = "";
      const name = document.createElement("span");
      name.className = "rl-name";
      name.textContent = it.unknown ? "Objet surprise" : it.n;
      li.append(img, name);
      if (it.q) {
        const q = document.createElement("span");
        q.className = "rl-qty";
        q.textContent = it.q;
        li.append(q);
      }
      ul.append(li);
    });
    return ul;
  }

  // « Copier l'image » : dessine la carte du gagnant sur un canvas puis la copie
  // dans le presse-papier en PNG (ou la télécharge si la copie est impossible).
  let lastWin = null; // { name, day, test }
  const loadImg = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function fitText(ctx, text, maxW, size, font) {
    let s = size;
    do { ctx.font = font.replace("{s}", s); s -= 1; } while (ctx.measureText(text).width > maxW && s > 10);
  }
  async function renderCardCanvas() {
    await document.fonts.ready;
    const { name, day, test } = lastWin;
    const r = (window.REWARDS || {})[day] || { items: [] };
    const items = r.items;
    const W = 1200, colW = 520, rowH = 92, cols = items.length > 1 ? 2 : 1;
    const rows = Math.ceil(items.length / cols) + (r.surprise ? 1 : 0);
    const H = 480 + rows * rowH + (r.note && !items.some((it) => it.n === r.note) ? 50 : 0) + (test ? 50 : 0) + 70;
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const ctx = cv.getContext("2d");
    // bordure sucre d'orge
    ctx.save();
    roundRect(ctx, 0, 0, W, H, 44); ctx.clip();
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#d4243a"; ctx.lineWidth = 17;
    for (let k = -H; k < W + H; k += 34) { ctx.beginPath(); ctx.moveTo(k, 0); ctx.lineTo(k + H, H); ctx.stroke(); }
    ctx.restore();
    // fond rouge
    const B = 20;
    const bg = ctx.createRadialGradient(W / 2, H * 0.35, 40, W / 2, H * 0.45, W * 0.75);
    bg.addColorStop(0, "#d8364a"); bg.addColorStop(0.5, "#8e1224"); bg.addColorStop(1, "#560813");
    roundRect(ctx, B, B, W - 2 * B, H - 2 * B, 30); ctx.fillStyle = bg; ctx.fill();
    // flocons
    ctx.save(); roundRect(ctx, B, B, W - 2 * B, H - 2 * B, 30); ctx.clip();
    let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    for (let k = 0; k < 140; k++) { ctx.beginPath(); ctx.arc(B + rnd() * (W - 2 * B), B + rnd() * (H - 2 * B), 1.5 + rnd() * 3, 0, Math.PI * 2); ctx.fillStyle = `rgba(255,255,255,${0.3 + rnd() * 0.5})`; ctx.fill(); }
    // neige posée sur le haut
    ctx.fillStyle = "#fff"; ctx.fillRect(B, B, W - 2 * B, 16);
    for (let x = B + 20; x < W - B + 20; x += 52) { ctx.beginPath(); ctx.arc(x, B + 12, 22, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
    // houx dans les coins
    const holly = (hx, hy, flip) => {
      ctx.save(); ctx.translate(hx, hy); ctx.scale(flip, 1); ctx.rotate(-0.2);
      ctx.fillStyle = "#1f8a4c";
      ctx.beginPath(); ctx.ellipse(-26, 0, 30, 13, -0.2, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(26, 0, 30, 13, 0.2, 0, Math.PI * 2); ctx.fill();
      [[0, 4], [-12, 14], [12, 14]].forEach(([bx, by]) => { ctx.beginPath(); ctx.arc(bx, by, 11, 0, Math.PI * 2); ctx.fillStyle = "#a3001a"; ctx.fill(); ctx.beginPath(); ctx.arc(bx - 2, by - 2, 8, 0, Math.PI * 2); ctx.fillStyle = "#ff3b4f"; ctx.fill(); });
      ctx.restore();
    };
    holly(95, 95, 1); holly(W - 95, 95, -1);
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    // ruban
    const ribbonText = test ? "Tirage d'essai" : `${day === 1 ? "1er" : day} décembre`;
    ctx.font = "900 38px Cinzel";
    const rw = ctx.measureText(ribbonText).width + 80;
    const rg = ctx.createLinearGradient(0, 30, 0, 96);
    rg.addColorStop(0, "#fff3c4"); rg.addColorStop(0.6, "#f0c45c"); rg.addColorStop(1, "#a8741f");
    roundRect(ctx, (W - rw) / 2, 66, rw, 64, 14); ctx.fillStyle = rg; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = "#7d1220"; ctx.stroke();
    ctx.fillStyle = "#7d1220"; ctx.fillText(ribbonText, W / 2, 100);
    // blason
    const emb = await loadImg("assets/askari-emblem.png");
    if (emb) { ctx.save(); ctx.shadowColor = "rgba(255,215,94,.7)"; ctx.shadowBlur = 30; ctx.drawImage(emb, W / 2 - 80, 145, 160, 160); ctx.restore(); }
    // jour
    let y = 345;
    y += 30;
    // nom du gagnant
    fitText(ctx, name, W - 140, 96, "700 {s}px 'Cinzel Decorative'");
    const ng = ctx.createLinearGradient(0, y - 45, 0, y + 45);
    ng.addColorStop(0, "#fff6c9"); ng.addColorStop(0.55, "#f0c45c"); ng.addColorStop(1, "#c8902a");
    ctx.save(); ctx.fillStyle = "#4a0610"; ctx.fillText(name, W / 2, y + 5);
    ctx.shadowColor = "rgba(255,215,94,.6)"; ctx.shadowBlur = 24; ctx.fillStyle = ng; ctx.fillText(name, W / 2, y); ctx.restore(); y += 80;
    // surprise
    if (r.surprise) {
      ctx.font = "900 64px 'Cinzel Decorative'"; ctx.fillStyle = "#ffd75e";
      ctx.fillText("SURPRISE !", W / 2, y + rowH / 2 - 10); y += rowH;
    }
    // objets
    ctx.textAlign = "left";
    const x0 = (W - (cols * colW + (cols - 1) * 24)) / 2;
    const imgs = await Promise.all(items.map((it) => loadImg(it.src)));
    items.forEach((it, i) => {
      const cx = x0 + (i % cols) * (colW + 24), cy = y + Math.floor(i / cols) * rowH;
      roundRect(ctx, cx, cy, colW, rowH - 14, 16);
      ctx.fillStyle = "rgba(255,255,255,.12)"; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = "rgba(240,196,92,.6)"; ctx.stroke();
      const im = imgs[i];
      if (im) { const s = 62, k = Math.min(s / im.width, s / im.height); ctx.drawImage(im, cx + 14 + (s - im.width * k) / 2, cy + 8 + (s - im.height * k) / 2, im.width * k, im.height * k); }
      let qW = 0;
      if (it.q) {
        ctx.font = "800 26px Nunito"; qW = ctx.measureText(it.q).width + 28;
        roundRect(ctx, cx + colW - qW - 14, cy + (rowH - 14) / 2 - 19, qW, 38, 19); ctx.fillStyle = "#f0c45c"; ctx.fill();
        ctx.fillStyle = "#7d1220"; ctx.textAlign = "center"; ctx.fillText(it.q, cx + colW - 14 - qW / 2, cy + (rowH - 14) / 2 + 1); ctx.textAlign = "left";
      }
      const label = it.unknown ? "Objet surprise" : it.n;
      fitText(ctx, label, colW - 110 - qW - 10, 28, "700 {s}px Nunito");
      ctx.fillStyle = "#fff"; ctx.fillText(label, cx + 92, cy + (rowH - 14) / 2 + 1);
    });
    y += Math.ceil(items.length / cols) * rowH;
    ctx.textAlign = "center";
    if (r.note && !items.some((it) => it.n === r.note)) { ctx.font = "italic 700 28px Nunito"; ctx.fillStyle = "#ffe9a8"; ctx.fillText(r.note, W / 2, y + 14); y += 50; }
    if (test) { ctx.font = "800 28px Nunito"; ctx.fillStyle = "#9dffbf"; ctx.fillText("Essai — non enregistré", W / 2, y + 14); y += 50; }
    ctx.font = "700 24px Cinzel"; ctx.fillStyle = "#ffe9a8";
    ctx.fillText("✦ GUILDE ASKARI · CALENDRIER DE L'AVENT ✦", W / 2, H - 56);
    return cv;
  }
  async function copyCardImage() {
    if (!lastWin) return;
    copyImgBtn.disabled = true;
    copyStatus.textContent = "Création de l'image…";
    try {
      const canvas = await renderCardCanvas();
      const blob = await new Promise((res) => canvas.toBlob(res, "image/png"));
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
        copyStatus.textContent = "✓ Image copiée — colle-la avec Ctrl+V";
      } catch {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = "askari-gagnant.png";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        copyStatus.textContent = "Copie impossible ici : l'image a été téléchargée.";
      }
    } catch {
      copyStatus.textContent = "⚠ Impossible de créer l'image.";
    }
    copyImgBtn.disabled = false;
  }

  function renderCalendar() {
    calendar.innerHTML = "";
    const today = todayNumber();
    for (let d = 1; d <= DAYS; d++) {
      const w = state.draws[d];
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "day" + (w ? " filled" : "") + (d === today ? " today" : "") +
        ((window.REWARDS || {})[d] && window.REWARDS[d].surprise ? " surprise-day" : "");
      tile.dataset.day = d;
      const num = document.createElement("span");
      num.className = "day-num";
      num.textContent = d;
      const who = document.createElement("span");
      who.className = "day-name";
      who.textContent = w ? w.name : "";
      who.hidden = !w;
      tile.append(num, rewardsEl(d), noteEl(d), who);
      calendar.append(tile);
    }
    // Recalcule la disposition des icônes à chaque rendu (sinon elles
    // s'empilent en colonne après avoir vidé ou rempli une case).
    if (!viewCal.hidden) sizeRewards();
  }

  function render() {
    renderBoard();
    renderCalendar();
    fitAll();
  }

  // ===== Ajustement à l'écran ============================================
  // Choisit le nombre de colonnes qui donne les cases les plus grandes
  // possibles tout en faisant tenir toutes les cases dans la place visible.
  function fitGrid(el, n, ratio) {
    if (!n || el.offsetParent === null) return;
    const W = el.clientWidth;
    const H = el.clientHeight;
    if (!W || !H) return;
    const gap = parseFloat(getComputedStyle(el).rowGap) || 8;
    const prize = el === board ? board.querySelector(".prize") : null;
    // taille du bloc « lot du jour » selon le nombre de colonnes
    // même parité que le nombre de colonnes pour être parfaitement centré
    const span = (c) => ({ pw: c % 2 ? Math.min(c, 3) : Math.min(c, c >= 8 ? 4 : 2), ph: 2 });
    let best = { c: 1, r: n, h: 0, w: 0 };
    for (let c = 1; c <= n + 6; c++) {
      const { pw, ph } = prize ? span(c) : { pw: 0, ph: 0 };
      const r = Math.max(ph, Math.ceil((n + pw * ph) / c));
      const cw = (W - gap * (c - 1)) / c;
      const ch = (H - gap * (r - 1)) / r;
      if (cw <= 0 || ch <= 0) continue;
      const h = Math.min(ch, cw / ratio); // hauteur utile à la proportion voulue
      if (h > best.h) best = { c, r, h, w: cw };
    }
    el.style.gridTemplateColumns = `repeat(${best.c}, minmax(0, 1fr))`;
    el.style.gridTemplateRows = `repeat(${best.r}, minmax(0, 1fr))`;
    if (prize) {
      const { pw, ph } = span(best.c);
      prize.style.gridColumn = `${Math.floor((best.c - pw) / 2) + 1} / span ${pw}`;
      prize.style.gridRow = `${Math.floor((best.r - ph) / 2) + 1} / span ${ph}`;
    }
    const cellH = (H - gap * (best.r - 1)) / best.r;
    const s = Math.min(cellH, best.w / 1.5);
    el.style.setProperty("--fs", Math.max(10, Math.min(19, s * 0.2)) + "px");
    el.style.setProperty("--ico", Math.max(12, Math.min(30, s * 0.28)) + "px");
    el.style.setProperty("--num", Math.max(14, Math.min(34, s * 0.32)) + "px");
    el.style.setProperty("--rw", Math.max(16, Math.min(60, cellH * 0.4, best.w * 0.22)) + "px");
    el.classList.toggle("tiny", cellH < 50);
    if (el === board) centerLastRow(best.c, best.r, prize ? span(best.c) : { pw: 0, ph: 0 }, gap);
    if (el === board) { shrinkNames(); if (prize) sizeBox(prize.querySelector(".rewards"), 96, 1); }
    if (el === calendar) sizeRewards();
  }

  // Taille des icônes de chaque case : la plus grande qui fait tenir
  // toutes les icônes (sur 1, 2 ou 3 lignes) dans l'espace du milieu.
  function sizeRewards() {
    const max = parseFloat(calendar.style.getPropertyValue("--rw")) || 40;
    calendar.querySelectorAll(".rewards").forEach((box) =>
      // case déjà tirée : les icônes restent dans le haut, au-dessus du bandeau
      sizeBox(box, max, box.closest(".day.filled") ? 0.55 : 1));
  }

  function sizeBox(box, max, hFactor) {
    {
      if (!box) return;
      const items = box.querySelectorAll(".reward");
      const n = items.length;
      if (!n) return;
      box.style.removeProperty("--rw");
      const W = box.clientWidth - 4;
      const H = (box.clientHeight - 6) * hFactor;
      const hasQty = !!box.querySelector(".qty");
      const k = hasQty ? 1.3 : 1; // place prise par la quantité sous l'icône
      let best = 0, bestCols = n;
      for (let rows = 1; rows <= 3; rows++) {
        const cols = Math.ceil(n / rows);
        const size = Math.min((W - (cols - 1) * 6) / cols, (H - (rows - 1) * 2) / rows / k, max);
        if (size > best + 0.5) { best = size; bestCols = cols; }
      }
      box.style.setProperty("--rw", Math.max(10, Math.floor(best)) + "px");
      box.style.gridTemplateColumns = `repeat(${bestCols}, auto)`;
    }
  }

  // Centre la dernière rangée incomplète de pseudos. Si le nombre de cases
  // vides est impair, la rangée est décalée d'une demi-case (propriété
  // « translate », indépendante des « transform » de l'animation).
  function centerLastRow(c, r, { pw, ph }, gap) {
    const cells = [...board.querySelectorAll(".cell")];
    cells.forEach((cell) => {
      cell.style.gridRow = "";
      cell.style.gridColumn = "";
      cell.style.translate = "";
    });
    const empty = c * r - (cells.length + pw * ph);
    if (empty <= 0 || empty >= c) return;
    if (ph && Math.floor((r - ph) / 2) + ph >= r) return; // le lot touche la dernière rangée
    const k = c - empty; // pseudos sur la dernière rangée
    const last = cells.slice(-k);
    const start = Math.floor(empty / 2) + 1;
    last.forEach((cell, i) => {
      cell.style.gridRow = String(r);
      cell.style.gridColumn = String(start + i);
      if (empty % 2) cell.style.translate = `calc(50% + ${gap / 2}px) 0`;
    });
  }

  // Réduit la police des pseudos trop longs pour qu'ils tiennent sur une ligne.
  function shrinkNames() {
    board.querySelectorAll(".name").forEach((n) => {
      n.style.fontSize = "";
      let size = parseFloat(getComputedStyle(n).fontSize);
      while (n.scrollWidth > n.clientWidth && size > 8) {
        size -= 0.5;
        n.style.fontSize = size + "px";
      }
    });
  }

  function fitAll() {
    fitGrid(board, state.names.length, 1.5);
    fitGrid(calendar, DAYS, 1.25);
  }
  if (window.ResizeObserver) {
    const ro = new ResizeObserver(() => fitAll());
    ro.observe(board);
    ro.observe(calendar);
  }

  // ===== Onglets =========================================================
  function showTab(which) {
    const cal = which === "cal";
    viewDraw.hidden = cal;
    viewCal.hidden = !cal;
    tabDraw.setAttribute("aria-selected", String(!cal));
    tabCal.setAttribute("aria-selected", String(cal));
    fitAll();
  }
  tabDraw.addEventListener("click", () => showTab("draw"));
  tabCal.addEventListener("click", () => { if (!drawing) showTab("cal"); });

  // ===== Calendrier : sélecteur de gagnant ===============================
  calendar.addEventListener("click", (e) => {
    const tile = e.target.closest(".day");
    if (!tile || tile.querySelector("select")) return;
    const d = Number(tile.dataset.day);
    const current = state.draws[d];

    const sel = document.createElement("select");
    sel.className = "day-select";
    sel.setAttribute("aria-label", `Gagnant du ${d} décembre`);

    const add = (value, text, opts = {}) => {
      const o = document.createElement("option");
      o.value = value;
      o.textContent = text;
      Object.assign(o, opts);
      sel.append(o);
    };
    add("", current ? "— Vider —" : "Choisir…", current ? {} : { disabled: true, selected: true });
    const names = state.names.slice();
    if (current && !names.some((n) => norm(n) === norm(current.name))) names.unshift(current.name);
    names.forEach((n) => add(n, n, { selected: !!current && norm(n) === norm(current.name) }));

    tile.querySelector(".day-name").replaceWith(sel);
    tile.classList.add("editing");
    sel.focus();
    try { sel.showPicker && sel.showPicker(); } catch { /* ignore */ }

    sel.addEventListener("change", () => {
      if (sel.value) state.draws[d] = { name: sel.value, at: new Date().toISOString(), manual: true };
      else delete state.draws[d];
      highlightName = null;
      save();
      render();
    });
    sel.addEventListener("blur", () => setTimeout(renderCalendar, 0));
    sel.addEventListener("keydown", (ev) => { if (ev.key === "Escape") renderCalendar(); });
  });

  // Ferme une liste de choix restée ouverte : clic ailleurs ou Échap
  document.addEventListener("pointerdown", (e) => {
    const open = calendar.querySelector(".day.editing");
    if (open && !open.contains(e.target)) renderCalendar();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && calendar.querySelector(".day.editing")) renderCalendar();
  });

  // ===== Réglages ========================================================
  gearBtn.addEventListener("click", () => {
    namesInput.value = state.names.join("\n");
    removeWinners.checked = state.removeWinners;
    testMode.checked = !state.recordDraws;
    soundBox.checked = state.sound;
    settings.showModal();
  });

  saveBtn.addEventListener("click", () => {
    state.names = parseNames(namesInput.value);
    highlightName = null;
    save();
    render();
    saveBtn.textContent = "✓ Sauvegardé";
    setTimeout(() => { saveBtn.textContent = "💾 Sauvegarder la liste"; }, 1500);
  });

  removeWinners.addEventListener("change", () => { state.removeWinners = removeWinners.checked; save(); render(); });
  testMode.addEventListener("change", () => { state.recordDraws = !testMode.checked; save(); render(); });
  soundBox.addEventListener("change", () => { state.sound = soundBox.checked; save(); });

  shuffleBtn.addEventListener("click", () => {
    const a = state.names;
    for (let i = a.length - 1; i > 0; i--) {
      const j = randInt(i + 1);
      [a[i], a[j]] = [a[j], a[i]];
    }
    namesInput.value = a.join("\n");
    save();
    render();
  });

  resetBtn.addEventListener("click", () => {
    if (!Object.keys(state.draws).length) return;
    if (!confirm("Vider tout le calendrier ?")) return;
    state.draws = {};
    highlightName = null;
    save();
    render();
  });

  // ===== Son (WebAudio) ==================================================
  let audioCtx = null;
  let recAudio = null; // destination audio de l'enregistrement vidéo en cours
  let recKeepAlive = null; // signal silencieux qui garde la piste audio continue
  function ctx() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC({ latencyHint: "playback" });
    }
    return audioCtx;
  }
  function tone(freq, dur = 0.06, type = "triangle", vol = 0.15, when = 0) {
    if (!state.sound) return;
    const ac = ctx();
    if (!ac) return;
    const t = ac.currentTime + when;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ac.destination);
    if (recAudio) g.connect(recAudio); // son envoyé aussi dans la vidéo
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  const tick = () => tone(1200 + randInt(400), 0.05, "square", 0.05);
  const fanfare = () => [784, 988, 1175, 1568, 1175, 1568].forEach((f, i) => tone(f, 0.35, "sine", 0.18, i * 0.13));

  // ===== Tirage ==========================================================
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function draw() {
    if (drawing) return;
    const pool = eligibleIndexes();
    const day = drawDay();
    if (pool.length === 0 || (state.recordDraws && !day)) return;

    drawing = true;
    highlightName = null;
    drawBtn.disabled = true;
    gearBtn.disabled = true;
    if (audioCtx && audioCtx.state === "suspended") audioCtx.resume();
    board.querySelectorAll(".cell.winner").forEach((c) => c.classList.remove("winner"));

    const winnerIdx = pool[randInt(pool.length)];
    const cells = board.querySelectorAll(".cell");

    // La case saute au hasard d'un pseudo à l'autre en ralentissant.
    const steps = pool.length === 1 ? 6 : 34 + randInt(10);
    let prev = -1;
    for (let s = 0; s < steps; s++) {
      let idx;
      if (s === steps - 1) idx = winnerIdx;
      else if (pool.length === 1) idx = pool[0];
      else do { idx = pool[randInt(pool.length)]; } while (idx === prev || (s === steps - 2 && idx === winnerIdx));
      if (prev >= 0) cells[prev].classList.remove("active");
      cells[idx].classList.add("active");
      tick();
      prev = idx;
      await sleep(55 + Math.pow(s / (steps - 1), 3) * 520);
    }

    const win = cells[winnerIdx];
    win.classList.remove("active");
    win.classList.add("winner");
    win.scrollIntoView({ behavior: "smooth", block: "center" });
    fanfare();
    burstConfetti(win);
    await sleep(900);

    const name = state.names[winnerIdx];
    highlightName = name;
    if (state.recordDraws) {
      state.draws[day] = { name, at: new Date().toISOString(), manual: false };
      save();
    }

    dialogDay.textContent = state.recordDraws ? `${day === 1 ? "1er" : day} décembre` : "";
    dialogDay.hidden = !state.recordDraws;
    dialogTest.hidden = state.recordDraws;
    winnerName.textContent = name;
    // le texte du jour n'est pas répété s'il est déjà le nom d'un objet
    const rr = (window.REWARDS || {})[day];
    const dupNote = rr && rr.note && rr.items.some((it) => it.n === rr.note);
    dialogRewards.replaceChildren(...(day ? [rewardsListEl(day), ...(dupNote ? [] : [noteEl(day)])] : []));
    copyStatus.textContent = "";
    lastWin = { name, day, test: !state.recordDraws };
    $("dialogRibbon").textContent = state.recordDraws ? `${day === 1 ? "1er" : day} décembre` : "Tirage d'essai";

    drawing = false;
    gearBtn.disabled = false;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else { alert(name); render(); }
  }

  drawBtn.addEventListener("click", draw);

  // ===== Enregistrement vidéo du tirage =================================
  // Le navigateur demande de partager l'onglet (obligatoire), puis le tirage
  // se lance tout seul, est filmé avec les sons de l'appli, et la vidéo
  // se télécharge quelques secondes après l'apparition du gagnant.
  const recBtn = $("recBtn");
  let recording = false;

  function pickMime() {
    // WebM/VP9 d'abord : le MP4 de Chrome utilise un profil H.264 de base limité
    // aux petites résolutions, ce qui donne une vidéo corrompue en plein écran.
    const types = ["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4;codecs=avc1.640033,mp4a.40.2"];
    return types.find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || "";
  }

  async function recordDraw() {
    if (recording || drawing) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia || !window.MediaRecorder) {
      alert("L'enregistrement vidéo n'est pas disponible dans ce navigateur. Utilise Chrome ou Edge sur ordinateur.");
      return;
    }
    const day = drawDay();
    if (eligibleIndexes().length === 0 || (state.recordDraws && !day)) return;

    let stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: 30, displaySurface: "browser", width: { max: 1920 }, height: { max: 1080 } },
        audio: false,
        preferCurrentTab: true,
        selfBrowserSurface: "include",
        surfaceSwitching: "exclude",
      });
    } catch {
      return; // partage refusé
    }

    recording = true;
    document.body.classList.add("recording");
    recBtn.disabled = true;

    // sons de l'appli → piste audio de la vidéo
    const ac = ctx();
    if (ac) {
      if (ac.state === "suspended") await ac.resume();
      recAudio = ac.createMediaStreamDestination();
      recKeepAlive = ac.createConstantSource();
      const mute = ac.createGain();
      mute.gain.value = 0.00001;
      recKeepAlive.connect(mute).connect(recAudio);
      recKeepAlive.start();
    }
    const tracks = [...stream.getVideoTracks(), ...(recAudio ? recAudio.stream.getAudioTracks() : [])];
    const mime = pickMime();
    const rec = new MediaRecorder(new MediaStream(tracks), mime ? { mimeType: mime, videoBitsPerSecond: 6_000_000, audioBitsPerSecond: 160_000 } : undefined);
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const stopped = new Promise((res) => { rec.onstop = res; });
    const finish = () => { if (rec.state !== "inactive") rec.stop(); };
    stream.getVideoTracks()[0].addEventListener("ended", finish); // partage arrêté à la main

    rec.start(1000);
    await sleep(700); // laisse disparaître la bannière de partage
    await draw();
    await sleep(3500); // garde la fenêtre du gagnant à l'écran
    finish();
    await stopped;

    stream.getTracks().forEach((t) => t.stop());
    if (recKeepAlive) { recKeepAlive.stop(); recKeepAlive = null; }
    recAudio = null;
    recording = false;
    document.body.classList.remove("recording");
    recBtn.disabled = false;

    const type = rec.mimeType || mime || "video/webm";
    const ext = type.includes("mp4") ? "mp4" : "webm";
    const blob = new Blob(chunks, { type });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = state.recordDraws && day ? `tirage-askari-${day}-decembre.${ext}` : `tirage-askari-essai.${ext}`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  recBtn.addEventListener("click", recordDraw);
  copyImgBtn.addEventListener("click", copyCardImage);
  dialog.addEventListener("close", render);

  // ===== Neige ===========================================================
  const snow = $("snow");
  const sctx = snow.getContext("2d");
  const confetti = $("confetti");
  const cctx = confetti.getContext("2d");
  let flakes = [];
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    [snow, confetti].forEach((c) => {
      c.width = innerWidth * dpr;
      c.height = innerHeight * dpr;
      c.getContext("2d").setTransform(dpr, 0, 0, dpr, 0, 0);
    });
    const count = Math.round((innerWidth * innerHeight) / 9000);
    flakes = Array.from({ length: count }, () => ({
      x: Math.random() * innerWidth,
      y: Math.random() * innerHeight,
      r: 0.8 + Math.random() * 2.6,
      vy: 0.3 + Math.random() * 1.1,
      sway: Math.random() * Math.PI * 2,
    }));
  }

  function snowLoop() {
    sctx.clearRect(0, 0, innerWidth, innerHeight);
    sctx.fillStyle = "rgba(255,255,255,.85)";
    for (const f of flakes) {
      f.y += f.vy;
      f.sway += 0.01;
      f.x += Math.sin(f.sway) * 0.4;
      if (f.y > innerHeight + 5) { f.y = -5; f.x = Math.random() * innerWidth; }
      sctx.beginPath();
      sctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      sctx.fill();
    }
    if (!reduceMotion) requestAnimationFrame(snowLoop);
  }

  // ===== Confettis =======================================================
  let bits = [];
  let confettiRunning = false;
  const COLORS = ["#f0c45c", "#c8283a", "#1f7a4a", "#ffffff", "#3b6bd6"];

  function burstConfetti(el) {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    for (let i = 0; i < 160; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 3 + Math.random() * 9;
      bits.push({
        x: cx, y: cy, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 4,
        w: 5 + Math.random() * 6, h: 3 + Math.random() * 5,
        rot: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
        c: COLORS[i % COLORS.length], life: 140 + Math.random() * 60,
      });
    }
    if (!confettiRunning) { confettiRunning = true; requestAnimationFrame(confettiLoop); }
  }

  function confettiLoop() {
    cctx.clearRect(0, 0, innerWidth, innerHeight);
    bits = bits.filter((b) => b.life > 0 && b.y < innerHeight + 20);
    for (const b of bits) {
      b.vy += 0.18; b.vx *= 0.99; b.x += b.vx; b.y += b.vy; b.rot += b.vr; b.life--;
      cctx.save();
      cctx.translate(b.x, b.y);
      cctx.rotate(b.rot);
      cctx.globalAlpha = Math.min(1, b.life / 40);
      cctx.fillStyle = b.c;
      cctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
      cctx.restore();
    }
    if (bits.length) requestAnimationFrame(confettiLoop);
    else { confettiRunning = false; cctx.clearRect(0, 0, innerWidth, innerHeight); }
  }

  // ===== Guirlande : ampoules désynchronisées ============================
  const garland = document.querySelector(".garland");
  const BULB_COLORS = ["#ff4d5e", "#ffd75e", "#5fb4ff", "#7dff9b"];
  let bulbCount = 0;
  function buildGarland() {
    const n = Math.ceil(garland.clientWidth / 24);
    if (n === bulbCount) return;
    bulbCount = n;
    garland.innerHTML = "";
    for (let i = 0; i < n; i++) {
      const b = document.createElement("span");
      b.className = "bulb";
      b.style.left = (i * 24 + 12) + "px";
      b.style.setProperty("--c", BULB_COLORS[i % BULB_COLORS.length]);
      b.style.setProperty("--d", (1.1 + Math.random() * 1.8).toFixed(2) + "s");
      b.style.setProperty("--delay", (-Math.random() * 3).toFixed(2) + "s");
      garland.append(b);
    }
  }

  // ===== Démarrage =======================================================
  window.addEventListener("resize", () => { resize(); fitAll(); buildGarland(); });
  buildGarland();
  resize();
  snowLoop();
  render();
})();
