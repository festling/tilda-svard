// Magazine pages, in order. "img" = half of a portfolio slide (s04 = slide 4 in the PDF), "tpl" = page built in HTML.
// "key" names a page so menus and the table of contents can jump to it.
const PAGES = [{ tpl: "tpl-cover", cover: true, label: "Omslag", key: "cover" }];
const addSlide = (n, label, key) => {
  const id = String(n).padStart(2, "0");
  PAGES.push({ img: `s${id}L`, label, key, alt: `${label}, vänster sida` });
  PAGES.push({ img: `s${id}R`, alt: `${label}, höger sida` });
};
addSlide(2, "Om mig", "om");
PAGES.push({ tpl: "tpl-cv-left", label: "CV", key: "cv" }, { tpl: "tpl-cv-right" });
PAGES.push({ tpl: "tpl-work-left", label: "Tidigare arbeten", key: "work" }, { tpl: "tpl-work-right" });
addSlide(4, "RE! Media Group", "re");
addSlide(5, "Sobi", "sobi");
addSlide(3, "Plikt Golf", "plikt");
addSlide(6, "Sorella", "sorella");
addSlide(7, "Alive Festival", "alive");
addSlide(8, "A Retro Tale", "retro");
addSlide(9, "A Retro Tale");
addSlide(10, "Tidning Nr 12", "nr12");
addSlide(11, "Tidning Nr 12");
addSlide(12, "Tidning Nr 12");
addSlide(13, "Instagram", "instagram");
addSlide(14, "Kontakt", "kontakt");
PAGES.push({ tpl: "tpl-back", cover: true, label: "Baksida", key: "back" });
const PAGE_OF = {};
PAGES.forEach((p, i) => { if (p.key) PAGE_OF[p.key] = i; });

const book = document.getElementById("book");
const shift = document.getElementById("bookShift");
const hint = document.getElementById("hint");
const total = PAGES.length;

// Build the page elements
PAGES.forEach((p, i) => {
  const el = document.createElement("div");
  el.className = "page";
  if (!p.cover) el.classList.add(i % 2 === 1 ? "gutter-l" : "gutter-r");
  if (i === 0) el.classList.add("cover-page");
  if (p.img) {
    const img = document.createElement("img");
    img.src = `assets/pages/${p.img}.jpg`;
    img.alt = p.alt;
    img.decoding = "async";
    img.draggable = false;
    el.appendChild(img);
  } else {
    el.appendChild(document.getElementById(p.tpl).content.cloneNode(true));
  }
  book.appendChild(el);
});

const pf = new St.PageFlip(book, {
  width: 720, height: 810, size: "stretch",
  minWidth: 120, maxWidth: 1100, minHeight: 135, maxHeight: 1238,
  showCover: true, usePortrait: false, autoSize: true, // always a two-page spread
  flippingTime: 850, maxShadowOpacity: 0.45, showPageCorners: true,
  disableFlipByClick: true, // pages turn when you press and drag (or click right on a corner)
  mobileScrollSupport: true,
});
pf.loadFromHTML(book.querySelectorAll(".page"));

// Page numbers in the table of contents
book.querySelectorAll("[data-page-of]").forEach((el) => { el.textContent = PAGE_OF[el.dataset.pageOf] + 1; });

// The library makes a corner follow the mouse whenever you hover near it, which feels sticky.
// Only let mouse movement through while the button is held, so the page moves only when you drag.
addEventListener("mousemove", (e) => { if (e.buttons === 0) e.stopImmediatePropagation(); }, true);

// ---------- Status (section name, page number, centering of a closed book) ----------
function labelFor(idx) {
  for (let i = idx; i >= 0; i--) if (PAGES[i].label) return PAGES[i].label;
  return "";
}
function update() {
  const idx = pf.getCurrentPageIndex();
  const landscape = pf.getOrientation() === "landscape";
  shift.classList.toggle("portrait", !landscape);
  shift.classList.toggle("closed-front", landscape && idx === 0);
  shift.classList.toggle("closed-back", landscape && idx === total - 1);

  let shown = idx;
  let text;
  if (landscape && idx > 0 && idx < total - 1) {
    const left = idx % 2 === 1 ? idx : idx - 1;
    shown = left;
    text = `Sida ${left + 1}–${left + 2} av ${total}`;
  } else {
    text = `Sida ${idx + 1} av ${total}`;
  }
  document.getElementById("section").textContent = labelFor(shown);
  document.getElementById("pageNo").textContent = text;
  if (idx !== 0) hint.classList.add("gone");
}
pf.on("flip", update);
pf.on("changeOrientation", update);
pf.on("changeState", (e) => {
  if (e.data === "flipping" && !fluttering) flipSound();
  if (e.data === "user_fold") hint.classList.add("gone");
});
update();

