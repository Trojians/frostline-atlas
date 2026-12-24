// Frostline Atlas - a complete open-world cartography game.
// You are Sanna, a map-maker in a red coat, re-charting a frozen valley:
// walk or sail an ice-sled across one continuous world (5600 x 3800),
// talk to its people, chart six survey cairns at seven named landmarks,
// gather eighteen brass survey pins, mind thin ice and the cold, and
// bring a true atlas back to Ternwick Village. Canvas 2D, synthesised
// WebAudio, no libraries, no assets, no network requests.

import { WORLD, LAKE, LANDMARKS, EDGES, node, roadRoute, onLake, lakeEdge, distToRoad, generateWorld, rng } from './world.js';
import { initAudio, toggleMute, isMuted, sfx, updatePad } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const W = 1280, H = 800;
canvas.width = W; canvas.height = H;
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot') || '';

const world = generateWorld();
const cairns = LANDMARKS.filter((l) => l.cairn).map((l) => ({ ...l, x: l.x + 150, y: l.y + 90, charted: false }));

const S = {
  mode: 'title', // title | play | map | journal | help | pause | dialog | win
  returnTo: 'play',
  time: 0, dayT: 0.34, // 0 dawn .. 0.5 dusk .. 1 night wraps
  startedAt: 0, playSeconds: 0,
  player: { x: 920, y: 3030, vx: 0, vy: 0, face: -Math.PI / 2, walkPhase: 0, moving: false },
  sled: { x: 1045, y: 3065, angle: -0.5, speed: 0, mounted: false, upgraded: false },
  cam: { x: 920, y: 2920, zoom: 1 },
  health: 100, warmth: 100, stamina: 100,
  talkedElder: false, smithUpgraded: false, rodeSled: false, sledDistance: 0,
  pins: 0, charted: 0, finished: false,
  waypoint: null, objective: null, route: [],
  dialog: null, banner: null, toast: null, prompt: '',
  charting: null, thinIceWarned: 0, gust: 0, gustTimer: 26,
  explored: new Set(), trail: [], particles: [], snow: [], birds: [],
  keys: {}, mouse: { x: W / 2, y: H / 2, down: false },
  buttons: [], stepTimer: 0, sledTimer: 0, bellTimer: 0, saveTimer: 0,
  deer: [], fox: { x: 1750, y: 2450, vx: 0, vy: 0, t: 0 },
};
const deerRand = rng(777);
for (let i = 0; i < 7; i++) S.deer.push({
  x: 1750 + deerRand() * 500, y: 1300 + deerRand() * 420,
  vx: 0, vy: 0, t: deerRand() * 6, face: deerRand() * 6.28, phase: deerRand() * 6,
});
for (let i = 0; i < 170; i++) S.snow.push({ x: Math.random() * W, y: Math.random() * H, s: 0.8 + Math.random() * 2.4, v: 24 + Math.random() * 55, ph: Math.random() * 6.28 });
for (let i = 0; i < 9; i++) S.birds.push({ x: Math.random() * WORLD.w, y: 500 + Math.random() * 1600, vx: 42 + Math.random() * 30, ph: Math.random() * 6.28 });

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const dist = (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by);
function fmtTime(sec) { const m = (sec / 60) | 0, s = (sec % 60) | 0; return m + ':' + String(s).padStart(2, '0'); }
function say(text) { if (statusEl) statusEl.textContent = text; }
function banner(title, sub) { S.banner = { title, sub, t: 4.2 }; say(title + '. ' + sub); }
function toast(text) { S.toast = { text, t: 3.6 }; say(text); }

// ---------------------------------------------------------------- ground
// The whole valley floor is pre-rendered once at half scale: biomes,
// the frozen lake with its cracks, packed-snow roads, village plaza.
const GSCALE = 0.5;
const ground = document.createElement('canvas');
ground.width = WORLD.w * GSCALE; ground.height = WORLD.h * GSCALE;
(function paintGround() {
  const g = ground.getContext('2d');
  g.scale(GSCALE, GSCALE);
  const rand = rng(4242);
  const base = g.createLinearGradient(0, 0, WORLD.w, WORLD.h);
  base.addColorStop(0, '#dfe9ee'); base.addColorStop(0.45, '#e9eef0');
  base.addColorStop(0.75, '#e3e9e4'); base.addColorStop(1, '#e8e6da');
  g.fillStyle = base; g.fillRect(0, 0, WORLD.w, WORLD.h);
  // Biome washes: forest floor west, tundra gold east, shore south.
  const wash = (x, y, r, color) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, color); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.29); g.fill();
  };
  wash(1100, 1500, 1900, 'rgba(122,148,128,0.34)');
  wash(4800, 1200, 1700, 'rgba(206,178,120,0.30)');
  wash(3300, 3450, 1900, 'rgba(168,186,178,0.30)');
  wash(920, 2920, 760, 'rgba(214,190,150,0.35)');
  // Snow drifts and sparkle.
  for (const d of world.drifts) {
    g.save(); g.translate(d.x, d.y); g.rotate(d.rot);
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.beginPath(); g.ellipse(0, 0, d.rx, d.ry, 0, 0, 6.29); g.fill();
    g.fillStyle = 'rgba(178,198,214,0.35)';
    g.beginPath(); g.ellipse(0, d.ry * 0.55, d.rx * 0.92, d.ry * 0.6, 0, 0, 6.29); g.fill();
    g.restore();
  }
  for (const t of world.tufts) {
    g.strokeStyle = 'rgba(146,138,96,0.55)'; g.lineWidth = 2;
    g.beginPath();
    g.moveTo(t.x, t.y); g.lineTo(t.x - 4 * t.s, t.y - 9 * t.s);
    g.moveTo(t.x, t.y); g.lineTo(t.x + 1, t.y - 12 * t.s);
    g.moveTo(t.x, t.y); g.lineTo(t.x + 5 * t.s, t.y - 8 * t.s);
    g.stroke();
  }
  // Frozen lake: layered ice, pressure ridges, cracks.
  g.save();
  g.beginPath(); g.ellipse(LAKE.x, LAKE.y, LAKE.rx, LAKE.ry, 0, 0, 6.29); g.clip();
  const ice = g.createRadialGradient(LAKE.x - 300, LAKE.y - 200, 100, LAKE.x, LAKE.y, LAKE.rx);
  ice.addColorStop(0, '#cfe6ee'); ice.addColorStop(0.55, '#a9cede'); ice.addColorStop(1, '#8fb8cc');
  g.fillStyle = ice; g.fillRect(LAKE.x - LAKE.rx, LAKE.y - LAKE.ry, LAKE.rx * 2, LAKE.ry * 2);
  for (let i = 0; i < 130; i++) {
    const x = LAKE.x + (rand() - 0.5) * LAKE.rx * 1.9, y = LAKE.y + (rand() - 0.5) * LAKE.ry * 1.9;
    g.fillStyle = rand() < 0.5 ? 'rgba(255,255,255,0.20)' : 'rgba(110,160,190,0.18)';
    g.beginPath(); g.ellipse(x, y, 60 + rand() * 220, 18 + rand() * 55, rand() * 0.8 - 0.4, 0, 6.29); g.fill();
  }
  for (const pts of world.cracks) {
    g.strokeStyle = 'rgba(240,250,255,0.75)'; g.lineWidth = 2.4;
    g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)); g.stroke();
    g.strokeStyle = 'rgba(90,140,170,0.35)'; g.lineWidth = 1;
    g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p.x + 3, p.y + 3) : g.moveTo(p.x + 3, p.y + 3)); g.stroke();
  }
  // Thin-ice patches read pale and fractured.
  for (const t of world.thinIce) {
    const gr = g.createRadialGradient(t.x, t.y, 10, t.x, t.y, t.r);
    gr.addColorStop(0, 'rgba(226,244,250,0.85)'); gr.addColorStop(1, 'rgba(226,244,250,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(t.x, t.y, t.r, 0, 6.29); g.fill();
    g.strokeStyle = 'rgba(70,120,155,0.65)'; g.lineWidth = 2;
    for (let i = 0; i < 9; i++) {
      const a = rand() * 6.28;
      g.beginPath(); g.moveTo(t.x, t.y);
      g.lineTo(t.x + Math.cos(a) * t.r * (0.5 + rand() * 0.5), t.y + Math.sin(a) * t.r * (0.35 + rand() * 0.4));
      g.stroke();
    }
  }
  g.restore();
  g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = 14;
  g.beginPath(); g.ellipse(LAKE.x, LAKE.y, LAKE.rx + 6, LAKE.ry + 6, 0, 0, 6.29); g.stroke();
  // Packed-snow roads between every landmark.
  const roadPath = (a, b, bend) => {
    const mx = (a.x + b.x) / 2 + bend, my = (a.y + b.y) / 2 - bend * 0.6;
    g.beginPath(); g.moveTo(a.x, a.y); g.quadraticCurveTo(mx, my, b.x, b.y); g.stroke();
  };
  EDGES.forEach(([a, b], i) => {
    const bend = ((i * 67) % 140) - 70;
    g.lineCap = 'round';
    g.strokeStyle = 'rgba(196,178,148,0.85)'; g.lineWidth = 46; roadPath(node(a), node(b), bend);
    g.strokeStyle = '#e6d9bd'; g.lineWidth = 34; roadPath(node(a), node(b), bend);
    g.strokeStyle = 'rgba(255,252,244,0.75)'; g.lineWidth = 5;
    g.setLineDash([26, 30]); roadPath(node(a), node(b), bend); g.setLineDash([]);
  });
  // Village plaza and fields.
  g.fillStyle = '#e2d2ae'; g.beginPath(); g.ellipse(920, 2920, 300, 215, 0, 0, 6.29); g.fill();
  g.strokeStyle = 'rgba(180,155,110,0.7)'; g.lineWidth = 4;
  g.beginPath(); g.ellipse(920, 2920, 300, 215, 0, 0, 6.29); g.stroke();
  for (let i = 0; i < 5; i++) {
    g.fillStyle = i % 2 ? 'rgba(206,188,140,0.5)' : 'rgba(188,198,158,0.45)';
    g.fillRect(150 + i * 8, 3220 + i * 92, 560, 78);
  }
  // Sparkle.
  g.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i < 2600; i++) g.fillRect(rand() * WORLD.w, rand() * WORLD.h, 2.4, 2.4);
})();

// ------------------------------------------------------------- objectives
function currentObjective() {
  const elder = world.npcs[0];
  if (!S.talkedElder) return { x: elder.x, y: elder.y, label: 'Elder Marit', kind: 'talk' };
  const open = cairns.filter((c) => !c.charted);
  if (open.length) {
    const near = open.reduce((b, c) =>
      dist(S.player.x, S.player.y, c.x, c.y) < dist(S.player.x, S.player.y, b.x, b.y) ? c : b);
    return { x: near.x, y: near.y, label: near.name, kind: 'cairn' };
  }
  return { x: elder.x, y: elder.y, label: 'Elder Marit - bring the atlas home', kind: 'return' };
}
function taskLines() {
  return [
    { done: S.talkedElder, text: 'Speak with Elder Marit in Ternwick' },
    { done: S.charted >= 6, text: 'Chart the six survey cairns (' + S.charted + '/6)' },
    { done: S.rodeSled, text: 'Sail the ice-sled across the lake' },
    { done: S.pins >= 18, text: 'Gather brass survey pins (' + S.pins + '/18)' },
    { done: S.finished, text: 'Bring the finished atlas home' },
  ];
}

// ------------------------------------------------------------------ save
const SAVE_KEY = 'frostline-atlas-v1';
function save() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      charted: cairns.filter((c) => c.charted).map((c) => c.id),
      pins: world.pins.filter((p) => p.taken).map((p) => p.id),
      talkedElder: S.talkedElder, smithUpgraded: S.smithUpgraded,
      rodeSled: S.rodeSled, finished: S.finished, playSeconds: S.playSeconds,
      x: S.player.x, y: S.player.y,
    }));
  } catch { /* private mode: play on without saving */ }
}
function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const d = JSON.parse(raw);
    cairns.forEach((c) => { c.charted = d.charted.includes(c.id); });
    S.charted = cairns.filter((c) => c.charted).length;
    world.pins.forEach((p) => { p.taken = d.pins.includes(p.id); });
    S.pins = world.pins.filter((p) => p.taken).length;
    S.talkedElder = !!d.talkedElder; S.smithUpgraded = !!d.smithUpgraded;
    S.sled.upgraded = S.smithUpgraded; S.rodeSled = !!d.rodeSled;
    S.finished = !!d.finished; S.playSeconds = d.playSeconds || 0;
    if (typeof d.x === 'number') { S.player.x = d.x; S.player.y = d.y; }
    return true;
  } catch { return false; }
}
const hasSave = (() => { try { return !!localStorage.getItem(SAVE_KEY); } catch { return false; } })();

