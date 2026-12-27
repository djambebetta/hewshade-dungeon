// The rules of one run: rooms lock and clear, cuts sever attacks, loot goes in the satchel, keys open vaults,
// stairs lead down, and it ends. stepRun is the only thing that ever changes a run.

import { gapTo, castShadow, shadowPoint } from './shadowCutting.js';
import { newLantern, throwLantern, recallLantern, stepLantern, lanternAsLight, feedFlame } from './lanternLight.js';
import { GEAR, FINDS, swingBlade, stepThroughShadow } from './gearEffects.js';
import { tallowFrom, layWares, buyWare } from './marketStall.js';
import { spawnMonster, stepMonster, abbotLights } from './monsterBehaviour.js';
import { FLOORS, digFloor, seededRandom, roomBlocks, doorway, oppositeSide, standingPlaces } from './floorGenerator.js';
import { newHero, moveHero, startDodge, aimHero, hurtHero, drinkDraught } from './heroMovement.js';

export const STAIRS = { x: 640, y: 290 };
const HOLD_SECONDS = 0.12;
const BAG_CELLS = 6;
export const MOST_DRAUGHTS = 5;
const COUNT_WORDS = ['NO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE'];

export function beginRun(seed, floorIndex = 0) {
	const run = {
		seed, rand: seededRandom(seed), state: 'title', floorIndex, floor: null, room: null, blocks: null,
		hero: newHero(640, 440), lantern: null, monsters: [], loot: [], fx: [], tick: 0, time: 0, fade: 0,
		shake: 0, hitStop: 0, atlas: false, satchel: null, banner: null, waiting: [], told: new Set(), note: '',
		unheeded: {}, tally: newTally(), floorTally: null,
	};
	run.lantern = newLantern(run.hero);
	startFloor(run, floorIndex);
	run.fade = 0;
	return run;
}

export function stepRun(run, intent, dt) {
	run.tick += 1;
	run.note = '';
	stepBanner(run, dt);
	if (run.state !== 'play') {
		stepPages(run, intent);
		return;
	}
	if (run.satchel) return stepSatchel(run, intent);
	if (intent.atlas || (run.atlas && intent.close)) run.atlas = !run.atlas;
	if (run.atlas) return;
	if (intent.satchel) {
		run.satchel = { pick: Math.max(0, run.hero.bag.length - 1) };
		return;
	}
	run.fade = Math.max(0, run.fade - dt * 5);
	run.shake = Math.max(0, run.shake - dt * 30);
	for (const effect of run.fx) effect.age += dt;
	run.fx = run.fx.filter((effect) => effect.age < effect.life);
	if (intent.swing) run.hero.swingWish = HOLD_SECONDS;
	const presses = keepPresses(run.unheeded, intent);
	run.unheeded = {};
	if (run.hitStop > 0) {
		run.hitStop -= dt;
		run.unheeded = presses;
		return;
	}
	run.time += dt;
	heedIntent(run, presses);
	moveHero(run.hero, intent, dt, run.blocks);
	const lens = GEAR[run.hero.lens] ?? {};
	const arrived = stepLantern(run.lantern, run.hero, dt, FLOORS[run.floorIndex].drain * (lens.drain ?? 1));
	if (arrived === 'planted') {
		addEffect(run, 'ring', { x: run.lantern.x, y: run.lantern.y, r: lens.stuns ? 130 : 60, life: 0.35 });
		for (const m of run.monsters) if (lens.stuns && m.kind !== 'abbot' && gapTo(m, run.lantern) < 130 + m.r) m.stunned = lens.stuns;
	}
	stepSwing(run, dt);
	for (const monster of run.monsters) smoulder(run, monster, dt);
	if (run.state !== 'play') return;
	if (run.monsters.length === 0 && !run.room.cleared) clearRoom(run);
	const senses = monsterSenses(run);
	for (const monster of [...run.monsters]) if (run.monsters.includes(monster)) stepMonster(monster, senses, dt);
	for (const item of run.loot) item.age += dt;
	takeSmallFinds(run);
	walkThroughDoors(run);
	snapToGrid(run);
}