// ---------- Corner flutter: the page corner lifts a little now and then, so you see it can be dragged ----------
let fluttering = false;
let lastUser = performance.now();
let pointerOverBook = false;
book.addEventListener("pointerenter", () => { pointerOverBook = true; });
book.addEventListener("pointerleave", () => { pointerOverBook = false; });
["pointerdown", "keydown", "wheel"].forEach((ev) =>
  addEventListener(ev, () => { lastUser = performance.now(); }, true));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function flutter() {
  if (fluttering || pointerOverBook || !overview.hidden || document.body.classList.contains("intro")) return;
  const idx = pf.getCurrentPageIndex();
  if (idx >= total - 1) return;
  fluttering = true;
  if (idx === 0) { // closed magazine: peel the cover corner (CSS)
    const c = book.querySelector(".cover-page");
    c.classList.remove("peeling");
    void c.offsetWidth; // restart the animation
    c.classList.add("peeling");
    await wait(2000);
    fluttering = false;
    return;
  }
  const r = book.getBoundingClientRect();
  const W = r.width, H = r.height;
  // Points near the bottom-right corner, relative to the book (the library treats them like a hovering mouse)
  // Small movements, so only the very corner lifts
  const path = [[W - 4, H - 4], [W - 20, H - 14], [W - 10, H - 7], [W - 24, H - 17], [W - 9, H - 6]];
  try {
    for (let i = 0; i < path.length && !pointerOverBook; i++) {
      pf.userMove({ x: path[i][0], y: path[i][1] }, false);
      await wait(i === 0 ? 300 : 230);
    }
    if (!pointerOverBook) pf.userMove({ x: W / 2, y: H / 2 }, false); // let go: the corner falls back
  } catch (e) {}
  await wait(800);
  fluttering = false;
}
function startFlutter() {
  setTimeout(flutter, 1400);
  setInterval(() => { if (performance.now() - lastUser > 4500) flutter(); }, 6000);
}
addEventListener("intro-done", startFlutter, { once: true });

// The 3D intro zooms in on exactly where the closed cover sits on screen
window.coverRect = () => {
  const r = book.getBoundingClientRect();
  return { left: r.left + r.width / 2, top: r.top, width: r.width / 2, height: r.height };
};

// ---------- Navigation ----------
function goTo(target) {
  const n = target in PAGE_OF ? PAGE_OF[target] : +target;
  const idx = pf.getCurrentPageIndex();
  if (Math.abs(n - idx) <= 2) { pf.flip(n); return; }
  flipSound();
  pf.turnToPage(n);
  update();
}
document.querySelectorAll("[data-go]").forEach((a) =>
  a.addEventListener("click", (e) => { e.preventDefault(); goTo(a.dataset.go); }));

// Back to the pedestal (shown next to the closed cover)
document.getElementById("toStage").addEventListener("click", () => {
  if (window.returnToStage) window.returnToStage();
});
document.getElementById("prev").onclick = () => pf.flipPrev();
document.getElementById("next").onclick = () => pf.flipNext();
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") return closeOverview();
  if (!overview.hidden) return;
  if (e.key === "ArrowRight") pf.flipNext();
  if (e.key === "ArrowLeft") pf.flipPrev();
});

// ---------- Paper sound (made in the browser, no sound file needed) ----------
const muteBtn = document.getElementById("mute");
let muted = false;
try { muted = localStorage.getItem("muted") === "1"; } catch (e) {}
muteBtn.classList.toggle("muted", muted);
muteBtn.onclick = () => {
  muted = !muted;
  muteBtn.classList.toggle("muted", muted);
  try { localStorage.setItem("muted", muted ? "1" : "0"); } catch (e) {}
};
let actx;
function flipSound() {
  if (muted) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const t = actx.currentTime, dur = 0.5;
    const buf = actx.createBuffer(1, Math.floor(actx.sampleRate * dur), actx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 2);
    const src = actx.createBufferSource();
    src.buffer = buf;
    const f = actx.createBiquadFilter();
    f.type = "bandpass"; f.Q.value = 0.8;
    f.frequency.setValueAtTime(3200, t);
    f.frequency.exponentialRampToValueAtTime(700, t + dur);
    const g = actx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(0.2, t + 0.05);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(actx.destination);
    src.start(t);
  } catch (e) {}
}

// ---------- Overview of all spreads ----------
const overview = document.getElementById("overview");
const grid = document.getElementById("overviewGrid");
function thumb(idx, label, parts) {
  const b = document.createElement("button");
  b.className = "thumb";
  b.innerHTML = `<div class="pics">${parts}</div><span>${label}</span>`;
  b.onclick = () => { closeOverview(); goTo(idx); };
  grid.appendChild(b);
}
thumb(0, "Omslag", `<img src="assets/photos/contact3.jpeg" alt="" style="aspect-ratio:720/810;object-fit:cover">`);
for (let i = 1; i < total - 1; i += 2) {
  const L = PAGES[i], R = PAGES[i + 1];
  const word = L.key === "work" ? "Arbeten" : "CV";
  const pic = (p) => p.img ? `<img src="assets/pages/${p.img}.jpg" alt="">` : `<div class="fake">${word}</div>`;
  thumb(i, L.label, pic(L) + pic(R));
}
thumb(total - 1, "Baksida", `<img src="assets/photos/cover.jpeg" alt="" style="aspect-ratio:720/810;object-fit:cover">`);

function openOverview() { overview.hidden = false; }
function closeOverview() { overview.hidden = true; }
document.getElementById("openOverview").onclick = openOverview;
document.getElementById("closeOverview").onclick = closeOverview;