// ----------------------------------------------------------------- input
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (e.repeat) { S.keys[k] = true; return; }
  S.keys[k] = true;
  initAudio();
  handleKey(k);
});
addEventListener('keyup', (e) => { S.keys[e.key.toLowerCase()] = false; });
canvas.addEventListener('pointermove', (e) => {
  const r = canvas.getBoundingClientRect();
  S.mouse.x = (e.clientX - r.left) * W / r.width;
  S.mouse.y = (e.clientY - r.top) * H / r.height;
});
canvas.addEventListener('pointerdown', (e) => {
  initAudio();
  const r = canvas.getBoundingClientRect();
  const mx = (e.clientX - r.left) * W / r.width, my = (e.clientY - r.top) * H / r.height;
  S.mouse.down = true;
  for (const b of S.buttons) {
    if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) { sfx.ui(); b.fn(); return; }
  }
  if (S.mode === 'dialog') { advanceDialog(); return; }
  if (S.mode === 'play') {
    // Click the world to drop a route marker; click near Sanna to interact.
    const wx = S.cam.x + (mx - W / 2) / S.cam.zoom, wy = S.cam.y + (my - H / 2) / S.cam.zoom;
    if (dist(wx, wy, S.player.x, S.player.y) < 90) interact();
    else {
      S.waypoint = { x: clamp(wx, 60, WORLD.w - 60), y: clamp(wy, 60, WORLD.h - 60) };
      toast('Route marker set - follow the gold dashes. Press C to clear.');
      sfx.ui();
    }
  }
});
addEventListener('pointerup', () => { S.mouse.down = false; });

function handleKey(k) {
  if (k === 'n') { toast(toggleMute() ? 'Sound off' : 'Sound on'); return; }
  if (S.mode === 'title') {
    if (k === 'enter' || k === ' ') startGame(false);
    if (k === 'h') { S.returnTo = 'title'; S.mode = 'help'; }
    return;
  }
  if (S.mode === 'dialog') { if (k === 'e' || k === 'enter' || k === ' ') advanceDialog(); return; }
  if (k === 'm' || k === 'tab') { S.mode = S.mode === 'map' ? 'play' : 'map'; sfx.ui(); return; }
  if (k === 'j') { S.mode = S.mode === 'journal' ? 'play' : 'journal'; sfx.ui(); return; }
  if (k === 'h') { S.returnTo = S.mode === 'help' ? 'play' : S.mode; S.mode = S.mode === 'help' ? 'play' : 'help'; return; }
  if (k === 'p' || k === 'escape') {
    if (S.mode === 'play') S.mode = 'pause';
    else if (S.mode === 'pause' || S.mode === 'map' || S.mode === 'journal' || S.mode === 'help') S.mode = 'play';
    return;
  }
  if (S.mode !== 'play') return;
  if (k === 'e') interact();
  if (k === 'c') { S.waypoint = null; toast('Route marker cleared.'); }
  if (k === 'r' && S.health <= 0) respawn();
}

function startGame(continueSave) {
  if (continueSave) loadSave();
  S.mode = 'play';
  S.startedAt = S.time;
  banner('Frostline Atlas', S.talkedElder
    ? 'The valley is waiting. Chart the cairns, mind the thin ice.'
    : 'Find Elder Marit by the plaza fire in Ternwick Village.');
  sfx.chart();
}
function respawn() {
  S.player.x = 920; S.player.y = 3030; S.health = 100; S.warmth = 100;
  S.sled.mounted = false;
  banner('Ternwick Village', 'Warm hands, hot soup. The atlas keeps your progress.');
}

// ------------------------------------------------------------- interact
function nearestInteract() {
  const p = S.player;
  if (S.sled.mounted) return { kind: 'dismount', label: 'E - Step off the ice-sled', x: p.x, y: p.y };
  let best = null, bd = 120;
  for (const n of world.npcs) {
    const d = dist(p.x, p.y, n.x, n.y);
    if (d < bd) { bd = d; best = { kind: 'npc', npc: n, label: 'E - Talk to ' + n.name, x: n.x, y: n.y }; }
  }
  for (const c of cairns) {
    const d = dist(p.x, p.y, c.x, c.y);
    if (d < 130 && d < bd + 30) {
      bd = d;
      best = c.charted
        ? { kind: 'read', cairn: c, label: 'E - Read your chart of ' + c.name, x: c.x, y: c.y }
        : { kind: 'cairn', cairn: c, label: 'Hold F - Chart the ' + c.name + ' cairn', x: c.x, y: c.y };
    }
  }
  const ds = dist(p.x, p.y, S.sled.x, S.sled.y);
  if (ds < 120 && ds < bd) best = { kind: 'sled', label: 'E - Sail the ice-sled', x: S.sled.x, y: S.sled.y };
  for (const sp of world.signposts) {
    const d = dist(p.x, p.y, sp.x, sp.y);
    if (d < 90 && d < bd) { bd = d; best = { kind: 'sign', sign: sp, label: 'E - Read the signpost', x: sp.x, y: sp.y }; }
  }
  return best;
}

function openDialog(npc, lines, onDone) {
  S.dialog = { npc, lines, i: 0, onDone };
  S.mode = 'dialog';
  sfx.talk();
}
function advanceDialog() {
  const d = S.dialog;
  if (!d) { S.mode = 'play'; return; }
  d.i++;
  if (d.i >= d.lines.length) {
    const fn = d.onDone; S.dialog = null; S.mode = 'play';
    if (fn) fn();
  } else sfx.talk();
}

function interact() {
  const it = nearestInteract();
  if (!it) return;
  if (it.kind === 'dismount') {
    S.sled.mounted = false;
    S.player.x = S.sled.x + Math.cos(S.sled.angle + 1.57) * 46;
    S.player.y = S.sled.y + Math.sin(S.sled.angle + 1.57) * 46;
    toast('You step off onto the snow.');
    sfx.mount();
  } else if (it.kind === 'sled') {
    S.sled.mounted = true;
    toast(S.sled.upgraded ? 'True runners, waxed sail. W to sail, A/D to steer.'
      : 'W to sail, A/D to steer, E to step off. She flies on ice.');
    sfx.mount();
  } else if (it.kind === 'sign') {
    toast(it.sign.text); sfx.ui();
  } else if (it.kind === 'read') {
    toast(it.cairn.lore); sfx.ui();
  } else if (it.kind === 'npc') {
    const n = it.npc;
    if (n.id === 'elder' && S.charted >= 6 && !S.finished) {
      openDialog(n, n.doneLines, () => {
        S.finished = true; S.mode = 'win'; sfx.win(); save();
      });
    } else if (n.id === 'elder' && !S.talkedElder) {
      openDialog(n, n.lines, () => {
        S.talkedElder = true;
        banner('Task: chart the six cairns', 'Nearest first: follow the gold route. M opens your atlas.');
        save();
      });
    } else if (n.id === 'smith' && !S.smithUpgraded && S.pins >= 3) {
      openDialog(n, n.upgradeLines, () => {
        S.smithUpgraded = true; S.sled.upgraded = true;
        banner('Ice-sled improved', 'Faster on ice, kinder in snow. Bera approves of you.');
        sfx.chart(); save();
      });
    } else {
      openDialog(n, n.lines, null);
    }
  }
}

// ---------------------------------------------------------------- update
function terrainAt(x, y) {
  if (onLake(x, y)) return 'ice';
  if (distToRoad(x, y) < 34) return 'road';
  if (Math.hypot(x - 920, y - 2920) < 300) return 'road';
  return 'snow';
}
function collide(p, r) {
  p.x = clamp(p.x, 70, WORLD.w - 70);
  p.y = clamp(p.y, 80, WORLD.h - 70);
  const solids = [];
  for (const t of world.trees) if (Math.abs(t.x - p.x) < 90 && Math.abs(t.y - p.y) < 90) solids.push([t.x, t.y, 15 * t.s]);
  for (const h of world.houses) if (Math.abs(h.x - p.x) < 190 && Math.abs(h.y - p.y) < 160) solids.push([h.x, h.y, h.w * 0.42]);
  for (const rk of world.rocks) if (rk.s > 0.9 && Math.abs(rk.x - p.x) < 80 && Math.abs(rk.y - p.y) < 80) solids.push([rk.x, rk.y, 20 * rk.s]);
  for (const [sx, sy, sr] of solids) {
    const d = dist(p.x, p.y, sx, sy), min = sr + r;
    if (d > 0.01 && d < min) { p.x = sx + (p.x - sx) / d * min; p.y = sy + (p.y - sy) / d * min; }
  }
}

function spawnParticles(x, y, n, color, speed, life, size, up) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.28, v = speed * (0.3 + Math.random());
    S.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (up || 0),
      t: life * (0.6 + Math.random() * 0.7), max: life, color, size: size * (0.6 + Math.random()),
    });
  }
}

