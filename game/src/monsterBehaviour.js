// The five beasts, their crowned wardens and the Unlit Abbot: what each wants and how each attacks.
// Every attack is announced by a mark on the floor that shows exactly where it will land.

import { gapTo, shadowPoint } from './shadowCutting.js';

const DARK_HASTE = 1.35;

export const MONSTERS = {
	gnarl: { r: 28, h: 90, health: 48, damage: 12, speed: 96, wardenHealth: 3 },
	wickmoth: { r: 20, h: 50, health: 20, damage: 6, speed: 130, wardenHealth: 4 },
	stilter: { r: 24, h: 190, health: 40, damage: 12, speed: 88, wardenHealth: 3 },
	kilnback: { r: 44, h: 130, health: 120, damage: 22, speed: 58, wardenHealth: 2, armoured: true },
	stitcher: { r: 22, h: 110, health: 56, damage: 12, speed: 150, wardenHealth: 3 },
	abbot: { r: 70, h: 300, health: 4000, damage: 16, speed: 34, wardenHealth: 1, armoured: true },
};

const MINDS = { gnarl: stepGnarl, wickmoth: stepWickmoth, stilter: stepStilter, kilnback: stepKilnback, stitcher: stepStitcher, abbot: stepAbbot };

export function spawnMonster(kind, x, y, floor, warden = false) {
	const base = MONSTERS[kind];
	const size = warden ? 1.35 : 1;
	const health = Math.round(base.health * (kind === 'abbot' ? 1 : floor.health) * (warden ? base.wardenHealth : 1));
	return {
		kind, warden, size, x, y, r: base.r * size, h: base.h * size, health, maxHealth: health,
		damage: Math.round(base.damage * floor.damage), speed: base.speed, armoured: Boolean(base.armoured),
		mind: 'walk', clock: 0, wait: 0.8, pinned: 0, stunned: 0, flash: 0, recoil: 0, gait: x * 0.01, face: -1,
		marks: [], ux: 0, uy: 0, sidestep: 0, burn: 0, burnClock: 0, phase: 1, braced: false, lampAngle: 0,
	};
}

// Advance one beast by one tick. `room` gives it the hero, the lantern, the walls and a way to hurt.
export function stepMonster(m, room, dt) {
	m.flash = Math.max(0, m.flash - dt);
	m.recoil = Math.max(0, m.recoil - dt * 6);
	if (m.kind === 'abbot' && m.phase === 1 && m.health <= m.maxHealth / 2) {
		Object.assign(m, { phase: 2, mind: 'wake', clock: 1.1, marks: [], braced: false, pinned: 0 });
		room.wake(m);
	}
	if (m.kind === 'abbot') m.lampAngle += dt * (m.phase === 2 ? 1 : 0.7);
	if (m.wait > 0) {
		m.wait -= dt;
		return;
	}
	if (m.pinned > 0) {
		m.pinned -= dt;
		return;
	}
	if (m.stunned > 0) {
		m.stunned -= dt;
		m.marks = [];
		m.mind = 'walk';
		return;
	}
	m.clock -= dt;
	for (const mark of m.marks) mark.t = Math.min(mark.life, mark.t + dt);
	if (m.mind === 'rest' && m.clock <= 0) m.mind = 'walk';
	const target = room.hero;
	if (Math.abs(target.x - m.x) > 8 && m.mind === 'walk') m.face = Math.sign(target.x - m.x);
	MINDS[m.kind](m, room, dt);
}

// The Abbot's own lamp is a second light that sweeps his shadow round; in his second phase he has two.
// Cuts on a shadow thrown by a lamp or a brazier deal half.
export function abbotLights(m) {
	return [0, Math.PI].slice(0, m.phase).map((turn) => ({
		x: m.x + Math.cos(m.lampAngle + turn) * 190, y: m.y + Math.sin(m.lampAngle + turn) * 130, radius: 460, carried: false, weak: true,
	}));
}

// Would this mark strike a body at p, give or take `slack` pixels?
export function inMark(mark, p, slack = 0) {
	if (mark.kind === 'circle') return gapTo(p, mark) < mark.r + slack;
	const along = (p.x - mark.x) * mark.ux + (p.y - mark.y) * mark.uy;
	const across = (p.y - mark.y) * mark.ux - (p.x - mark.x) * mark.uy;
	return along > -slack && along < mark.long + slack && Math.abs(across) < mark.wide / 2 + slack;
}

