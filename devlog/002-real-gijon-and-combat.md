# 002 · The real Gijón, enemies and combat

*2026-12-10*

A big one. The test plaza is gone, and the game now runs on the actual map of central
Gijón, with a new art style, enemies and real-time combat.

## The map comes from OpenStreetMap

`tools/mapgen` downloads an OpenStreetMap extract of the centre (about 3.7 × 2.5 km) and
rasterises it at 4 m per tile. The old 3 m scale made characters too big next to real
street widths, so it went up a bit. The coastline is traced as a barrier and the sea is
flood-filled from its seaward side. Roads get widths by class, and parks, gardens and
woods become different kinds of grass. Each building footprint gets a style: stone for
historic and civic buildings, churches with a bell tower, sheds, and colourful fishermen's
houses in Cimavilla. The Torre del Reloj stands where it should.

![What the generator produces: sea, beaches, streets, parks and 6,000 buildings](img/002-mapgen.png)

Buildings are put together at runtime from modular pieces: wall segments for each exposed
side and storey (doors, shops with awnings, balconies with laundry, timber framing,
banners), corner posts, and roof pieces picked from a distance field inside the
footprint. That way any odd-shaped block gets a proper hipped roof.

![The hero in the real Plaza Mayor](img/002-plaza-mayor.png)

## A new art style

Everything was redrawn for a more stylized RPG look. The renderer now uses a layered
atlas with cropped slices and palette rows, so one model can come in many colours. There
are dark outlines, a soft vignette, shimmering water, and windows that light up at night.
There are nine tree species (oak, chestnut, beech, pine, birch, cypress, palm, apple and
maple), plus hydrangeas, ferns, rocks and flowers.

![Tree species](img/002-trees.png)

![Playa de San Lorenzo](img/002-san-lorenzo.png)

![Parque de Isabel la Católica](img/002-park.png)

![Cimavilla at night, around the Torre del Reloj](img/002-cimavilla-night.png)

## Enemies and combat

Characters are now rigs of voxel parts, posed and baked into animation frames: idle,
walk, attack, hurt, death, and a dodge roll for the hero. There are four enemies from
Asturian folklore and the wilds: the trasgu, wolves, boars and bandits. Each one wanders,
chases you when it sees you, winds up with a visible tell, then strikes.

The hero swings with a slash arc and gets a short hit stop, screen shake, sparks and
knockback. The dodge roll has invulnerability frames. Kills give XP, levels and coins,
and sometimes a heart. Villagers walk the streets and have a few things to say.

![Fighting a trasgu in the Plaza Mayor](img/002-trasgu-fight.png)

![Wolves in the park](img/002-wolves.png)

![Bandits at sunset](img/002-bandits-sunset.png)

The HUD has health, XP and coins, the clock, a minimap (M opens the full map), and place
names as you walk into them. On phones there are touch buttons. Sound effects are
synthesised on the fly.

## Next

Quests and the story, shops, terrain height for the Cerro de Santa Catalina, and a
performance check on real phones.