function update(dt) {
  S.time += dt;
  updatePad(dt);
  if (S.banner) { S.banner.t -= dt; if (S.banner.t <= 0) S.banner = null; }
  if (S.toast) { S.toast.t -= dt; if (S.toast.t <= 0) S.toast = null; }
  // Snowfall always drifts, even behind menus.
  for (const f of S.snow) {
    f.y += f.v * dt; f.x += Math.sin(S.time * 0.9 + f.ph) * 14 * dt + S.gust * 60 * dt;
    if (f.y > H + 6) { f.y = -6; f.x = Math.random() * W; }
    if (f.x > W + 6) f.x = -6; if (f.x < -6) f.x = W + 6;
  }
  for (const b of S.birds) { b.x += b.vx * dt; if (b.x > WORLD.w + 100) { b.x = -100; b.y = 400 + Math.random() * 1800; } }
  // Campfire smoke and chimney smoke.
  if (Math.random() < dt * 14) {
    const src = Math.random() < 0.5
      ? world.campfires[(Math.random() * world.campfires.length) | 0]
      : world.houses[(Math.random() * world.houses.length) | 0];
    if (dist(src.x, src.y, S.cam.x, S.cam.y) < 1100)
      S.particles.push({ x: src.x + 18, y: src.y - 46, vx: 7 + S.gust * 22, vy: -34, t: 2.6, max: 2.6, color: 'rgba(235,240,244,0.5)', size: 7, smoke: true });
  }
  S.particles = S.particles.filter((p) => (p.t -= dt) > 0);
  for (const p of S.particles) { p.x += p.vx * dt; p.y += p.vy * dt; if (p.smoke) { p.size += dt * 7; p.vy -= dt * 4; } }

  if (S.mode === 'title') {
    // Slow pan across the valley behind the title.
    const t = S.time * 0.021;
    S.cam.x = 2800 + Math.cos(t) * 1650;
    S.cam.y = 1950 + Math.sin(t * 1.31) * 820;
    S.cam.zoom = 0.82;
    return;
  }
  if (S.mode !== 'play') return;

  S.playSeconds += dt;
  S.dayT = (S.dayT + dt / 420) % 1; // a full day in seven minutes
  const p = S.player, k = S.keys;
  const ix = (k.d || k.arrowright ? 1 : 0) - (k.a || k.arrowleft ? 1 : 0);
  const iy = (k.s || k.arrowdown ? 1 : 0) - (k.w || k.arrowup ? 1 : 0);

  // Wind gusts shove you sideways and announce themselves.
  S.gustTimer -= dt;
  if (S.gustTimer <= 0) { S.gustTimer = 30 + Math.random() * 35; S.gust = 1; sfx.gust(); toast('A gust rolls off the lake - lean into it.'); }
  S.gust = Math.max(0, S.gust - dt * 0.22);

  if (S.sled.mounted) {
    const sl = S.sled;
    const onIce = terrainAt(sl.x, sl.y) === 'ice';
    const top = (onIce ? 560 : sl.upgraded ? 300 : 205) * (sl.upgraded ? 1.16 : 1);
    if (iy < 0) sl.speed = Math.min(top, sl.speed + (onIce ? 300 : 190) * dt);
    else if (iy > 0) sl.speed = Math.max(-90, sl.speed - 330 * dt);
    else sl.speed *= Math.pow(onIce ? 0.55 : 0.18, dt);
    if (ix) sl.angle += ix * dt * (0.85 + Math.min(1, Math.abs(sl.speed) / 420) * 0.75) * (sl.speed < 0 ? -1 : 1);
    const ox = sl.x, oy = sl.y;
    sl.x += Math.cos(sl.angle) * sl.speed * dt + S.gust * 26 * dt;
    sl.y += Math.sin(sl.angle) * sl.speed * dt;
    collide(sl, 30);
    if (dist(ox, oy, sl.x, sl.y) < Math.abs(sl.speed) * dt * 0.25) sl.speed *= 0.55;
    p.x = sl.x; p.y = sl.y; p.face = sl.angle; p.moving = Math.abs(sl.speed) > 24;
    S.sledDistance += Math.abs(sl.speed) * dt;
    if (onIce && Math.abs(sl.speed) > 180 && !S.rodeSled) {
      S.rodeSled = true;
      banner('Across the frozen lake', 'The sail hums. This is how the valley is crossed.');
      save();
    }
    S.sledTimer -= dt;
    if (p.moving && S.sledTimer <= 0) { S.sledTimer = 0.34; sfx.sled(); }
    if (p.moving && Math.random() < dt * 26)
      spawnParticles(sl.x - Math.cos(sl.angle) * 34, sl.y - Math.sin(sl.angle) * 34, 2, 'rgba(255,255,255,0.85)', 60, 0.55, 3.2, 26);
    S.stamina = Math.min(100, S.stamina + dt * 9);
  } else {
    const sprint = (k.shift) && S.stamina > 1 && (ix || iy);
    const terr = terrainAt(p.x, p.y);
    let speed = terr === 'road' ? 252 : terr === 'ice' ? 228 : 196;
    if (sprint) { speed *= 1.52; S.stamina = Math.max(0, S.stamina - dt * 26); }
    else S.stamina = Math.min(100, S.stamina + dt * 15);
    const len = Math.hypot(ix, iy) || 1;
    p.moving = !!(ix || iy);
    if (p.moving) {
      p.face = Math.atan2(iy, ix);
      p.x += ix / len * speed * dt + S.gust * 20 * dt;
      p.y += iy / len * speed * dt;
      p.walkPhase += dt * (sprint ? 13 : 9.5);
      S.stepTimer -= dt;
      if (S.stepTimer <= 0) { S.stepTimer = sprint ? 0.26 : 0.37; sfx.step(terr === 'ice'); }
      if (Math.random() < dt * 8) spawnParticles(p.x, p.y + 16, 1, 'rgba(255,255,255,0.8)', 26, 0.5, 2.6, 12);
    }
    collide(p, 17);
  }

  // Trail of footprints / sled tracks.
  const lastTrail = S.trail[S.trail.length - 1];
  if (p.moving && (!lastTrail || dist(p.x, p.y, lastTrail.x, lastTrail.y) > 26)) {
    S.trail.push({ x: p.x, y: p.y, a: p.face, sled: S.sled.mounted, t: 26 });
    if (S.trail.length > 240) S.trail.shift();
  }
  for (const t of S.trail) t.t -= dt;
  S.trail = S.trail.filter((t) => t.t > 0);

  // Explored cells feed the atlas fog.
  const cell = ((p.x / 200) | 0) + ':' + ((p.y / 200) | 0);
  S.explored.add(cell);
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
    S.explored.add(((p.x / 200 | 0) + dx) + ':' + ((p.y / 200 | 0) + dy));

  // Pins.
  for (const pin of world.pins) {
    if (!pin.taken && dist(p.x, p.y, pin.x, pin.y) < 46) {
      pin.taken = true; S.pins++;
      spawnParticles(pin.x, pin.y - 14, 14, '#e8c85a', 90, 0.8, 3, 40);
      toast('Brass survey pin ' + S.pins + ' of 18' + (S.pins === 3 && !S.smithUpgraded ? ' - Bera the Smith can true your sled now.' : ''));
      sfx.pin(); save();
    }
  }

  // Charting a cairn: hold F beside it.
  const it = nearestInteract();
  S.prompt = it ? it.label : '';
  if (it && it.kind === 'cairn' && k.f) {
    if (!S.charting || S.charting.cairn !== it.cairn) S.charting = { cairn: it.cairn, t: 0 };
    S.charting.t += dt;
    if (Math.random() < dt * 18) spawnParticles(it.cairn.x, it.cairn.y - 40, 2, '#ffd98a', 46, 0.9, 3, 55);
    if (S.charting.t >= 1.4) {
      it.cairn.charted = true; S.charted++; S.charting = null;
      spawnParticles(it.cairn.x, it.cairn.y - 44, 42, '#ffd98a', 150, 1.3, 3.6, 70);
      if (it.cairn.id === 'bell') sfx.bell(); else sfx.chart();
      banner('Charted: ' + it.cairn.name + ' (' + S.charted + '/6)', it.cairn.lore);
      if (S.charted >= 6) setTimeout(() => toast('All six cairns charted. Bring the atlas home to Elder Marit.'), 4600);
      save();
    }
  } else S.charting = null;

  // Cold, fires and thin ice.
  let nearFire = false;
  for (const f of world.campfires) if (dist(p.x, p.y, f.x, f.y) < 150) nearFire = true;
  if (nearFire) {
    S.warmth = Math.min(100, S.warmth + dt * 13);
    S.health = Math.min(100, S.health + dt * 4.5);
    if (Math.random() < dt * 3) sfx.fire();
  } else {
    S.warmth = Math.max(0, S.warmth - dt * (S.sled.mounted ? 0.85 : 0.62));
  }
  if (S.warmth <= 0) {
    S.health = Math.max(0, S.health - dt * 3.2);
    if (((S.time * 2) | 0) % 6 === 0) toast('You are freezing. Find a campfire - look for smoke.');
  }
  S.thinIceWarned -= dt;
  for (const t of world.thinIce) {
    if (dist(p.x, p.y, t.x, t.y) < t.r * 0.72) {
      if (S.thinIceWarned <= 0) {
        S.thinIceWarned = 5;
        S.health = Math.max(1, S.health - 9);
        spawnParticles(p.x, p.y, 26, 'rgba(220,242,250,0.95)', 130, 0.8, 3.4, 60);
        toast('Thin ice! It cracks under you - get to dark ice or shore.');
        sfx.crack();
      }
    }
  }
  if (S.health <= 0) { respawn(); return; }
  // The bell tolls softly when you cross its ice.
  S.bellTimer -= dt;
  if (dist(p.x, p.y, LAKE.x, LAKE.y) < 520 && S.bellTimer <= 0) { S.bellTimer = 17; sfx.bell(); }

  // NPCs amble around home; deer graze and bolt; the fox keeps its distance.
  for (const n of world.npcs) {
    n.t = (n.t || 0) - dt;
    if (n.t <= 0) { n.t = 2.5 + Math.random() * 3.5; n.tx = n.home[0] + (Math.random() - 0.5) * n.wander * 2; n.ty = n.home[1] + (Math.random() - 0.5) * n.wander * 2; }
    const d = dist(n.x, n.y, n.tx || n.x, n.ty || n.y);
    if (d > 8 && dist(n.x, n.y, p.x, p.y) > 74) {
      n.x += (n.tx - n.x) / d * 42 * dt; n.y += (n.ty - n.y) / d * 42 * dt;
      n.face = Math.atan2(n.ty - n.y, n.tx - n.x); n.phase = (n.phase || 0) + dt * 7;
    }
  }
  for (const d of S.deer) {
    d.t -= dt;
    const pd = dist(d.x, d.y, p.x, p.y);
    if (pd < 250) { const a = Math.atan2(d.y - p.y, d.x - p.x); d.vx = Math.cos(a) * 235; d.vy = Math.sin(a) * 235; d.face = a; }
    else if (d.t <= 0) { d.t = 3 + Math.random() * 4; const a = Math.random() * 6.28; d.vx = Math.cos(a) * 34; d.vy = Math.sin(a) * 34; d.face = a; }
    d.x = clamp(d.x + d.vx * dt, 120, WORLD.w - 120);
    d.y = clamp(d.y + d.vy * dt, 140, WORLD.h - 120);
    d.phase += dt * (Math.hypot(d.vx, d.vy) > 80 ? 15 : 5);
    d.vx *= Math.pow(0.4, dt); d.vy *= Math.pow(0.4, dt);
  }
  const fx = S.fox, fd = dist(fx.x, fx.y, p.x, p.y);
  fx.t -= dt;
  if (fd < 300) { const a = Math.atan2(fx.y - p.y, fx.x - p.x); fx.vx = Math.cos(a) * 265; fx.vy = Math.sin(a) * 265; }
  else if (fx.t <= 0) { fx.t = 4; const a = Math.random() * 6.28; fx.vx = Math.cos(a) * 55; fx.vy = Math.sin(a) * 55; }
  fx.x = clamp(fx.x + fx.vx * dt, 100, WORLD.w - 100);
  fx.y = clamp(fx.y + fx.vy * dt, 120, WORLD.h - 100);

  // Waypoint reached?
  if (S.waypoint && dist(p.x, p.y, S.waypoint.x, S.waypoint.y) < 60) {
    S.waypoint = null; toast('Route marker reached.'); sfx.ui();
  }
  S.objective = currentObjective();
  const goal = S.waypoint || S.objective;
  S.route = roadRoute(p, goal);

  // Camera follows with a look-ahead toward travel.
  const look = S.sled.mounted ? 130 : 46;
  const tx = p.x + Math.cos(p.face) * look, ty = p.y + Math.sin(p.face) * look;
  S.cam.x = lerp(S.cam.x, tx, 1 - Math.pow(0.0018, dt));
  S.cam.y = lerp(S.cam.y, ty, 1 - Math.pow(0.0018, dt));
  S.cam.zoom = lerp(S.cam.zoom, S.sled.mounted && Math.abs(S.sled.speed) > 330 ? 0.86 : 1, dt * 1.6);
  S.cam.x = clamp(S.cam.x, W / 2 / S.cam.zoom - 160, WORLD.w - W / 2 / S.cam.zoom + 160);
  S.cam.y = clamp(S.cam.y, H / 2 / S.cam.zoom - 140, WORLD.h - H / 2 / S.cam.zoom + 140);

  S.saveTimer -= dt;
  if (S.saveTimer <= 0) { S.saveTimer = 12; save(); }
}

