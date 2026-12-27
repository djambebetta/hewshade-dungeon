// Puts one picture together in order: stone, light, shadows, actors, slashes, numbers.
// All flicker comes from the tick count, so a frame always paints the same way.

import { shadowInReach } from './shadowCutting.js';
import { GEAR, FINDS } from './gearEffects.js';
import { CHANDLER } from './marketStall.js';
import { pillarSquares, FLOORS } from './floorGenerator.js';
import { throwPoint } from './lanternLight.js';
import { lightsOf, shadowsOf, heroShadowOf } from './runRules.js';
import { INK, roomPicture, paintDoors, paintDoorSpill, paintPillar, paintBrazier, paintStairs, grain, blend, box, nib, disc, ring, path, fillPath, strokePath, pushTo } from './roomPainter.js';
import { paintMonster, paintBeastSolid, paintShade, paintHusk, paintHero, paintHeroSolid, paintLantern, paintLoot, paintIcon, paintChandler, brightness } from './creaturePainter.js';

export const DISPLAY_FONT = '"DejaVu Serif Condensed", "Palatino Linotype", Palatino, Georgia, serif';
let lightMap = null;
let oneLight = null;
let veil = null;

export function paintScene(ctx, run, steady) {
	const shake = steady ? 0 : run.shake;
	ctx.save();
	box(ctx, '#0B0D10', 0, 0, 1280, 800);
	ctx.translate(Math.round(Math.sin(run.tick * 2.1) * shake), Math.round(Math.cos(run.tick * 2.7) * shake));
	const shadows = shadowsOf(run);
	const lights = lightsOf(run);
	const stall = run.room.kind === 'market';
	ctx.drawImage(roomPicture(run), 0, 0);
	paintDoors(ctx, run);
	// The Chandler's own candles light the rug.
	paintLightMap(ctx, run, stall ? [...lights, { x: 640, y: 420, radius: 700, stall: true, weak: true }] : lights, shadows);
	if (run.room.kind === 'warden' && run.room.cleared) paintStairs(ctx);
	for (const door of run.room.doors) paintDoorSpill(ctx, run, door, paintShade);
	paintWallWords(ctx, run);
	if (run.lantern.throwTrailTimer > 0) paintThrownLight(ctx, run.lantern, shadows);
	paintShadows(ctx, run, shadows);
	for (const monster of run.monsters) for (const mark of monster.marks) paintMark(ctx, mark, monster);
	paintActors(ctx, run, lights);
	paintLootLabels(ctx, run);
	if (run.lantern.throwTrailTimer > 0) paintThrowArc(ctx, run.lantern);
	const order = [...run.fx].sort((a, b) => (a.kind === 'number') - (b.kind === 'number'));
	for (const effect of order) EFFECTS[effect.kind]?.(ctx, effect, effect.age / effect.life);
	if (run.fade > 0) box(ctx, `rgba(8,10,14,${run.fade})`, -20, -100, 1320, 1000);
	ctx.restore();
}

// Headlines are painted on the north wall itself, under the floor plate and behind the beasts. The first floor has
// the monks' one rule on every wall without a door in it.
const CARVED = ['THROW THE LANTERN', 'CUT THE SHADOW'];
function paintWallWords(ctx, run) {
	const bare = run.floorIndex === 0 && !run.room.doors.some((door) => door.side === 'north');
	const lines = run.banner?.lines ?? (bare && CARVED);
	if (!lines || run.monsters.some((m) => m.kind === 'abbot')) return;
	const text = lines.join('  ·  ');
	outlined(ctx, text, 680, 146, fitHeadline(ctx, text, 690, 56), run.banner ? '#FFC24A' : '#F2E3BF', 8);
}

export function fitHeadline(ctx, text, width, most) {
	ctx.font = `bold 100px ${DISPLAY_FONT}`;
	return Math.min(most, Math.floor((width / ctx.measureText(text).width) * 100));
}

