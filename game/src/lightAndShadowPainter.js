// Puts one picture together in order: stone, light, shadows, actors, slashes, numbers.
// All flicker comes from the tick count, so a frame always paints the same way.

import { shadowInReach } from './shadowCutting.js';
import { GEAR } from './gearEffects.js';
import { pillarSquares, FLOORS } from './floorGenerator.js';
import { throwPoint } from './lanternLight.js';
import { lightsOf, shadowsOf, heroShadowOf } from './runRules.js';
import { INK, roomPicture, paintDoors, paintDoorSpill, paintPillar, paintStairs, grain, blend, box, nib, disc, ring, path, pushTo } from './roomPainter.js';
import { paintMonster, paintBeastSolid, paintShade, paintHusk, paintHero, paintHeroSolid, paintLantern, paintLoot, brightness } from './creaturePainter.js';

export const DISPLAY_FONT = '"DejaVu Serif Condensed", "Palatino Linotype", Palatino, Georgia, serif';
const AMBIENT = ['#5C606C', '#5E5A66', '#565C6A', '#4C5262'];
let lightMap = null;
let oneLight = null;

export function paintScene(ctx, run, steady) {
	const shake = steady ? 0 : run.shake;
	ctx.save();
	box(ctx, '#0B0D10', 0, 0, 1280, 800);
	ctx.translate(Math.round(Math.sin(run.tick * 2.1) * shake), Math.round(run.viewY + Math.cos(run.tick * 2.7) * shake));
	const shadows = shadowsOf(run);
	const lights = lightsOf(run);
	ctx.drawImage(roomPicture(run), 0, 0);
	paintDoors(ctx, run);
	paintLightMap(ctx, run, lights, shadows);
	if (run.room.kind === 'warden' && run.room.cleared) paintStairs(ctx, run.tick);
	for (const door of run.room.doors) paintDoorSpill(ctx, run, door, paintShade);
	if (run.lantern.throwTrailTimer > 0) paintThrownLight(ctx, run.lantern, shadows);
	paintShadows(ctx, run, shadows);
	for (const monster of run.monsters) for (const mark of monster.marks) paintMark(ctx, mark, monster);
	paintActors(ctx, run, lights[0]);
	if (run.lantern.throwTrailTimer > 0) paintThrowArc(ctx, run.lantern);
	for (const effect of run.fx) EFFECTS[effect.kind]?.(ctx, effect, effect.age / effect.life);
	if (run.fade > 0) box(ctx, `rgba(8,10,14,${run.fade})`, -20, -100, 1320, 1000);
	ctx.restore();
}

// Multiply the room by its light: a cool ambient, plus each lamp with the shadows taken out of it.
function paintLightMap(ctx, run, lights, shadows) {
	lightMap ??= smallCanvas();
	oneLight ??= smallCanvas();
	const map = lightMap.getContext('2d');
	map.globalCompositeOperation = 'source-over';
	box(map, AMBIENT[run.floorIndex], 0, 0, 640, 400);
	map.globalCompositeOperation = 'lighter';
	for (const light of lights) {
		const beam = oneLight.getContext('2d');
		beam.setTransform(1, 0, 0, 1, 0, 0);
		beam.globalCompositeOperation = 'source-over';
		beam.clearRect(0, 0, 640, 400);
		beam.setTransform(0.5, 0, 0, 0.5, 0, 0);
		const flicker = 1 + (grain(run.tick >> 2, 11) - 0.5) * 0.03;
		const reach = light.radius * 1.14 * flicker;
		const pool = beam.createRadialGradient(light.x, light.y, 10, light.x, light.y, reach);
		blend(pool, [[0, 'rgba(178,160,118,1)'], [0.74, 'rgba(172,146,96,0.88)'], [0.89, 'rgba(150,104,54,0.5)'], [1, 'rgba(120,64,30,0)']]);
		box(beam, pool, 0, 0, 1280, 800);
		beam.globalCompositeOperation = 'destination-out';
		for (const square of pillarSquares(run.room)) subtractPillar(beam, light, square);
		for (const shadow of shadows) if (shadow.light.x === light.x && shadow.light.y === light.y) layShadow(beam, shadow, '#000', 0);
		map.drawImage(oneLight, 0, 0);
	}
	ctx.save();
	ctx.globalCompositeOperation = 'multiply';
	ctx.drawImage(lightMap, 0, 0, 1280, 800);
	ctx.restore();
}

