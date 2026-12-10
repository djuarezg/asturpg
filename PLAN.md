# AsturPG: game plan

A medieval fantasy action RPG drawn with sprite stacking ("pixel stacking"), set on a
reimagined version of the real map of **Gijón / Xixón**, with later expansions across
Asturias. It is a static web game served from **https://djuarezg.github.io/asturpg/**.

---

## 1. Vision

- **Fantasy, but it's still Gijón.** People who know the city should recognise the streets, the
  coastline, the hills and the landmarks right away. The fantasy layer (castles, guilds,
  monsters, magic) sits on top of the real geography instead of replacing it.
- **Asturian flavour throughout.** The creatures come from Asturian mythology, the weather is
  *orbayu* (drizzle), the tides are real, there is cider, and the music leans on gaita
  (bagpipes). The game supports Spanish, Asturian and English.
- **Sprite-stacked 3D look.** Pixel art built from stacked slices, with a camera that rotates
  freely and a low-resolution framebuffer scaled up by whole pixels.
- **Runs in a browser and loads fast.** No install, it works on desktop and on mobile, and the
  world streams in chunks.

## 2. Core game design

| Aspect | Proposal (open to change) |
|---|---|
| Genre | Top-down **real-time action RPG** with a rotating camera (see open questions) |
| Perspective | Orthographic, about 3/4 tilt, 360° camera rotation (Q/E, right stick, two-finger twist) |
| Progression | Level, stats, skill tree with 3 paths: **Warrior**, **Ranger**, **Xanu** (water and nature magic) |
| Loop | Explore → take quests → fight or solve → loot or craft → unlock new districts |
| World systems | Day/night, weather (orbayu, Nuberu storms, fog), **real tides** (low tide uncovers beach paths and caves) |
| Economy | Coins, merchants, a forge for crafting, cider brewing and *escanciar* (cider-pouring) mini-game for buffs |
| Travel | On foot, then a horse, then boats between harbours, and later the Asturias overworld map |
| Saves | Autosave plus 3 slots in IndexedDB, with save export/import as a file |

### Factions
- **Cofradía de Cimavilla**: the fishermen's guild of the old quarter.
- **Orden del Reloj**: knights based in the Torre del Reloj.
- **Academia de la Laboral**: a mage citadel (the Universidad Laboral, reimagined).
- **Folk of the Busgosu**: forest spirits in the green belt to the east and south (Jardín Botánico, Monte Deva).

### Bestiary (Asturian mythology)
Xana (water nymph), Cuélebre (winged serpent that guards treasure), Nuberu (storm lord),
Trasgu (mischievous house goblin), Busgosu (forest guardian), Güestia (procession of lost
souls), Diañu Burlón (shapeshifting trickster), Ventolín, Espumeru, plus ordinary bandits,
smugglers, wolves and boars.

## 3. Story outline: *"El Horizonte Roto"*

The ancient **Horizon Gate** on Santa Catalina hill (the Elogio del Horizonte, reimagined as an
Astur relic) has cracked. Since then the Nuberu's storms have been battering Xixón and the
Cuélebre is stirring under Cimavilla.

- **Act I: Cimavilla and Centro** (vertical slice). Tutorial, the fishermen's guild, a plague of
  trasgus, and a first dungeon in the **Roman baths of Campo Valdés** (the catacombs under the
  city). Places: Plaza Mayor, Palacio de Revillagigedo, Torre del Reloj, the Muro and San Lorenzo beach.
- **Act II: the West coast.** Poniente, the Natahoyo shipyards, the **El Musel** sea fortress,
  and the **Campa Torres / Castro de Noega** pre-Roman hillfort as a major dungeon.
- **Act III: East and South.** The Somió manors, the Piles river, the Busgosu forest at the
  Jardín Botánico, the Monte Deva observatory tower, and the **Laboral citadel**.
- **Finale.** Climb Santa Catalina during a storm at high tide and seal the Gate.

All characters are fictional. Real history (Roman *Gigia*, the Astur kingdom) is used only as
inspiration for lore.

