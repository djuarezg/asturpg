# Handover

Where things stand and how to pick the work up in a fresh session. Keep this file current:
update it in the same commit as any change that makes it wrong. The design and roadmap
live in [PLAN.md](PLAN.md); progress with screenshots lives in [devlog/](devlog/README.md).

*Last updated: 2026-12-10, with devlog entry 004.*

## State in one paragraph

A browser action RPG drawn with sprite stacking, set on the real map of central Gijón
(OpenStreetMap, 3 m per tile, 1238×834 tiles). You start in the Plaza Mayor, walk the real
streets, fight trasgos, wolves, boars and bandits in real time, level up, pick up coins
and hearts, and talk to wandering villagers. There is no quest, story, inventory, save
game or terrain height yet. Those are next (see "Next steps").

## Working agreements

- **Repo:** `djuarezg/asturpg`, **private**. GitHub Pages serves it at
  https://djuarezg.github.io/asturpg/ through `.github/workflows/deploy.yml` on every
  push to `main`.
- **Commits:** author Daniel Juarez <daniel.juarez.gonzalez@cern.ch> (already set in the
  repo's git config). Natural, descriptive messages with a title. No Assisted-by lines.
- **Devlog on every push:** each push adds `devlog/NNN-slug.md` with fresh screenshots in
  `devlog/img/` and a line in `devlog/README.md`. Check the highest NNN before adding one.
- **Keep this file and PLAN.md section 12 (Progress) up to date** with each push.
- **Language:** the game text is Spanish first (`src/i18n/es.ts`). Code, comments and docs
  are in English.
- **Art:** everything is generated in code as voxels, aiming for the look of a
  professional, handcrafted pixel art game:
  - Characters are rounded, "realistic but cute", never cubic. Build them from
    ellipsoids and tapered capsules, not boxes. Give them natural, asymmetric poses:
    weight on one leg, breathing, a glance around.
  - **No per-pixel random noise.** Use deliberate clusters and glyphs (`stamp` in
    `ground.ts`), ordered dithering (`bayer` and `dithered` in `rng.ts`), and structured
    patterns such as tile courses and bark grooves.
  - Lighting is cel-shaded into four bands with hue shifts: cool violet shadows and
    warm highlights (renderer FS). Outlines take a darker tone of the object they
    surround (post FS).
  - Ground tiles must tile seamlessly: a flat base colour plus details. Never use
    per-tile noise that changes at the borders.

## Commands

```sh
npm run dev          # http://localhost:5173/asturpg/
npm test             # vitest: engine, world, and sanity checks on the generated map
npm run build        # tsc --noEmit + vite build → dist/
npm run map:fetch    # Overpass download → tools/mapgen/cache/gijon.osm.json (git-ignored, ~48 MB)
npm run map          # cache → public/world/gijon.json + gijon.bin (committed, ODbL)
```

`npm run map` also writes `tools/mapgen/cache/preview.ppm`, a one pixel per tile overview
of the generated map, handy for checking generator changes.

## Seeing the game without a GPU (screenshots)

Headless Chrome with SwiftShader works but runs at about 3 fps, so don't rely on real
time. Use the deterministic `sim` parameter: it steps the game at 60 Hz for N seconds,
then draws one frame.

```sh
npm run build && npx vite preview --port 4173 --strictPort &
google-chrome --headless=new --no-sandbox --use-angle=swiftshader --enable-unsafe-swiftshader \
  --window-size=1280,720 --virtual-time-budget=60000 --screenshot=out.png \
  "http://localhost:4173/asturpg/?freeze&spawn=trasgu:3&fight&sim=0.9&still"
```

The first shot after a cold start is sometimes black. Retry it (any PNG under about 25 KB
is a failed shot).

Useful URL parameters:

- `at=x,y`: start tile
- `hour`, `angle`, `zoom`
- `stats`: overlay
- `freeze`: stop the clock
- `spawn=kind:n`
- `fight`: the hero fights on its own
- `sim=sec&still`
- `gallery=trees|props|pieces|lineup|poses|chars:<rig>`: art review pages. `lineup`
  shows every character front and back; `poses` shows idle and walk frames.

Some tile coordinates: Plaza Mayor ≈ 519,199 (the default start), Torre del Reloj ≈ 503,183,
San Lorenzo beach ≈ 725,315, Parque de Isabel la Católica ≈ 981,444.

The default camera targets about 480 low-res pixels of height (`new Renderer(canvas, atlas,
480)`), with an integer upscale. At 1280×720 that rounds to the same scale as 360, so take
screenshots at 1920×1080 (`shot.sh <query> out.png 1920 1080`) to see what most players see.

## Architecture

| Path | What it does |
|---|---|
| `src/engine/renderer.ts` | WebGL2 sprite stacking. Every voxel slice is an instanced quad (15 floats: pos, yaw, crop offset/half-size, uv, atlas layer, palette row, flash). Oblique projection, depth along the view direction so there's no CPU sort. Passes: static opaque → hero x-ray silhouette (depth GREATER, static scene only) → dynamic actors → blended shadows → post (integer upscale, outlines, vignette, hurt tint). |
| `src/engine/atlas.ts` | `SliceAtlas`: TEXTURE_2D_ARRAY of RG8 layers (R palette index, G baked light). Slices are cropped and shelf-packed. |
| `src/engine/palette.ts` | Named colours (`C.*`), per-colour flags (emissive, window, water), palette rows for recolouring (`paletteRow`, `buildingRow`). Max 256 colours. |
| `src/engine/voxel.ts` | `VoxelModel` with box, ellipsoid, cylinder, line, `capsule` (tapered) and `front`/`back` (paint onto a curved surface, used for faces). |
| `src/engine/rig.ts` | Part trees with pivots. `bake(parts, pose)` rasterises a pose by inverse mapping. Rotation Rz·Ry·Rx; positive rx swings a hanging limb towards +y. |
| `src/art/*` | All models. `characters.ts`: humanoids (pelvis, thigh/shin, torso, upper/fore arm, head, optional skirt, cape, weapon, shield), trasgu, wolf, boar, plus their animations. `buildings.ts`: modular wall pieces (32×12×40, facing +y), corner posts, roof shapes, landmarks. `index.ts` builds the atlas and records `ANIMS`. |
| `src/world/format.ts` | Map format shared by the generator and the game (GROUND and STYLE enums as consts, MapMeta). |
| `src/world/map.ts` | `WorldMap`: loads `gijon.json` and `gijon.bin` (gzip is sniffed, since some servers already decompress it). Collision, roof level distance field, place names. |
| `src/world/chunks.ts` | Builds 16×16-tile static batches on demand: ground, edge decals, rounded corner fillets where tiles form staircases, decor, building walls and roofs from neighbour storeys, trees, props. Culls by screen bounds and evicts old chunks. |
| `src/game/game.ts` | The game loop logic: player (attack, roll with i-frames, hurt, death and respawn), enemy AI (idle, wander, chase, windup, strike, recover, hurt, dead), spawners, villagers, drops, particles, camera, day and night. |
| `src/game/actors.ts` | Species tuning table, `Animator`, `Actor` base class. Models face +y at yaw 0: `yawOf(dx, dy)`. |
| `src/ui/hud.ts` | DOM HUD: bars, coins, clock, minimap and full map (M), place banner, toasts, floating numbers, dialogue, touch buttons. |
| `tools/mapgen/build.ts` | OSM → grid. Landuse zones, roads by class, coastline flood fill (seeds validated against the nearest coastline segment), beaches, piers, buildings with style and storeys, trees (tagged, rows, zone scatter), props, spawns, POIs, start. |

Units: 1 tile = 32 voxels = 3 m. Characters are about 44 voxels tall, storeys are 40
voxels, and a roof level rises 14. `tools/mapgen/build.ts` tuned its lengths at 4 m per
tile, so it scales them with `K = 4 / METRES_PER_TILE` and per-tile rates with `1/K²`.
Changing the scale is a one-line edit in `config.ts`, then `npm run map`.

## Gotchas

- Node runs the tools' `.ts` files directly (type stripping), so shared files can't use
  `enum` and imports need explicit `.ts` extensions in `tools/`.
- Atlas model names must be unique. The atlas throws on duplicates (ground `rock` versus
  prop `boulder` is why the prop has that name).
- The palette is capped at 256 entries. Adding colours is fine until then.
- Don't stop vite preview with `pkill -f "vite preview"` from a shell whose own command
  line matches. Use `pgrep` and kill the PID.
- **Deploys can fail with "Artifact storage quota has been hit".** The quota is shared by
  all of the account's private repos. On 2026-12-10, djuarezg/cityz had filled it; its
  artifacts were deleted with the user's OK, and GitHub takes 6 to 12 hours to recount.
  To retry: `gh run rerun <id> --failed`.

## Next steps (suggested order)

1. Confirm that the Pages deploy succeeds again after the quota recount.
2. Performance check on a real phone, and an LOD for far chunks if needed.
3. Story and quests (PLAN §3, Act I in Cimavilla): dialogue system, quest log, NPCs with
   names, and a first boss.
4. Inventory, shops (coins have no use yet), save and load in localStorage.
5. Terrain height (Cerro de Santa Catalina, the hills to the south) and interiors.
6. Music, more sound, and Asturian and English text.
