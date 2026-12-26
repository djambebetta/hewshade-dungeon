// Draws the hero, the beasts, the lantern, loot and icons, and the solid outline each beast casts as a shadow.

import { INK, paintCrown, grain, blend, box, nib, disc, path, pushTo } from './roomPainter.js';
import { MONSTERS } from './monsterBehaviour.js';
import { GEAR } from './gearEffects.js';

// Art is drawn with feet at (0, 0), up is negative y, at the size of the plain (uncrowned) beast.
const ART = { gnarl: drawGnarl, wickmoth: drawWickmoth, stilter: drawStilter, kilnback: drawKilnback, stitcher: drawStitcher, abbot: drawAbbot, chest: drawChest, anvil: drawAnvil };
const CROWN_AT = { gnarl: [0, -72], wickmoth: [0, -64], stilter: [6, -186], kilnback: [-10, -128], stitcher: [8, -112], abbot: [0, -296] };
const EYES = { gnarl: [[-9, -44], [9, -44]], wickmoth: [[-5, -44], [5, -44]], stilter: [[12, -172]], kilnback: [[-34, -62], [-22, -64]], stitcher: [[8, -92]], abbot: [[0, -252]] };

const outlines = new Map();

// A pen draws parts in full colour, or everything in one flat colour for shadows and rims.
function colourPen(ctx) {
	return {
		solid: null,
		shape(colour, path, edge = 4) {
			nib(ctx, INK, edge * 2);
			if (edge) drawPath(ctx, path, 'stroke');
			ctx.fillStyle = colour;
			drawPath(ctx, path, 'fill');
		},
		limb(colour, width, points) {
			trace(ctx, points);
			nib(ctx, INK, width + 8);
			ctx.stroke();
			nib(ctx, colour, width);
			ctx.stroke();
		},
		mark(colour, path) {
			ctx.fillStyle = colour;
			drawPath(ctx, path, 'fill');
		},
	};
}

function solidPen(ctx, colour, swell) {
	return {
		solid: colour,
		shape(_, path) {
			ctx.strokeStyle = ctx.fillStyle = colour;
			ctx.lineWidth = 8 + swell * 2;
			drawPath(ctx, path, 'stroke');
			drawPath(ctx, path, 'fill');
		},
		limb(_, width, points) {
			trace(ctx, points);
			nib(ctx, colour, width + 8 + swell * 2);
			ctx.stroke();
		},
		mark() {},
	};
}

// A path is either SVG path text, parsed once and kept, or a function that traces it.
function drawPath(ctx, outline, how) {
	ctx.lineJoin = 'round';
	if (typeof outline === 'string') {
		if (!outlines.has(outline)) outlines.set(outline, new Path2D(outline));
		ctx[how](outlines.get(outline));
		return;
	}
	ctx.beginPath();
	outline();
	ctx[how]();
}

// One beast in full colour, warm on the side that faces the light, sinking into ink in the dark.
export function paintMonster(ctx, m, light, tick) {
	const lit = brightness(m, light);
	pushTo(ctx, m.x + m.recoil * 9 * Math.sign(m.x - light.x), m.y);
	footShade(ctx, m.r);
	leanToLight(ctx, m, light);
	if (lit > 0.25) paintBeastSolid(ctx, m, m.warden ? '#FFD98A' : '#FFCB78', 1);
	ctx.restore();
	figure(ctx, m, colourPen(ctx), tick);
	ctx.globalAlpha = m.flash > 0 ? m.flash * 4.5 : (1 - lit) * 0.82;
	if (ctx.globalAlpha > 0.02) paintBeastSolid(ctx, m, m.flash > 0 ? '#FFF6DC' : '#141B28', 0);
	ctx.globalAlpha = 1;
	paintEyes(ctx, m, m.stunned > 0 || m.pinned > 0);
	ctx.restore();
}

// One beast as a flat shape, feet at the origin. `swell` widens it for rims.
export function paintBeastSolid(ctx, m, colour, swell) {
	figure(ctx, m, solidPen(ctx, colour, swell), 0);
}

