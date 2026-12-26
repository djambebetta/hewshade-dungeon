// Digs the four floors from a seed: which rooms exist, how doors join them and what waits inside.

const LATTICE_WIDE = 4;
const LATTICE_TALL = 3;

// Every floor, in order.
export const FLOORS = [
	{ name: 'The Copper Undercroft', stone: '#8E7A55', stain: '#4E8C7C', rooms: 5, beasts: [3, 4], roster: ['gnarl', 'wickmoth', 'stilter'], warden: 'stilter', health: 1, damage: 1, drain: 1 },
	{ name: 'The Kiln Galleries', stone: '#A5623A', stain: '#7A3420', rooms: 6, beasts: [4, 6], roster: ['gnarl', 'wickmoth', 'stilter', 'kilnback'], warden: 'kilnback', health: 1.6, damage: 1.2, drain: 1.4 },
	{ name: 'The Salt Cloister', stone: '#C9B48C', stain: '#8FA39B', rooms: 7, beasts: [5, 7], roster: ['gnarl', 'stilter', 'kilnback', 'stitcher', 'stitcher'], warden: 'stitcher', health: 2.3, damage: 1.45, drain: 1.9 },
	{ name: 'The Unlit Nave', stone: '#6E6A60', stain: '#2E3B42', rooms: 2, beasts: [1, 1], roster: ['abbot'], warden: 'abbot', health: 2.1, damage: 1.7, drain: 2.4 },
];

const SIDES = {
	north: { dx: 0, dy: -1, back: 'south' },
	south: { dx: 0, dy: 1, back: 'north' },
	east: { dx: 1, dy: 0, back: 'west' },
	west: { dx: -1, dy: 0, back: 'east' },
};
// Doorways keep clear of the corner panels, the gear bar and every pillar.
const DOOR_PLACES = { north: [500, 640, 800], south: [240, 1040], east: [360, 600], west: [360, 600] };
const PILLARS = {
	open: [],
	pair: [[4, 5], [11, 5]],
	four: [[4, 3], [11, 3], [4, 6], [11, 6]],
};

// A small seeded generator.
export function seededRandom(seed) {
	let state = (seed >>> 0) || 1;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
		mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
}

// Dig one whole floor.
export function digFloor(seed, index) {
	for (let attempt = 0; attempt < 200; attempt += 1) {
		const rand = seededRandom(seed * 7919 + index * 104729 + attempt * 31);
		const floor = tryFloor(rand, index);
		if (floor && floorFaults(floor).length === 0) return floor;
	}
	throw new Error(`no sound layout for seed ${seed}, floor ${index + 1}`);
}

// What is wrong with a floor: rooms cut off, a key behind its own lock, no way to the stairs.
export function floorFaults(floor) {
	const faults = [];
	const open = roomsWithin(floor, false);
	const all = roomsWithin(floor, true);
	if (all.size !== floor.rooms.length) faults.push('some rooms cannot be reached');
	if (!open.has(floor.stairsRoom)) faults.push('the stairs lie behind the locked vault');
	if (floor.vaultRoom !== null && !open.has(floor.keyRoom)) faults.push('the key lies behind its own lock');
	return faults;
}

// Rooms reachable from the entry, with or without the vault key.
function roomsWithin(floor, haveKey) {
	const reached = new Set([floor.entryRoom]);
	const queue = [floor.entryRoom];
	while (queue.length > 0) {
		for (const door of floor.rooms[queue.shift()].doors) {
			if (reached.has(door.to) || (door.locked && !haveKey)) continue;
			reached.add(door.to);
			queue.push(door.to);
		}
	}
	return reached;
}

// The test every body, light and shadow uses: is this point inside stone?
export function roomBlocks(room) {
	const pillars = PILLARS[room.template];
	return (x, y) => {
		if (x < 80 || x > 1200 || y < 160 || y > 720) return true;
		return pillars.some(([column, row]) => x > column * 80 && x < column * 80 + 80 && y > row * 80 && y < row * 80 + 80);
	};
}

// The pillars of a room as squares in room pixels.
export function pillarSquares(room) {
	return PILLARS[room.template].map(([column, row]) => ({ x: column * 80, y: row * 80, size: 80 }));
}

// Where a doorway opens onto the floor, and which way is out.
export function doorway(door) {
	const { dx, dy } = SIDES[door.side];
	if (door.side === 'north') return { x: door.at, y: 160, dx, dy };
	if (door.side === 'south') return { x: door.at, y: 720, dx, dy };
	return { x: door.side === 'west' ? 80 : 1200, y: door.at, dx, dy };
}

