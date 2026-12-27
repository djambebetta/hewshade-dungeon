// The four screenshots, ?shot=1 to ?shot=4, are four ticks of real delves. A seed starts a run at its title page, and
// the scripted player below goes down from the first room. It only reads the run and answers with the presses a person
// has (stepRun does everything else), so no health, loot, map, tally or beast is ever set by hand. The moments were
// chosen by looking through many such delves. scripts/ruleTest.mjs replays each one from its presses alone.

import { castShadow, cutShadows, gapTo } from './shadowCutting.js';
import { throwLantern, lanternAsLight } from './lanternLight.js';
import { GEAR } from './gearEffects.js';
import { inMark } from './monsterBehaviour.js';
import { doorway, isGreat } from './floorGenerator.js';
import { beginRun, stepRun, shadowsOf, thingInReach, MOST_DRAUGHTS, STAIRS } from './runRules.js';
import { idleIntent } from './inputIntent.js';

// The tick each shot stops on, and the last presses before it where they are not the player's own choice.
const MOMENTS = [
	{ tick: 782 },
	{ tick: 15169 },
	{ tick: 8528, last: [{ satchel: true }, { cell: 4 }] },
	{ tick: 3448 },
];
const EIGHT_WAYS = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

export function stageScene(number, seed, heard) {
	const moment = MOMENTS[number - 1];
	if (!moment) throw new Error(`there is no shot ${number}`);
	return playDelve(seed, moment.tick, moment.last, heard);
}

// Play a seed for so many ticks. `heard` is told every press just before the rules get it.
export function playDelve(seed, ticks, last = [], heard = () => {}) {
	const run = beginRun(seed);
	const mind = { way: [0, 0], idle: 0, wait: 0 };
	for (let tick = 1; tick <= ticks; tick++) {
		const given = last[last.length - 1 - (ticks - tick)];
		const press = given ? { ...idleIntent(), ...given } : nextPress(run, mind);
		heard(press, run);
		stepRun(run, press, 1 / 60);
	}
	return run;
}

function nextPress(run, mind) {
	const press = idleIntent();
	if (run.state !== 'play') return { ...press, confirm: true };
	const { hero } = run;
	if (run.monsters.length > 0) fight(run, mind, press);
	else explore(run, press);
	if (hero.health < 50 && hero.draughts > 0) press.drink = true;
	return press;
}

// Between fights: wear the best blade, gather what lies about, then take the nearest unopened door, wardens last.
function explore(run, press) {
	const { hero, lantern } = run;
	const worth = (id) => (GEAR[id].chains ? 4 : 0) + GEAR[id].reach / 1000;
	const better = hero.bag.findIndex((id) => GEAR[id].slot === 'blade' && worth(id) > worth(hero.blade));
	if (run.satchel) return Object.assign(press, better < 0 ? { satchel: true } : { digit: better + 1 });
	if (better >= 0) return Object.assign(press, { satchel: true });
	const near = thingInReach(run);
	const find = run.loot.filter(({ kind }) => (GEAR[kind] ? hero.bag.length < 6 : kind !== 'draught' || hero.draughts < MOST_DRAUGHTS)).sort((a, b) => gapTo(a, hero) - gapTo(b, hero))[0];
	if (find) {
		press.use = near?.type === 'gear' && run.tick % 20 === 0;
		return walkTo(run, press, find);
	}
	if (lantern.state === 'planted') press.lantern = true;
	const door = nextDoor(run);
	press.use = door ? near?.door === door && run.tick % 20 === 0 : near?.type === 'stairs';
	return walkTo(run, press, door ? doorway(door) : { x: STAIRS.x, y: STAIRS.y + 70 });
}

// The first door on the way to a room that is new, or back to the stairs when none is.
function nextDoor(run) {
	const { rooms } = run.floor;
	for (const wanted of [(room) => !room.entered && !isGreat(room), (room) => !room.entered, (room) => room.kind === 'warden']) {
		const queue = [[run.room, null]];
		const been = new Set([run.room]);
		for (const [room, first] of queue) {
			if (wanted(room)) return first;
			for (const door of room.doors) {
				const next = rooms[door.to];
				if (been.has(next) || !room.entered || (door.locked && run.hero.keys < 1)) continue;
				been.add(next);
				queue.push([next, first ?? door]);
			}
		}
	}
	return null;
}

