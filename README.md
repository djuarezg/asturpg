# AsturPG

A medieval fantasy action RPG set in a reimagined Gijón / Xixón, drawn with sprite
stacking. It runs in the browser at **https://djuarezg.github.io/asturpg/**.

The game is in Spanish first. The design and roadmap are in [PLAN.md](PLAN.md).

## Current state

This is the renderer spike (milestone M1): a hand-built seaside plaza with houses,
a clock tower, a hórreo, an orchard and a few villagers to talk to. The real Gijón
map from OpenStreetMap arrives in M2.

## Development

```sh
npm install
npm run dev      # http://localhost:5173/asturpg/
npm test
npm run build    # static site in dist/
```

URL parameters that help when testing: `?angle=1.2` (camera), `?hour=21` (time of day),
`?zoom=1`, `?stats=0`, `?stress=1000` (adds 1000 trees to measure performance).

## How the rendering works

Every model is a voxel grid built in code (`src/art/`). Each horizontal layer of a model
becomes one slice in a texture atlas. At runtime each slice is one instanced quad lying
flat at its height. The vertex shader rotates it with the camera and applies an oblique
projection, and it writes a depth value along the projection direction. That way the
depth buffer orders thousands of slices correctly without any sorting on the CPU. The
frame is drawn at about 640×360 and scaled up by a whole-number factor, so pixels stay
sharp at any camera angle.