// Places are kept to 1/4096 px, so the same seed and presses give the same frame on every machine.
function snapToGrid(run) {
	for (const thing of [run.hero, run.lantern, ...run.monsters, ...run.monsters.flatMap((m) => m.marks)]) {
		for (const key of ['x', 'y', 'vx', 'vy', 'aimX', 'aimY', 'ux', 'uy', 'toX', 'toY']) if (key in thing) thing[key] = Math.round(thing[key] * 4096) / 4096;
	}
}

// Every light in the room, the Hewer's own lantern first: a cut through two shadows of one beast counts the first.
export function lightsOf(run) {
	const lights = [{ ...lanternAsLight(run.lantern), stretch: GEAR[run.hero.lens]?.stretch }];
	for (const monster of run.monsters) if (monster.kind === 'abbot') lights.push(...abbotLights(monster));
	return [...lights, ...run.room.braziers];
}

export function shadowsOf(run) {
	const shadows = [];
	for (const light of lightsOf(run)) {
		for (const monster of run.monsters) {
			const shadow = castShadow(light, monster, run.blocks);
			if (shadow) shadows.push(shadow);
		}
	}
	return shadows;
}

export function heroShadowOf(run) {
	return run.lantern.state === 'carried' ? null : castShadow(lightsOf(run)[0], run.hero, run.blocks);
}

export function enterRoom(run, roomId, side = null) {
	if (run.room) run.room.loot = run.loot;
	const { hero } = run;
	const room = run.floor.rooms[roomId];
	run.room = room;
	run.blocks = roomBlocks(room);
	const door = side && room.doors.find((d) => d.side === side);
	if (door) {
		const place = doorway(door);
		hero.x = place.x - place.dx * 62;
		hero.y = place.y - place.dy * 62;
	}
	hero.swing = null;
	hero.dodge = 0;
	Object.assign(run.lantern, { state: 'carried', x: hero.x, y: hero.y, z: 0, throwTrailTimer: 0 });
	Object.assign(run, { loot: room.loot, monsters: [], fx: [], fade: 1 });
	if (!room.entered) {
		room.entered = true;
		room.seen = true;
		run.floorTally.rooms += 1;
		for (const next of room.doors) run.floor.rooms[next.to].seen = true;
		if (room.roster.length === 0) clearRoom(run);
		else if (room.kind === 'skirmish') stockRoom(run);
	}
	if (!room.cleared) {
		const places = standingPlaces(room, room.roster.length, hero, run.rand);
		if (room.kind === 'boss') places[0] = { x: 640, y: 500 };
		places.forEach((place, i) => {
			const crowned = i === 0 && room.kind === 'warden';
			run.monsters.push(spawnMonster(room.roster[i], place.x, place.y, FLOORS[run.floorIndex], crowned));
		});
	}
}

export function dropLoot(run, kind, x, y, price = 0) {
	run.loot.push({ kind, x, y, price, age: 0 });
}

// A fight room's prizes lie in plain sight while the beasts guard them.
function stockRoom(run) {
	const luck = run.rand();
	const finds = [luck < 0.35 ? 'draught' : luck < 0.75 ? 'whetstone' : 'waxheart'];
	if (run.room.id === run.floor.keyRoom) finds.push('key');
	if (run.rand() < 0.6) finds.push(newGear(run, run.rand() < 0.7 ? 'blade' : 'lens'));
	standingPlaces(run.room, finds.length, run.hero, run.rand).forEach((place, i) => dropLoot(run, finds[i], place.x, place.y));
}

