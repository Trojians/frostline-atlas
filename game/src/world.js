// Frostline Atlas - world data and seeded generation.
// One continuous valley, 5600 x 3800 world units: a village in the
// south-west, pine forest and an observatory hill in the west, a frozen
// lake at the centre, mammoth ribs and glass cliffs in the north-east,
// an aurora stone circle and a wrecked ferry in the east and south.
// Everything is generated from a fixed seed, so the valley is the same
// for every player and every screenshot.

export const WORLD = { w: 5600, h: 3800 };

// Deterministic RNG (mulberry32) so generation never drifts.
export function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const LAKE = { x: 3350, y: 1950, rx: 1420, ry: 820 };

// Landmarks double as survey-cairn sites (all but the village).
export const LANDMARKS = [
  { id: 'village', name: 'Ternwick Village', x: 920, y: 2920, cairn: false,
    lore: 'Ternwick: forty roofs, one well, and a sled dock that never quite freezes shut.' },
  { id: 'observatory', name: 'Splitpine Observatory', x: 1420, y: 1080, cairn: true,
    lore: 'Splitpine Observatory. The dome still turns; the astronomer left only star charts and soup recipes.' },
  { id: 'mammoth', name: 'Mammoth Rib Arch', x: 2720, y: 760, cairn: true,
    lore: 'Mammoth Rib Arch. A whole ribcage the size of a barn, humming faintly when the wind is north.' },
  { id: 'bell', name: 'The Sunken Bell', x: 3350, y: 1950, cairn: true,
    lore: 'The Sunken Bell. It fell through the ice a century ago and rings, very softly, under your boots.' },
  { id: 'glassfall', name: 'Glassfall Cliffs', x: 4720, y: 920, cairn: true,
    lore: 'Glassfall Cliffs. A waterfall that froze mid-leap; the valley keeps it as a mirror for the aurora.' },
  { id: 'shrine', name: 'Aurora Stone Circle', x: 4920, y: 2580, cairn: true,
    lore: 'Aurora Stone Circle. Nine standing stones. On clear nights the sky rehearses here first.' },
  { id: 'ferry', name: 'Old Ferry Wreck', x: 3620, y: 3080, cairn: true,
    lore: 'The Old Ferry Wreck. She carried carts across the lake until the winter the lake decided to stay.' },
];

// Road graph: landmarks plus junctions. Edges are the packed-snow
// routes drawn on the ground, the minimap and the atlas.
export const NODES = [
  ...LANDMARKS.map((l) => ({ id: l.id, x: l.x, y: l.y })),
  { id: 'j-west', x: 1150, y: 2000 },
  { id: 'j-lakewest', x: 2050, y: 2150 },
  { id: 'j-north', x: 2050, y: 880 },
  { id: 'j-lakeeast', x: 4650, y: 1850 },
  { id: 'j-south', x: 2300, y: 3150 },
];
export const EDGES = [
  ['village', 'j-west'], ['j-west', 'observatory'], ['observatory', 'j-north'],
  ['j-north', 'mammoth'], ['mammoth', 'glassfall'], ['glassfall', 'j-lakeeast'],
  ['j-lakeeast', 'shrine'], ['shrine', 'ferry'], ['ferry', 'j-south'],
  ['j-south', 'village'], ['j-west', 'j-lakewest'], ['j-lakewest', 'bell'],
  ['bell', 'j-lakeeast'], ['bell', 'ferry'], ['j-lakewest', 'j-north'],
  ['mammoth', 'bell'], ['j-south', 'j-lakewest'],
];

const nodeById = new Map(NODES.map((n) => [n.id, n]));
export function node(id) { return nodeById.get(id); }

// Shortest road route between two points (Dijkstra over the graph,
// entering/leaving at the nearest nodes). Returns world points.
export function roadRoute(from, to) {
  const near = (p) => NODES.reduce((b, n) =>
    (Math.hypot(n.x - p.x, n.y - p.y) < Math.hypot(b.x - p.x, b.y - p.y) ? n : b));
  const start = near(from), goal = near(to);
  const dist = new Map([[start.id, 0]]), prev = new Map(), done = new Set();
  const adj = new Map(NODES.map((n) => [n.id, []]));
  for (const [a, b] of EDGES) {
    const w = Math.hypot(node(a).x - node(b).x, node(a).y - node(b).y);
    adj.get(a).push([b, w]); adj.get(b).push([a, w]);
  }
  while (done.size < NODES.length) {
    let cur = null, best = Infinity;
    for (const [id, d] of dist) if (!done.has(id) && d < best) { best = d; cur = id; }
    if (cur === null) break;
    done.add(cur);
    if (cur === goal.id) break;
    for (const [nb, w] of adj.get(cur)) {
      const nd = best + w;
      if (nd < (dist.get(nb) ?? Infinity)) { dist.set(nb, nd); prev.set(nb, cur); }
    }
  }
  const ids = [goal.id];
  while (ids[0] !== start.id && prev.has(ids[0])) ids.unshift(prev.get(ids[0]));
  const pts = [{ x: from.x, y: from.y }, ...ids.map((id) => ({ x: node(id).x, y: node(id).y })), { x: to.x, y: to.y }];
  // Drop near-duplicate points so the dashed line stays clean.
  return pts.filter((p, i) => i === 0 || Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) > 40);
}