function smallCanvas() {
	const canvas = document.createElement('canvas');
	canvas.width = 640;
	canvas.height = 400;
	return canvas;
}

// A pillar hides everything between its two outermost corners as seen from the light.
function subtractPillar(ctx, light, square) {
	const middle = Math.atan2(square.y + 40 - light.y, square.x + 40 - light.x);
	const corners = [[0, 0], [80, 0], [80, 80], [0, 80]].map(([dx, dy]) => {
		const x = square.x + dx;
		const y = square.y + dy;
		const angle = Math.atan2(y - light.y, x - light.x) - middle;
		return { x, y, turn: Math.atan2(Math.sin(angle), Math.cos(angle)) };
	}).sort((a, b) => a.turn - b.turn);
	const a = corners[0];
	const b = corners[3];
	const far = (p) => [light.x + (p.x - light.x) * 14, light.y + (p.y - light.y) * 14];
	ctx.fillStyle = 'rgba(0,0,0,0.88)';
	path(ctx, [[a.x, a.y], [...far(a)], [...far(b)], [b.x, b.y]]);
	ctx.fill();
}

// Draw a body's own outline laid flat along the floor, stretched away from the light.
function layShadow(ctx, shadow, colour, swell) {
	const { owner, ux, uy } = shadow;
	const stretch = (shadow.full + shadow.r) / owner.h;
	const wide = 1.1 + 0.12 * (shadow.w1 / shadow.w0);
	ctx.save();
	ctx.transform(-uy * wide, ux * wide, -ux * stretch, -uy * stretch, shadow.x, shadow.y);
	if (owner.kind) paintBeastSolid(ctx, owner, colour, swell);
	else paintHeroSolid(ctx, owner, colour, swell);
	ctx.restore();
}

// A fresh throw: a ring where the lantern landed, its light fanning onto the nearest beast's back.
function paintThrownLight(ctx, lantern, shadows) {
	ctx.save();
	ctx.globalAlpha = Math.min(1, lantern.throwTrailTimer * 2);
	const lit = shadows.filter((shadow) => !shadow.light.weak).sort((a, b) => a.d - b.d)[0];
	if (lit) {
		const { x, y, ux, uy, d } = lit;
		const wide = lit.owner.r * 1.8;
		const fan = ctx.createRadialGradient(lantern.x, lantern.y, 20, lantern.x, lantern.y, d + 40);
		blend(fan, [[0, 'rgba(255,240,180,0.95)'], [1, 'rgba(255,200,100,0.6)']]);
		ctx.fillStyle = fan;
		path(ctx, [[x - uy * wide, y + ux * wide], [lantern.x, lantern.y], [x + uy * wide, y - ux * wide]]);
		ctx.fill();
		nib(ctx, '#FFD27A', 5);
		ctx.stroke();
	}
	if (lantern.state === 'planted') {
		for (const [colour, width] of [['#A8501E', 12], ['#FFD27A', 6]]) {
			nib(ctx, colour, width);
			ring(ctx, lantern.x, lantern.y, 58, 27);
		}
	}
	ctx.restore();
}