function newGear(run, slot) {
	const { hero } = run;
	const owned = [hero.blade, hero.lens, ...hero.bag, ...run.loot.map((item) => item.kind)];
	const fresh = Object.keys(GEAR).filter((id) => {
		const gear = GEAR[id];
		return gear.slot === slot && !owned.includes(id) && (slot === 'lens' || gear.temper);
	});
	return fresh[Math.floor(run.rand() * fresh.length)] ?? 'draught';
}

export function thingInReach(run) {
	if (!run.room.cleared) return null;
	const { hero } = run;
	const near = [];
	const consider = (type, x, y, reach, more) => {
		const gap = Math.hypot(x - hero.x, y - hero.y);
		if (gap < reach) near.push({ type, x, y, gap, ...more });
	};
	for (const item of run.loot) if (GEAR[item.kind] || item.price) consider(item.price ? 'ware' : 'gear', item.x, item.y, 84, { item });
	for (const door of run.room.doors) {
		const place = doorway(door);
		consider('door', place.x, place.y, 100, { door });
	}
	if (run.room.kind === 'warden') consider('stairs', STAIRS.x, STAIRS.y, 95, {});
	return near.sort((a, b) => a.gap - b.gap)[0] ?? null;
}

// Show a headline at once. Behind another it waits its turn, and for a clear room.
function announce(run, lines, seconds = 2.4) {
	const banner = { lines, seconds, age: 0 };
	if (run.banner) run.waiting.push(banner);
	else run.banner = banner;
}

function strike(run) {
	const { hero } = run;
	const shadows = shadowsOf(run);
	const hits = swingBlade(hero.blade, hero, run.monsters, shadows, hero.sharpness);
	for (const hit of hits) applyHit(run, hit);
	if (run.state !== 'play') return hits;
	const cuts = hits.filter((hit) => hit.kind === 'shadow').length;
	if (cuts > 0) {
		run.hitStop = Math.max(run.hitStop, 0.045);
		run.shake = Math.max(run.shake, 3);
		announceOnce(run, 'cut', ['THROW THE LANTERN', 'CUT THE SHADOW']);
		if (cuts >= 3) announceOnce(run, `chain${cuts}/${run.floorIndex}`, [`ONE CUT, ${COUNT_WORDS[Math.min(9, cuts)]} SHADOWS`]);
	}
	return hits;
}

function descend(run) {
	run.lantern.flame = Math.max(70, run.lantern.flame);
	run.hero.draughts = Math.max(2, run.hero.draughts);
	run.hero.keys = 0;
	run.state = 'play';
	startFloor(run, run.floorIndex + 1);
}

function startFloor(run, index) {
	Object.assign(run, { floorIndex: index, floor: digFloor(run.seed, index), floorTally: newTally(), waiting: [], banner: null, room: null });
	Object.assign(run.hero, { x: 640, y: 470 });
	enterRoom(run, run.floor.entryRoom);
	announce(run, [FLOORS[index].name.toUpperCase()], 1.8);
}

function stepPages(run, intent) {
	if (intent.restart && (run.state === 'dead' || run.state === 'won')) {
		const fresh = beginRun(Math.floor(run.rand() * 1e9) + 1);
		Object.assign(run, fresh, { state: 'play' });
	} else if (intent.confirm && run.state === 'title') run.state = 'play';
	else if (intent.confirm && run.state === 'report') descend(run);
}

function stepBanner(run, dt) {
	if (run.banner) {
		run.banner.age += dt;
		if (run.banner.age > run.banner.seconds) run.banner = null;
	} else if (run.waiting.length > 0 && run.room.cleared) run.banner = run.waiting.shift();
}

function keepPresses(kept, intent) {
	const presses = { ...intent };
	for (const press of ['dodge', 'use', 'lantern', 'drink', 'charm', 'click']) presses[press] ||= kept[press];
	return presses;
}

