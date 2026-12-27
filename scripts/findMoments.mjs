// Looks through real delves for the ticks worth a screenshot. Run: node scripts/findMoments.mjs [first seed] [last seed] [ticks each]
// It changes nothing: the ticks it prints are put in floorVignettes.js by hand, the seeds in shots.json.
const load = (name) => import(new URL(`../game/src/${name}.js`, import.meta.url));
const { playDelve } = await load('floorVignettes');
const { shadowsOf } = await load('runRules');
const { GEAR } = await load('gearEffects');

const [first, last] = [Number(process.argv[2] ?? 1), Number(process.argv[3] ?? 10)];
const TICKS = Number(process.argv[4] ?? 15_000);
const fresh = (run, kind, tone, age) => run.fx.filter((e) => e.kind === kind && (!tone || e.tone === tone) && e.age < age);
const lying = (run) => run.loot.filter((item) => GEAR[item.kind]);
const onStage = (p) => p.x > 150 && p.x < 1130 && p.y > 230 && p.y < 660;

// Each returns 0 for a tick that will not do, or how good it is.
const WANTED = {
  cover(run) {
    if (run.floorIndex !== 0 || run.monsters.length < 3 || run.room.doors.some((d) => d.side === 'north')) return 0;
    const cuts = fresh(run, 'number', 'severed', 0.35).filter((n) => n.age > 0.1 && n.x > 250 && n.x < 1000);
    if (cuts.length === 0 || run.lantern.state !== 'planted' || run.lantern.throwTrailTimer < 0.5) return 0;
    const flown = Math.hypot(run.lantern.toX - run.lantern.throwFromX, run.lantern.toY - run.lantern.throwFromY);
    if (run.monsters.some((m) => m.x > 300 && m.x < 1060 && m.y - m.h < 130)) return 0;
    // A telegraph counts when the numbers and the Hewer do not hide it.
    const clear = (p) => [...cuts, run.hero].every((q) => Math.hypot(p.x - q.x, p.y - q.y) > 130);
    const marks = run.monsters.flatMap((m) => m.marks).filter((m) => m.t / m.life > 0.25 && clear(m.kind === 'lane' ? { x: m.x + m.ux * 70, y: m.y + m.uy * 70 } : m)).length;
    return 10 + run.monsters.length * 3 + marks * 12 + lying(run).length * 8 + run.loot.length * 2 + flown / 60 + (onStage(run.hero) ? 6 : 0)
      - (cuts.some((n) => Math.hypot(n.x - run.hero.x, n.y + 40 - (run.hero.y - 60)) < 170) ? 9 : 0) - (run.loot.some((i) => Math.hypot(i.x - run.hero.x, i.y - run.hero.y + 40) < 110) ? 5 : 0);
  },
  boss(run) {
    const abbot = run.monsters.find((m) => m.kind === 'abbot');
    if (!abbot || abbot.phase < 2 || run.lantern.state !== 'planted') return 0;
    const { hero } = run;
    const marks = abbot.marks.filter((m) => m.t / m.life > 0.35).length;
    const cuts = fresh(run, 'number', 'severed', 0.35).length * 2 + fresh(run, 'number', 'shadow', 0.35).length;
    return marks && cuts ? 10 + marks * 2 + cuts * 5 + (run.monsters.length - 1) * 4 + (abbot.mind === 'toll' ? 10 : 0) + run.lantern.throwTrailTimer * 4 + (onStage(hero) ? 5 : 0)
      + (Math.abs(hero.x - abbot.x) > 140 ? 10 : 0) - (run.fx.some((n) => n.kind === 'number' && Math.hypot(n.x - hero.x, n.y - hero.y + 60) < 130) ? 8 : 0) : 0;
  },
  satchel(run) {
    const { hero } = run;
    if (run.floorIndex !== 2 || !run.room.cleared || hero.x > 370 || hero.x < 130 || run.lantern.state !== 'carried' || hero.bag.length < 5 || !hero.lens || !hero.charm) return 0;
    const near = lying(run).filter((item) => item.x > 170 && item.x < 330 && item.y < 560 && item.age > 0.4).length;
    return 10 + hero.bag.length + near * 12 + (GEAR[hero.blade].temper ? 4 : 0) + run.loot.filter((i) => i.x < 420).length * 3 + run.room.husks.filter((h) => h.x < 420).length * 2 + (Math.abs(hero.y - 420) < 160 ? 4 : 0);
  },
  chain(run) {
    if (run.floorIndex !== 1) return 0;
    if (run.fx.some((e) => e.kind === 'cut' && e.age < 0.1)) return 0;
    const cuts = fresh(run, 'cut', null, 0.3).length;
    return cuts < 5 || !run.banner?.lines[0].startsWith('ONE CUT, FIVE') ? 0 : cuts * 20 + run.monsters.length * 3 + fresh(run, 'number', 'severed', 0.3).length * 6 + run.lantern.throwTrailTimer * 8 + shadowsOf(run).filter((s) => s.light.brazier).length * 2;
  },
};

const found = Object.fromEntries(Object.keys(WANTED).map((name) => [name, []]));
for (let seed = first; seed <= last; seed += 1) {
  const best = {};
  const done = new Error('done');
  try {
    playDelve(seed, TICKS, [], (press, run) => {
      if (run.state === 'dead' || run.state === 'won') throw done;
      if (run.hitStop > 0 && run.tick % 2) return;
      for (const [name, worth] of Object.entries(WANTED)) {
        const score = worth(run);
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
