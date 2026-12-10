# 004 · Room to breathe, and a handcrafted look

*2026-12-10*

Three pieces of feedback drove this one: the view felt too zoomed in and the streets
cramped, the characters stood like statues, and the art should look like a professional,
handcrafted pixel art game rather than something generated.

## More space

The map now uses 3 m per tile instead of 4, so every street and plaza is a third wider
around the characters. The camera also shows more: on a 1080p screen you now see about
960×540 game pixels instead of 640×360. The Plaza Mayor finally feels like a plaza.

![The Plaza Mayor with room to move](img/004-plaza-mayor.png)

## A handcrafted look

The biggest change is in how things are lit and textured:

- **Cel shading with hue shifts.** Light is snapped into four bands, the way a pixel
  artist shades by hand. Shadows lean cool and violet, highlights warm.
- **Coloured outlines.** Instead of one flat line colour, each outline is a dark tone of
  the object it surrounds.
- **No more random speckle.** Grass, dirt, sand, water, plaster, roofs, bark and leaves
  used per-pixel noise that read as static. Now they are built from deliberate pieces:
  little grass blades and clumps, pebbles, shells and wavelets stamped like hand-placed
  details, ordered dithering on gradients, clay roof tiles laid in courses down the slope,
  and limewash with dithered grime near the street.
- **Rounded path edges.** Paths and roads on the tile grid used to show hard staircases on
  diagonals. Step corners now get rounded fillets, so paths through the parks curve.

![Paths curving through the park](img/004-park-paths.png)

![Cimavilla at night](img/004-night.png)

## Natural poses

Characters now idle like people: weight on one leg with the other knee relaxed, slow
breathing, a little sway, a glance to the side. Each type stands its own way. The hero
keeps the sword low and the shield across. The village woman folds her hands over her
apron. The bandit leans in with his axe across his body. Idles start at random points,
so a crowd never moves in lockstep.

Walking got eight frames instead of four, with the hips swinging with the leading leg,
the shoulders counter-rotating and the knees bending through the stride. Running has
its own cycle with a forward lean. The trasgu bounces restlessly from foot to foot, and
the wolves and boars breathe, look around and flick their tails.

![Idle and walk frames](img/004-poses.png)

![Villagers in the plaza](img/004-idle.png)

![A fight in the plaza](img/004-fight.png)

## Next

A performance check on real phones, then quests and the first part of the story.
