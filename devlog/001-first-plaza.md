# 001 · First plaza: the renderer works

*2026-12-10*

The first playable build was a hand-made seaside plaza, built to prove the sprite stacking
renderer before anything else. Every model is a voxel grid built in code. Each horizontal
layer becomes a slice in a texture atlas, and each slice is drawn as one instanced quad at
its height. Depth is written along the projection direction, so thousands of slices sort
themselves on the GPU and the camera can turn freely.

![The test plaza](img/001-plaza.png)

It already had a day/night tint, torches that glow, collision, and a few villagers to
talk to. The art was a first pass: blocky houses, one kind of tree, small characters.