// Each label names the thing; gear and wares have a second line for what it does, and a ware its price. A label keeps
// off every beast's head, the Hewer and the labels before it: it tries below the thing first, then its sides, then above.
function paintLootLabels(ctx, run) {
	const taken = run.monsters.map((m) => ({ left: m.x - 48, right: m.x + 48, top: m.y - m.h - 12, bottom: m.y - m.h * 0.35 }));
	taken.push({ left: run.hero.x - 34, right: run.hero.x + 34, top: run.hero.y - 118, bottom: run.hero.y - 10 });
	for (const item of run.loot) {
		const { name, verb, slot, colour = '#F2E3BF' } = GEAR[item.kind] ?? FINDS[item.kind];
		const lines = slot || item.price ? [[name, 26, colour], [verb, 24, '#FFF6DC']] : [[name, 20, colour]];
		const wide = 24 + Math.max(...lines.map(([text, size]) => {
			ctx.font = `bold ${size}px ${DISPLAY_FONT}`;
			return ctx.measureText(text).width;
		}));
		const tall = 10 + lines.reduce((sum, [, size]) => sum + size + 3, 0);
		const places = [[0, 18], [wide / 2 + 40, -tall / 2 - 10], [-wide / 2 - 40, -tall / 2 - 10], [0, -tall - 62]].map(([dx, dy]) => {
			const left = Math.max(84, Math.min(1196 - wide, item.x + dx - wide / 2));
			const top = Math.max(166, Math.min(686 - tall, item.y + dy));
			return { left, top, right: left + wide, bottom: top + tall };
		});
		const free = (p) => !taken.some((q) => p.left < q.right && p.right > q.left && p.top < q.bottom && p.bottom > q.top);
		const place = (item.price ? null : places.find(free)) ?? places[0];
		taken.push(place);
		box(ctx, slot ? colour : '#8C7A58', place.left - 3, place.top - 3, wide + 6, tall + 6);
		box(ctx, '#12171C', place.left, place.top, wide, tall);
		let y = place.top + 2;
		for (const [text, size, ink] of lines) outlined(ctx, text, place.left + wide / 2, (y += size + 2), size, ink, 0);
		if (!item.price) continue;
		// The price stands on the side the Hewer does not.
		const { hero } = run;
		const side = hero.x > item.x && Math.hypot(hero.x - item.x, hero.y - item.y) < 170 ? -1 : 1;
		paintIcon(ctx, 'tallow', item.x + side * 54, item.y - 34, 46);
		outlined(ctx, item.price, item.x + side * 76, item.y - 18, 48, item.price > hero.tallow ? '#FF8A7A' : '#FFE3A1', 6, side > 0 ? 'left' : 'right');
	}
}

// Multiply the room by its light: a cool ambient, plus each lamp and brazier with the shadows taken out of it.
function paintLightMap(ctx, run, lights, shadows) {
	lightMap ??= smallCanvas();
	oneLight ??= smallCanvas();
	const map = lightMap.getContext('2d');
	map.globalCompositeOperation = 'source-over';
	box(map, FLOORS[run.floorIndex].dusk, 0, 0, 640, 400);
	for (const light of lights) {
		const beam = oneLight.getContext('2d');
		beam.setTransform(1, 0, 0, 1, 0, 0);
		beam.globalCompositeOperation = 'source-over';
		beam.clearRect(0, 0, 640, 400);
		beam.setTransform(0.5, 0, 0, 0.5, 0, 0);
		const flicker = 1 + (grain(run.tick >> 2, 11) - 0.5) * 0.03;
		const reach = light.radius * 1.14 * flicker;
		const pool = beam.createRadialGradient(light.x, light.y, 10, light.x, light.y, reach);
		blend(pool, light.brazier ? [[0, 'rgba(170,96,44,1)'], [0.5, 'rgba(120,62,28,0.7)'], [1, 'rgba(90,36,16,0)']]
			: light.stall ? [[0, 'rgba(178,150,110,1)'], [0.6, 'rgba(150,116,76,0.9)'], [1, 'rgba(120,64,30,0)']]
			: light.weak ? [[0, 'rgba(70,140,170,1)'], [0.7, 'rgba(50,100,130,0.6)'], [1, 'rgba(20,50,80,0)']]
				: [[0, 'rgba(178,160,118,1)'], [0.74, 'rgba(172,146,96,0.88)'], [0.89, 'rgba(150,104,54,0.5)'], [1, 'rgba(120,64,30,0)']]);
		box(beam, pool, 0, 0, 1280, 800);
		beam.globalCompositeOperation = 'destination-out';
		for (const square of pillarSquares(run.room)) subtractPillar(beam, light, square);
		for (const shadow of shadows) if (shadow.light.x === light.x && shadow.light.y === light.y) layShadow(beam, shadow, '#000', 0);
		map.globalCompositeOperation = light.weak ? 'screen' : 'lighter';
		map.drawImage(oneLight, 0, 0);
	}
	ctx.save();
	ctx.globalCompositeOperation = 'multiply';
	ctx.drawImage(lightMap, 0, 0, 1280, 800);
	ctx.restore();
}

