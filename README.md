# Frostline Atlas

[![make.fun](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000)
![rank](https://make.fun/badge/best-open-world-game-20261224-0000/Trojians/frostline-atlas/rank.svg)
![reward](https://make.fun/badge/best-open-world-game-20261224-0000/Trojians/frostline-atlas/reward.svg)
![license](https://img.shields.io/badge/license-MIT-blue)
![offline](https://img.shields.io/badge/offline-static%20files-success)

Entered in [Make the best open world game](https://make.fun/bounty/best-open-world-game-20261224-0000) on make.fun.

You are Sanna, a cartographer in a red coat, re-charting a frozen valley
that refuses to hold still. Cross one continuous open world
(5600 x 3800) on foot and by ice-sled, talk to its people, and chart the
six survey cairns — then bring a true atlas home to Ternwick Village.

![Ternwick Village: Sanna in the plaza, campfire lit, ice-sled waiting, quest card and valley minimap](screenshots/1-cover.jpg)

## Play

```sh
node serve.ts          # then open http://localhost:8080
```

Or serve `game/` with any static file server. The game is plain static
files (HTML + ES modules on a 2D canvas): no build step, no libraries,
no assets, no network requests. All art and sound are generated in
code — pine forest, a frozen lake, aurora nights, plus synthesised
WebAudio wind, snow-crunch footsteps, sled scrape, cairn chimes and
the deep note of the Sunken Bell.

## The valley

Seven named landmarks joined by packed-snow roads around a frozen lake:

- **Ternwick Village** — forty roofs, a well, market stalls, Elder Marit
  who commissions the atlas, and Bera the sledwright.
- **Splitpine Observatory** — a stone tower whose dome still turns.
- **Mammoth Rib Arch** — a ribcage the size of a barn.
- **The Sunken Bell** — half-sunk in the lake ice, ringing under your boots.
- **Glassfall Cliffs** — a waterfall frozen mid-leap.
- **Aurora Stone Circle** — nine standing stones where the sky rehearses.
- **Old Ferry Wreck** — she carried carts until the lake decided to stay.

![The atlas: parchment map with roads, the red route, charted and uncharted cairns, compass rose and legend](screenshots/2-atlas.jpg)

## The task

- Speak with Elder Marit, then chart all **six survey cairns** in any
  order (hold F beside one). The gold route always knows the way.
- **Sail the ice-sled** across the frozen lake — she flies on ice and
  sulks in deep snow. Bring Bera three brass pins and she trues the runners.
- Gather **18 brass survey pins** scattered along the roads.
- Mind **pale thin ice**, keep **warmth** up at campfires, sprint on
  stamina, and lean into wind gusts off the lake.
- Day turns to dusk to **aurora night**; deer bolt, a fox keeps its
  distance, and your footprints and sled tracks fade behind you.
- Progress saves locally; the field journal (J) keeps the lore of every
  landmark you chart.

![Sailing the ice-sled across the frozen lake toward the Sunken Bell and its survey cairn](screenshots/3-sled.jpg)

## Controls

| Input | Action |
|---|---|
| W A S D / arrows | Walk — on the sled: W sail, S brake, A/D steer |
| SHIFT | Sprint |
| E | Talk, read signposts, mount / leave the ice-sled |
| Hold F | Chart a survey cairn |
| Mouse click | Set a gold route marker (C clears); click Sanna to interact |
| M / J | Atlas map / field journal |
| P or Esc | Pause |
| H / N | Help / sound on-off |

![Aurora night at the stone circle: charted cairn, campfire, sled and the sky rehearsing](screenshots/4-aurora.jpg)

## Layout

- `game/` — the playable game (`index.html` + `src/world.js` the seeded
  valley, landmarks, road graph and route-finding; `src/main.js` the
  simulation, rendering, HUD, atlas and journal; `src/audio.js` the
  synthesised sound)
- `screenshots/` — real renders of the game (1280x800)
- `main.ts` — Node 22 program that hands the entry in (copies `game/`
  and `screenshots/` to `/output` and writes `dossier.json`)
- `vendor/makefun-game.ts` — vendored make.fun dossier library, unchanged
- `serve.ts` — tiny local static server for play-testing
- `shots.json` — the screenshot poses (`?shot=cover|atlas|sled|night`)

MIT licensed. An original game: its own idea, art, sounds and names.