// A beast's outline at a chosen height, for door spills and icons.
export function paintShade(ctx, kind, tall, crowned, colour = INK) {
	const art = kind === 'chest' ? 70 : kind === 'anvil' ? 62 : MONSTERS[kind].h;
	const scale = tall / art;
	// Very tall beasts would become threads, so their width shrinks less than their height.
	ctx.save();
	ctx.scale(Math.max(scale, 0.8), scale);
	ART[kind](ctx, solidPen(ctx, colour, 0), 1, 0);
	if (crowned && CROWN_AT[kind]) paintCrown(ctx, CROWN_AT[kind][0], CROWN_AT[kind][1], 1.1, colour, colour);
	ctx.restore();
}

// The remains of a fallen beast, tipped over and gone grey.
export function paintHusk(ctx, husk, lit) {
	const sprite = { ...husk, gait: 0, face: 1 };
	pushTo(ctx, husk.x, husk.y);
	footShade(ctx, MONSTERS[husk.kind].r * husk.size * 1.4);
	ctx.rotate(-1.42 * (husk.face || 1));
	ctx.translate(0, MONSTERS[husk.kind].h * husk.size * 0.4);
	figure(ctx, sprite, colourPen(ctx), 0);
	ctx.globalAlpha = 0.62 - lit * 0.3;
	figure(ctx, sprite, solidPen(ctx, '#3A3C42', 0), 0);
	ctx.restore();
}

// Shift a pale copy a few pixels toward the light; what shows past the body is its warm rim.
function leanToLight(ctx, body, light) {
	const d = Math.max(1, Math.hypot(light.x - body.x, light.y - body.y));
	pushTo(ctx, ((light.x - body.x) / d) * 6, ((light.y - body.y) / d) * 3 - 2);
}

// The Hewer: wide hat, pale coat, rust scarf and a blade far too large.
export function paintHero(ctx, hero, blade, carrying, light, tick) {
	pushTo(ctx, hero.x, hero.y);
	footShade(ctx, 22);
	if (hero.safe > 0 && hero.flash <= 0 && hero.dodge <= 0 && tick % 8 < 3) ctx.globalAlpha = 0.6;
	const pen = colourPen(ctx);
	if (!carrying) {
		leanToLight(ctx, hero, light);
		drawHero(ctx, hero, solidPen(ctx, '#FFD48A', 1), carrying, tick);
		ctx.restore();
	}
	const behind = hero.aimY < -0.25;
	if (behind) paintHeldBlade(ctx, hero, blade);
	drawHero(ctx, hero, hero.flash > 0 ? solidPen(ctx, '#C8323A', 0) : pen, carrying, tick);
	if (!behind) paintHeldBlade(ctx, hero, blade);
	ctx.restore();
}

// The hero as a flat shape, for the shadow a planted lantern gives them.
export function paintHeroSolid(ctx, hero, colour, swell) {
	drawHero(ctx, hero, solidPen(ctx, colour, swell), false, 0);
}

// The iron lantern, 60 px tall and the brightest thing in any room.
export function paintLantern(ctx, x, y, lift, flame, tick, size = 1, halo = true, glass = '#FFE9B8') {
	const flicker = 0.94 + grain(tick >> 2, 5) * 0.12;
	pushTo(ctx, x, y);
	if (lift > 0 || size === 1) disc(ctx, 'rgba(14,20,32,0.45)', 0, 2, 18, 7);
	ctx.translate(0, -lift);
	ctx.scale(size, size);
	if (halo) paintHalo(ctx, flicker);
	const pen = colourPen(ctx);
	pen.shape(glass, () => ctx.roundRect(-15, -46, 30, 38, 6));
	pen.mark('#FFFFFF', () => ctx.ellipse(0, -24, 8 * flicker, 14 * (0.6 + flame / 250), 0, 0, Math.PI * 2));
	pen.shape('#2E3B42', 'M-19-8h38v8h-38Z', 3);
	pen.shape('#2E3B42', 'M-20-46L0-62L20-46Z', 3);
	nib(ctx, '#2E3B42', 3);
	for (const bar of [-15, 15]) stroke(ctx, [[bar, -46], [bar, -8]]);
	ctx.beginPath();
	ctx.arc(0, -66, 7, 0, Math.PI * 2);
	ctx.stroke();
	ctx.restore();
}