export function slideBody(body, dx, dy, blocks, foot = Math.min(24, body.r)) {
	const solid = (x, y) => blocks(x - foot, y) || blocks(x + foot, y) || blocks(x, y - foot) || blocks(x, y + foot);
	let blocked = false;
	if (solid(body.x + dx, body.y)) blocked = Math.abs(dx) > 0.01;
	else body.x += dx;
	if (solid(body.x, body.y + dy)) blocked ||= Math.abs(dy) > 0.01;
	else body.y += dy;
	return blocked;
}

// Gnarl: walks in, crouches, then lunges in a straight line.
function stepGnarl(m, room, dt) {
	const d = gapTo(m, room.hero);
	if (m.mind === 'walk') {
		if (d < 150) aimLane(m, room, 'crouch', 0.5, 150);
		else walkTo(m, room, room.hero.x, room.hero.y, dt);
	} else if (m.mind === 'crouch' && m.clock <= 0) {
		beginRush(m, 0.2);
	} else if (m.mind === 'rush') {
		rushAlong(m, room, 750, dt);
		if (m.clock <= 0) rest(m, 0.8);
	}
}

// Wickmoth: drinks a planted flame, and dusts the hero only when the lantern is carried.
function stepWickmoth(m, room, dt) {
	const { lantern, hero } = room;
	if (m.mind === 'dust') {
		if (m.clock > 0) return;
		landMarks(m, room);
		rest(m, 1.4);
		return;
	}
	if (lantern.state === 'planted') {
		if (gapTo(m, lantern) > 46) walkTo(m, room, lantern.x, lantern.y, dt);
		else room.drinkFlame(6 * dt);
	} else if (m.mind === 'walk' && gapTo(m, hero) < 70) {
		m.marks = [circleMark(m.x, m.y, 74, 0.6)];
		m.mind = 'dust';
		m.clock = 0.6;
	} else {
		const drift = Math.sin(room.time * 2 + m.gait) * 90;
		walkTo(m, room, hero.x + drift, hero.y - 20, dt, m.mind === 'rest' ? 0.4 : 0.8);
	}
}

// Stilter: keeps its distance and lobs clay shards at a marked spot.
function stepStilter(m, room, dt) {
	const { hero } = room;
	const d = gapTo(m, hero);
	if (m.mind === 'throw') {
		if (m.clock > 0) return;
		landMarks(m, room);
		rest(m, 1.5);
		return;
	}
	const last = room.monsters.length === 1;
	if (d < 230 && !last) walkTo(m, room, m.x * 2 - hero.x, m.y * 2 - hero.y, dt);
	else if (d > 360) walkTo(m, room, hero.x, hero.y, dt);
	else if (m.mind === 'walk') {
		m.marks = [circleMark(hero.x + hero.vx * 0.25, hero.y + hero.vy * 0.25, 64, 0.95)];
		m.mind = 'throw';
		m.clock = 0.95;
	}
}

// Kilnback: charges until it meets a wall, and stuns itself when it does.
function stepKilnback(m, room, dt) {
	if (m.mind === 'walk') {
		if (gapTo(m, room.hero) < 460 && m.clock <= 0) aimLane(m, room, 'stoke', 0.8, 900);
		else walkTo(m, room, room.hero.x, room.hero.y, dt);
	} else if (m.mind === 'stoke' && m.clock <= 0) {
		beginRush(m, 2);
	} else if (m.mind === 'rush') {
		if (rushAlong(m, room, 520, dt)) {
			m.marks = [];
			m.stunned = 1.5;
			m.clock = 1.6;
			room.shake(6);
		} else if (m.clock <= 0) rest(m, 1.6);
	}
}

// Stitcher: runs to the hero's own shadow and stabs it. With no shadow to stab it only jabs.
function stepStitcher(m, room, dt) {
	if (m.mind === 'stab') {
		if (m.clock > 0) return;
		const mark = m.marks[0];
		const shade = room.heroShadow;
		const caught = shade && [0.1, 0.35, 0.6, 0.85].some((t) => {
			return gapTo(shadowPoint(shade, t, 0), mark) < mark.r;
		});
		if (caught) room.hurtHero(m.damage, m.x, m.y);
		else landMarks(m, room);
		rest(m, 1);
		return;
	}
	if (m.mind === 'rest') return;
	const goal = room.heroShadow ? shadowPoint(room.heroShadow, 0.45, 0) : room.hero;
	const near = room.heroShadow ? 40 : 66;
	if (gapTo(m, goal) > near) {
		walkTo(m, room, goal.x, goal.y, dt, room.heroShadow ? 1 : 0.5);
		return;
	}
	m.marks = [circleMark(goal.x, goal.y, 44, 0.5)];
	m.mind = 'stab';
	m.clock = 0.5;
}