function heedIntent(run, intent) {
	const { hero, lantern } = run;
	const aim = intent.aim ?? guessAim(run, intent);
	aimHero(hero, aim.x, aim.y);
	if (intent.dodge) startDodge(hero, intent);
	const near = intent.use || intent.click ? thingInReach(run) : null;
	if (intent.click && near && gapTo(near, intent.click) < 90) useThing(run, near);
	else if (intent.click) hero.swingWish = HOLD_SECONDS;
	if (intent.use && near) useThing(run, near);
	else if (intent.use || intent.lantern) {
		if (lantern.state === 'carried') {
			const spot = intent.aim ?? aim.throwTo;
			throwLantern(lantern, hero, spot.x, spot.y, run.blocks);
		} else recallLantern(lantern);
	}
	if (intent.drink && drinkDraught(hero)) popText(run, hero.x, hero.y - 120, '+40', 'find', 0.9);
	if (intent.charm && hero.charm === 'shadestep' && hero.charmWait <= 0) {
		const step = stepThroughShadow(hero, shadowsOf(run), aim.x, aim.y, run.blocks);
		if (step) {
			hero.charmWait = GEAR.shadestep.cooldown;
			hero.safe = Math.max(hero.safe, 0.35);
			step.owner.stunned = Math.max(step.owner.stunned, step.owner.kind === 'abbot' ? 0 : 1);
			addEffect(run, 'sink', { ...step.start, life: 0.45 });
			addEffect(run, 'sink', { x: hero.x, y: hero.y, life: 0.45 });
		}
	}
	if (hero.swingWish <= 0) return;
	hero.swingWish -= 1 / 60;
	if (!hero.swing && hero.dodge <= 0) Object.assign(hero, { swing: { t: 0, landed: false }, swingWish: 0 });
}

// Without a mouse: aim at the nearest shadow in reach, then the nearest beast, then ahead. Throw past the beast.
function guessAim(run, intent) {
	const { hero } = run;
	const near = (a, b) => gapTo(a, hero) - gapTo(b, hero);
	const [beast] = [...run.monsters].sort(near);
	if (!beast) {
		const still = !intent.moveX && !intent.moveY;
		const ahead = { x: hero.x + (still ? hero.aimX : intent.moveX) * 200, y: hero.y + (still ? hero.aimY : intent.moveY) * 200 };
		return { ...ahead, throwTo: ahead };
	}
	const gap = Math.max(1, gapTo(beast, hero));
	const beyond = Math.min(400, gap + 140) / gap;
	const throwTo = { x: hero.x + (beast.x - hero.x) * beyond, y: hero.y + (beast.y - hero.y) * beyond };
	const spots = shadowsOf(run).filter((shadow) => !shadow.light.carried).flatMap((shadow) => [0.2, 0.5, 0.8, 1].map((t) => shadowPoint(shadow, t, 0)));
	const best = spots.sort(near).find((spot) => gapTo(spot, hero) < GEAR[hero.blade].reach) ?? beast;
	return { x: best.x, y: best.y, throwTo };
}

function stepSwing(run, dt) {
	const { hero } = run;
	if (!hero.swing) return;
	const gear = GEAR[hero.blade];
	hero.swing.t += dt;
	if (!hero.swing.landed && hero.swing.t >= gear.windUp) {
		const hits = strike(run);
		hero.swing.landed = hits.length > 0 || hero.swing.t >= gear.windUp + gear.active;
	}
	if (hero.swing && hero.swing.t >= gear.windUp + gear.active + gear.recovery) hero.swing = null;
}

