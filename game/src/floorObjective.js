// What the Hewer should do next, read from the state of the floor itself: key, vault, warden, stairs.

export function floorObjective({ floor, room, hero }) {
	const lair = floor.rooms[floor.stairsRoom];
	const sealed = floor.rooms.some((one) => one.doors.some((door) => door.locked));
	const master = lair.kind === 'boss' ? 'the Unlit Abbot' : 'the crowned warden';
	if (lair.cleared) return 'Take the stairs down';
	if (room === lair) return `Break ${master}`;
	if (sealed && hero.keys > 0) return 'Open the vault with your key';
	if (sealed && floor.rooms[floor.keyRoom].cleared) return 'Pick up the vault key';
	return sealed ? 'Find the vault key' : `Find and break ${master}`;
}