// The Abbot, phase one: three slams, one under the hero. At half health his crown catches fire, he calls two
// Gnarls and hangs a second lamp; from then on every other blow is the Toll, six spokes with safe ground between.
function stepAbbot(m, room, dt) {
	if (m.mind === 'slam' || m.mind === 'toll') {
		if (m.clock > 0) return;
		landMarks(m, room);
		room.shake(m.mind === 'toll' ? 8 : 5);
		m.braced = false;
		rest(m, m.phase === 2 ? 1.2 : 1.9);
	} else if (m.mind === 'rest') {
		walkTo(m, room, 640, 520, dt);
	} else if (m.mind === 'walk') {
		const { hero, rand } = room;
		m.tolling = m.phase === 2 && !m.tolling;
		m.mind = m.tolling ? 'toll' : 'slam';
		m.clock = m.tolling ? 1.15 : 1;
		if (m.tolling) {
			const toHero = Math.atan2(hero.y - m.y, hero.x - m.x);
			m.marks = Array.from({ length: 6 }, (_, i) => laneMark(m, room, toHero + (i * Math.PI) / 3, 74, 1200, m.clock));
			return;
		}
		m.marks = [circleMark(hero.x, hero.y, 92, 1)];
		for (let i = 0; i < m.phase * 2; i++) m.marks.push(circleMark(150 + rand() * 980, 230 + rand() * 420, 92, 1));
	} else if (m.clock <= 0) rest(m, 0.3);
}

function walkTo(m, room, x, y, dt, pace = 1) {
	const d = Math.hypot(x - m.x, y - m.y);
	if (d < 4) return;
	const lit = gapTo(m, room.light) < room.light.radius;
	const speed = m.speed * pace * (lit ? 1 : DARK_HASTE);
	let ux = (x - m.x) / d;
	let uy = (y - m.y) / d;
	for (const other of room.monsters) {
		const gap = gapTo(m, other);
		const apart = (m.r + other.r) * 0.95;
		if (other === m || gap > apart || gap < 0.5) continue;
		ux += ((m.x - other.x) / gap) * 1.2;
		uy += ((m.y - other.y) / gap) * 1.2;
	}
	if (m.sidestep > 0) {
		m.sidestep -= dt;
		[ux, uy] = [ux * 0.2 - uy * m.ux, uy * 0.2 + ux * m.ux];
	}
	const step = Math.min(d, speed * dt);
	const long = Math.max(1, Math.hypot(ux, uy));
	if (slideBody(m, (ux / long) * step, (uy / long) * step, room.blocks) && m.sidestep <= 0) {
		m.sidestep = 0.5;
		m.ux = room.rand() < 0.5 ? 1 : -1;
	}
	m.gait += step * 0.05;
}

function aimLane(m, room, mind, seconds, long) {
	const lane = laneMark(m, room, Math.atan2(room.hero.y - m.y, room.hero.x - m.x), m.r * 2, long, seconds);
	Object.assign(m, { ux: lane.ux, uy: lane.uy, marks: [lane], mind, clock: seconds });
}

function laneMark(m, room, angle, wide, long, life) {
	const ux = Math.cos(angle);
	const uy = Math.sin(angle);
	let reach = 0;
	while (reach < long && !room.blocks(m.x + ux * (reach + 24), m.y + uy * (reach + 24))) reach += 10;
	return { kind: 'lane', x: m.x, y: m.y, ux, uy, long: reach, wide, t: 0, life };
}

function beginRush(m, seconds) {
	m.mind = 'rush';
	m.clock = seconds;
	m.struck = false;
}

function rushAlong(m, room, speed, dt) {
	const blocked = slideBody(m, m.ux * speed * dt, m.uy * speed * dt, room.blocks);
	m.gait += speed * dt * 0.05;
	if (!m.struck && gapTo(m, room.hero) < m.r + room.hero.r) m.struck = room.hurtHero(m.damage, m.x, m.y);
	return blocked;
}

function landMarks(m, room) {
	for (const mark of m.marks) {
		room.landed(mark);
		if (inMark(mark, room.hero, 6)) room.hurtHero(m.damage, mark.x, mark.y);
	}
}

function rest(m, seconds) {
	m.marks = [];
	m.mind = 'rest';
	m.clock = seconds;
}

function circleMark(x, y, r, life) {
	return { kind: 'circle', x, y, r, t: 0, life };
}