// ---------------------------------------------------------------- render
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function panel(x, y, w, h, alpha) {
  ctx.fillStyle = 'rgba(16,30,42,' + (alpha ?? 0.78) + ')';
  rr(x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(232,200,90,0.55)'; ctx.lineWidth = 1.6; ctx.stroke();
}
function text(str, x, y, size, color, align, weight, font) {
  ctx.font = (weight || 600) + ' ' + size + 'px ' + (font || '"Segoe UI", system-ui, sans-serif');
  ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}
function shadow(x, y, rx, ry) {
  ctx.fillStyle = 'rgba(70,95,120,0.30)';
  ctx.beginPath(); ctx.ellipse(x + rx * 0.35, y + ry * 0.4, rx, ry, 0, 0, 6.29); ctx.fill();
}

function drawTree(t) {
  const s = t.s;
  shadow(t.x, t.y + 4, 26 * s, 9 * s);
  if (t.birch) {
    ctx.strokeStyle = '#e8e4da'; ctx.lineWidth = 5 * s;
    ctx.beginPath(); ctx.moveTo(t.x, t.y); ctx.lineTo(t.x + 3 * s, t.y - 62 * s); ctx.stroke();
    ctx.strokeStyle = 'rgba(60,60,60,0.7)'; ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) { const yy = t.y - (14 + i * 13) * s; ctx.beginPath(); ctx.moveTo(t.x - 2, yy); ctx.lineTo(t.x + 3, yy - 2); ctx.stroke(); }
    ctx.fillStyle = 'rgba(214,226,232,0.75)';
    ctx.beginPath(); ctx.ellipse(t.x + 3 * s, t.y - 76 * s, 24 * s, 30 * s, 0, 0, 6.29); ctx.fill();
    return;
  }
  ctx.fillStyle = '#5a4230'; ctx.fillRect(t.x - 3.4 * s, t.y - 16 * s, 6.8 * s, 18 * s);
  const greens = ['#2e5d4c', '#356a54', '#27503f', '#3d7560'];
  const base = greens[(t.hue * 4) | 0];
  for (let i = 0; i < 3; i++) {
    const wdt = (46 - i * 11) * s, top = t.y - (34 + i * 30) * s, bot = t.y - (2 + i * 26) * s;
    ctx.fillStyle = base;
    ctx.beginPath(); ctx.moveTo(t.x - wdt, bot); ctx.lineTo(t.x, top); ctx.lineTo(t.x + wdt, bot); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.beginPath();
    ctx.moveTo(t.x - wdt * 0.62, bot - (bot - top) * 0.34);
    ctx.lineTo(t.x, top); ctx.lineTo(t.x + wdt * 0.62, bot - (bot - top) * 0.34);
    ctx.quadraticCurveTo(t.x, bot - (bot - top) * 0.16, t.x - wdt * 0.62, bot - (bot - top) * 0.34);
    ctx.fill();
  }
}
function drawRock(r) {
  shadow(r.x, r.y + 3, 22 * r.s, 8 * r.s);
  ctx.save(); ctx.translate(r.x, r.y); ctx.rotate(r.rot);
  ctx.fillStyle = '#8b98a2';
  ctx.beginPath();
  ctx.moveTo(-24 * r.s, 8 * r.s); ctx.lineTo(-13 * r.s, -15 * r.s); ctx.lineTo(7 * r.s, -21 * r.s);
  ctx.lineTo(24 * r.s, -4 * r.s); ctx.lineTo(17 * r.s, 10 * r.s); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a7b4bc';
  ctx.beginPath(); ctx.moveTo(-13 * r.s, -15 * r.s); ctx.lineTo(7 * r.s, -21 * r.s); ctx.lineTo(12 * r.s, -6 * r.s); ctx.lineTo(-4 * r.s, -4 * r.s); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.beginPath(); ctx.ellipse(0, -17 * r.s, 13 * r.s, 5 * r.s, -0.15, 0, 6.29); ctx.fill();
  ctx.restore();
}
function drawHouse(h) {
  shadow(h.x, h.y + h.h * 0.42, h.w * 0.58, 16);
  const x = h.x - h.w / 2, y = h.y - h.h / 2;
  ctx.fillStyle = h.wall; rr(x, y + 16, h.w, h.h - 16, 5); ctx.fill();
  ctx.strokeStyle = 'rgba(90,64,40,0.55)'; ctx.lineWidth = 2;
  for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(x + 4, y + 16 + i * (h.h - 16) / 4); ctx.lineTo(x + h.w - 4, y + 16 + i * (h.h - 16) / 4); ctx.stroke(); }
  // Roof with snow cap.
  ctx.fillStyle = h.roof;
  ctx.beginPath();
  ctx.moveTo(x - 13, y + 24); ctx.lineTo(h.x, y - h.h * 0.42); ctx.lineTo(x + h.w + 13, y + 24);
  ctx.lineTo(x + h.w - 8, y + 24); ctx.lineTo(h.x, y - h.h * 0.42 + 17); ctx.lineTo(x + 8, y + 24);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.moveTo(x - 13, y + 24); ctx.lineTo(h.x, y - h.h * 0.42); ctx.lineTo(x + h.w + 13, y + 24);
  ctx.lineTo(x + h.w - 2, y + 24); ctx.lineTo(h.x, y - h.h * 0.42 + 11); ctx.lineTo(x + 2, y + 24);
  ctx.closePath(); ctx.fill();
  if (h.chimney) { ctx.fillStyle = '#7a6a5e'; ctx.fillRect(h.x + h.w * 0.24, y - h.h * 0.36, 15, 30); }
  // Warm windows and door.
  const flick = 0.82 + Math.sin(S.time * 3 + h.seed * 20) * 0.1;
  ctx.fillStyle = 'rgba(255,196,92,' + flick + ')';
  ctx.fillRect(x + 15, y + h.h * 0.42, 19, 22); ctx.fillRect(x + h.w - 34, y + h.h * 0.42, 19, 22);
  ctx.strokeStyle = '#5a4230'; ctx.lineWidth = 2.4;
  ctx.strokeRect(x + 15, y + h.h * 0.42, 19, 22); ctx.strokeRect(x + h.w - 34, y + h.h * 0.42, 19, 22);
  ctx.fillStyle = '#5d4433'; rr(h.x - 13, y + h.h - 44, 26, 44, 9); ctx.fill();
  ctx.fillStyle = '#e8c85a'; ctx.beginPath(); ctx.arc(h.x + 7, y + h.h - 22, 2.6, 0, 6.29); ctx.fill();
}
function drawPerson(x, y, face, phase, coat, scarf, label, isPlayer) {
  shadow(x, y + 20, 17, 6);
  const bob = Math.abs(Math.sin(phase)) * 3.4;
  const flip = Math.cos(face) < -0.15 ? -1 : 1;
  const swing = Math.sin(phase) * 9;
  ctx.save(); ctx.translate(x, y - bob); ctx.scale(flip, 1);
  // Boots.
  ctx.fillStyle = '#4a3628';
  rr(-11 + swing * 0.7, 12, 10, 13, 4); ctx.fill();
  rr(2 - swing * 0.7, 12, 10, 13, 4); ctx.fill();
  // Coat.
  ctx.fillStyle = coat;
  ctx.beginPath();
  ctx.moveTo(-15, 16); ctx.quadraticCurveTo(-17, -16, -8, -26);
  ctx.lineTo(9, -26); ctx.quadraticCurveTo(17, -14, 15, 16);
  ctx.quadraticCurveTo(0, 21, -15, 16); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(-15, 11, 30, 5); // fur hem
  ctx.fillStyle = '#3a2c20'; ctx.fillRect(-13, -4, 26, 5); // belt
  ctx.fillStyle = '#e8c85a'; ctx.fillRect(-3, -4, 7, 5);
  // Arms.
  ctx.strokeStyle = coat; ctx.lineWidth = 9; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-11, -20); ctx.lineTo(-17, -2 + swing * 0.55); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(11, -20); ctx.lineTo(17, -2 - swing * 0.55); ctx.stroke();
  ctx.fillStyle = '#8a5a3d';
  ctx.beginPath(); ctx.arc(-17, -1 + swing * 0.55, 4.6, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(17, -1 - swing * 0.55, 4.6, 0, 6.29); ctx.fill();
  if (isPlayer) {
    // Backpack with a rolled chart.
    ctx.fillStyle = '#7a5a38'; rr(-21, -24, 13, 24, 5); ctx.fill();
    ctx.fillStyle = '#efe3c2'; ctx.save(); ctx.translate(-15, -28); ctx.rotate(0.5);
    rr(-4, -15, 8, 26, 4); ctx.fill(); ctx.restore();
    ctx.strokeStyle = '#b0483a'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(-19, -18); ctx.lineTo(-9, -18); ctx.stroke();
  }
  // Head, hat, scarf.
  ctx.fillStyle = '#eec39a'; ctx.beginPath(); ctx.arc(1, -36, 11.5, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#5a3d28'; ctx.beginPath(); ctx.arc(-2, -41, 10.5, Math.PI * 0.95, Math.PI * 1.95); ctx.fill();
  ctx.fillStyle = isPlayer ? '#b0483a' : scarf;
  ctx.beginPath(); ctx.arc(0, -43, 12, Math.PI, 0); ctx.fill();
  ctx.fillRect(-13, -45, 26, 6);
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, -55, 4.4, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#2c2118';
  ctx.beginPath(); ctx.arc(6.5, -36, 1.7, 0, 6.29); ctx.fill();
  ctx.strokeStyle = scarf; ctx.lineWidth = 7; ctx.lineCap = 'round';
  const flutter = Math.sin(S.time * 5 + x * 0.01) * 4 + S.gust * 9;
  ctx.beginPath(); ctx.moveTo(-4, -26);
  ctx.quadraticCurveTo(-15, -21 + flutter * 0.4, -23 - S.gust * 10, -12 + flutter);
  ctx.stroke();
  ctx.fillStyle = scarf; rr(-8, -29, 19, 8, 4); ctx.fill();
  ctx.restore();
  if (label) {
    ctx.font = '700 14px "Segoe UI", system-ui, sans-serif';
    const wdt = ctx.measureText(label).width + 16;
    ctx.fillStyle = 'rgba(16,30,42,0.72)'; rr(x - wdt / 2, y - 86, wdt, 22, 11); ctx.fill();
    text(label, x, y - 75, 14, '#ffe9b0', 'center', 700);
  }
}
function drawSled() {
  const sl = S.sled;
  shadow(sl.x, sl.y + 8, 52, 14);
  ctx.save(); ctx.translate(sl.x, sl.y); ctx.rotate(sl.angle);
  // Runners.
  ctx.strokeStyle = '#6e4f33'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  for (const off of [-21, 21]) {
    ctx.beginPath(); ctx.moveTo(-52, off); ctx.lineTo(44, off);
    ctx.quadraticCurveTo(62, off, 64, off - Math.sign(off) * 2); ctx.stroke();
  }
  // Slatted deck.
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = i % 2 ? '#a97c50' : '#bb8c5c';
    rr(-46 + i * 14, -24, 11, 48, 3); ctx.fill();
  }
  ctx.strokeStyle = '#7a5a38'; ctx.lineWidth = 3;
  ctx.strokeRect(-46, -24, 96, 48);
  // Mast and sail with a compass-star emblem.
  ctx.strokeStyle = '#5a4230'; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(6, 0); ctx.lineTo(6, -88); ctx.stroke();
  const billow = 14 + Math.sin(S.time * 2.6) * 4 + Math.abs(sl.speed) * 0.02;
  ctx.fillStyle = '#f2e7cf';
  ctx.beginPath();
  ctx.moveTo(8, -92); ctx.quadraticCurveTo(10 + billow, -50, 8, -10);
  ctx.lineTo(-50, -10); ctx.quadraticCurveTo(-22, -54, 8, -92);
  ctx.fill();
  ctx.strokeStyle = 'rgba(150,120,80,0.7)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = '#b0483a';
  ctx.save(); ctx.translate(0, -64);
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, r = i % 2 ? 6 : 15;
    i ? ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r) : ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath(); ctx.fill(); ctx.restore();
  // Cargo: chart tubes and a crate.
  ctx.fillStyle = '#8a6a44'; rr(-44, -18, 24, 17, 3); ctx.fill();
  ctx.fillStyle = '#efe3c2'; rr(-42, 4, 30, 8, 4); ctx.fill();
  ctx.fillStyle = '#b0483a'; ctx.fillRect(-30, 4, 4, 8);
  ctx.restore();
  if (sl.mounted) drawPerson(sl.x - Math.cos(sl.angle) * 26, sl.y - Math.sin(sl.angle) * 26 - 6, sl.angle, 0, '#b0483a', '#e8c85a', null, true);
}
function drawCairn(c) {
  shadow(c.x, c.y + 6, 34, 11);
  const stones = [[-22, 0, 30, 20], [14, 2, 26, 18], [-12, -18, 26, 18], [10, -20, 20, 16], [-2, -38, 20, 16], [0, -54, 14, 13]];
  stones.forEach(([dx, dy, w, h], i) => {
    ctx.fillStyle = ['#7e8b94', '#93a2ab', '#6e7d87'][i % 3];
    ctx.beginPath(); ctx.ellipse(c.x + dx, c.y + dy, w / 2, h / 2, (i % 3 - 1) * 0.22, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.beginPath(); ctx.ellipse(c.x + dx - 2, c.y + dy - h * 0.28, w * 0.3, h * 0.2, 0, 0, 6.29); ctx.fill();
  });
  // Survey pole with a pennant; gold once charted.
  ctx.strokeStyle = '#5a4230'; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(c.x, c.y - 58); ctx.lineTo(c.x, c.y - 112); ctx.stroke();
  const wave = Math.sin(S.time * 4 + c.x) * 4;
  ctx.fillStyle = c.charted ? '#e8c85a' : '#b0483a';
  ctx.beginPath(); ctx.moveTo(c.x, c.y - 112); ctx.lineTo(c.x + 34, c.y - 103 + wave); ctx.lineTo(c.x, c.y - 93); ctx.fill();
  if (c.charted) {
    ctx.strokeStyle = 'rgba(232,200,90,0.85)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(c.x, c.y, 52 + Math.sin(S.time * 2.4) * 4, 0, 6.29); ctx.stroke();
  }
}
function drawLandmarkArt(l) {
  const { x, y } = l;
  if (l.id === 'observatory') {
    shadow(x, y + 30, 78, 18);
    ctx.fillStyle = '#8d99a3'; rr(x - 52, y - 118, 104, 148, 10); ctx.fill();
    ctx.fillStyle = '#7a8791';
    for (let i = 0; i < 5; i++) ctx.fillRect(x - 52, y - 92 + i * 28, 104, 5);
    ctx.fillStyle = 'rgba(255,196,92,0.95)';
    ctx.fillRect(x - 30, y - 66, 18, 24); ctx.fillRect(x + 14, y - 66, 18, 24); ctx.fillRect(x - 9, y - 6, 18, 36);
    ctx.fillStyle = '#4a6e7d';
    ctx.beginPath(); ctx.arc(x, y - 118, 62, Math.PI, 0); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.arc(x, y - 124, 58, Math.PI * 1.08, Math.PI * 1.72); ctx.lineTo(x, y - 118); ctx.fill();
    ctx.save(); ctx.translate(x + 26, y - 152); ctx.rotate(-0.62);
    ctx.fillStyle = '#c8a24a'; rr(-8, -9, 92, 18, 8); ctx.fill();
    ctx.fillStyle = '#8a6a2a'; rr(66, -12, 20, 24, 6); ctx.fill(); ctx.restore();
  } else if (l.id === 'mammoth') {
    shadow(x, y + 26, 130, 20);
    ctx.strokeStyle = '#e6ddc8'; ctx.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      const rx = x - 110 + i * 44, rh = 150 - Math.abs(i - 2.5) * 17;
      ctx.lineWidth = 13 - Math.abs(i - 2.5);
      ctx.beginPath(); ctx.moveTo(rx, y + 24);
      ctx.quadraticCurveTo(rx - 8, y - rh * 0.72, rx + 26, y - rh); ctx.stroke();
    }
    ctx.lineWidth = 17;
    ctx.beginPath(); ctx.moveTo(x - 128, y - 92); ctx.quadraticCurveTo(x, y - 138, x + 132, y - 88); ctx.stroke();
    ctx.lineWidth = 11;
    ctx.beginPath(); ctx.moveTo(x + 128, y - 70); ctx.quadraticCurveTo(x + 196, y - 30, x + 178, y + 38); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - 128, y - 70); ctx.quadraticCurveTo(x - 192, y - 24, x - 172, y + 40); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.ellipse(x, y - 126, 96, 13, 0, 0, 6.29); ctx.fill();
  } else if (l.id === 'bell') {
    shadow(x, y + 20, 92, 20);
    ctx.strokeStyle = 'rgba(90,140,170,0.6)'; ctx.lineWidth = 3;
    for (let i = 1; i <= 3; i++) { ctx.beginPath(); ctx.ellipse(x, y + 14, 74 * i, 24 * i, 0, 0, 6.29); ctx.stroke(); }
    ctx.save(); ctx.translate(x, y); ctx.rotate(0.34);
    const grad = ctx.createLinearGradient(-70, 0, 70, 0);
    grad.addColorStop(0, '#6e7d6a'); grad.addColorStop(0.45, '#b8a24e'); grad.addColorStop(1, '#5d6e5a');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-58, 26); ctx.quadraticCurveTo(-52, -58, -22, -84);
    ctx.quadraticCurveTo(0, -98, 24, -84); ctx.quadraticCurveTo(54, -56, 60, 26);
    ctx.quadraticCurveTo(0, 42, -58, 26); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.ellipse(-6, -80, 34, 13, -0.2, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(70,60,30,0.65)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-52, -8); ctx.quadraticCurveTo(0, 8, 54, -8); ctx.stroke();
    ctx.fillStyle = '#4a4230'; ctx.beginPath(); ctx.arc(4, 34, 13, 0, 6.29); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(x - 96, y - 66); ctx.lineTo(x - 30, y - 84); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 96, y - 60); ctx.lineTo(x + 34, y - 80); ctx.stroke();
  } else if (l.id === 'glassfall') {
    shadow(x, y + 40, 150, 24);
    for (let i = 0; i < 7; i++) {
      const cx = x - 150 + i * 50, hgt = 210 - Math.abs(i - 3) * 26;
      const grad = ctx.createLinearGradient(cx, y - hgt, cx, y + 40);
      grad.addColorStop(0, '#dff2f8'); grad.addColorStop(0.5, '#9fd0e4'); grad.addColorStop(1, '#6ea8c4');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx - 30, y + 42); ctx.lineTo(cx - 8, y - hgt); ctx.lineTo(cx + 16, y - hgt + 34);
      ctx.lineTo(cx + 32, y + 42); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(cx - 2, y - hgt + 16); ctx.lineTo(cx + 8, y + 30); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath(); ctx.ellipse(x, y - 196, 128, 17, 0, 0, 6.29); ctx.fill();
  } else if (l.id === 'shrine') {
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * 6.283, sx = x + Math.cos(a) * 132, sy = y + Math.sin(a) * 74;
      const hgt = 62 + ((i * 37) % 30);
      shadow(sx, sy + 8, 26, 9);
      ctx.fillStyle = i % 2 ? '#7d8a92' : '#8f9aa1';
      ctx.beginPath();
      ctx.moveTo(sx - 27, sy + 12); ctx.lineTo(sx - 17, sy - hgt); ctx.lineTo(sx + 12, sy - hgt - 9);
      ctx.lineTo(sx + 27, sy + 12); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.beginPath();
      ctx.moveTo(sx - 17, sy - hgt); ctx.lineTo(sx - 2, sy - hgt - 5); ctx.lineTo(sx - 4, sy + 12); ctx.lineTo(sx - 27, sy + 12);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.beginPath(); ctx.ellipse(sx - 2, sy - hgt - 4, 13, 5, -0.2, 0, 6.29); ctx.fill();
      ctx.fillStyle = 'rgba(126,232,196,' + (0.35 + 0.3 * Math.sin(S.time * 1.8 + i)) + ')';
      ctx.beginPath(); ctx.arc(sx, sy - hgt * 0.55, 4.4, 0, 6.29); ctx.fill();
    }
  } else if (l.id === 'ferry') {
    shadow(x, y + 34, 150, 24);
    ctx.save(); ctx.translate(x, y); ctx.rotate(-0.07);
    ctx.fillStyle = '#6e4f33';
    ctx.beginPath();
    ctx.moveTo(-168, -8); ctx.lineTo(150, -8); ctx.lineTo(112, 44); ctx.lineTo(-118, 44);
    ctx.quadraticCurveTo(-162, 26, -168, -8); ctx.fill();
    ctx.fillStyle = '#8a6a44'; ctx.fillRect(-168, -20, 318, 15);
    ctx.strokeStyle = 'rgba(60,42,26,0.7)'; ctx.lineWidth = 3;
    for (let i = 0; i < 8; i++) { ctx.beginPath(); ctx.moveTo(-150 + i * 40, -4); ctx.lineTo(-138 + i * 40, 40); ctx.stroke(); }
    ctx.fillStyle = '#a97c50'; rr(-96, -66, 104, 48, 6); ctx.fill();
    ctx.fillStyle = '#7a3d2e';
    ctx.beginPath(); ctx.moveTo(-108, -64); ctx.lineTo(-44, -98); ctx.lineTo(20, -64); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.beginPath(); ctx.moveTo(-108, -64); ctx.lineTo(-44, -98); ctx.lineTo(20, -64); ctx.lineTo(4, -64); ctx.lineTo(-44, -90); ctx.lineTo(-92, -64); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#5a4230'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(66, -16); ctx.lineTo(66, -168); ctx.stroke();
    ctx.fillStyle = 'rgba(242,231,207,0.92)';
    ctx.beginPath(); ctx.moveTo(70, -164); ctx.quadraticCurveTo(128, -112, 70, -58); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8a6a44'; rr(92, -42, 34, 28, 3); ctx.fill(); rr(126, -34, 28, 22, 3); ctx.fill();
    ctx.restore();
  } else if (l.id === 'village') {
    // Well and market stalls at the plaza heart.
    shadow(x, y + 16, 54, 14);
    ctx.fillStyle = '#8d99a3'; ctx.beginPath(); ctx.ellipse(x, y, 44, 26, 0, 0, 6.29); ctx.fill();
    ctx.fillStyle = '#3d5a6e'; ctx.beginPath(); ctx.ellipse(x, y - 3, 33, 18, 0, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#6e4f33'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(x - 38, y - 4); ctx.lineTo(x - 38, y - 72); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 38, y - 4); ctx.lineTo(x + 38, y - 72); ctx.stroke();
    ctx.fillStyle = '#8a4a3a';
    ctx.beginPath(); ctx.moveTo(x - 56, y - 68); ctx.lineTo(x, y - 104); ctx.lineTo(x + 56, y - 68); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.moveTo(x - 56, y - 68); ctx.lineTo(x, y - 104); ctx.lineTo(x + 56, y - 68); ctx.lineTo(x + 38, y - 68); ctx.lineTo(x, y - 96); ctx.lineTo(x - 38, y - 68); ctx.closePath(); ctx.fill();
    for (const [sx, sy, c1] of [[x - 190, y + 96, '#b0483a'], [x + 196, y + 84, '#3a6e7a']]) {
      shadow(sx, sy + 24, 62, 13);
      ctx.fillStyle = '#a97c50'; rr(sx - 54, sy - 6, 108, 34, 4); ctx.fill();
      for (let i = 0; i < 6; i++) { ctx.fillStyle = i % 2 ? '#f2e7cf' : c1; ctx.fillRect(sx - 62 + i * 21, sy - 52, 21, 34); }
      ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillRect(sx - 62, sy - 58, 126, 9);
      ctx.fillStyle = '#e8c85a';
      for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(sx - 38 + i * 19, sy + 4, 6, 0, 6.29); ctx.fill(); }
    }
  }
}
function drawCampfire(f) {
  shadow(f.x, f.y + 6, 34, 10);
  ctx.fillStyle = '#6e7d87';
  for (let i = 0; i < 7; i++) {
    const a = i / 7 * 6.283;
    ctx.beginPath(); ctx.ellipse(f.x + Math.cos(a) * 27, f.y + Math.sin(a) * 14, 9, 7, a, 0, 6.29); ctx.fill();
  }
  ctx.strokeStyle = '#5a4230'; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(f.x - 18, f.y + 6); ctx.lineTo(f.x + 16, f.y - 4); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(f.x + 18, f.y + 6); ctx.lineTo(f.x - 14, f.y - 5); ctx.stroke();
  const fl = 1 + Math.sin(S.time * 9 + f.x) * 0.16;
  const grad = ctx.createRadialGradient(f.x, f.y - 12, 2, f.x, f.y - 12, 44 * fl);
  grad.addColorStop(0, 'rgba(255,226,150,0.95)');
  grad.addColorStop(0.45, 'rgba(244,140,60,0.75)');
  grad.addColorStop(1, 'rgba(244,100,40,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(f.x - 17, f.y + 4);
  ctx.quadraticCurveTo(f.x - 15, f.y - 26 * fl, f.x + Math.sin(S.time * 7 + f.x) * 5, f.y - 48 * fl);
  ctx.quadraticCurveTo(f.x + 16, f.y - 24 * fl, f.x + 17, f.y + 4);
  ctx.quadraticCurveTo(f.x, f.y + 12, f.x - 17, f.y + 4);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,190,90,0.92)';
  ctx.beginPath();
  ctx.moveTo(f.x - 9, f.y + 3);
  ctx.quadraticCurveTo(f.x - 8, f.y - 15 * fl, f.x + 2, f.y - 30 * fl);
  ctx.quadraticCurveTo(f.x + 10, f.y - 13 * fl, f.x + 9, f.y + 3);
  ctx.quadraticCurveTo(f.x, f.y + 8, f.x - 9, f.y + 3);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,246,200,0.95)';
  ctx.beginPath(); ctx.ellipse(f.x, f.y - 6 * fl, 4.6, 10 * fl, 0, 0, 6.29); ctx.fill();
}
function drawDeer(d) {
  shadow(d.x, d.y + 14, 30, 8);
  const flip = Math.cos(d.face) < 0 ? -1 : 1;
  const run = Math.hypot(d.vx, d.vy) > 80;
  ctx.save(); ctx.translate(d.x, d.y); ctx.scale(flip, 1);
  ctx.strokeStyle = '#7a5c42'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  for (const [lx, ph] of [[-20, 0], [-12, 3.1], [16, 3.1], [24, 0]]) {
    const sw = Math.sin(d.phase + ph) * (run ? 13 : 4);
    ctx.beginPath(); ctx.moveTo(lx, 2); ctx.lineTo(lx + sw, 24); ctx.stroke();
  }
  ctx.fillStyle = '#96755a';
  ctx.beginPath(); ctx.ellipse(0, -8, 34, 17, 0, 0, 6.29); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath(); ctx.ellipse(-4, -18, 26, 8, 0, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#96755a'; ctx.lineWidth = 11;
  ctx.beginPath(); ctx.moveTo(26, -14); ctx.lineTo(42, -34); ctx.stroke();
  ctx.fillStyle = '#a8845f';
  ctx.beginPath(); ctx.ellipse(48, -38, 13, 8, 0.4, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#e6ddc8'; ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.moveTo(44, -44); ctx.quadraticCurveTo(38, -66, 26, -72); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(40, -56); ctx.lineTo(28, -60); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(50, -44); ctx.quadraticCurveTo(50, -68, 40, -78); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(48, -60); ctx.lineTo(38, -68); ctx.stroke();
  ctx.fillStyle = '#2c2118'; ctx.beginPath(); ctx.arc(54, -40, 2, 0, 6.29); ctx.fill();
  ctx.restore();
}
function drawFox() {
  const f = S.fox, flip = f.vx < 0 ? -1 : 1;
  shadow(f.x, f.y + 10, 22, 6);
  ctx.save(); ctx.translate(f.x, f.y); ctx.scale(flip, 1);
  const sw = Math.sin(S.time * 13) * 7;
  ctx.strokeStyle = '#b45a30'; ctx.lineWidth = 4.4; ctx.lineCap = 'round';
  for (const [lx, ph] of [[-13, 0], [12, 3.1]]) {
    ctx.beginPath(); ctx.moveTo(lx, 2); ctx.lineTo(lx + Math.sin(S.time * 13 + ph) * 6, 17); ctx.stroke();
  }
  ctx.fillStyle = '#c96a38';
  ctx.beginPath(); ctx.ellipse(0, -5, 24, 11, 0, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.ellipse(27, -12, 10, 7, 0.3, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.moveTo(20, -18); ctx.lineTo(23, -29); ctx.lineTo(28, -18); ctx.fill();
  ctx.strokeStyle = '#c96a38'; ctx.lineWidth = 10;
  ctx.beginPath(); ctx.moveTo(-22, -6); ctx.quadraticCurveTo(-40, -12 + sw * 0.4, -48, -2); ctx.stroke();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 8;
  ctx.beginPath(); ctx.moveTo(-42, -6); ctx.lineTo(-50, -1); ctx.stroke();
  ctx.restore();
}

function darkness() {
  // dayT: 0.3 morning, 0.52 dusk, 0.72 night, 0.95 dawn.
  const t = S.dayT;
  if (t < 0.44) return 0.04;
  if (t < 0.6) return lerp(0.04, 0.52, (t - 0.44) / 0.16);
  if (t < 0.88) return 0.52;
  return lerp(0.52, 0.04, (t - 0.88) / 0.12);
}
function drawWorld() {
  const cam = S.cam, z = cam.zoom;
  ctx.fillStyle = '#c9d8e2'; ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H / 2); ctx.scale(z, z); ctx.translate(-cam.x, -cam.y);
  const vx = cam.x - W / 2 / z - 240, vy = cam.y - H / 2 / z - 240;
  const vw = W / z + 480, vh = H / z + 480;
  ctx.drawImage(ground, vx * GSCALE, vy * GSCALE, vw * GSCALE, vh * GSCALE, vx, vy, vw, vh);

  // Footprints and sled tracks.
  for (const t of S.trail) {
    ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(t.a);
    ctx.fillStyle = 'rgba(150,175,198,' + Math.min(0.5, t.t / 26 * 0.5) + ')';
    if (t.sled) { ctx.fillRect(-16, -23, 32, 4); ctx.fillRect(-16, 19, 32, 4); }
    else { ctx.beginPath(); ctx.ellipse(0, -8, 7, 4.4, 0, 0, 6.29); ctx.fill(); ctx.beginPath(); ctx.ellipse(0, 8, 7, 4.4, 0, 0, 6.29); ctx.fill(); }
    ctx.restore();
  }

  // Gold route dashes to the objective / waypoint.
  if (S.mode !== 'title' && S.route.length > 1) {
    ctx.strokeStyle = 'rgba(214,164,44,0.92)'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.setLineDash([4, 26]); ctx.lineDashOffset = -S.time * 46;
    ctx.beginPath();
    S.route.forEach((pt, i) => i ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y));
    ctx.stroke(); ctx.setLineDash([]);
    const goal = S.route[S.route.length - 1];
    const pulse = 1 + Math.sin(S.time * 3.4) * 0.14;
    ctx.strokeStyle = '#e8c85a'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(goal.x, goal.y, 34 * pulse, 0, 6.29); ctx.stroke();
    ctx.fillStyle = '#e8c85a';
    ctx.beginPath(); ctx.moveTo(goal.x, goal.y - 74 * pulse); ctx.lineTo(goal.x - 13, goal.y - 98 * pulse); ctx.lineTo(goal.x + 13, goal.y - 98 * pulse); ctx.closePath(); ctx.fill();
  }
  if (S.waypoint) {
    ctx.strokeStyle = '#e8c85a'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(S.waypoint.x, S.waypoint.y); ctx.lineTo(S.waypoint.x, S.waypoint.y - 58); ctx.stroke();
    ctx.fillStyle = '#b0483a';
    ctx.beginPath(); ctx.moveTo(S.waypoint.x, S.waypoint.y - 58); ctx.lineTo(S.waypoint.x + 30, S.waypoint.y - 48); ctx.lineTo(S.waypoint.x, S.waypoint.y - 38); ctx.fill();
  }

  // Y-sorted entities.
  const ents = [];
  const inView = (x, y, m) => x > vx - (m || 0) && x < vx + vw + (m || 0) && y > vy - (m || 0) && y < vy + vh + (m || 0);
  for (const t of world.trees) if (inView(t.x, t.y, 80)) ents.push({ y: t.y, fn: () => drawTree(t) });
  for (const r of world.rocks) if (inView(r.x, r.y, 60)) ents.push({ y: r.y, fn: () => drawRock(r) });
  for (const h of world.houses) if (inView(h.x, h.y, 200)) ents.push({ y: h.y + h.h / 2, fn: () => drawHouse(h) });
  for (const l of LANDMARKS) if (inView(l.x, l.y, 320)) ents.push({ y: l.y + 30, fn: () => drawLandmarkArt(l) });
  for (const c of cairns) if (inView(c.x, c.y, 80)) ents.push({ y: c.y, fn: () => drawCairn(c) });
  for (const f of world.campfires) if (inView(f.x, f.y, 80)) ents.push({ y: f.y, fn: () => drawCampfire(f) });
  for (const sp of world.signposts) if (inView(sp.x, sp.y, 60)) ents.push({ y: sp.y, fn: () => {
    shadow(sp.x, sp.y + 4, 20, 7);
    ctx.fillStyle = '#6e4f33'; ctx.fillRect(sp.x - 4, sp.y - 64, 8, 68);
    ctx.fillStyle = '#a97c50'; rr(sp.x - 42, sp.y - 78, 84, 24, 5); ctx.fill();
    ctx.fillStyle = '#f2e7cf'; rr(sp.x - 34, sp.y - 50, 68, 18, 5); ctx.fill();
    text('?', sp.x, sp.y - 66, 17, '#4a3628', 'center', 800);
  } });
  for (const pin of world.pins) if (!pin.taken && inView(pin.x, pin.y, 60)) ents.push({ y: pin.y, fn: () => {
    const bob = Math.sin(S.time * 3 + pin.id * 1.7) * 5;
    ctx.strokeStyle = 'rgba(232,200,90,0.75)'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.arc(pin.x, pin.y, 17 + Math.sin(S.time * 3.4 + pin.id) * 3, 0, 6.29); ctx.stroke();
    ctx.save(); ctx.translate(pin.x, pin.y - 16 + bob);
    ctx.fillStyle = '#e8c85a';
    ctx.beginPath(); ctx.arc(0, 0, 10, 0, 6.29); ctx.fill();
    ctx.beginPath(); ctx.moveTo(-6, 7); ctx.lineTo(0, 24); ctx.lineTo(6, 7); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#8a6a2a'; ctx.beginPath(); ctx.arc(0, 0, 4.4, 0, 6.29); ctx.fill();
    ctx.restore();
  } });
  for (const n of world.npcs) if (inView(n.x, n.y, 90)) ents.push({ y: n.y, fn: () =>
    drawPerson(n.x, n.y, n.face || 0, n.phase || 0, n.coat, n.scarf,
      dist(n.x, n.y, S.player.x, S.player.y) < 340 ? n.name : null, false) });
  for (const d of S.deer) if (inView(d.x, d.y, 120)) ents.push({ y: d.y, fn: () => drawDeer(d) });
  if (inView(S.fox.x, S.fox.y, 90)) ents.push({ y: S.fox.y, fn: drawFox });
  ents.push({ y: S.sled.y, fn: drawSled });
  if (!S.sled.mounted) ents.push({ y: S.player.y, fn: () =>
    drawPerson(S.player.x, S.player.y, S.player.face, S.player.moving ? S.player.walkPhase : 0, '#b0483a', '#e8c85a', null, true) });
  ents.sort((a, b) => a.y - b.y);
  for (const e of ents) e.fn();

  // Landmark name plates.
  for (const l of LANDMARKS) {
    if (!inView(l.x, l.y, 200)) continue;
    const d = dist(l.x, l.y, S.player.x, S.player.y);
    if (S.mode !== 'title' && d > 980) continue;
    ctx.font = '700 19px Georgia, serif';
    const wdt = ctx.measureText(l.name).width + 30;
    ctx.fillStyle = 'rgba(16,30,42,0.68)'; rr(l.x - wdt / 2, l.y - 196, wdt, 32, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(232,200,90,0.6)'; ctx.lineWidth = 1.4; ctx.stroke();
    text(l.name, l.x, l.y - 179, 19, '#ffe9b0', 'center', 700, 'Georgia, serif');
  }

  // Particles (world space).
  for (const p of S.particles) {
    ctx.globalAlpha = clamp(p.t / p.max, 0, 1) * 0.9;
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, 6.29); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Charting progress ring.
  if (S.charting) {
    const c = S.charting.cairn;
    ctx.strokeStyle = 'rgba(16,30,42,0.7)'; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.arc(c.x, c.y - 30, 34, 0, 6.29); ctx.stroke();
    ctx.strokeStyle = '#e8c85a';
    ctx.beginPath(); ctx.arc(c.x, c.y - 30, 34, -Math.PI / 2, -Math.PI / 2 + S.charting.t / 1.4 * 6.283); ctx.stroke();
    text('Charting...', c.x, c.y - 30, 15, '#ffe9b0', 'center', 800);
  }
  ctx.restore();

  // Birds cross the sky layer.
  ctx.strokeStyle = 'rgba(44,64,82,0.75)'; ctx.lineWidth = 2.6; ctx.lineCap = 'round';
  for (const b of S.birds) {
    const sx = W / 2 + (b.x - cam.x) * z, sy = H / 2 + (b.y - cam.y) * z;
    if (sx < -40 || sx > W + 40 || sy < -40 || sy > H + 40) continue;
    const flap = Math.sin(S.time * 7 + b.ph) * 7;
    ctx.beginPath();
    ctx.moveTo(sx - 13, sy - flap); ctx.quadraticCurveTo(sx - 4, sy + 3, sx, sy);
    ctx.quadraticCurveTo(sx + 4, sy + 3, sx + 13, sy - flap);
    ctx.stroke();
  }

  // Dusk / night wash, lamp glow, aurora.
  const dark = darkness();
  if (dark > 0.05) {
    ctx.fillStyle = 'rgba(14,26,58,' + dark + ')'; ctx.fillRect(0, 0, W, H);
    if (dark > 0.3) {
      // Aurora ribbons.
      for (let band = 0; band < 3; band++) {
        ctx.beginPath();
        for (let x = 0; x <= W; x += 32) {
          const y = 118 + band * 52 + Math.sin(x * 0.006 + S.time * 0.35 + band * 1.7) * 34 + Math.sin(x * 0.017 - S.time * 0.5) * 10;
          x ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.strokeStyle = ['rgba(110,255,196,0.36)', 'rgba(130,200,255,0.27)', 'rgba(196,140,255,0.2)'][band];
        ctx.lineWidth = 30 - band * 6; ctx.lineCap = 'round'; ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      const sr = rng(99);
      for (let i = 0; i < 130; i++) ctx.fillRect(sr() * W, sr() * H * 0.55, 2, 2);
    }
    // Warm glows around fires and the player.
    const glow = (x, y, r, color) => {
      const sx = W / 2 + (x - cam.x) * z, sy = H / 2 + (y - cam.y) * z;
      if (sx < -r || sx > W + r || sy < -r || sy > H + r) return;
      const gr = ctx.createRadialGradient(sx, sy, 4, sx, sy, r);
      gr.addColorStop(0, color); gr.addColorStop(1, 'rgba(255,180,80,0)');
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(sx, sy, r, 0, 6.29); ctx.fill();
    };
    for (const f of world.campfires) glow(f.x, f.y - 14, 190, 'rgba(255,176,84,0.34)');
    glow(S.player.x, S.player.y - 20, 165, 'rgba(255,205,120,0.20)');
  }
  // Low-warmth vignette.
  if (S.mode === 'play' && S.warmth < 32) {
    const gr = ctx.createRadialGradient(W / 2, H / 2, H * 0.34, W / 2, H / 2, H * 0.78);
    gr.addColorStop(0, 'rgba(160,210,240,0)');
    gr.addColorStop(1, 'rgba(160,210,240,' + (0.5 - S.warmth / 64) + ')');
    ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  }
  // Snowfall foreground.
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  for (const f of S.snow) { ctx.beginPath(); ctx.arc(f.x, f.y, f.s, 0, 6.29); ctx.fill(); }
}

function bar(x, y, w, label, value, color) {
  text(label, x, y, 13, '#cfe0ea', 'left', 700);
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; rr(x + 62, y - 7, w, 14, 7); ctx.fill();
  ctx.fillStyle = color; rr(x + 62, y - 7, Math.max(0, w * value / 100), 14, 7); ctx.fill();
  text(Math.round(value) + '', x + 70 + w, y, 13, '#fff', 'left', 700);
}
function drawMinimap() {
  const mx = W - 252, my = 18, mw = 234, mh = 159;
  panel(mx - 8, my - 8, mw + 16, mh + 40, 0.82);
  ctx.save(); rr(mx, my, mw, mh, 8); ctx.clip();
  ctx.drawImage(ground, mx, my, mw, mh);
  ctx.fillStyle = 'rgba(240,236,220,0.22)'; ctx.fillRect(mx, my, mw, mh);
  const px = (x) => mx + x / WORLD.w * mw, py = (y) => my + y / WORLD.h * mh;
  ctx.strokeStyle = 'rgba(150,120,80,0.9)'; ctx.lineWidth = 2.4;
  for (const [a, b] of EDGES) { ctx.beginPath(); ctx.moveTo(px(node(a).x), py(node(a).y)); ctx.lineTo(px(node(b).x), py(node(b).y)); ctx.stroke(); }
  if (S.route.length > 1) {
    ctx.strokeStyle = '#d6a42c'; ctx.lineWidth = 3; ctx.setLineDash([5, 5]);
    ctx.beginPath(); S.route.forEach((pt, i) => i ? ctx.lineTo(px(pt.x), py(pt.y)) : ctx.moveTo(px(pt.x), py(pt.y))); ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const l of LANDMARKS) {
    const c = cairns.find((k) => k.id === l.id);
    ctx.fillStyle = l.id === 'village' ? '#fff' : c && c.charted ? '#e8c85a' : '#b0483a';
    ctx.beginPath(); ctx.arc(px(l.x), py(l.y), l.id === 'village' ? 4.6 : 5.2, 0, 6.29); ctx.fill();
    ctx.strokeStyle = 'rgba(16,30,42,0.8)'; ctx.lineWidth = 1.4; ctx.stroke();
  }
  for (const pin of world.pins) if (!pin.taken) {
    ctx.fillStyle = 'rgba(232,200,90,0.95)';
    ctx.beginPath(); ctx.arc(px(pin.x), py(pin.y), 2.2, 0, 6.29); ctx.fill();
  }
  // Sled and player arrow.
  ctx.fillStyle = '#3a6e7a'; ctx.fillRect(px(S.sled.x) - 3.4, py(S.sled.y) - 3.4, 6.8, 6.8);
  ctx.save(); ctx.translate(px(S.player.x), py(S.player.y)); ctx.rotate(S.player.face);
  ctx.fillStyle = '#d63c2a';
  ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-7, -6.4); ctx.lineTo(-4, 0); ctx.lineTo(-7, 6.4); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.restore();
  ctx.restore();
  text('FROSTLINE VALLEY', mx + 2, my + mh + 15, 13, '#ffe9b0', 'left', 800);
  text('M - atlas', mx + mw, my + mh + 15, 13, '#cfe0ea', 'right', 600);
}
function drawHUD() {
  S.buttons = [];
  // Quest card.
  panel(18, 18, 372, 168, 0.9);
  text('THE FROSTLINE ATLAS', 38, 42, 17, '#ffe9b0', 'left', 800, 'Georgia, serif');
  const obj = S.objective || currentObjective();
  const dObj = Math.round(dist(S.player.x, S.player.y, obj.x, obj.y) / 10);
  text('Next: ' + obj.label + '  (' + dObj + ' m)', 38, 68, 15.5, '#fff', 'left', 700);
  taskLines().forEach((t, i) => {
    const y = 94 + i * 19;
    ctx.strokeStyle = t.done ? '#7ee8c4' : 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2;
    ctx.strokeRect(40, y - 7, 13, 13);
    if (t.done) {
      ctx.beginPath(); ctx.moveTo(42, y); ctx.lineTo(46, y + 4.6); ctx.lineTo(53, y - 5); ctx.stroke();
    }
    text(t.text, 62, y, 14.5, t.done ? '#9fd8c4' : '#e8f0f4', 'left', t.done ? 600 : 650);
  });
  // Compass.
  const cx = W / 2;
  panel(cx - 150, 16, 300, 40, 0.72);
  const dirs = [['N', -Math.PI / 2], ['E', 0], ['S', Math.PI / 2], ['W', Math.PI]];
  for (const [label, a] of dirs) {
    let rel = a - S.player.face;
    while (rel > Math.PI) rel -= 6.283; while (rel < -Math.PI) rel += 6.283;
    const x = cx + rel / Math.PI * 132;
    if (x > cx - 140 && x < cx + 140) text(label, x, 36, label === 'N' ? 19 : 16, label === 'N' ? '#ff9a7a' : '#e8f0f4', 'center', 800);
  }
  ctx.fillStyle = '#e8c85a';
  ctx.beginPath(); ctx.moveTo(cx, 20); ctx.lineTo(cx - 6, 30); ctx.lineTo(cx + 6, 30); ctx.closePath(); ctx.fill();
  // Objective diamond on compass.
  let rel = Math.atan2(obj.y - S.player.y, obj.x - S.player.x) - S.player.face;
  while (rel > Math.PI) rel -= 6.283; while (rel < -Math.PI) rel += 6.283;
  const ox = clamp(cx + rel / Math.PI * 132, cx - 140, cx + 140);
  ctx.save(); ctx.translate(ox, 36); ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#e8c85a'; ctx.fillRect(-5, -5, 10, 10); ctx.restore();

  drawMinimap();

  // Vitals.
  panel(18, H - 128, 330, 110, 0.92);
  text(S.sled.mounted ? 'ICE-SLED - ' + Math.round(Math.abs(S.sled.speed) / 10) + ' m/s' : 'ON FOOT - Sanna the cartographer',
    38, H - 104, 15, '#ffe9b0', 'left', 800);
  bar(38, H - 76, 168, 'Health', S.health, '#e86a5a');
  bar(38, H - 50, 168, 'Warmth', S.warmth, '#f0a84a');
  bar(38, H - 24, 168, 'Stamina', S.stamina, '#7ee8c4');
  // Counters.
  panel(W - 252, H - 106, 234, 88, 0.92);
  text('Cairns charted  ' + S.charted + ' / 6', W - 232, H - 80, 16, '#fff', 'left', 750);
  text('Brass pins  ' + S.pins + ' / 18', W - 232, H - 54, 16, '#ffe9b0', 'left', 750);
  const phase = darkness() > 0.34 ? 'Night - aurora' : S.dayT > 0.44 ? 'Dusk' : 'Day';
  text(phase + '  -  ' + fmtTime(S.playSeconds), W - 232, H - 28, 14.5, '#cfe0ea', 'left', 650);

  // Prompt / toast / banner.
  if (S.prompt && S.mode === 'play') {
    ctx.font = '700 17px "Segoe UI", system-ui, sans-serif';
    const wdt = ctx.measureText(S.prompt).width + 42;
    panel(W / 2 - wdt / 2, H - 76, wdt, 42, 0.88);
    text(S.prompt, W / 2, H - 55, 17, '#ffe9b0', 'center', 750);
  }
  if (S.toast) {
    ctx.font = '650 16.5px "Segoe UI", system-ui, sans-serif';
    const wdt = Math.min(880, ctx.measureText(S.toast.text).width + 44);
    panel(W / 2 - wdt / 2, H - 128, wdt, 40, 0.86);
    text(S.toast.text, W / 2, H - 108, 16.5, '#fff', 'center', 650);
  }
  if (S.banner) {
    const a = clamp(S.banner.t / 0.8, 0, 1);
    ctx.globalAlpha = a;
    panel(W / 2 - 370, 216, 740, 86, 0.88);
    text(S.banner.title, W / 2, 246, 29, '#ffe9b0', 'center', 800, 'Georgia, serif');
    text(S.banner.sub, W / 2, 278, 16, '#e8f0f4', 'center', 600);
    ctx.globalAlpha = 1;
  }
}
function button(x, y, w, h, label, fn, primary) {
  const hover = S.mouse.x >= x && S.mouse.x <= x + w && S.mouse.y >= y && S.mouse.y <= y + h;
  ctx.fillStyle = primary ? (hover ? '#c9543f' : '#b0483a') : hover ? 'rgba(70,110,140,0.95)' : 'rgba(24,44,62,0.92)';
  rr(x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(232,200,90,0.75)'; ctx.lineWidth = 1.8; ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 1, 19, '#fff', 'center', 750);
  S.buttons.push({ x, y, w, h, fn });
}
function overlayPanel(w, h) {
  ctx.fillStyle = 'rgba(8,18,30,0.55)'; ctx.fillRect(0, 0, W, H);
  panel(W / 2 - w / 2, H / 2 - h / 2, w, h, 0.94);
  return [W / 2 - w / 2, H / 2 - h / 2];
}
function drawTitle() {
  S.buttons = [];
  ctx.fillStyle = 'rgba(10,24,40,0.34)'; ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 470, 92, 940, 560, 0.86);
  text('FROSTLINE ATLAS', W / 2, 168, 66, '#ffe9b0', 'center', 800, 'Georgia, serif');
  text('Chart a frozen valley that refuses to hold still', W / 2, 220, 22, '#cfe0ea', 'center', 600, 'Georgia, serif');
  const lines = [
    'You are Sanna, map-maker in the red coat. Elder Marit needs a true atlas:',
    'cross one open valley on foot and by ice-sled, talk to its people, and',
    'chart the six survey cairns - observatory, mammoth arch, the sunken bell,',
    'glassfall cliffs, aurora stones and the old ferry wreck.',
  ];
  lines.forEach((l, i) => text(l, W / 2, 268 + i * 29, 18.5, '#e8f0f4', 'center', 550));
  // Feature chips.
  const chips = ['5600 x 3800 open world', 'Walk + ice-sled', '7 landmarks', 'Atlas map (M)', 'Day, dusk & aurora'];
  let chipX = W / 2 - 420;
  ctx.font = '700 14.5px "Segoe UI", system-ui, sans-serif';
  for (const c of chips) {
    const wdt = ctx.measureText(c).width + 26;
    ctx.fillStyle = 'rgba(232,200,90,0.16)'; rr(chipX, 402, wdt, 32, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(232,200,90,0.55)'; ctx.lineWidth = 1.2; ctx.stroke();
    text(c, chipX + wdt / 2, 419, 14.5, '#ffe9b0', 'center', 700);
    chipX += wdt + 12;
  }
  button(W / 2 - 300, 472, 280, 58, hasSave ? 'New atlas' : 'Begin the survey', () => startGame(false), true);
  if (hasSave) button(W / 2 + 20, 472, 280, 58, 'Continue atlas', () => startGame(true), false);
  else button(W / 2 + 20, 472, 280, 58, 'How to play (H)', () => { S.returnTo = 'title'; S.mode = 'help'; }, false);
  text('WASD / arrows move - E talk & sail - hold F chart - M atlas - J journal - P pause',
    W / 2, 572, 16, '#cfe0ea', 'center', 600);
  text('Click the world to set a route marker. Mind pale thin ice; campfires restore warmth.',
    W / 2, 602, 16, '#9fb8c8', 'center', 550);
}
function drawHelp() {
  S.buttons = [];
  const [x, y] = overlayPanel(880, 620);
  text('How to play', W / 2, y + 52, 38, '#ffe9b0', 'center', 800, 'Georgia, serif');
  const rows = [
    ['W A S D / arrows', 'Walk. On the sled: W sail, S brake, A/D steer'],
    ['SHIFT', 'Sprint (stamina)'],
    ['E', 'Talk, read signposts, mount / leave the ice-sled'],
    ['Hold F', 'Chart a survey cairn when standing beside it'],
    ['Mouse click', 'Set a gold route marker (C clears it); click Sanna to interact'],
    ['M / J', 'Atlas map / field journal'],
    ['P or Esc', 'Pause'], ['H', 'This help'], ['N', 'Sound on / off'],
  ];
  rows.forEach(([k2, v], i) => {
    text(k2, x + 70, y + 116 + i * 40, 17.5, '#ffe9b0', 'left', 800);
    text(v, x + 300, y + 116 + i * 40, 17, '#e8f0f4', 'left', 550);
  });
  text('The task: speak with Elder Marit, chart all six cairns in any order,', W / 2, y + 502, 17.5, '#cfe0ea', 'center', 600);
  text('gather brass pins, keep warm by campfires, and bring the atlas home.', W / 2, y + 530, 17.5, '#cfe0ea', 'center', 600);
  button(W / 2 - 130, y + 552, 260, 48, 'Back', () => { S.mode = S.returnTo === 'title' ? 'title' : 'play'; }, true);
}
function drawPause() {
  S.buttons = [];
  const [x, y] = overlayPanel(560, 470);
  text('Paused', W / 2, y + 58, 40, '#ffe9b0', 'center', 800, 'Georgia, serif');
  text('The valley holds its breath.', W / 2, y + 102, 17, '#cfe0ea', 'center', 550);
  button(W / 2 - 170, y + 142, 340, 54, 'Keep exploring', () => { S.mode = 'play'; }, true);
  button(W / 2 - 170, y + 212, 340, 54, 'Atlas map (M)', () => { S.mode = 'map'; }, false);
  button(W / 2 - 170, y + 282, 340, 54, 'Field journal (J)', () => { S.mode = 'journal'; }, false);
  button(W / 2 - 170, y + 352, 340, 54, 'Save & title', () => { save(); S.mode = 'title'; }, false);
}
function drawDialog() {
  const d = S.dialog;
  if (!d) return;
  S.buttons = [];
  panel(190, H - 196, W - 380, 158, 0.94);
  // Portrait medallion.
  ctx.fillStyle = d.npc.coat; ctx.beginPath(); ctx.arc(282, H - 118, 46, 0, 6.29); ctx.fill();
  ctx.strokeStyle = '#e8c85a'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#eec39a'; ctx.beginPath(); ctx.arc(282, H - 130, 24, 0, 6.29); ctx.fill();
  ctx.fillStyle = d.npc.scarf; ctx.beginPath(); ctx.arc(282, H - 140, 25, Math.PI, 0); ctx.fill();
  ctx.fillRect(256, H - 143, 52, 9);
  ctx.fillStyle = '#2c2118';
  ctx.beginPath(); ctx.arc(274, H - 128, 2.6, 0, 6.29); ctx.fill();
  ctx.beginPath(); ctx.arc(291, H - 128, 2.6, 0, 6.29); ctx.fill();
  text(d.npc.name, 352, H - 162, 22, '#ffe9b0', 'left', 800, 'Georgia, serif');
  text(d.npc.role, 352, H - 134, 15, '#9fb8c8', 'left', 600);
  // Wrap the line.
  const words = d.lines[d.i].split(' ');
  const wrapped = []; let cur = '';
  ctx.font = '550 19px "Segoe UI", system-ui, sans-serif';
  for (const w of words) {
    if (ctx.measureText(cur + ' ' + w).width > 660 && cur) { wrapped.push(cur); cur = w; }
    else cur = cur ? cur + ' ' + w : w;
  }
  if (cur) wrapped.push(cur);
  wrapped.slice(0, 3).forEach((l, i) => text(l, 352, H - 98 + i * 27, 19, '#fff', 'left', 550));
  text((d.i + 1) + ' / ' + d.lines.length + '   -   E or click to continue', W - 222, H - 58, 14.5, '#9fb8c8', 'right', 650);
}
function drawJournal() {
  S.buttons = [];
  const [x, y] = overlayPanel(920, 640);
  text('Field Journal', W / 2, y + 50, 38, '#ffe9b0', 'center', 800, 'Georgia, serif');
  text('Cairns ' + S.charted + '/6   -   Brass pins ' + S.pins + '/18   -   Time ' + fmtTime(S.playSeconds) +
    '   -   Sled distance ' + Math.round(S.sledDistance / 10) + ' m', W / 2, y + 92, 16.5, '#cfe0ea', 'center', 650);
  cairns.forEach((c, i) => {
    const yy = y + 140 + i * 62;
    ctx.fillStyle = c.charted ? '#e8c85a' : 'rgba(255,255,255,0.22)';
    ctx.beginPath(); ctx.arc(x + 66, yy, 13, 0, 6.29); ctx.fill();
    text(c.charted ? 'OK' : '?', x + 66, yy + 1, 12, '#20303e', 'center', 900);
    text(c.name, x + 96, yy - 12, 19, c.charted ? '#ffe9b0' : '#8fa8b8', 'left', 750, 'Georgia, serif');
    text(c.charted ? c.lore : 'Not yet charted. The gold route knows the way.',
      x + 96, yy + 15, 14.5, '#cfe0ea', 'left', 550);
  });
  button(W / 2 - 130, y + 576, 260, 46, 'Close (J)', () => { S.mode = 'play'; }, true);
}
function drawWin() {
  S.buttons = [];
  const [x, y] = overlayPanel(860, 560);
  text('THE ATLAS IS TRUE', W / 2, y + 76, 46, '#ffe9b0', 'center', 800, 'Georgia, serif');
  text('Six cairns charted, one valley persuaded to hold still.', W / 2, y + 126, 19, '#cfe0ea', 'center', 600);
  const stats = [
    ['Survey time', fmtTime(S.playSeconds)],
    ['Cairns charted', S.charted + ' / 6'],
    ['Brass survey pins', S.pins + ' / 18'],
    ['Ice-sled distance', Math.round(S.sledDistance / 10) + ' m'],
    ['Cartographer', 'Sanna of the red coat'],
  ];
  stats.forEach(([k2, v], i) => {
    text(k2, W / 2 - 240, y + 188 + i * 44, 18, '#9fb8c8', 'left', 650);
    text(v, W / 2 + 240, y + 188 + i * 44, 19, '#fff', 'right', 800);
  });
  text('Ternwick owes you a winter of soup.', W / 2, y + 428, 18, '#ffe9b0', 'center', 650, 'Georgia, serif');
  button(W / 2 - 330, y + 462, 310, 54, 'Keep exploring', () => { S.mode = 'play'; }, true);
  button(W / 2 + 20, y + 462, 310, 54, 'Title', () => { S.mode = 'title'; }, false);
}

function drawAtlas() {
  S.buttons = [];
  ctx.fillStyle = 'rgba(8,18,30,0.62)'; ctx.fillRect(0, 0, W, H);
  const x = 56, y = 44, w = W - 112, h = H - 88;
  // Parchment sheet.
  ctx.fillStyle = '#efe3c2'; rr(x, y, w, h, 16); ctx.fill();
  ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 3; ctx.stroke();
  ctx.strokeStyle = 'rgba(138,106,68,0.55)'; ctx.lineWidth = 1.6;
  rr(x + 12, y + 12, w - 24, h - 24, 12); ctx.stroke();
  text('THE FROSTLINE ATLAS', W / 2, y + 40, 34, '#4a3628', 'center', 800, 'Georgia, serif');
  text('Surveyed by Sanna of the red coat - cairns ' + S.charted + '/6 - brass pins ' + S.pins + '/18',
    W / 2, y + 72, 16, '#7a5c42', 'center', 650);
  const mx = x + 44, my = y + 96, mw = w - 88, mh = h - 196;
  const px0 = (wx) => mx + wx / WORLD.w * mw, py0 = (wy) => my + wy / WORLD.h * mh;
  ctx.save(); rr(mx, my, mw, mh, 10); ctx.clip();
  ctx.drawImage(ground, mx, my, mw, mh);
  ctx.fillStyle = 'rgba(239,227,194,0.16)'; ctx.fillRect(mx, my, mw, mh);
  ctx.fillStyle = 'rgba(46,93,76,0.5)';
  for (const t of world.trees) ctx.fillRect(px0(t.x), py0(t.y), 3.2, 3.2);
  const px = (wx) => mx + wx / WORLD.w * mw, py = (wy) => my + wy / WORLD.h * mh;
  // Fog over unexplored cells.
  ctx.fillStyle = 'rgba(74,64,52,0.42)';
  const cw = mw / (WORLD.w / 200), ch = mh / (WORLD.h / 200);
  for (let gx = 0; gx < WORLD.w / 200; gx++) for (let gy = 0; gy < WORLD.h / 200; gy++)
    if (!S.explored.has(gx + ':' + gy)) ctx.fillRect(mx + gx * cw, my + gy * ch, cw + 1, ch + 1);
  // Roads and the gold route.
  ctx.strokeStyle = 'rgba(122,92,66,0.95)'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
  for (const [a, b] of EDGES) { ctx.beginPath(); ctx.moveTo(px(node(a).x), py(node(a).y)); ctx.lineTo(px(node(b).x), py(node(b).y)); ctx.stroke(); }
  if (S.route.length > 1) {
    ctx.strokeStyle = '#c9543f'; ctx.lineWidth = 4.4; ctx.setLineDash([9, 8]);
    ctx.lineDashOffset = -S.time * 30;
    ctx.beginPath(); S.route.forEach((pt, i) => i ? ctx.lineTo(px(pt.x), py(pt.y)) : ctx.moveTo(px(pt.x), py(pt.y))); ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const pin of world.pins) if (!pin.taken) {
    ctx.fillStyle = '#c9962c'; ctx.beginPath(); ctx.arc(px(pin.x), py(pin.y), 3.4, 0, 6.29); ctx.fill();
  }
  for (const f of world.campfires) {
    ctx.fillStyle = '#e07a2e'; ctx.beginPath(); ctx.arc(px(f.x), py(f.y), 4.6, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.4; ctx.stroke();
  }
  // Landmark markers with names.
  for (const l of LANDMARKS) {
    const c = cairns.find((k) => k.id === l.id);
    const lx = px(l.x), ly = py(l.y);
    ctx.fillStyle = l.id === 'village' ? '#4a6e7d' : c.charted ? '#c9962c' : '#b0483a';
    ctx.beginPath(); ctx.arc(lx, ly, 10, 0, 6.29); ctx.fill();
    ctx.strokeStyle = '#fff8e8'; ctx.lineWidth = 2.6; ctx.stroke();
    text(l.id === 'village' ? 'H' : c.charted ? 'OK' : '?', lx, ly + 1, 10.5, '#fff', 'center', 900);
    ctx.font = '700 16.5px Georgia, serif';
    const wdt = ctx.measureText(l.name).width + 18;
    const labelY = ly - 30 < my + 16 ? ly + 30 : ly - 30;
    ctx.fillStyle = 'rgba(255,248,232,0.92)'; rr(lx - wdt / 2, labelY - 14, wdt, 28, 14); ctx.fill();
    ctx.strokeStyle = 'rgba(138,106,68,0.7)'; ctx.lineWidth = 1.4; ctx.stroke();
    text(l.name, lx, labelY + 1, 16.5, '#4a3628', 'center', 700, 'Georgia, serif');
  }
  // Sled, waypoint, player.
  ctx.fillStyle = '#3a6e7a'; ctx.fillRect(px(S.sled.x) - 5, py(S.sled.y) - 5, 10, 10);
  if (S.waypoint) {
    ctx.strokeStyle = '#b0483a'; ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(px(S.waypoint.x) - 9, py(S.waypoint.y) - 9); ctx.lineTo(px(S.waypoint.x) + 9, py(S.waypoint.y) + 9);
    ctx.moveTo(px(S.waypoint.x) + 9, py(S.waypoint.y) - 9); ctx.lineTo(px(S.waypoint.x) - 9, py(S.waypoint.y) + 9);
    ctx.stroke();
  }
  ctx.save(); ctx.translate(px(S.player.x), py(S.player.y)); ctx.rotate(S.player.face);
  ctx.fillStyle = '#d63c2a';
  ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-8, -7); ctx.lineTo(-5, 0); ctx.lineTo(-8, 7); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke();
  ctx.restore();
  text('YOU ARE HERE', px(S.player.x), py(S.player.y) + 26, 12.5, '#b0483a', 'center', 900);
  // Compass rose.
  const rx = mx + mw - 58, ry = my + 58;
  ctx.strokeStyle = '#7a5c42'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(rx, ry, 40, 0, 6.29); ctx.stroke();
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4, r = i % 2 ? 22 : 38;
    ctx.fillStyle = i === 6 ? '#b0483a' : '#7a5c42';
    ctx.beginPath();
    ctx.moveTo(rx + Math.cos(a) * r, ry + Math.sin(a) * r);
    ctx.lineTo(rx + Math.cos(a + 0.32) * 9, ry + Math.sin(a + 0.32) * 9);
    ctx.lineTo(rx + Math.cos(a - 0.32) * 9, ry + Math.sin(a - 0.32) * 9);
    ctx.closePath(); ctx.fill();
  }
  text('N', rx, ry - 52, 17, '#b0483a', 'center', 900, 'Georgia, serif');
  ctx.restore();
  // Legend.
  const ly2 = y + h - 62;
  const legend = [
    ['#b0483a', 'cairn to chart'], ['#c9962c', 'charted / brass pin'],
    ['#e07a2e', 'campfire'], ['#3a6e7a', 'ice-sled'], ['#d63c2a', 'you'],
  ];
  let lx2 = x + 60;
  ctx.font = '650 15px "Segoe UI", system-ui, sans-serif';
  for (const [color, label] of legend) {
    ctx.fillStyle = color; ctx.beginPath(); ctx.arc(lx2 + 7, ly2, 7, 0, 6.29); ctx.fill();
    text(label, lx2 + 20, ly2, 15, '#4a3628', 'left', 650);
    lx2 += ctx.measureText(label).width + 58;
  }
  text('Red dashes: your route   -   M or Esc to close', W / 2, y + h - 26, 15, '#7a5c42', 'center', 650);
}

// ---------------------------------------------------------- shot setups
// ?shot=cover|atlas|sled|night poses the real game for screenshots:
// same code, same renderer, a composed moment of play.
function setupShot(name) {
  S.mode = 'play';
  S.talkedElder = true;
  const exploreAll = () => {
    for (let gx = 0; gx < WORLD.w / 200; gx++) for (let gy = 0; gy < WORLD.h / 200; gy++)
      S.explored.add(gx + ':' + gy);
  };
  if (name === 'cover') {
    S.dayT = 0.36; S.charted = 1; cairns[0].charted = true; S.pins = 4;
    world.pins.slice(0, 4).forEach((p) => { p.taken = true; });
    S.player.x = 952; S.player.y = 3048; S.player.face = -0.55; S.player.walkPhase = 2.2; S.player.moving = true;
    S.sled.x = 742; S.sled.y = 3186; S.sled.angle = -0.5;
    world.npcs[0].x = 858; world.npcs[0].y = 2888; world.npcs[0].home = [858, 2888];
    world.npcs[2].x = 1176; world.npcs[2].y = 2972; world.npcs[2].home = [1176, 2972];
    S.cam.x = 1006; S.cam.y = 2952; S.cam.zoom = 1.04;
    S.objective = currentObjective(); S.route = roadRoute(S.player, S.objective);
    banner('Ternwick Village', 'Chart the six cairns. Nearest: ' + S.objective.label + '.');
  } else if (name === 'atlas') {
    exploreAll();
    S.dayT = 0.36; S.charted = 3;
    cairns.slice(0, 3).forEach((c) => { c.charted = true; });
    S.pins = 9; world.pins.slice(0, 9).forEach((p) => { p.taken = true; });
    S.rodeSled = true;
    S.player.x = 2500; S.player.y = 2050; S.player.face = 0.2;
    S.sled.x = 2430; S.sled.y = 2130; S.sled.angle = 0.2;
    S.cam.x = 2500; S.cam.y = 2050;
    S.objective = currentObjective(); S.route = roadRoute(S.player, S.objective);
    S.mode = 'map';
  } else if (name === 'sled') {
    S.dayT = 0.4; S.charted = 2;
    cairns[0].charted = true; cairns[1].charted = true;
    S.pins = 7; world.pins.slice(0, 7).forEach((p) => { p.taken = true; });
    S.rodeSled = true; S.sled.mounted = true; S.sled.upgraded = true; S.smithUpgraded = true;
    S.sled.x = 2580; S.sled.y = 2090; S.sled.angle = -0.16; S.sled.speed = 330;
    S.player.x = S.sled.x; S.player.y = S.sled.y; S.player.face = S.sled.angle;
    S.cam.x = 2780; S.cam.y = 2030; S.cam.zoom = 0.94;
    S.objective = currentObjective(); S.route = roadRoute(S.player, S.objective);
    banner('Across the frozen lake', 'The Sunken Bell rings under the ice ahead.');
  } else if (name === 'night') {
    exploreAll();
    S.dayT = 0.74; S.charted = 5;
    cairns.slice(0, 5).forEach((c) => { c.charted = true; });
    S.pins = 14; world.pins.slice(0, 14).forEach((p) => { p.taken = true; });
    S.rodeSled = true;
    S.player.x = 4836; S.player.y = 2646; S.player.face = -1.2; S.player.walkPhase = 1.4; S.player.moving = true;
    S.sled.x = 4660; S.sled.y = 2752; S.sled.angle = 0.5;
    world.npcs[3].x = 4762; world.npcs[3].y = 2568; world.npcs[3].home = [4762, 2568];
    S.cam.x = 4866; S.cam.y = 2612; S.cam.zoom = 1.06;
    S.objective = currentObjective(); S.route = roadRoute(S.player, S.objective);
    banner('Aurora Stone Circle', 'Nine stones, and the sky rehearses here first.');
  }
  S.playSeconds = 754;
}
if (SHOT) setupShot(SHOT);

// ------------------------------------------------------------------ loop
let lastTs = performance.now();
function frame(ts) {
  const dt = clamp((ts - lastTs) / 1000, 0, 0.05);
  lastTs = ts;
  update(dt);
  drawWorld();
  if (S.mode === 'title') drawTitle();
  else if (S.mode === 'map') { drawHUD(); drawAtlas(); }
  else if (S.mode === 'journal') { drawHUD(); drawJournal(); }
  else if (S.mode === 'help') { if (S.returnTo !== 'title') drawHUD(); drawHelp(); }
  else if (S.mode === 'pause') { drawHUD(); drawPause(); }
  else if (S.mode === 'dialog') { drawHUD(); drawDialog(); }
  else if (S.mode === 'win') { drawHUD(); drawWin(); }
  else drawHUD();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
say('Frostline Atlas. Press Enter to begin the survey.');

// Test hook: lets a headless browser drive real input and read state.
window.__frost = { S, cairns, world, startGame, interact, nearestInteract, currentObjective, setupShot };
