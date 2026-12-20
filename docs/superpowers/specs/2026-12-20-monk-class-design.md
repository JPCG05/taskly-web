# The monk, a sixth class (2026-12-20)

Builds on `2026-12-18-hero-classes-design.md` and `2026-12-18-class-levels-design.md`; where they say five classes,
there are now six.

**Why.** A guest on the "Campfire scene" canvas asked for a monk, and the user had it mocked up there ("Monk, the
mountain temple": `Monk3D`, `MonkProgression`, `MonkCelebrations`). The user asked for it in the app: a possible
result of the test, on the test's first screen, and a class anyone can pick.

## The class

- **Scene** (`monkScene.ts`, ported from `Monk3D` as it was, on `stage.ts`): a mountain temple's courtyard under a blue
  night, snowy peaks, bamboo and a pine; the monk takes tea on a cushion by an orange fire, a staff (bo) beside him.
- **Levels:** 5 paper lanterns under the eaves and the stone lanterns lit; 10 a training dummy (prayer beads, worn);
  15 the temple bell, rung every 7 seconds; 20 a koi pond (a saffron drape, worn); 25 a panda, chewing; 30 a cherry
  tree, its petals falling; 35 a bronze censer, smoking (the master's red and gold, and a red band on the staff);
  40 two cranes, dancing; 45 a waterfall down the crag; 50 the cloud dragon, winding through the sky with its pearl.
- **Chapters:** Novice, Lanternlit, Disciple, Bellringer, Koikeeper, Pandafriend, Blossom, Master, Cranedancer,
  Stillwater, Cloud Dragon. **Props:** paper lanterns, training dummy, temple bell, koi pond, panda, cherry tree,
  censer, cranes, waterfall, cloud dragon.
- **Celebrations:** a cleared day puts down the tea for a fist to the sky, with warm motes round it; a fallen boss
  stands him up to spin the staff overhead, a palm pushed out, while nine sky lanterns rise, with gold sparks and
  pink petals.
- **Words:** "You keep a calm head and practise until it’s easy." Place: "in the mountain temple".
- The dragon's body bobs all along, so its scales are four instanced meshes moved a row at a time: as meshes of their
  own they were most of what the scene drew (312 things at level 50, over `scenes.test.ts`'s 260; now 155).

## The test

Each question has a sixth answer, the monk's, and one answer that gave 1 point to a class now gives it to the monk,
whose answer gives 1 point to that class instead. Nothing else in the matrix moved: every old answer keeps its
2-point class.

| Question | Monk's answer (2 points monk) | 1 point | Old answer whose 1 point is now the monk's |
|---|---|---|---|
| 1 | Clear my head, then get going | knight | Do a little of it every day (druid) |
| 2 | Calm all day, and still got it all done | knight | No rush, and everything moved a bit (druid) |
| 3 | Breathe, then start again from the top | necromancer | Give it time and come back to it (druid) |
| 4 | Early, before the world wakes up | archer | After some time outside (druid) |
| 5 | Help them slow down and breathe | druid | Show up and do it with them (knight) |
| 6 | Practise something until it’s easy | knight | Get ahead on what matters most (archer) |

Picked from every such choice (5 per question) by searching all of them over all 46,656 ways to answer, among the ones
that read well: always one winner, and each class wins 16.58% to 16.74% (knight 7,779, mage 7,740, archer 7,786,
druid 7,812, necromancer 7,802, monk 7,737). The tie rule is unchanged.

Example: monk, monk, mage, druid, necromancer, mage ties monk and mage on 5. Question 6 gave mage 2, which becomes 3:
mage wins with 6.

The first screen shows six strips (necromancer, mage, knight, monk, archer, druid), and the result's other classes
are five cards.