function paintHalo(ctx, flicker) {
	ctx.save();
	ctx.globalCompositeOperation = 'lighter';
	const glow = ctx.createRadialGradient(0, -26, 4, 0, -26, 120 * flicker);
	blend(glow, [[0, 'rgba(255,227,161,0.95)'], [0.25, 'rgba(255,190,96,0.45)'], [1, 'rgba(226,98,43,0)']]);
	box(ctx, glow, -125, -151, 250, 250);
	ctx.restore();
}

// A piece of loot under its beam of light.
export function paintLoot(ctx, item, tick) {
	const colour = GEAR[item.kind] ? '240,184,74' : item.kind === 'key' ? '127,196,176' : '226,120,60';
	const rise = Math.min(1, item.age / 0.25);
	const tall = 150 * rise;
	pushTo(ctx, item.x, item.y);
	const beam = ctx.createLinearGradient(0, -tall, 0, 0);
	blend(beam, [[0, `rgba(${colour},0)`], [1, `rgba(${colour},0.85)`]]);
	box(ctx, beam, -15, -tall, 30, tall);
	box(ctx, `rgba(255,244,214,${0.5 * rise})`, -4, -tall * 0.8, 8, tall * 0.8);
	nib(ctx, `rgba(${colour},1)`, 5);
	ctx.beginPath();
	ctx.ellipse(0, 2, 32, 13, 0, 0, Math.PI * 2);
	ctx.stroke();
	ctx.translate(0, -24 - Math.sin(tick * 0.06 + item.x) * 4);
	paintIcon(ctx, item.kind, 0, 0, 56);
	ctx.restore();
}

// A bold icon centred on (x, y), for the floor, the gear bar, the atlas and the report.
export function paintIcon(ctx, kind, x, y, size) {
	pushTo(ctx, x, y);
	ctx.scale(size / 64, size / 64);
	ctx.lineCap = 'round';
	const pen = colourPen(ctx);
	ICONS[kind === 'entry' ? 'door' : kind](ctx, pen);
	ctx.restore();
}

// How well a point is lit: 1 beside the light, 0 out of its reach.
export function brightness(point, light) {
	const d = Math.hypot(point.x - light.x, point.y - light.y) / light.radius;
	return d < 0.62 ? 1 : Math.max(0, 1 - (d - 0.62) / 0.45);
}