function smallCanvas(wide = 640, tall = 400) {
	const canvas = document.createElement('canvas');
	canvas.width = wide;
	canvas.height = tall;
	return canvas;
}

function subtractPillar(ctx, light, square) {
	const middle = Math.atan2(square.y + 40 - light.y, square.x + 40 - light.x);
	const [a, , , b] = [[0, 0], [80, 0], [80, 80], [0, 80]].map(([dx, dy]) => {
		const [x, y] = [square.x + dx, square.y + dy];
		const angle = Math.atan2(y - light.y, x - light.x) - middle;
		return { x, y, turn: Math.atan2(Math.sin(angle), Math.cos(angle)) };
	}).sort((one, other) => one.turn - other.turn);
	const far = (p) => [light.x + (p.x - light.x) * 14, light.y + (p.y - light.y) * 14];
	fillPath(ctx, 'rgba(0,0,0,0.88)', [[a.x, a.y], far(a), far(b), [b.x, b.y]]);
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

function paintThrownLight(ctx, lantern, shadows) {
	ctx.save();
	ctx.globalAlpha = Math.min(1, lantern.throwTrailTimer * 2);
	const lit = shadows.filter((shadow) => !shadow.light.weak).sort((a, b) => a.d - b.d)[0];
	if (lit) {
		const { x, y, ux, uy, d } = lit;
		const wide = lit.owner.r * 1.8;
		const fan = ctx.createRadialGradient(lantern.x, lantern.y, 20, lantern.x, lantern.y, d + 40);
		blend(fan, [[0, 'rgba(255,240,180,0.95)'], [1, 'rgba(255,200,100,0.6)']]);
		fillPath(ctx, fan, [[x - uy * wide, y + ux * wide], [lantern.x, lantern.y], [x + uy * wide, y - ux * wide]]);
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
		ctx.setLineDash(dash);
		strokePath(ctx, colour, width, points);
	}
	ctx.setLineDash([]);
	for (const t of [0.3, 0.6, 0.88]) {
		if (t > flown) continue;
		const [x, y] = at(t);
		const [x2, y2] = at(t + 0.02);
		pushTo(ctx, x, y);
		ctx.rotate(Math.atan2(y2 - y, x2 - x));
		for (const [colour, size] of [[INK, 1.35], ['#FFE3A1', 1]]) fillPath(ctx, colour, [[-13, -17], [17, 0], [-13, 17], [-5, 0]].map(([px, py]) => [px * size, py * size]));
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
	// Second shadows, from braziers and lamps, lie under the lantern's: crisp but thinner, and rimmed only in reach.
	veil ??= smallCanvas(1280, 800);
	const thin = veil.getContext('2d');
	thin.clearRect(0, 0, 1280, 800);
	const whole = shadows.filter((shadow) => !splits.some((cut) => cut.owner === shadow.owner && !cut.shadow.light.weak === !shadow.light.weak));
	const second = whole.filter((shadow) => shadow.light.weak);
	for (const shadow of second) if (shadowInReach(hero.x, hero.y, reach, shadow)) layShadow(thin, shadow, '#F0702E', 4);
	for (const shadow of second) layShadow(thin, shadow, '#10172A', 0);
	const own = heroShadowOf(run);
	if (own) layShadow(thin, own, INK, 0);
	ctx.globalAlpha = 0.6;
	ctx.drawImage(veil, 0, 0);
	for (const shadow of whole.filter((one) => !one.light.weak)) {
		ctx.globalAlpha = 0.8;
		if (!shadow.light.carried && shadowInReach(hero.x, hero.y, reach, shadow)) {
			paintRimmed(ctx, shadow);
		} else {
			layShadow(ctx, shadow, '#D9A45C', 3);
			ctx.globalAlpha = 1;
			layShadow(ctx, shadow, '#1A1D25', 0);
		}
	}
	ctx.globalAlpha = 1;
	for (const cut of splits) paintSplitShadow(ctx, cut);
	ctx.restore();
}

function paintRimmed(ctx, shadow, glow = 1) {
	ctx.globalAlpha = 1;
	layShadow(ctx, shadow, '#A8231E', 9 * glow);
	layShadow(ctx, shadow, '#F0702E', 5 * glow);
	layShadow(ctx, shadow, '#4A1A1C', 0);
	layShadow(ctx, shadow, INK, -3);
}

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

// Attack marks are filled in hot red and flood outward as the blow comes: when the red is full, it lands.
function paintMark(ctx, mark, owner) {
	const share = mark.t / mark.life;
	ctx.save();
	nib(ctx, '#FF5A3C', 5);
	if (mark.kind === 'lane') {
		ctx.translate(mark.x, mark.y);
		ctx.rotate(Math.atan2(mark.uy, mark.ux));
		box(ctx, 'rgba(226,30,24,0.34)', 0, -mark.wide / 2, mark.long, mark.wide);
		box(ctx, 'rgba(255,58,34,0.42)', 0, -mark.wide / 2, mark.long * share, mark.wide);
		ctx.strokeRect(0, -mark.wide / 2, mark.long, mark.wide);
	} else {
		disc(ctx, 'rgba(226,30,24,0.34)', mark.x, mark.y, mark.r);
		disc(ctx, 'rgba(255,58,34,0.42)', mark.x, mark.y, mark.r * share);
		ring(ctx, mark.x, mark.y, mark.r);
		if (owner.kind === 'stilter') {
			const x = owner.x + (mark.x - owner.x) * share;
			const y = owner.y - 90 + (mark.y - owner.y + 90) * share - Math.sin(share * Math.PI) * 130;
			ironSpike(ctx, [[x - 9, y - 9], [x + 11, y - 4], [x, y + 13]]);
		}
	}
	ctx.restore();
}

function paintActors(ctx, run, lights) {
	const { hero, lantern, tick } = run;
	const lightOn = (point) => lights.reduce((best, light) => (brightness(point, light) > brightness(point, best) ? light : best));
	const glass = GEAR[hero.lens]?.colour;
	const carried = lantern.state === 'carried';
	const actors = run.room.husks.map((husk) => [husk.y - 60, () => paintHusk(ctx, husk, brightness(husk, lightOn(husk)))]);
	for (const item of run.loot) actors.push([item.y, () => paintLoot(ctx, item, tick)]);
	for (const square of pillarSquares(run.room)) {
		const foot = { x: square.x + 40, y: square.y + 80 };
		actors.push([square.y + 78, () => {
			paintPillar(ctx, square, FLOORS[run.floorIndex].stone);
			box(ctx, `rgba(20,27,40,${0.62 * (1 - brightness(foot, lightOn(foot)))})`, square.x - 4, square.y - 64, 88, 146);
		}]);
	}
	for (const monster of run.monsters) actors.push([monster.y, () => paintMonster(ctx, monster, lightOn(monster), tick)]);
	for (const light of lights) {
		if (light.brazier) actors.push([light.y, () => paintBrazier(ctx, light, tick)]);
		else if (light.weak) actors.push([light.y, () => paintLantern(ctx, light.x, light.y, 30, 100, tick, 1, true, '#7FD0E8')]);
	}
	if (run.room.kind === 'market') actors.push([CHANDLER.y, () => paintChandler(ctx, CHANDLER)]);
	actors.push([hero.y, () => paintHero(ctx, hero, hero.blade, carried, lights[0], tick)]);
	if (carried) actors.push([hero.y + 0.1, () => paintLantern(ctx, hero.x - hero.face * 34, hero.y, 26, lantern.flame, tick, 0.8, true, glass)]);
	else actors.push([lantern.y, () => paintLantern(ctx, lantern.x, lantern.y, lantern.z, lantern.flame, tick, 1, true, glass)]);
	actors.sort((a, b) => a[0] - b[0]).forEach(([, paint]) => paint());
	for (const m of run.monsters) {
		if (m.kind === 'abbot') continue;
		const wide = m.warden ? 130 : 76;
		const [x, y] = [m.x - wide / 2, m.y + 16];
		box(ctx, INK, x - 4, y - 4, wide + 8, 20);
		box(ctx, '#4A2A2C', x, y, wide, 12);
		box(ctx, '#F03A40', x, y, wide * (m.health / m.maxHealth), 12);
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
		strokePath(ctx, '#DDE3DF', 2, [[e.x, e.y - 20], [e.owner.x, e.owner.y - e.owner.h * 0.3]]);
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
	blast(ctx, { mark }, age) {
		const { x, y, ux, uy, long } = mark;
		const glow = `rgba(255,150,100,${0.8 * (1 - age)})`;
		if (long) strokePath(ctx, glow, mark.wide * (1 - age), [[x, y], [x + ux * long, y + uy * long]]);
		else disc(ctx, glow, x, y, mark.r);
	},
	sink(ctx, e, age) {
		disc(ctx, `rgba(14,20,32,${1 - age})`, e.x, e.y, 28 + age * 44, 12 + age * 18);
	},
	tallow(ctx, e, age) {
		ctx.save();
		ctx.globalAlpha = Math.min(1, (1 - age) * 2);
		paintIcon(ctx, 'tallow', e.x - 16, e.y - 24 - age * 40, 30);
		outlined(ctx, e.text, e.x + 2, e.y - 14 - age * 40, 26, '#F6E7C2', 5, 'left');
		ctx.restore();
	},
	number(ctx, e, age) {
		const [size, colour] = { severed: [64, '#FF9A3C'], shadow: [40, '#FFE3A1'], body: [26, '#B5B8B4'], burn: [30, '#FF9A3C'], hurt: [40, '#FF6A5A'], find: [28, '#F2E3BF'] }[e.tone];
		ctx.save();
		ctx.globalAlpha = Math.min(1, (1 - age) * 3);
		const pop = size > 30 ? 1 + 0.25 * Math.max(0, 1 - age * 8) : 1;
		const word = e.tone === 'severed' && e.text.startsWith('-');
		const y = Math.max(e.y - age * 34, word ? 240 : 200);
		outlined(ctx, e.text, e.x, y, (word || e.tone !== 'severed' ? size : 50) * pop, colour, 6);
		if (word) outlined(ctx, 'SEVERED! ×2', Math.max(230, Math.min(890, e.x)), y - 54, 38 * pop, '#FFF6DC', 6);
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
	for (let i = 0; i < count; i++) {
		const angle = (spread > 6 ? 0 : e.angle) + (grain(i, e.born, 1) - 0.5) * spread;
		const reach = (0.25 + age) * far * (0.4 + grain(i, e.born, 2) * 0.8);
		const size = (3 + grain(i, e.born, 3) * 6) * (1 - age);
		box(ctx, colours[i % colours.length], e.x + Math.cos(angle) * reach - size / 2, e.y + Math.sin(angle) * reach + age * age * 40 - size / 2, size, size);
	}
}

function ironSpike(ctx, points) {
	nib(ctx, INK, 3);
	fillPath(ctx, '#DDE3DF', points);
	ctx.stroke();
}