// The way the lantern really flew, from the hand as far as it has come, in embers and arrowheads.
function paintThrowArc(ctx, lantern) {
	const flown = lantern.state === 'flying' ? lantern.t : 1;
	const at = (t) => {
		const p = throwPoint(lantern, t);
		return [p.x, p.y - p.z - 40];
	};
	const points = Array.from({ length: 25 }, (_, i) => at((flown * i) / 24));
	ctx.save();
	ctx.globalAlpha = Math.min(1, lantern.throwTrailTimer * 2);
	ctx.lineCap = ctx.lineJoin = 'round';
	for (const [colour, width, dash] of [['rgba(240,112,46,0.4)', 28, []], [INK, 19, [1, 27]], ['#FFC24A', 13, [1, 27]]]) {
		nib(ctx, colour, width);
		ctx.setLineDash(dash);
		path(ctx, points);
		ctx.stroke();
	}
	ctx.setLineDash([]);
	for (const t of [0.3, 0.6, 0.88]) {
		if (t > flown) continue;
		const [x, y] = at(t);
		const [x2, y2] = at(t + 0.02);
		pushTo(ctx, x, y);
		ctx.rotate(Math.atan2(y2 - y, x2 - x));
		path(ctx, [[-13, -17], [17, 0], [-13, 17], [-5, 0]], true);
		nib(ctx, INK, 8);
		ctx.stroke();
		ctx.fillStyle = '#FFE3A1';
		ctx.fill();
		ctx.restore();
	}
	ctx.restore();
}

function paintShadows(ctx, run, shadows) {
	const { hero } = run;
	const splits = run.fx.filter((effect) => effect.kind === 'cut' && effect.age < 0.4);
	const reach = GEAR[hero.blade].reach;
	ctx.save();
	ctx.beginPath();
	ctx.rect(80, 160, 1120, 560);
	ctx.clip();
	const own = heroShadowOf(run);
	ctx.globalAlpha = 0.6;
	if (own) layShadow(ctx, own, INK, 0);
	for (const shadow of shadows) {
		if (splits.some((cut) => cut.owner === shadow.owner)) continue;
		ctx.globalAlpha = 0.8;
		if (!shadow.light.carried && shadowInReach(hero.x, hero.y, reach, shadow)) {
			paintRimmed(ctx, shadow);
		} else {
			// A pale edge keeps the shape clear of dark stone.
			layShadow(ctx, shadow, '#D9A45C', 3);
			ctx.globalAlpha = 1;
			layShadow(ctx, shadow, '#1A1D25', 0);
		}
	}
	ctx.globalAlpha = 1;
	for (const cut of splits) paintSplitShadow(ctx, cut);
	ctx.restore();
}

// A shadow the blade can reach glows ember to crimson around its edge.
function paintRimmed(ctx, shadow, glow = 1) {
	ctx.globalAlpha = 1;
	layShadow(ctx, shadow, '#A8231E', 9 * glow);
	layShadow(ctx, shadow, '#F0702E', 5 * glow);
	layShadow(ctx, shadow, '#4A1A1C', 0);
	layShadow(ctx, shadow, INK, -3);
}

// A cut shadow comes apart in two halves with ember light in the gap.
function paintSplitShadow(ctx, cut) {
	const part = 8 + cut.age * 40;
	for (const side of [-1, 1]) {
		pushTo(ctx, cut.x + Math.cos(cut.angle - Math.PI / 2) * part * side, cut.y + Math.sin(cut.angle - Math.PI / 2) * part * side);
		ctx.rotate(cut.angle);
		ctx.beginPath();
		ctx.rect(-900, side < 0 ? 0 : -900, 1800, 900);
		ctx.clip();
		ctx.rotate(-cut.angle);
		ctx.translate(-cut.x, -cut.y);
		paintRimmed(ctx, cut.shadow, cut.chained ? 0.5 : 1);
		ctx.restore();
	}
}