const ICONS = {
	billhook(ctx, pen) {
		pen.limb('#8A5A34', 7, [[-20, 26], [4, -4]]);
		pen.shape('#DDE3DF', 'M-2-8Q6-32 28-24Q16-18 18-4Q12 6 4 4Z');
	},
	harrow(ctx, pen) {
		pen.limb('#8A5A34', 7, [[-14, 28], [10, -24]]);
		pen.shape('#F4D9A0', 'M14-28Q-18-34-30 2Q-12-16 10-14Z');
	},
	nailspear(ctx, pen) {
		pen.limb('#8A5A34', 7, [[-24, 26], [6, -6]]);
		pen.shape('#DDE3DF', 'M28-28L12 4L-4-12Z');
		pen.shape('#E2622B', oval(4, -4, 5), 3);
	},
	shadestep(ctx, pen) {
		pen.shape('#5C7F8C', 'M-16-26L4-26L6 2Q26 4 26 18L-16 18Z');
		pen.mark('#D8EEF0', 'M-16 10h42v5h-42Z');
		pen.limb('#F0B84A', 4, [[-28, -14], [-22, -14]]);
		pen.limb('#F0B84A', 4, [[-30, 2], [-22, 2]]);
	},
	lantern(ctx) { paintLantern(ctx, 0, 32, 0, 60, 0, 0.9, false); },
	whetstone(ctx, pen) {
		pen.shape('#9FB0B4', 'M-26 8L12-18L26-6L-12 20Z');
		pen.mark('#D6E2E2', 'M-26 8L12-18L16-14L-22 12Z');
	},
	waxheart(ctx, pen) {
		pen.limb('#2A1D14', 3, [[0, -18], [2, -28]]);
		pen.shape('#D8343C', () => heartPath(ctx, 26));
		pen.mark('#FF9A8A', () => ctx.ellipse(-10, -8, 6, 4, -0.6, 0, Math.PI * 2));
	},
	draught(ctx, pen) {
		pen.shape('#E2622B', 'M-8-14L-8-4Q-24 6-18 22Q0 32 18 22Q24 6 8-4L8-14Z');
		pen.mark('#FFB35C', () => ctx.ellipse(-6, 12, 6, 8, 0.3, 0, Math.PI * 2));
		pen.shape('#C9A878', 'M-10-26h20v12h-20Z', 3);
	},
	key(ctx, pen) {
		pen.limb('#7FC4B0', 7, [[-2, 4], [22, 22]]);
		pen.limb('#7FC4B0', 6, [[14, 16], [20, 8]]);
		pen.shape('#7FC4B0', oval(-10, -8, 15));
		pen.shape(INK, oval(-10, -8, 6), 0);
	},
	heart(ctx, pen) { pen.shape('#D8343C', () => heartPath(ctx, 28)); pen.mark('#FF9A8A', () => ctx.ellipse(-11, -9, 7, 4, -0.6, 0, Math.PI * 2)); },
	flame(ctx, pen) {
		pen.shape('#F0B84A', 'M2-30Q26-4 18 14Q0 36-18 14Q-24-2-8-12Q0-18 2-30');
		pen.mark('#FFF1C8', oval(0, 12, 8, 11));
	},
	forge(ctx, pen) { ctx.translate(0, 26); ctx.scale(0.8, 0.8); drawAnvil(ctx, pen); },
	vault(ctx, pen) { ctx.translate(0, 26); ctx.scale(0.78, 0.78); drawChest(ctx, pen); },
	warden(ctx) { paintCrown(ctx, 0, 18, 1.15); },
	boss(ctx, pen) { paintCrown(ctx, 0, 4, 1); pen.shape('#C8323A', oval(0, 18, 10)); },
	skirmish(ctx, pen) { ctx.translate(0, 28); ctx.scale(0.62, 0.62); drawGnarl(ctx, pen, 1, 0); },
	door(ctx, pen) { pen.shape('#B07A3A', 'M-24 28L-24-4Q0-42 24-4L24 28Z'); pen.shape('#5E3A22', 'M-14 28L-14 0Q0-24 14 0L14 28Z', 3); },
	shadowcut(ctx, pen) {
		pushTo(ctx, -2, 24);
		ctx.scale(0.5, 0.5);
		drawGnarl(ctx, solidPen(ctx, '#1B2436', 2), 1, 0);
		ctx.restore();
		pen.limb('#FFE3A1', 8, [[-28, 14], [28, -20]]);
	},
	clock(ctx, pen) { pen.shape('#F2E3BF', 'M-20-28L20-28L4 0L20 28L-20 28L-4 0Z'); pen.mark('#E2622B', 'M-14 26L0 8L14 26'); },
};

function figure(ctx, m, pen, tick) {
	ctx.save();
	ctx.scale(m.size * (m.face > 0 ? 1 : -1), m.size);
	ART[m.kind](ctx, pen, m.gait, tick);
	if (m.warden && m.kind !== 'abbot') paintCrown(ctx, CROWN_AT[m.kind][0], CROWN_AT[m.kind][1], 1, pen.solid ?? '#F0B84A', pen.solid ?? INK);
	ctx.restore();
}

function paintEyes(ctx, m, dazed) {
	ctx.save();
	ctx.scale(m.size * (m.face > 0 ? 1 : -1), m.size);
	for (const [x, y] of EYES[m.kind]) {
		disc(ctx, dazed ? '#7FC4B0' : m.kind === 'abbot' ? '#FFE3A1' : '#FFD25E', x, y, m.kind === 'abbot' ? 13 : 4.5);
	}
	ctx.restore();
}

