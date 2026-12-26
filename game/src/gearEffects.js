// The gear a Hewer can carry and what each piece does to a fight.

import { cutShadows, shadowCovers, strikesBody } from './shadowCutting.js';

const DEGREES = Math.PI / 180;

// Three blades and one charm. `rule` is the line shown beside the piece on the floor.
export const GEAR = {
	billhook: {
		name: 'Billhook', slot: 'blade', rule: 'a quick hook, one shadow at a time',
		reach: 110, arc: 100 * DEGREES, damage: 24, windUp: 0.07, active: 0.09, recovery: 0.16,
	},
	harrow: {
		name: 'Harrow Scythe', slot: 'blade', rule: 'one cut runs into every touching shadow',
		reach: 150, arc: 200 * DEGREES, damage: 30, windUp: 0.1, active: 0.1, recovery: 0.24, chains: true,
	},
	nailspear: {
		name: 'Nailspear', slot: 'blade', rule: 'nails a shadow down, its beast held 2 s',
		reach: 220, arc: 0, width: 16, damage: 40, windUp: 0.09, active: 0.08, recovery: 0.24, pins: 2,
	},
	shadestep: {
		name: 'Shadestep', slot: 'charm', rule: 'step into a shadow, come out behind its beast', cooldown: 5,
	},
};

// Small finds that are used the moment they are taken, or kept on the belt.
export const FINDS = { whetstone: 'Sharper blade', waxheart: 'More health', draught: 'Wax draught', key: 'Vault key' };

// Resolve one swing. A cut shadow takes full damage (half by a weak light), a struck body one third, never both.
export function swingBlade(gearId, hero, monsters, shadows, sharpness = 1) {
	const gear = GEAR[gearId];
	const blade = bladeShape(gear, hero);
	const damage = Math.round(gear.damage * sharpness);
	const cuts = cutShadows(blade, shadows, gear.chains);
	const cutOwners = new Set(cuts.map((cut) => cut.shadow.owner));
	const hits = cuts.map((cut) => ({
		kind: 'shadow', monster: cut.shadow.owner, damage: cut.shadow.light.weak ? Math.round(damage / 2) : damage, x: cut.x, y: cut.y, t: cut.t, shadow: cut.shadow,
		from: cut.from ? { x: cut.from.x, y: cut.from.y } : null, pins: gear.pins ?? 0,
	}));
	for (const monster of monsters) {
		if (cutOwners.has(monster) || !strikesBody(blade, monster)) continue;
		hits.push({ kind: 'body', monster, damage: monster.armoured ? 0 : Math.round(damage / 3), x: monster.x, y: monster.y });
	}
	return hits;
}

// The area a blade covers when swung along the hero's aim.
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