// Wardens and the Abbot wait behind a great crowned door.
export const isGreat = (room) => room.kind === 'warden' || room.kind === 'boss';

// The side of the next room a hero enters by.
export function oppositeSide(side) {
	return SIDES[side].back;
}

// Pick standing places for a room's beasts, spread out and away from where the hero comes in.
export function standingPlaces(room, count, hero, rand) {
	const blocks = roomBlocks(room);
	const places = [];
	for (let tries = 0; places.length < count && tries < 600; tries += 1) {
		const x = 170 + rand() * 940;
		const y = 250 + rand() * 390;
		const patience = 1 - tries / 700;
		if ([[0, 0], [-50, 0], [50, 0], [0, -50], [0, 50]].some(([dx, dy]) => blocks(x + dx, y + dy))) continue;
		if (Math.hypot(x - hero.x, y - hero.y) < 340 * patience) continue;
		if (places.some((p) => Math.hypot(p.x - x, p.y - y) < 150 * patience)) continue;
		places.push({ x, y });
	}
	return places;
}

function tryFloor(rand, index) {
	const plan = FLOORS[index];
	const rooms = [];
	const taken = new Map();
	const cellKey = (x, y) => x + y * LATTICE_WIDE;
	const add = (x, y, kind) => {
		const room = { id: rooms.length, x, y, kind, doors: [], template: 'open', roster: [], cleared: false, entered: false, seen: false, loot: [], husks: [] };
		rooms.push(room);
		taken.set(cellKey(x, y), room);
		return room;
	};
	const branch = (from, kind, locked = false) => {
		const free = Object.keys(SIDES).filter((side) => {
			const x = from.x + SIDES[side].dx;
			const y = from.y + SIDES[side].dy;
			return x >= 0 && y >= 0 && x < LATTICE_WIDE && y < LATTICE_TALL && !taken.has(cellKey(x, y));
		});
		if (free.length === 0) return null;
		const side = pick(rand, free);
		const room = add(from.x + SIDES[side].dx, from.y + SIDES[side].dy, kind);
		joinRooms(rand, from, room, side, locked);
		return room;
	};
	const entry = add(Math.floor(rand() * LATTICE_WIDE), Math.floor(rand() * LATTICE_TALL), 'entry');
	if (index === FLOORS.length - 1) {
		const nave = branch(entry, 'boss');
		if (!nave) return null;
		nave.roster = ['abbot'];
		return { index, rooms, entryRoom: 0, stairsRoom: nave.id, keyRoom: null, vaultRoom: null };
	}

	const fights = plan.rooms - 4;
	const path = [entry];
	for (let i = 0; i < fights; i += 1) {
		const next = branch(path[path.length - 1], 'skirmish');
		if (!next) return null;
		path.push(next);
	}
	const warden = branch(path[path.length - 1], 'warden');
	const forge = branch(pick(rand, path.slice(0, 2)), 'forge');
	const vault = branch(pick(rand, path), 'vault', true);
	if (!warden || !forge || !vault) return null;

	for (const room of path.slice(1)) {
		room.roster = rosterFor(rand, plan, index, path.indexOf(room));
		room.template = pick(rand, ['open', 'pair', 'four']);
	}
	warden.roster = [plan.warden, 'gnarl', 'gnarl'];
	vault.roster = [plan.roster[plan.roster.length - 1], 'gnarl', 'wickmoth'];
	vault.template = 'four';
	const key = pick(rand, path.slice(1));
	return { index, rooms, entryRoom: entry.id, stairsRoom: warden.id, keyRoom: key.id, vaultRoom: vault.id };
}

function rosterFor(rand, plan, index, depth) {
	const [fewest, most] = plan.beasts;
	const count = fewest + Math.floor(rand() * (most - fewest + 1));
	if (index === 0 && depth === 1) return ['gnarl', 'gnarl', 'wickmoth'];
	const roster = [plan.warden, 'gnarl'];
	while (roster.length < count) {
		const kind = pick(rand, plan.roster);
		const heavy = kind === 'kilnback' && roster.includes('kilnback');
		roster.push(heavy ? 'gnarl' : kind);
	}
	return roster;
}

function joinRooms(rand, a, b, side, locked) {
	const back = SIDES[side].back;
	a.doors.push({ side, at: pick(rand, DOOR_PLACES[side]), to: b.id, locked });
	b.doors.push({ side: back, at: pick(rand, DOOR_PLACES[back]), to: a.id, locked: false });
}

function pick(rand, list) {
	return list[Math.floor(rand() * list.length)];
}