function drawGnarl(ctx, pen, gait) {
	const step = Math.sin(gait * 2) * 5;
	// Root antlers, wide and branching: the shape its shadow is known by.
	for (const s of [-1, 1]) {
		pen.limb('#D3AE79', 8, [[s * 12, -56], [s * 30, -72], [s * 54, -76], [s * 64, -94]]);
		pen.limb('#D3AE79', 6, [[s * 32, -72], [s * 34, -94]]);
		pen.limb('#D3AE79', 6, [[s * 50, -76], [s * 46, -98]]);
	}
	pen.limb('#5B3B26', 14, [[-14, -16], [-16 + step, -3]]);
	pen.limb('#5B3B26', 14, [[14, -16], [16 - step, -3]]);
	pen.shape('#7F5636', 'M-32-20Q-36-62 0-66Q36-62 32-20Q0-4-32-20');
	pen.mark('#A87848', 'M-24-36Q-20-60 4-60Q-10-48-12-24');
	pen.limb('#5B3B26', 11, [[-30, -36], [-42, -14 - step]]);
	pen.limb('#5B3B26', 11, [[30, -36], [42, -14 + step]]);
	pen.mark(INK, oval(0, -42, 18, 10));
	pen.mark('#F2E3BF', 'M-10-30L-5-21L0-30L5-21L10-30');
}

function drawWickmoth(ctx, pen, gait, tick) {
	const beat = 0.86 + 0.14 * Math.sin(tick * 0.5 + gait);
	for (const s of [-1, 1]) {
		pen.shape('#B99A6E', () => { ctx.moveTo(s * 5, -42); ctx.quadraticCurveTo(s * 30 * beat, -78, s * 50 * beat, -58); ctx.quadraticCurveTo(s * 54 * beat, -34, s * 5, -32); });
		pen.shape('#8E6F4C', () => { ctx.moveTo(s * 5, -34); ctx.quadraticCurveTo(s * 38 * beat, -30, s * 32 * beat, -10); ctx.quadraticCurveTo(s * 14, -6, s * 4, -24); });
		for (const [colour, r] of [['#4B2E24', 7], ['#F0B84A', 3]]) pen.mark(colour, () => ctx.ellipse(s * 33 * beat, -52, r, r, 0, 0, Math.PI * 2));
		pen.limb('#5B4332', 3, [[s * 3, -52], [s * 12, -66]]);
	}
	pen.shape('#5B4332', oval(0, -34, 9, 20));
}

function drawStilter(ctx, pen, gait) {
	const step = Math.sin(gait * 1.6) * 10;
	pen.limb('#A0694A', 8, [[-5, -112], [-20 - step * 0.4, -60], [-17 + step, 0]]);
	pen.limb('#B97C58', 8, [[7, -112], [22 + step * 0.4, -58], [18 - step, 0]]);
	pen.limb('#A0694A', 7, [[-10, -144], [-30, -118], [-24, -88]]);
	pen.shape('#C98B62', 'M-15-150L17-150L12-104L-10-104Z');
	pen.limb('#B97C58', 7, [[12, -144], [34, -122], [38, -96]]);
	pen.shape('#DDE3DF', 'M32-98L46-96L38-78Z', 3);
	pen.shape('#E0B48A', 'M-9-158Q-10-190 8-190Q22-186 40-168L12-158Z');
}

function drawKilnback(ctx, pen, gait) {
	const step = Math.sin(gait * 1.4) * 4;
	for (const x of [-34, -8, 22, 42]) pen.limb('#4C2A20', 17, [[x, -20], [x + (x % 4 ? step : -step), -5]]);
	pen.shape('#8E3F28', 'M-56-18Q-64-96-14-122Q52-128 60-18Z');
	pen.mark('#B65C3A', 'M-46-40Q-44-96-8-112Q-24-84-26-40');
	pen.shape('#C46A42', 'M-26-134h24v20h-24Z');
	pen.shape('#5E2B1E', oval(-38, -52, 24, 22));
	pen.shape('#FF9A3C', () => ctx.roundRect(-2, -86, 48, 48, 10));
	pen.mark('#FFE3A1', oval(22, -56, 16, 12));
	for (const x of [8, 22, 36]) pen.limb('#3A2019', 1, [[x, -84], [x, -40]]);
}

