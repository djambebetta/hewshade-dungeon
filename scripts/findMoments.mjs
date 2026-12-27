// Looks through real delves for the ticks worth a screenshot. Run: node scripts/findMoments.mjs [first seed] [last seed] [ticks each]
// It changes nothing: the ticks it prints are put in floorVignettes.js by hand, the seeds in shots.json. It stops as
// soon as every shot has ENOUGH moments to choose from.
const load = (name) => import(new URL(`../game/src/${name}.js`, import.meta.url));
const { playDelve } = await load('floorVignettes');
const { lightsOf, shadowsOf, thingInReach } = await load('runRules');
const { GEAR } = await load('gearEffects');

const [first, last] = [Number(process.argv[2] ?? 1), Number(process.argv[3] ?? 30)];
const TICKS = Number(process.argv[4] ?? 60_000);
const ENOUGH = Number(process.argv[5] ?? 6);
const fresh = (run, kind, tone, age) => run.fx.filter((e) => e.kind === kind && (!tone || e.tone === tone) && e.age < age);
const onStage = (p) => p.x > 150 && p.x < 1130 && p.y > 260 && p.y < 640;
const share = ({ hero }) => hero.health / hero.maxHealth;
const between = (value, low, high) => value >= low && value <= high;
const away = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);

// Is anything drawn over the Hewer, who is 122 px tall, 80 px wide at the hat and 52 px below it? Bodies and lanterns cover him only
// when their feet are lower on the screen than his; numbers are painted last, over everyone.
function coversHewer(run) {
  const { hero, lantern, monsters, fx } = run;
  const over = (x, half, top, bottom) => [[40, 122, 88], [26, 88, 0]].some(([wide, high, low]) =>
    Math.abs(hero.x - x) < half + wide && hero.y - low > top && hero.y - high < bottom);
  const lamps = lightsOf(run).filter((light) => light.weak && !light.brazier).map(({ x, y }) => ({ x, y, z: 30 }));
  return monsters.some((m) => m.y >= hero.y && over(m.x, m.kind === 'abbot' ? 104 : 66 * m.size, m.y - m.h - 30, m.y + 32))
    || [lantern, ...lamps].some((lamp) => lamp.y >= hero.y && over(lamp.x, 24, lamp.y - lamp.z - 76, lamp.y - lamp.z))
    || fx.some((e) => e.kind === 'number' && over(e.x, e.tone === 'severed' ? 142 : 50, e.y - 125, e.y + 6));
}