function applyHit(run, hit) {
	const { monster } = hit;
	const { hero, floorTally } = run;
	const byShadow = hit.kind === 'shadow';
	// SEVERED: a shadow cut while its beast winds up takes double and ends the attack. The Abbot then
	// braces, and cannot be severed again until his next blow has landed.
	const severed = byShadow && !monster.braced && monster.marks.some((mark) => mark.t < mark.life);
	const damage = hit.damage * (severed ? 2 : 1);
	if (severed) {
		Object.assign(monster, { marks: [], mind: 'rest', clock: 0.9, braced: monster.kind === 'abbot' });
		run.hitStop = 0.09;
		run.shake = 7;
		floorTally.severed += 1;
		monster.severed = true;
	}
	if (byShadow) {
		monster.flash = 0.14;
		monster.recoil = 1;
		floorTally.bestCut = Math.max(floorTally.bestCut, damage);
		monster.burn = Math.max(monster.burn, GEAR[hero.blade].burns ?? 0);
		if (hit.pins) {
			if (monster.kind !== 'abbot') monster.pinned = Math.max(monster.pinned, monster.warden ? 0.7 : hit.pins);
			addEffect(run, 'nail', { x: hit.x, y: hit.y, owner: monster, life: monster.pinned || 0.5 });
		}
		if (hit.from) addEffect(run, 'link', { x: hit.from.x, y: hit.from.y, x2: hit.x, y2: hit.y, life: 0.5 });
		const across = Math.atan2(hit.shadow.uy, hit.shadow.ux) + Math.PI / 2 + 0.25;
		addEffect(run, 'cut', { x: hit.x, y: hit.y, angle: across, shadow: hit.shadow, owner: monster, chained: Boolean(hit.from), life: 0.5 });
		feedFlame(run.lantern, 1.5 + (GEAR[hero.blade].feeds ?? 0));
	} else {
		addEffect(run, 'chips', { x: monster.x - hero.aimX * monster.r, y: monster.y - monster.h * 0.35, angle: Math.atan2(-hero.aimY, -hero.aimX), life: 0.35 });
		if (monster.kind === 'kilnback') hurt(run, 4, monster.x, monster.y);
	}
	// Numbers stand over the head, or beside the Abbot's, which reaches the wall.
	const top = Math.max(230, monster.y - monster.h - 14);
	const x = monster.x + (monster.kind === 'abbot' ? 170 * (hero.x < monster.x ? 1 : -1) : 0);
	if (severed) popText(run, x, top, `-${damage}`, 'severed', 1.1);
	else if (damage > 0) popText(run, x, top, ...(byShadow ? [`-${damage}`, 'shadow', 0.9] : [`${damage}`, 'body', 0.6]));
	wound(run, monster, damage, byShadow);
}

// An Ember cut burns on: 4 a second until its 12 are spent.
function smoulder(run, monster, dt) {
	if (monster.burn <= 0 || (monster.burnClock += dt) < 1) return;
	monster.burnClock = 0;
	monster.burn -= 4;
	popText(run, monster.x, monster.y - 40, '-4', 'burn', 0.7);
	wound(run, monster, 4, true);
}

function wound(run, monster, damage, byShadow) {
	const { floorTally, hero } = run;
	monster.health -= damage;
	if (monster.health > 0) return;
	run.monsters = run.monsters.filter((other) => other !== monster);
	floorTally.beasts += 1;
	if (byShadow) {
		floorTally.byShadow += 1;
		feedFlame(run.lantern, 6);
	}
	const tallow = tallowFrom(monster, byShadow);
	hero.tallow += tallow;
	addEffect(run, 'tallow', { x: monster.x, y: monster.y, text: `+${tallow}`, life: 1 });
	run.room.husks.push({ kind: monster.kind, x: monster.x, y: monster.y, size: monster.size, warden: monster.warden, face: monster.face });
	addEffect(run, 'burst', { x: monster.x, y: monster.y - monster.h * 0.4, r: monster.r, life: 0.7 });
	if (run.rand() < 0.06) dropLoot(run, 'draught', monster.x, monster.y);
}