### Expansion regions (after the base game)
1. **Uviéu / Oviedo**: royal capital, the Naranco pre-Romanesque churches as ancient shrines.
2. **Avilés**: rival port town, the estuary.
3. **Villaviciosa and Tazones**: cider country, a whaling village.
4. **Covadonga and Picos de Europa**: the Cuélebre's lair, the Enol and Ercina lakes, mountain dungeons.
5. **Llanes**: cliffs and *bufones* (sea blowholes) as an environmental puzzle mechanic.

## 4. Tech stack

| Concern | Choice | Why |
|---|---|---|
| Language | **TypeScript** | Safety in a codebase that will grow large |
| Build | **Vite** | Fast dev server, simple static build, `base: '/asturpg/'` |
| Rendering | **Custom WebGL2 renderer** (small, purpose-built) | Sprite stacking runs best as instanced quads with a depth buffer. A general engine adds weight and doesn't help with this. |
| Game structure | Lightweight ECS (e.g. `bitecs`) or a hand-rolled one | Many entities, data-driven content |
| Dialogue / quests | **Ink** (`inkjs`) | Branching dialogue written as text, localisable |
| Content data | JSON/YAML validated with **zod** | Items, enemies, quests, loot tables |
| Audio | WebAudio (plus Howler if needed) | Music layers, positional sound effects |
| Input | Keyboard/mouse, Gamepad API, touch controls | Mobile support |
| Tests | Vitest for logic, Playwright for smoke tests | |
| Map pipeline | Node scripts (TypeScript) under `tools/` | Same language as the game |
| Art | **Voxel models generated in code** (`src/art/`), baked into a slice atlas at startup | Claude makes the art; it stays easy to tweak and makes many variants cheaply. A MagicaVoxel `.vox` importer can be added later for hand-sculpted hero pieces. |

## 5. Sprite stacking renderer

**Principle:** each object is a stack of 2D horizontal slices (16×16×H, 32×32×H and so on).
Slice *k* is drawn rotated by the camera angle and offset upward on screen by *k* pixels. The
result looks like a voxel model while keeping crisp pixel art.

Implementation:
1. **Low-resolution framebuffer** (e.g. 480×270), upscaled by an integer factor with nearest
   filtering so the pixels stay perfect at any camera angle.
2. **One instanced draw per atlas.** Each slice is one instance carrying (world x, y, z, slice
   index, rotation, atlas UV). The vertex shader does the rotation and slice offset.
3. **No CPU sorting.** The shader computes depth from rotated screen-space Y and slice height.
   An alpha-test `discard` combined with the depth buffer orders the slices correctly.
4. **Ground:** flat tile layer from the map chunks. Elevation comes from the terrain model as
   terrace steps, drawn as stacked "cliff" slices.
5. **Buildings:** generated from OSM footprints. At chunk load time the footprint polygon is
   turned into wall slices and roof slices, styled by district, so buildings don't each need
   hand-made art. Landmarks use hand-made voxel models instead.
6. **Lighting:** a palette-indexed colour pass with day/night colour grading. Optional
   per-slice shading by height gives fake ambient occlusion. Rain and fog are a post-process pass.
7. **Performance budget:** about 50k slice instances per frame at 60 fps on mid-range mobile.
   Distant chunks use fewer slices (LOD), and static chunk geometry is cached in GPU buffers.

**First technical spike (milestone 1)** answers whether this holds up with real Gijón
building density before anything else gets built on it.

## 6. Real-world map pipeline (Gijón → game world)

Data sources (all open, attribution required):
- **OpenStreetMap**: Geofabrik `europe/spain/asturias-latest.osm.pbf`. It covers all of
  Asturias, so the expansions need no new source. License **ODbL**: the game shows
  "© OpenStreetMap contributors", and the derived map data is published under ODbL.
- **Elevation**: IGN/CNIG **MDT05** (5 m) under CC BY 4.0, or Copernicus GLO-30 as a fallback.
- **Tides**: harmonic constants for the Gijón port, so in-game tides follow a plausible real cycle.

Steps (`tools/mapgen/`):
1. **Extract** the bounding box (MVP covers Cimavilla and Centro, about 1.5×1 km; the full
   urban core is about 8×5 km; the municipality comes later).