// Attack marks are hollow verdigris outlines, so they can never be taken for a shadow.
function paintMark(ctx, mark, owner) {
	const share = mark.t / mark.life;
	ctx.save();
	ctx.lineWidth = 5;
	ctx.strokeStyle = '#7FC4B0';
	ctx.setLineDash([16, 9]);
	if (mark.kind === 'lane') {
		ctx.translate(mark.x, mark.y);
		ctx.rotate(Math.atan2(mark.uy, mark.ux));
		ctx.strokeRect(0, -mark.wide / 2, mark.long, mark.wide);
		ctx.setLineDash([]);
		ctx.strokeRect(0, -mark.wide / 2, mark.long * share, mark.wide);
	} else {
		ring(ctx, mark.x, mark.y, mark.r);
		ctx.setLineDash([]);
		ring(ctx, mark.x, mark.y, mark.r * share);
		if (owner.kind === 'stilter') {
			const x = owner.x + (mark.x - owner.x) * share;
			const y = owner.y - 90 + (mark.y - owner.y + 90) * share - Math.sin(share * Math.PI) * 130;
			ironSpike(ctx, [[x - 9, y - 9], [x + 11, y - 4], [x, y + 13]]);
		}
	}
	ctx.restore();
}

function paintActors(ctx, run, light) {
	const { hero, lantern, tick } = run;
	const carried = lantern.state === 'carried';
	const actors = run.room.husks.map((husk) => [husk.y - 60, () => paintHusk(ctx, husk, brightness(husk, light))]);
	for (const item of run.loot) actors.push([item.y, () => paintLoot(ctx, item, tick)]);
	for (const square of pillarSquares(run.room)) {
		actors.push([square.y + 78, () => {
			paintPillar(ctx, square, FLOORS[run.floorIndex].stone);
			box(ctx, `rgba(20,27,40,${0.62 * (1 - brightness({ x: square.x + 40, y: square.y + 80 }, light))})`, square.x - 4, square.y - 64, 88, 146);
		}]);
	}
	for (const monster of run.monsters) {
		actors.push([monster.y, () => paintMonster(ctx, monster, light, tick)]);
		if (monster.kind === 'abbot') actors.push([monster.lampY, () => paintLantern(ctx, monster.lampX, monster.lampY, 30, 100, tick, 1, true, '#7FD0E8')]);
	}
	actors.push([hero.y, () => paintHero(ctx, hero, hero.blade, carried, light, tick)]);
	if (carried) actors.push([hero.y + 0.1, () => paintLantern(ctx, hero.x - hero.face * 34, hero.y, 26, lantern.flame, tick, 0.8)]);
	else actors.push([lantern.y, () => paintLantern(ctx, lantern.x, lantern.y, lantern.z, lantern.flame, tick)]);
	actors.sort((a, b) => a[0] - b[0]).forEach(([, paint]) => paint());
	for (const m of run.monsters) {
		if (m.health >= m.maxHealth || m.kind === 'abbot') continue;
		const wide = m.warden ? 96 : 54;
		box(ctx, INK, m.x - wide / 2 - 3, m.y + 12, wide + 6, 11);
		box(ctx, '#D8343C', m.x - wide / 2, m.y + 15, wide * Math.max(0, m.health / m.maxHealth), 5);
	}
}