export function onLake(x, y) {
  const dx = (x - LAKE.x) / LAKE.rx, dy = (y - LAKE.y) / LAKE.ry;
  return dx * dx + dy * dy < 1;
}
export function lakeEdge(x, y) {
  const dx = (x - LAKE.x) / LAKE.rx, dy = (y - LAKE.y) / LAKE.ry;
  return Math.sqrt(dx * dx + dy * dy);
}

function distToSegment(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy || 1;
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
export function distToRoad(x, y) {
  let best = Infinity;
  for (const [a, b] of EDGES) {
    const d = distToSegment(x, y, node(a).x, node(a).y, node(b).x, node(b).y);
    if (d < best) best = d;
  }
  return best;
}

// ---- generated dressing -------------------------------------------------
export function generateWorld() {
  const rand = rng(20261224);
  const trees = [], rocks = [], drifts = [], tufts = [], cracks = [];
  const clearOf = (x, y, pad) =>
    distToRoad(x, y) > pad &&
    LANDMARKS.every((l) => Math.hypot(l.x - x, l.y - y) > 240) &&
    Math.hypot(920 - x, 2920 - y) > 430;

  // Pine forest: dense in the west and north-west, thinning east.
  for (let i = 0; i < 2600 && trees.length < 1150; i++) {
    const x = 120 + rand() * (WORLD.w - 240), y = 120 + rand() * (WORLD.h - 240);
    const density = 0.95 - (x / WORLD.w) * 0.55 - (y / WORLD.h) * 0.18;
    if (rand() > density || onLake(x, y) || !clearOf(x, y, 95)) continue;
    trees.push({ x, y, s: 0.75 + rand() * 0.85, hue: rand(), birch: rand() < 0.12 });
  }
  for (let i = 0; i < 700 && rocks.length < 300; i++) {
    const x = 100 + rand() * (WORLD.w - 200), y = 100 + rand() * (WORLD.h - 200);
    if (!clearOf(x, y, 70) || (onLake(x, y) && rand() < 0.8)) continue;
    rocks.push({ x, y, s: 0.5 + rand() * 1.3, rot: rand() * Math.PI * 2 });
  }
  for (let i = 0; i < 420; i++) {
    drifts.push({ x: rand() * WORLD.w, y: rand() * WORLD.h, rx: 60 + rand() * 190, ry: 16 + rand() * 42, rot: rand() * 0.7 - 0.35 });
  }
  for (let i = 0; i < 900; i++) {
    const x = rand() * WORLD.w, y = rand() * WORLD.h;
    if (!onLake(x, y)) tufts.push({ x, y, s: 0.6 + rand() });
  }
  // Ice cracks radiating across the frozen lake.
  for (let i = 0; i < 90; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand());
    let x = LAKE.x + Math.cos(a) * LAKE.rx * r * 0.96;
    let y = LAKE.y + Math.sin(a) * LAKE.ry * r * 0.96;
    const pts = [{ x, y }], dir = rand() * Math.PI * 2;
    const segs = 3 + (rand() * 5 | 0);
    for (let s = 0; s < segs; s++) {
      x += Math.cos(dir + (rand() - 0.5) * 1.1) * (60 + rand() * 130);
      y += Math.sin(dir + (rand() - 0.5) * 1.1) * (40 + rand() * 80);
      pts.push({ x, y });
    }
    cracks.push(pts);
  }

  // Village houses around a plaza, plus outlying cabins.
  const houses = [];
  const houseSpots = [
    [700, 2720], [860, 2680], [1040, 2700], [1180, 2800], [640, 2900],
    [1220, 2980], [720, 3100], [1080, 3140], [900, 3220], [560, 3040],
    [1300, 3120], [760, 2560], [1120, 2540], [2050, 3050], [4480, 2380],
    [1680, 1280], [2920, 980], [3980, 2920],
  ];
  houseSpots.forEach(([x, y], i) => houses.push({
    x, y, w: 118 + rand() * 46, h: 86 + rand() * 30,
    roof: ['#8a4a3a', '#5d6e7a', '#7a5a3d', '#94503f'][i % 4],
    wall: ['#c9a87c', '#b98f66', '#d3b48c', '#a87f5f'][i % 4],
    chimney: rand() < 0.8, seed: rand(),
  }));

  // Brass survey pins: the collectible thread through the valley.
  const pinSpots = [
    [1150, 2000], [1420, 1320], [2050, 880], [2400, 1500], [2720, 1010],
    [3050, 1950], [3350, 1620], [3680, 2280], [4300, 1950], [4720, 1180],
    [4920, 2320], [4650, 1850], [4200, 2720], [3620, 2820], [2900, 3150],
    [2300, 3150], [1600, 2620], [920, 2620],
  ];
  const pins = pinSpots.map(([x, y], i) => ({ id: i, x, y, taken: false }));

  const campfires = [
    { x: 806, y: 2996, name: 'Ternwick plaza fire' },
    { x: 2050, y: 2150, name: 'Lakewest fire' },
    { x: 2720, y: 960, name: 'Rib Arch fire' },
    { x: 4650, y: 1850, name: 'Lakeeast fire' },
    { x: 3620, y: 2920, name: 'Ferry fire' },
    { x: 1420, y: 1260, name: 'Observatory fire' },
    { x: 4920, y: 2746, name: 'Stone circle fire' },
  ];

  // Thin-ice patches: beautiful, treacherous, clearly marked by cracks.
  const thinIce = [
    { x: 2900, y: 1750, r: 210 }, { x: 3850, y: 2150, r: 240 },
    { x: 3350, y: 2450, r: 180 }, { x: 2550, y: 2200, r: 150 },
  ];

  const npcs = [
    { id: 'elder', name: 'Elder Marit', role: 'Keeper of the old atlas', x: 980, y: 2860, home: [980, 2860], coat: '#6b4a8a', scarf: '#e8c85a', wander: 60,
      lines: [
        'Sanna. You came back with your red coat and your brass pins. Good.',
        'The valley has moved since the old atlas was drawn. Rivers sulk, ice lies, roads forget.',
        'Chart the six survey cairns for me - observatory, rib arch, the bell, glassfall, stone circle, ferry.',
        'Take the ice-sled from the dock when your legs argue. Press M for your atlas, and mind the thin ice.',
        'Bring me a true map, and Ternwick will owe you a winter of soup.',
      ],
      doneLines: [
        'Six cairns, charted true. Look at that - the valley, holding still on paper at last.',
        'Ternwick owes you a winter of soup, cartographer. The atlas is yours to keep.',
      ] },
    { id: 'fisher', name: 'Piotr the Fisher', role: 'Ice fisher', x: 2180, y: 2280, home: [2180, 2280], coat: '#3a6e7a', scarf: '#e07a4a', wander: 90,
      lines: [
        'Mind where you step out there. Pale ice sings, dark ice bites.',
        'The bell under the lake? Rings when a storm is thinking about it. Or when you are.',
        'Find my brass survey pins while you wander - eighteen of them, dropped over one bad winter.',
      ] },
    { id: 'smith', name: 'Bera the Smith', role: 'Sledwright', x: 1080, y: 3000, home: [1080, 3000], coat: '#7a3d2e', scarf: '#7ab8a0', wander: 50,
      lines: [
        'That sled has one good runner and one opinionated one. Bring me three brass pins and I will true them both.',
        'On ice she flies. In deep snow, walk - she is a sail, not a plough.',
      ],
      upgradeLines: [
        'Three pins! True runners, waxed sail, new rope. She will cross the lake before your scarf settles.',
      ] },
    { id: 'keeper', name: 'Old Fen', role: 'Stone circle keeper', x: 4840, y: 2500, home: [4840, 2500], coat: '#4a5d3a', scarf: '#c8d8e8', wander: 70,
      lines: [
        'Nine stones, and the sky rehearses here first. Come back after dark, cartographer.',
        'Chart the cairn, then stand in the circle a moment. Maps should keep a little wonder in the margins.',
      ] },
  ];

  const signposts = [
    { x: 1150, y: 2060, text: 'North: Splitpine Observatory. East: the frozen lake. South: Ternwick.' },
    { x: 2110, y: 2090, text: 'Lakewest. Thin ice is pale and cracked. The bell is due east.' },
    { x: 3560, y: 3010, text: 'Old Ferry. She carried carts until the lake decided to stay.' },
    { x: 4660, y: 1790, text: 'Lakeeast. Glassfall north, stone circle south, soup in Ternwick far west.' },
  ];

  return { trees, rocks, drifts, tufts, cracks, houses, pins, campfires, thinIce, npcs, signposts };
}
