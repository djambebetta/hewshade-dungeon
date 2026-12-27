// The gear a Hewer can carry and what each piece does to a fight: three blades, three tempers that change
// what a cut shadow does, three lenses that change how the lantern casts it, and a charm.

import { cutShadows, shadowCovers, strikesBody } from './shadowCutting.js';

const DEGREES = Math.PI / 180;

// `verb` is the short word under a piece lying on the floor; `rule` is the full line shown beside it and in the satchel.
export const GEAR = {
	billhook: {
		name: 'Billhook', slot: 'blade', verb: 'QUICK', rule: 'a quick hook, one shadow at a time',
		reach: 110, arc: 100 * DEGREES, damage: 24, windUp: 0.07, active: 0.09, recovery: 0.16,
	},
	harrow: {
		name: 'Harrow', slot: 'blade', verb: 'CHAINS', rule: 'one cut runs into every touching shadow',
		reach: 150, arc: 200 * DEGREES, damage: 30, windUp: 0.1, active: 0.1, recovery: 0.24, chains: true,
	},
	nailspear: {
		name: 'Nailspear', slot: 'blade', verb: 'NAILS 2s', rule: 'nails a shadow down, its beast held 2 s',
		reach: 220, arc: 0, width: 16, damage: 40, windUp: 0.09, active: 0.08, recovery: 0.24, pins: 2,
	},
	shadestep: {
		name: 'Shadestep', slot: 'charm', verb: 'SHADOW STEP', rule: 'step into a shadow, come out behind its beast', cooldown: 5,
	},
	longglass: { name: 'Long Glass', slot: 'lens', verb: 'LONG SHADOWS', rule: 'your lantern casts shadows 40% longer', colour: '#FFD27A', stretch: 1.4 },
	cinderglass: { name: 'Cinder Glass', slot: 'lens', verb: 'STUNS', rule: 'the lantern stuns beasts where it lands', colour: '#FF8A4A', stuns: 1.2 },
	moonglass: { name: 'Moon Glass', slot: 'lens', verb: 'HALF THE BURN', rule: 'a planted flame burns half as fast', colour: '#A9D8F0', drain: 0.5 },
};

// A temper is worked into any blade, and each one acts on the shadow it cuts.
export const TEMPERS = {
	tidewrought: { name: 'Tidewrought', verb: '+40 REACH', rule: 'reaches 40 further', colour: '#7FD0E8', longer: 40 },
	thirsting: { name: 'Thirsting', verb: '+6 FLAME', rule: 'every cut feeds the lantern 6 flame', colour: '#FF7A8A', feeds: 6 },
	ember: { name: 'Ember', verb: 'BURNS 12', rule: 'a cut shadow burns on for 12 more', colour: '#FF9A3C', burns: 12 },
};

for (const base of ['billhook', 'harrow', 'nailspear']) {
	for (const [temper, { name, verb, longer = 0, ...works }] of Object.entries(TEMPERS)) {
		const plain = GEAR[base];
		GEAR[`${temper}-${base}`] = { ...plain, ...works, rule: plain.rule, verb: `${plain.verb} · ${verb}`, base, temper, name: `${name} ${plain.name}`, reach: plain.reach + longer };
	}
}

export const FINDS = {
	whetstone: { name: 'Whetstone', gain: 'Sharper blade', verb: 'SHARPER CUTS' }, waxheart: { name: 'Waxheart', gain: 'More health', verb: '+5 HEALTH' },
	draught: { name: 'Draught', gain: '+1 draught', verb: 'HEALS 40' }, key: { name: 'Vault Key', gain: 'Vault key', verb: 'OPENS THE VAULT' },
};

// Resolve one swing. A cut shadow takes full damage (half by a weak light), a struck body one third, never both.
export function swingBlade(gearId, hero, monsters, shadows, sharpness = 1) {
	const gear = GEAR[gearId];
	const blade = bladeShape(gear, hero);
	const damage = Math.round(gear.damage * sharpness);
	const cuts = cutShadows(blade, shadows, gear.chains);
	const cutOwners = new Set(cuts.map((cut) => cut.shadow.owner));
	const hits = cuts.map((cut) => ({
		kind: 'shadow', monster: cut.shadow.owner, damage: cut.shadow.light.weak ? Math.round(damage / 2) : damage, x: cut.x, y: cut.y, shadow: cut.shadow,
		from: cut.from, pins: gear.pins ?? 0,
	}));
	for (const monster of monsters) {
		if (cutOwners.has(monster) || !strikesBody(blade, monster)) continue;
		hits.push({ kind: 'body', monster, damage: monster.armoured ? 0 : Math.round(damage / 3) });
	}
	return hits;
}

function bladeShape(gear, hero) {
	return { x: hero.x, y: hero.y, ax: hero.aimX, ay: hero.aimY, reach: gear.reach, arc: gear.arc, width: gear.width };
}

// The Shadestep: sink into the shadow under the aim point and rise on the far side of its owner.
export function stepThroughShadow(hero, shadows, x, y, blocks) {
	let best = null;
	let bestGap = Infinity;
	for (const shadow of shadows) {
		if (!shadowCovers(shadow, x, y, 36)) continue;
		const gap = Math.hypot(shadow.x - x, shadow.y - y);
		if (gap < bestGap) [bestGap, best] = [gap, shadow];
	}
	if (!best) return null;
	const back = best.r + 44;
	const exits = [[-best.ux, -best.uy], [best.uy, -best.ux], [-best.uy, best.ux]];
	for (const [ux, uy] of exits) {
		const exit = { x: best.x + ux * back, y: best.y + uy * back };
		if (blocks(exit.x - 18, exit.y) || blocks(exit.x + 18, exit.y) || blocks(exit.x, exit.y - 18) || blocks(exit.x, exit.y + 18)) continue;
		const start = { x: hero.x, y: hero.y };
		Object.assign(hero, exit);
		return { owner: best.owner, start };
	}
	return null;
}