function drawStitcher(ctx, pen, gait) {
	const step = Math.sin(gait * 2.4) * 8;
	pen.limb('#4E8C7C', 7, [[-4, -36], [-16 + step, -2]]);
	pen.limb('#4E8C7C', 7, [[2, -36], [16 - step, -2]]);
	pen.limb('#C8323A', 4, [[4, -106], [-22, -92], [-34, -62], [-52, -50], [-48, -26], [-64, -12]]);
	pen.shape('#A9C0BC', 'M-14-30Q-26-84 4-116Q26-106 18-84Q-2-66 10-28Z');
	pen.mark(INK, () => ctx.ellipse(6, -92, 9, 12, 0.3, 0, Math.PI * 2));
	pen.limb('#7F9C97', 6, [[4, -66], [28, -58], [42, -70]]);
	pen.shape('#F2F4EE', 'M38-74L48-70L78-40Z', 3);
}

function drawAbbot(ctx, pen, gait) {
	const sway = Math.sin(gait) * 5;
	pen.shape('#39404E', 'M-78 0Q-70-140-46-206L46-206Q70-140 78 0Q0 16-78 0');
	pen.mark('#4E5A6C', 'M-62-6Q-54-140-34-200L-10-200Q-30-100-26 2');
	pen.shape('#C9A24E', 'M-14-200h28v196h-28Z', 3);
	pen.limb('#39404E', 24, [[-44, -186], [-84, -140], [-88 + sway, -92]]);
	pen.limb('#39404E', 24, [[44, -186], [84, -140], [88 + sway, -92]]);
	pen.shape('#C9A24E', 'M-52-200L-38-222L38-222L52-200Z');
	pen.shape('#10141C', () => ctx.roundRect(-34, -284, 68, 62, 12));
	for (const x of [-34, 0, 34]) pen.limb('#C9A24E', 4, [[x, -284], [x, -222]]);
	pen.shape('#C9A24E', 'M-46-282L0-322L46-282Z');
}

function drawChest(ctx, pen) {
	pen.shape('#7A4A2A', 'M-44-38h88v38h-88Z');
	pen.shape('#9A6236', 'M-44-40Q-44-70 0-70Q44-70 44-40Z');
	pen.mark('#7FC4B0', () => { ctx.rect(-32, -64, 9, 64); ctx.rect(23, -64, 9, 64); });
	pen.shape('#F0B84A', 'M-9-48h18v20h-18Z', 3);
}

function drawAnvil(ctx, pen) {
	pen.shape('#6E8089', 'M-46-58L40-58L40-40L16-34L16-16L32 0L-30 0L-14-16L-14-34Q-36-40-46-58');
	pen.mark('#A9BAC0', 'M-38-56h74v6h-74Z');
}

