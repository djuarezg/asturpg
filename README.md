# AsturPG

A medieval fantasy action RPG set in a reimagined Gijón / Xixón, drawn with sprite
stacking. It runs in the browser at **https://djuarezg.github.io/asturpg/**.

The game is in Spanish first. The design and roadmap are in [PLAN.md](PLAN.md), and the
progress log with screenshots is in [devlog/](devlog/README.md).

## Current state

The whole centre of Gijón is playable, generated from OpenStreetMap at 3 m per tile: the
Plaza Mayor, Cimavilla, the San Lorenzo and Poniente beaches, the marina, the parks and
roughly 6,000 buildings. You start in the Plaza Mayor. Trasgos lurk in the parks and on
the beaches, wolves and boars in the woods, and bandits on wasteland. Villagers wander
the streets and will talk to you.

Controls: WASD to move, Shift to run, J or left click to attack, Space to dodge roll,
F to talk, Q / E or right-drag to turn the camera, M for the map, mouse wheel to zoom.
On touch screens, drag on the left half to move and use the on-screen buttons.

## Development

```sh
npm install
npm run dev        # http://localhost:5173/asturpg/
npm test
npm run build      # static site in dist/
npm run map:fetch  # download the OSM extract (cached in tools/mapgen/cache/)
npm run map        # regenerate public/world/ from the extract
```

URL parameters that help when testing:

- `at=x,y`: start at a tile
- `hour=21`: time of day
- `angle=1.2`: camera angle
- `zoom=1`: zoom level
- `stats`: show the stats overlay
- `freeze`: stop the clock
- `spawn=wolf:3`: spawn enemies next to the hero
- `fight`: the hero fights on its own
- `sim=2&still`: simulate two seconds, then draw one frame (for screenshots)
- `gallery=trees|props|pieces|lineup|poses|chars:hero`: art gallery

## How the rendering works

Every model is a voxel grid built in code (`src/art/`). Characters are rigs of voxel
parts, and their animation frames are baked into voxels too. Each horizontal layer of a
model becomes one cropped slice in a layered texture atlas that stores palette indices
and baked light. At runtime each slice is one instanced quad lying flat at its height.
The vertex shader rotates it with the camera and applies an oblique projection, and it
writes a depth value along the projection direction, so the depth buffer orders hundreds
of thousands of slices with no sorting on the CPU. The frame is drawn at about 640×360
and scaled up by a whole-number factor. A post pass then adds outlines and a vignette.

Buildings come from real footprints. Each footprint tile picks wall pieces for its exposed
sides, corner posts, and a roof piece chosen from a distance field inside the footprint.
That way any shape gets a hipped roof.