2. **Project** to UTM 30N (EPSG:25830) and rasterise onto the tile grid. **Scale: 4 m per
   tile** to start; it's configurable, because RPG maps always compress space.
3. **Classify** into layers: sea and coastline, beach, river, park/grass, forest, farmland,
   roads by class, walls, building footprints with levels, and points of interest.
4. **Medievalise**, using rules plus a fixed random seed:
   - motorways and big avenues become royal roads or are removed; residential streets become
     cobble or dirt lanes; railways become old cart roads;
   - building heights are capped at 2–4 storeys, dense modern blocks get thinned into
     courtyards, gardens and market squares;
   - the style comes from the OSM neighbourhood (`admin_level=10`): fishermen's stone in
     Cimavilla, timber burgher houses in Centro, manors in Somió, farms on the outskirts.
5. **Override.** A hand-authored layer, kept in its own files, replaces specific OSM IDs with
   landmark models (Torre del Reloj, Revillagigedo, the Roman baths, the Laboral, the Horizon
   Gate) and adds quest locations. Regenerating the map never erases hand-made work.
6. **Emit** chunks of 64×64 tiles as compressed binary (tile layers, footprints, entity spawns)
   plus `world.json` (manifest, landmarks, travel nodes). A separate low-resolution **Asturias
   overworld** map is built for travel between regions.

The generated world data is committed to the repo with the source extract date pinned, so the
build is reproducible. The raw `.pbf` and DEM files are not committed.

## 7. Repository layout

```
asturpg/
├─ src/
│  ├─ engine/      # WebGL2 renderer, camera, input, audio, chunk streaming
│  ├─ game/        # ECS systems: movement, combat, AI, quests, inventory, time/weather/tide
│  ├─ ui/          # HUD, menus, dialogue box, map, touch controls
│  └─ main.ts
├─ content/
│  ├─ ink/         # dialogue + quests (es / ast / en)
│  ├─ data/        # items, enemies, loot tables, skills (zod-validated)
│  └─ overrides/   # hand-authored map overrides & landmark placement
├─ assets/
│  ├─ vox/         # MagicaVoxel source models
│  ├─ audio/
│  └─ palette.png
├─ tools/
│  ├─ mapgen/      # OSM + DEM → chunks
│  └─ vox2slices/  # .vox → slice atlases
├─ public/world/   # generated chunks (committed, ODbL)
├─ .github/workflows/deploy.yml
└─ ATTRIBUTION.md
```

## 8. Hosting and deployment

- The repo is **`djuarezg/asturpg`**, served as a GitHub Pages project site at `djuarezg.github.io/asturpg/`.
- Vite uses `base: '/asturpg/'`, and every asset path goes through `import.meta.env.BASE_URL`.
- A GitHub Actions workflow runs typecheck, tests, the atlas build and `vite build`, then
  `actions/upload-pages-artifact` and `actions/deploy-pages` on every push to `main`.
  Pull requests get a build check.
- GitHub Pages limits (1 GB site, 100 MB per file, about 100 GB/month bandwidth) are fine for
  compressed chunks. If the Asturias expansions outgrow them, the world data can move to a CDN
  or object storage.
- A service worker caches the game so it can be played offline, and the page can be installed
  as a PWA.

## 9. Milestones

| # | Milestone | Done when |
|---|---|---|
| **M0** | Bootstrap | Repo, Vite + TS, CI deploying a placeholder page to `/asturpg/` |
| **M1** | Renderer spike | Stacked-sprite test scene, rotating camera, depth-correct, 60 fps with 50k slices; `vox2slices` working |
| **M2** | Map pipeline v1 | Cimavilla + Centro generated from OSM and walkable, with collision; medieval rules v1 |
| **M3** | Core gameplay | Movement, interaction, Ink dialogue, inventory, save/load, HUD, touch controls |
| **M4** | Combat | Melee/ranged/magic, enemy AI, stats, levelling, loot |
| **M5** | **Vertical slice, v0.1 public** | Act I playable in about 1 h: Cimavilla, the Roman baths dungeon, first boss, day/night, tides |
| **M6** | Full Gijón | Whole urban core + green belt, Acts II–III, horses, boats, weather |
| **M7** | v1.0 polish | Music and sound, balancing, accessibility, es/ast/en localisation, PWA |
| **M8+** | Asturias | Overworld map + expansion regions, one at a time |