function drawHero(ctx, hero, pen, carrying, tick) {
	const moving = Math.hypot(hero.vx, hero.vy) > 20;
	const step = moving ? Math.sin(hero.gait * 2.2) * 9 : 0;
	const bob = moving ? Math.abs(Math.cos(hero.gait * 2.2)) * 3 : 0;
	ctx.save();
	ctx.scale(hero.face, 1);
	if (hero.dodge > 0) ctx.transform(1, 0, -0.35, 0.86, 0, 0);
	pen.limb('#3A2A22', 10, [[-7, -26], [-9 + step, -4]]);
	pen.limb('#3A2A22', 10, [[7, -26], [9 - step, -4]]);
	ctx.translate(0, -bob);
	const wave = Math.sin(tick * 0.12) * 5;
	const trail = moving ? 14 : 0;
	pen.shape('#C2502B', () => { ctx.moveTo(-4, -76); ctx.quadraticCurveTo(-28, -76 + wave, -42 - trail, -58 - wave); ctx.lineTo(-36 - trail, -46 - wave); ctx.quadraticCurveTo(-22, -60 + wave, -2, -64); }, 3);
	pen.shape('#E9DCC0', 'M-15-74L15-74Q22-40 25-18L-25-18Q-22-40-15-74');
	pen.mark('#C4AE88', 'M-14-72L-3-72L-9-20L-24-20Z');
	pen.mark('#7A3420', 'M-21-46h42v7h-42Z');
	pen.shape('#C2502B', () => ctx.roundRect(-17, -80, 34, 13, 6), 3);
	pen.shape('#D9A877', oval(3, -87, 11, 10), 3);
	pen.mark(INK, 'M6-90h4v6h-4Z');
	// The off hand: raised with the lantern, or open and empty once it is thrown.
	if (carrying) pen.limb('#E9DCC0', 9, [[-12, -66], [-26, -60], [-33, -66]]);
	else {
		pen.limb('#E9DCC0', 9, [[-12, -66], [-28, -52], [-40, -60]]);
		for (const [x, y] of [[-49, -58], [-47, -67], [-40, -70]]) pen.limb('#D9A877', 4, [[-41, -61], [x, y]]);
	}
	pen.shape('#4A3226', oval(0, -96, 35, 9));
	pen.shape('#5F4231', 'M-18-98Q-14-120 2-118Q18-118 18-98Z');
	pen.mark('#C2502B', 'M-17-103h35v5h-35Z');
	ctx.restore();
}

// The blade turns with the aim and sweeps across its arc while a swing lasts.
function paintHeldBlade(ctx, hero, blade) {
	const gear = GEAR[blade];
	const aim = Math.atan2(hero.aimY, hero.aimX);
	let turn = 0.75 * hero.face;
	let thrust = 0;
	if (hero.swing) {
		const share = Math.max(0, Math.min(1, (hero.swing.t - gear.windUp * 0.6) / gear.active));
		if (gear.width) {
			turn = 0;
			thrust = Math.sin(share * Math.PI) * 60;
		} else turn = (share - 0.5) * gear.arc * hero.face;
	}
	const pen = colourPen(ctx);
	pushTo(ctx, hero.face * 10, -50);
	ctx.rotate(aim + turn);
	ctx.translate(thrust, 0);
	if (hero.aimX < 0) ctx.scale(1, -1);
	pen.limb('#8A5A34', 7, [[-16, 0], [blade === 'nailspear' ? 92 : 62, 0]]);
	if (blade === 'billhook') {
		pen.shape('#DDE3DF', 'M50-9Q76-16 100 8Q106 22 92 34Q94 14 74 12L50 10Z');
	} else if (blade === 'harrow') {
		pen.shape('#F4E3BC', 'M54-10Q110-14 122 62Q98 18 54 12Z');
	} else {
		pen.shape('#DDE3DF', 'M86-11L134 0L86 11Z');
	}
	pen.shape('#D9A877', oval(2, 0, 6), 3);
	ctx.restore();
}

// An ellipse as path text, for parts that never change shape.
function oval(x, y, rx, ry = rx) {
	return `M${x - rx} ${y}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0Z`;
}

function heartPath(ctx, s) {
	ctx.moveTo(0, s * 0.95);
	ctx.bezierCurveTo(-s * 1.5, -s * 0.1, -s * 0.75, -s * 1.15, 0, -s * 0.4);
	ctx.bezierCurveTo(s * 0.75, -s * 1.15, s * 1.5, -s * 0.1, 0, s * 0.95);
}

function footShade(ctx, r) {
	disc(ctx, 'rgba(14,20,32,0.5)', 0, 0, r * 1.05, r * 0.42);
}

function trace(ctx, points) {
	ctx.lineCap = 'round';
	ctx.lineJoin = 'round';
	path(ctx, points);
}

function stroke(ctx, points) {
	trace(ctx, points);
	ctx.stroke();
}
