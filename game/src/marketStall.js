// The Chandler's market stall: what tallow a fallen beast leaves, what each ware costs, and the one way to buy.

import { GEAR } from './gearEffects.js';

// A beast felled through its shadow leaves twice the tallow, and more if it was ever SEVERED: skill pays.
const TALLOW = { body: 2, shadow: 4, severed: 4 };
const PRICES = { blade: 60, lens: 50, charm: 40, whetstone: 30, waxheart: 26, draught: 14 };
const DEARER_EACH_FLOOR = 0.3;
// Where the wares lie on the rug: gear in front of the Chandler, small finds nearer the door.
const RUG_PLACES = [[310, 400], [640, 420], [970, 400], [475, 600], [805, 600]];

export const CHANDLER = { x: 640, y: 322 };

export const tallowFrom = (monster, byShadow) => (byShadow ? TALLOW.shadow : TALLOW.body) + (monster.severed ? TALLOW.severed : 0);

export function priceOf(kind, floorIndex) {
	return Math.round(PRICES[GEAR[kind]?.slot ?? kind] * (1 + floorIndex * DEARER_EACH_FLOOR));
}

export function layWares(kinds, floorIndex) {
	return kinds.map((kind, i) => ({ kind, x: RUG_PLACES[i][0], y: RUG_PLACES[i][1], price: priceOf(kind, floorIndex) }));
}

export const canAfford = (hero, ware) => hero.tallow >= ware.price;

// Pay for a ware, or be refused. The ware is then an ordinary find.
export function buyWare(hero, ware) {
	if (!canAfford(hero, ware)) return false;
	hero.tallow -= ware.price;
	ware.price = 0;
	return true;
}