const EFFECTS = {
	cut(ctx, e, age) {
		if (age > 0.6) return;
		const long = 250 * Math.min(1, 0.75 + age * 2);
		const fade = 1 - age / 0.6;
		if (!e.chained) paintSlash(ctx, e.x, e.y, e.angle, long, 15 * fade + 2);
		paintSlash(ctx, e.owner.x, e.owner.y - e.owner.h * 0.5, e.angle, Math.max(110, e.owner.h * 0.95), 10 * fade + 1);
		sparks(ctx, e, age, e.chained ? 8 : 18, 130, Math.PI * 2);
	},
	link(ctx, e, age) {
		ctx.save();
		ctx.globalAlpha = 1 - age * age;
		ctx.lineCap = 'round';
		const bend = [(e.x + e.x2) / 2 + (e.y2 - e.y) * 0.12, (e.y + e.y2) / 2 - (e.x2 - e.x) * 0.12];
		for (const [colour, width] of [['#A8231E', 24], ['#F0702E', 16], ['#FFF1C8', 9]]) {
			nib(ctx, colour, width);
			ctx.beginPath();
			ctx.moveTo(e.x, e.y);
			ctx.quadraticCurveTo(...bend, e.x2, e.y2);
			ctx.stroke();
		}
		ctx.restore();
	},
	nail(ctx, e) {
		nib(ctx, '#DDE3DF', 2);
		path(ctx, [[e.x, e.y - 20], [e.owner.x, e.owner.y - e.owner.h * 0.3]]);
		ctx.stroke();
		ironSpike(ctx, [[e.x - 9, e.y - 34], [e.x + 9, e.y - 34], [e.x, e.y + 5]]);
	},
	chips(ctx, e, age) { sparks(ctx, e, age, 7, 60, 1.4, ['#B9A98A', '#8C8272']); },
	burst(ctx, e, age) {
		sparks(ctx, e, age, 26, 150, Math.PI * 2);
		nib(ctx, `rgba(240,184,74,${1 - age})`, 8 * (1 - age));
		ring(ctx, e.x, e.y, e.r + age * 70);
	},
	ring(ctx, e, age) {
		nib(ctx, `rgba(242,227,191,${0.8 * (1 - age)})`, 7 * (1 - age));
		ring(ctx, e.x, e.y, e.r * (0.7 + age * 0.5));
	},
	sink(ctx, e, age) {
		disc(ctx, `rgba(14,20,32,${1 - age})`, e.x, e.y, 28 + age * 44, 12 + age * 18);
	},
	number(ctx, e, age) {
		const [size, colour] = { shadow: [64, '#FFE3A1'], body: [28, '#B5B8B4'], hurt: [40, '#FF6A5A'], find: [26, '#F2E3BF'] }[e.tone];
		ctx.save();
		ctx.globalAlpha = Math.min(1, (1 - age) * 3);
		outlined(ctx, e.text, e.x, Math.max(e.y - age * 34, 84), size * (e.tone === 'shadow' ? 1 + 0.25 * Math.max(0, 1 - age * 8) : 1), colour, 5);
		ctx.restore();
	},
};

export function outlined(ctx, text, x, y, size, colour, edge, align = 'center') {
	ctx.font = `bold ${size}px ${DISPLAY_FONT}`;
	ctx.textAlign = align;
	ctx.lineJoin = 'round';
	nib(ctx, INK, edge * 2);
	if (edge) ctx.strokeText(text, x, y);
	ctx.fillStyle = colour;
	ctx.fillText(text, x, y);
}

function paintSlash(ctx, x, y, angle, long, thick) {
	pushTo(ctx, x, y);
	ctx.rotate(angle);
	for (const [colour, grow] of [['rgba(226,98,43,0.55)', 2.4], ['#F0B84A', 1.4], ['#FFFBEA', 0.8]]) {
		ctx.fillStyle = colour;
		ctx.beginPath();
		ctx.moveTo(-long / 2, 0);
		ctx.quadraticCurveTo(0, -thick * grow, long / 2, 0);
		ctx.quadraticCurveTo(0, thick * grow, -long / 2, 0);
		ctx.fill();
	}
	ctx.restore();
}

function sparks(ctx, e, age, count, far, spread, colours = ['#FFE3A1', '#F0B84A', '#E2622B']) {
	for (let i = 0; i < count; i += 1) {
		const angle = (spread > 6 ? 0 : e.angle) + (grain(i, e.born, 1) - 0.5) * spread;
		const reach = (0.25 + age) * far * (0.4 + grain(i, e.born, 2) * 0.8);
		const size = (3 + grain(i, e.born, 3) * 6) * (1 - age);
		box(ctx, colours[i % colours.length], e.x + Math.cos(angle) * reach - size / 2, e.y + Math.sin(angle) * reach + age * age * 40 - size / 2, size, size);
	}
}

function ironSpike(ctx, points) {
	ctx.fillStyle = '#DDE3DF';
	nib(ctx, INK, 6);
	path(ctx, points, true);
	ctx.stroke();
	ctx.fill();
}