function clearRoom(run) {
	const { room } = run;
	room.cleared = true;
	const { kind } = room;
	if (kind === 'market') openStall(run);
	else if (kind === 'vault') {
		scatter(run, [newGear(run, 'blade'), 500, 440], [newGear(run, 'lens'), 780, 440], ['whetstone', 590, 330], ['waxheart', 690, 330]);
	} else if (kind === 'warden') {
		scatter(run, [newGear(run, 'lens'), 420, 440], [newGear(run, 'blade'), 860, 440], ['waxheart', 540, 500], ['draught', 740, 500], ['whetstone', 640, 540]);
		announce(run, ['THE STAIRS STAND OPEN']);
	} else if (kind === 'boss') endRun(run, 'won');
}

// The Chandler lays out a blade, a lens, a charm until the Hewer has one, and small finds.
function openStall(run) {
	const lens = newGear(run, 'lens');
	const kinds = [newGear(run, 'blade'), run.hero.charm ? 'draught' : 'shadestep', GEAR[lens] ? lens : 'waxheart', 'whetstone', 'waxheart'];
	for (const { kind, x, y, price } of layWares(kinds, run.floorIndex)) dropLoot(run, kind, x, y, price);
	announce(run, ['THE CHANDLER TRADES IN TALLOW']);
}

const scatter = (run, ...finds) => finds.forEach(([kind, x, y]) => dropLoot(run, kind, x, y));

function useThing(run, near) {
	const { hero } = run;
	const { item } = near;
	if (near.type === 'ware' && item.kind === 'draught' && hero.draughts >= MOST_DRAUGHTS) {
		run.note = 'full';
	} else if (near.type === 'ware' && !buyWare(hero, item)) {
		run.note = 'poor';
	} else if (item && !GEAR[item.kind]) {
		gainFind(run, item);
		run.loot = run.loot.filter((other) => other !== item);
	} else if (item) {
		run.loot = run.loot.filter((other) => other !== item);
		const { slot } = GEAR[item.kind];
		if (hero[slot] && hero.bag.length < BAG_CELLS) hero.bag.push(hero[slot]);
		else if (hero[slot]) dropLoot(run, hero[slot], item.x, item.y);
		hero[slot] = item.kind;
		hero.swing = null;
	} else if (near.type === 'door') openDoor(run, near.door);
	else endRun(run, 'report');
}

// The satchel holds the world still and swallows every press: point or 1-6 to pick and wear, I to close.
function stepSatchel(run, intent) {
	const { hero, satchel } = run;
	if (intent.satchel || intent.close) {
		run.satchel = null;
		return;
	}
	if (intent.cell >= 0) satchel.pick = intent.cell;
	if (intent.digit >= 1 && intent.digit <= BAG_CELLS) satchel.pick = intent.digit - 1;
	const wear = intent.digit > 0 || intent.use || (intent.click && intent.cell >= 0);
	const id = hero.bag[satchel.pick];
	if (!wear || !id) return;
	const { slot } = GEAR[id];
	hero.bag.splice(satchel.pick, 1, ...(hero[slot] ? [hero[slot]] : []));
	hero[slot] = id;
	hero.swing = null;
}

function openDoor(run, door) {
	if (door.locked) {
		if (run.hero.keys < 1) {
			run.note = 'locked';
			return;
		}
		run.hero.keys -= 1;
		door.locked = false;
	}
	enterRoom(run, door.to, oppositeSide(door.side));
}

function takeSmallFinds(run) {
	const { hero } = run;
	for (const item of run.loot) {
		if (GEAR[item.kind] || item.price || item.age < 0.3 || gapTo(item, hero) > 40 || (item.kind === 'draught' && hero.draughts >= MOST_DRAUGHTS)) continue;
		item.taken = true;
		gainFind(run, item);
	}
	if (run.loot.some((item) => item.taken)) run.loot = run.loot.filter((item) => !item.taken);
}