// Hold the keys that lead there: a flood from the goal over 40 px cells finds the way round stone
// and past the doors it does not want.
function walkTo(run, press, place) {
	const { hero, blocks } = run;
	const cellOf = (p) => [Math.floor(Math.max(100, Math.min(1180, p.x)) / 40), Math.floor(Math.max(180, Math.min(700, p.y)) / 40)];
	const middle = ([x, y]) => ({ x: x * 40 + 20, y: y * 40 + 20 });
	const home = cellOf(hero).join();
	const queue = [cellOf(place)];
	const been = new Set([queue[0].join()]);
	let goal = place;
	for (const cell of queue) {
		if (cell.join() === home) break;
		for (const [dx, dy] of EIGHT_WAYS) {
			const next = [cell[0] + dx, cell[1] + dy];
			const { x, y } = middle(next);
			if (been.has(next.join()) || x < 120 || x > 1160 || y < 200 || y > 680 || [[24, 0], [-24, 0], [0, 24], [0, -24]].some(([ox, oy]) => blocks(x + ox, y + oy))) continue;
			been.add(next.join());
			queue.push(next);
			if (next.join() === home && cell !== queue[0]) goal = middle(cell);
		}
	}
	const key = (gap) => (Math.abs(gap) > 6 ? Math.sign(gap) : 0);
	return Object.assign(press, { aim: { x: place.x, y: place.y }, moveX: key(goal.x - hero.x), moveY: key(goal.y - hero.y) });
}

// In a fight: keep off the red, throw so that shadows fall within reach, and cut, winding beasts first.
function fight(run, mind, press) {
	const { hero, lantern, monsters, blocks } = run;
	const { reach, chains } = GEAR[hero.blade];
	const marks = monsters.flatMap((m) => m.marks);
	const threat = (x, y) => marks.filter((mark) => inMark(mark, { x, y }, 24)).length;
	const cutsFrom = (x, y, shadows) => cutShadows({ x, y, ax: 1, ay: 0, reach: reach - 6, arc: Math.PI * 2 }, shadows, chains);
	const near = [...monsters].sort((a, b) => gapTo(a, hero) - gapTo(b, hero))[0];
	const value = (cuts) => cuts.reduce((sum, { shadow: { owner, light } }) => sum + (light.weak ? 0.5 : 1) * (owner.marks.length > 0 && !owner.braced ? 2 : 1), 0);
	press.aim = { x: near.x, y: near.y };
	const shadows = shadowsOf(run).filter((shadow) => !shadow.light.carried);
	const danger = threat(hero.x, hero.y);
	const cuts = cutsFrom(hero.x, hero.y, shadows);

	if (run.tick % 6 === 0 || (danger && !mind.danger)) {
		const score = ([x, y]) => {
			const place = { x: hero.x + x * 70, y: hero.y + y * 70 };
			if ([[20, 0], [-20, 0], [0, 20], [0, -20]].some(([dx, dy]) => blocks(place.x + dx, place.y + dy))) return -1e6;
			const gap = gapTo(place, near);
			return -400 * threat(place.x, place.y) + 12 * value(cutsFrom(place.x, place.y, shadows))
				- (gap < near.r + 70 ? 30 : 0) - Math.max(0, gap - reach - 60) / 8 - gapTo(place, { x: 640, y: 440 }) / 60;
		};
		mind.way = [[0, 0], ...EIGHT_WAYS].map((way) => [score(way), way]).sort((a, b) => b[0] - a[0])[0][1];
	}
	mind.danger = danger;
	[press.moveX, press.moveY] = mind.way;
	if (danger && marks.some((mark) => mark.life - mark.t < 0.16 && inMark(mark, hero, 24))) press.dodge = true;

	mind.idle = cuts.length > 0 ? 0 : mind.idle + 1;
	if (cuts.length > 0) {
		const pick = cuts.filter((cut) => !cut.from).sort((a, b) => value([b]) - value([a]) || a.shadow.owner.health - b.shadow.owner.health)[0];
		press.aim = { x: pick.x, y: pick.y };
		// A beast winding up is worth a short wait: that cut is SEVERED.
		mind.wait = pick.shadow.owner.marks.length > 0 ? 40 : mind.wait + 1;
		press.swing = !hero.swing && mind.wait >= 40;
		if (press.swing) mind.wait = 0;
	} else if (lantern.state === 'planted' && mind.idle > 45) press.lantern = true;
	else if (lantern.state === 'carried' && run.tick % 6 === 0) {
		let most = 0;
		for (let i = 0; i < 48; i++) {
			const [angle, far] = [(i * Math.PI) / 12, i < 24 ? 400 : 240];
			const trial = { ...lantern };
			throwLantern(trial, hero, hero.x + Math.cos(angle) * far, hero.y + Math.sin(angle) * far, blocks);
			const light = { ...lanternAsLight(trial), x: trial.toX, y: trial.toY, stretch: GEAR[hero.lens]?.stretch };
			const worth = value(cutsFrom(hero.x, hero.y, monsters.map((m) => castShadow(light, m, blocks)).filter(Boolean)));
			if (worth > most) [most, press.aim, press.lantern] = [worth, { x: trial.toX, y: trial.toY }, true];
		}
	}
}