// Each returns 0 for a tick that will not do, or how good it is.
const WANTED = {
  cover(run) {
    const { hero, lantern, monsters, floor, floorIndex } = run;
    if (floorIndex !== 5 || run.banner || run.fade > 0 || monsters.length < 3 || !between(share(run), 0.5, 0.8)) return 0;
    if (floor.rooms.filter((r) => r.entered).length < 8 || hero.tallow <= 50 || !hero.charm || hero.bag.length < 4) return 0;
    const cuts = fresh(run, 'number', 'severed', 0.4).filter((n) => n.age > 0.1 && n.x > 250 && n.x < 1000);
    if (cuts.length === 0 || lantern.state !== 'planted' || lantern.throwTrailTimer < 0.25 || !onStage(hero)) return 0;
    const numbers = run.fx.filter((e) => e.kind === 'number').length;
    const kinds = new Set(monsters.map((m) => m.kind)).size;
    if (numbers > 4 || kinds < 2) return 0;
    const clear = (p) => [...cuts, hero].every((q) => away(p, q) > 130);
    const marks = monsters.flatMap((m) => m.marks).filter((m) => m.t / m.life > 0.25 && clear(m.kind === 'lane' ? { x: m.x + m.ux * 70, y: m.y + m.uy * 70 } : m)).length;
    const gear = run.loot.filter((i) => GEAR[i.kind] && i.x > 200 && i.x < 1080 && monsters.every((m) => away(m, i) > 110) && away(i, hero) > 110).length;
    return 10 + monsters.length * 4 + kinds * 8 + Math.min(2, marks) * 12 + gear * 12 - numbers * 4 + monsters.filter(onStage).length * 3
      + (hero.x < lantern.x ? 5 : 0) + away({ x: lantern.toX, y: lantern.toY }, { x: lantern.throwFromX, y: lantern.throwFromY }) / 50 - (cuts.some((n) => away(n, { x: hero.x, y: hero.y - 60 }) < 150) ? 15 : 0);
  },
  chain(run) {
    if (run.floorIndex !== 2 || run.room.template !== 'hall' || !/^ONE CUT, (FOUR|FIVE|SIX|SEVEN)/.test(run.banner?.lines[0]) || share(run) > 0.97) return 0;
    const cuts = fresh(run, 'cut', null, 0.3).filter((e) => e.age > 0.09);
    return cuts.length < 4 || !cuts.some((cut) => cut.chained) ? 0 : cuts.length * 20 + run.monsters.length * 5 + fresh(run, 'number', 'severed', 0.3).length * 6 + (run.lantern.state === 'planted' ? run.lantern.throwTrailTimer * 8 : 0) + (share(run) < 0.85 ? 8 : 0);
  },
  market(run) {
    const { hero } = run;
    const near = run.floorIndex === 4 && run.room.kind === 'market' && thingInReach(run);
    if (!near || near.type !== 'ware' || hero.tallow < near.item.price || run.fade > 0 || hero.bag.length < 5 || !hero.charm) return 0;
    const wares = run.loot.filter((item) => item.price);
    if (wares.length < 4) return 0;
    const gear = wares.filter((item) => GEAR[item.kind]).length;
    // Nothing written may lie over the Hewer, who stands 118 px tall.
    const over = (left, right, top, bottom) => hero.x + 40 > left && hero.x - 40 < right && hero.y > top && hero.y - 118 < bottom;
    const hidden = wares.filter((item) => {
      const [half, low] = GEAR[item.kind] ? [140, item === near.item ? 135 : 92] : [110, 90];
      return over(item.x - half, item.x + half, item.y + 15, item.y + low) || over(item.x + 30, item.x + 140, item.y - 62, item.y - 14) && hero.x <= item.x;
    }).length;
    return 10 + wares.length * 10 + gear * 14 + Math.min(20, hero.tallow / 10) + (GEAR[near.item.kind] ? 15 : 0) - hidden * 25 + (share(run) < 0.95 ? 4 : 0);
  },
  boss(run) {
    const abbot = run.monsters.find((m) => m.kind === 'abbot');
    if (!abbot || abbot.phase < 2 || run.lantern.state !== 'planted' || !between(abbot.health / abbot.maxHealth, 0.35, 0.5) || !between(share(run), 0.4, 0.7)) return 0;
    const { hero } = run;
    const marks = abbot.marks.filter((m) => m.t / m.life > 0.2).length;
    const cuts = fresh(run, 'number', null, 0.5).filter((n) => ['severed', 'shadow'].includes(n.tone)).length;
    if (marks < 5 || !onStage(hero)) return 0;
    // The whole Hewer must show: beside the robe or well in front of it, and with nothing painted over him.
    if (Math.abs(hero.x - abbot.x) <= 145 && hero.y <= abbot.y + 40) return 0;
    if (away(run.lantern, { x: hero.x, y: hero.y - 50 }) <= 90 || coversHewer(run)) return 0;
    return 30 + Math.min(2, cuts) * 12 - (abbot.flash > 0 ? 6 : 0) + (run.monsters.length - 1) * 8 + run.lantern.throwTrailTimer * 4 + Math.min(30, Math.abs(hero.x - abbot.x) - 145) + (fresh(run, 'number', 'severed', 0.4).length ? 8 : 0)
      + shadowsOf(run).length - (run.fx.some((n) => n.kind === 'number' && away(n, { x: hero.x, y: hero.y - 60 }) < 130) ? 8 : 0);
  },
};

const LAST_FLOOR = { cover: 5, chain: 2, market: 4, boss: 8 };
const found = Object.fromEntries(Object.keys(WANTED).map((name) => [name, []]));
for (let seed = first; seed <= last && Object.values(found).some((moments) => moments.length < ENOUGH); seed += 1) {
  const best = {};
  const wanted = Object.keys(WANTED).filter((name) => found[name].length < ENOUGH);
  const deepest = Math.max(...wanted.map((name) => LAST_FLOOR[name]));
  const done = new Error('done');
  try {
    playDelve(seed, TICKS, (press, run) => {
      if (run.state === 'dead' || run.state === 'won' || run.floorIndex > deepest) throw done;
      for (const name of wanted) {
        const score = WANTED[name](run);
        // `heard` is told before the tick is played, so the run still stands at the tick before it.
        if (score > (best[name]?.score ?? 0)) best[name] = { score, seed, tick: run.tick };
      }
    });
  } catch (error) {
    if (error !== done) throw error;
  }
  for (const [name, moment] of Object.entries(best)) found[name].push(moment);
}
for (const [name, moments] of Object.entries(found)) {
  console.log(name, moments.sort((a, b) => b.score - a.score).slice(0, 8).map((m) => `${m.seed}@${m.tick} (${m.score.toFixed(0)})`).join('  '));
}