## 10. Risks and mitigations

- **A modern city doesn't look medieval.** Mitigated by the medievalisation rules, the
  override layer, and styling by district. M2 is judged visually before scaling up.
- **Performance on mobile.** Mitigated by the M1 spike, slice LOD and chunk streaming. The
  slice budget is measured on a real phone early.
- **Scope creep.** Everything goes through the vertical slice first, and expansions only
  start after v1.0.
- **Data licensing.** An attribution screen and ATTRIBUTION.md, the generated data published
  under ODbL, and source versions pinned.
- **Art throughput.** Buildings are procedural and only landmarks and characters are
  hand-made. A small, limited palette keeps the look consistent.

## 11. Decisions (2026-12-10)

1. **Combat:** real-time action.
2. **Art:** 32 px tiles. Claude makes all the art, as voxel models generated in code.
3. **Map scale:** 3 m per tile (it was 4 m for a while; streets felt cramped), so one voxel
   is about 9.4 cm and central Gijón fits in about 1240×830 tiles. Characters are about 40 voxels tall,
   bigger than true scale so they stay readable; streets are widened to match.
4. **Language:** Spanish first, behind a small i18n layer so English and Asturian can follow.
5. **Repo:** `djuarezg/asturpg`, private, deployed to GitHub Pages by GitHub Actions.
6. **Art direction:** stylized RPG look with detailed characters, buildings and props, and
   several tree species. Characters are rounded and "realistic but cute", never cubic. Every push gets a devlog entry with screenshots (`devlog/`).

## 12. Progress

- **M0 done:** Vite + TypeScript scaffold, unit tests, and the Pages workflow.
- **M1 done:** the sprite stacking renderer. Depth-correct ordering without a CPU sort, free
  camera rotation, a pixel-locked low-resolution framebuffer, day/night grading and
  crack-free ground.
- **M2 done (first pass):** the real Gijón map. `tools/mapgen` turns an OpenStreetMap extract
  into a tile grid with ground types, about 6,000 building footprints, 4,000 trees, props,
  enemy spawns and place names. Buildings are assembled at runtime from modular wall, corner
  and roof pieces, so any footprint works. The world streams in 16×16-tile chunks.
- **Renderer v2:** a layered RG8 atlas with cropped slices, palette rows for recolouring,
  emissive and night-window flags, a water shimmer, outlines and an x-ray silhouette for the
  hero behind buildings.
- **Art pass:** nine tree species, hydrangeas, ferns, rocks, stylized rigged characters
  (hero, villagers, bandit, trasgu, wolf, boar) with baked animation frames.
- **M3 started:** real-time combat with attack, dodge roll with i-frames, knockback, hit stop,
  screen shake, damage numbers, XP and levels, coin and heart drops. Four enemy types with
  wander, chase, telegraphed wind-up and strike states. Wandering villagers to talk to,
  a minimap and a full map view, touch buttons and synthesised sound effects.
- **Character redesign:** characters are no longer cubic. They are built from ellipsoids and
  tapered capsules, with knees and elbows, big expressive eyes and real hair. The style is
  "realistic but cute", about 3.5 heads tall. The trasgu, wolf and boar got the same treatment.
- **Handover:** HANDOVER.md holds the current state and how to continue in a new session.
  It is kept current with every push.
- **Handcrafted look and more room:** the map moved to 3 m per tile and the camera shows about
  a third more, so streets and plazas feel open. Lighting is cel-shaded with hue-shifted
  bands, outlines take the colour of their object, and the random speckle is gone in favour
  of deliberate clusters, glyphs and ordered dithering. Tile staircases get rounded corner
  fillets. Characters idle naturally (weight shift, breathing, glances, a personal stance
  each) and walk with hip sway and shoulder counter-rotation; there is a separate run cycle.
- **Next:** quests and the story, inventory and shops, terrain height (Cerro de Santa
  Catalina, the hills to the south), interiors, and a performance check on real phones.