function gainFind(run, { kind, x, y }) {
	const { hero } = run;
	if (kind === 'draught') hero.draughts = Math.min(MOST_DRAUGHTS, hero.draughts + 1);
	if (kind === 'key') hero.keys += 1;
	if (kind === 'whetstone') {
		hero.whetstones += 1;
		hero.sharpness += 0.05;
	}
	if (kind === 'waxheart') {
		hero.waxhearts += 1;
		hero.maxHealth += 5;
		hero.health = Math.min(hero.maxHealth, hero.health + 10);
	}
	popText(run, x, y - 60, FINDS[kind].gain, 'find', 1.2);
}

function walkThroughDoors(run) {
	if (!run.room.cleared || run.fade > 0.4) return;
	const { hero } = run;
	for (const door of run.room.doors) {
		const place = doorway(door);
		const outward = (place.x - hero.x) * place.dx + (place.y - hero.y) * place.dy;
		const sideways = Math.abs((place.x - hero.x) * place.dy) + Math.abs((place.y - hero.y) * place.dx);
		if (outward > 27 || sideways > 52 || hero.vx * place.dx + hero.vy * place.dy < 100) continue;
		openDoor(run, door);
		return;
	}
}

function monsterSenses(run) {
	return {
		hero: run.hero, lantern: run.lantern, light: lightsOf(run)[0], heroShadow: heroShadowOf(run),
		blocks: run.blocks, rand: run.rand, time: run.time, monsters: run.monsters,
		drinkFlame: (amount) => feedFlame(run.lantern, -amount),
		shake: (amount) => { run.shake = Math.max(run.shake, amount); },
		landed: (mark) => addEffect(run, 'blast', { mark, life: 0.35 }),
		wake: (abbot) => {
			run.shake = 12;
			addEffect(run, 'burst', { x: abbot.x, y: abbot.y - 200, r: 160, life: 0.9 });
			popText(run, abbot.x, abbot.y - 130, 'HIS CROWN BURNS', 'severed', 1.6);
			for (const x of [330, 950]) run.monsters.push(spawnMonster('gnarl', x, 560, FLOORS[run.floorIndex]));
		},
		hurtHero: (damage, x, y) => hurt(run, damage, x, y),
	};
}

// The one way the hero is hurt, by anything at (x, y). At 0 health the run ends.
function hurt(run, damage, x, y) {
	const { hero } = run;
	if (run.state !== 'play' || !hurtHero(hero, damage)) return false;
	run.shake = Math.max(run.shake, 5);
	popText(run, hero.x, hero.y - 120, `-${damage}`, 'hurt', 0.8);
	addEffect(run, 'chips', { x: hero.x, y: hero.y - 50, angle: Math.atan2(hero.y - y, hero.x - x), life: 0.35 });
	if (hero.health <= 0) endRun(run, 'dead');
	return true;
}

function endRun(run, state) {
	Object.assign(run, { state, banner: null, waiting: [], fx: [] });
	for (const key of ['rooms', 'beasts', 'byShadow', 'severed']) run.tally[key] += run.floorTally[key];
	run.tally.bestCut = Math.max(run.tally.bestCut, run.floorTally.bestCut);
}

function announceOnce(run, key, lines) {
	if (run.told.has(key)) return;
	run.told.add(key);
	announce(run, lines);
}

function addEffect(run, kind, details) {
	run.fx.push({ kind, age: 0, born: run.tick, ...details });
}

// A number that would cover a fresh one steps up over it, or aside when it is already near the wall.
function popText(run, x, y, text, tone, life) {
	const covers = (n) => {
		const big = n.tone === 'severed' || tone === 'severed';
		return n.kind === 'number' && n.age < 0.6 && Math.abs(n.x - x) < (big ? 190 : 100) && Math.abs(n.y - y) < (big ? 96 : 52);
	};
	while (run.fx.some(covers)) [x, y] = y > 250 ? [x, y - 30] : [x + 60, y];
	addEffect(run, 'number', { x, y, text, tone, life });
}

function newTally() {
	return { rooms: 0, beasts: 0, byShadow: 0, severed: 0, bestCut: 0 };
}
