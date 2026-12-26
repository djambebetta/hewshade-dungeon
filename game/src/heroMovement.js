// The Hewer: walking, dodging, being hurt and healing.

import { GEAR } from './gearEffects.js';
import { slideBody } from './monsterBehaviour.js';

const WALK_SPEED = 260;
const START_RATE = WALK_SPEED / 0.08;
const STOP_RATE = WALK_SPEED / 0.06;
const DODGE_SPEED = 520;
const DODGE_SECONDS = 0.26;
const DODGE_SAFE_SECONDS = 0.18;
const DODGE_COOLDOWN = 0.7;

// A fresh hero with a billhook, two draughts and an empty charm hook.
export function newHero(x, y) {
	return {
		x, y, vx: 0, vy: 0, r: 18, h: 104, health: 100, maxHealth: 100,
		aimX: 1, aimY: 0, face: 1, gait: 0, dodge: 0, dodgeX: 0, dodgeY: 0, dodgeWait: 0, safe: 0, flash: 0,
		swing: null, swingWish: 0, charmWait: 0, blade: 'billhook', charm: null, draughts: 2, keys: 0, sharpness: 1,
	};
}

// Walk or dodge for one tick.
export function moveHero(hero, intent, dt, blocks) {
	hero.dodgeWait = Math.max(0, hero.dodgeWait - dt);
	hero.safe = Math.max(0, hero.safe - dt);
	hero.flash = Math.max(0, hero.flash - dt);
	hero.charmWait = Math.max(0, hero.charmWait - dt);
	if (hero.dodge > 0) {
		hero.dodge = Math.max(0, hero.dodge - dt);
		slideBody(hero, hero.dodgeX * DODGE_SPEED * dt, hero.dodgeY * DODGE_SPEED * dt, blocks);
		return;
	}
	const push = Math.hypot(intent.moveX, intent.moveY);
	const slow = hero.swing ? 0.6 : 1;
	const wantX = push > 0 ? (intent.moveX / push) * WALK_SPEED * slow : 0;
	const wantY = push > 0 ? (intent.moveY / push) * WALK_SPEED * slow : 0;
	const rate = (push > 0 ? START_RATE : STOP_RATE) * dt;
	const gapX = wantX - hero.vx;
	const gapY = wantY - hero.vy;
	const gap = Math.hypot(gapX, gapY);
	const share = gap > rate ? rate / gap : 1;
	hero.vx += gapX * share;
	hero.vy += gapY * share;
	slideBody(hero, hero.vx * dt, hero.vy * dt, blocks);
	hero.gait += Math.hypot(hero.vx, hero.vy) * dt * 0.05;
}

// Start a dodge step along the keys held, or along the aim when none are.
export function startDodge(hero, intent) {
	if (hero.dodge > 0 || hero.dodgeWait > 0 || (hero.swing && !hero.swing.landed)) return false;
	const push = Math.hypot(intent.moveX, intent.moveY);
	hero.dodgeX = push > 0 ? intent.moveX / push : hero.aimX;
	hero.dodgeY = push > 0 ? intent.moveY / push : hero.aimY;
	hero.dodge = DODGE_SECONDS;
	hero.dodgeWait = DODGE_COOLDOWN;
	hero.safe = Math.max(hero.safe, DODGE_SAFE_SECONDS);
	hero.swing = null;
	return true;
}

// Turn toward a point.
export function aimHero(hero, x, y) {
	const d = Math.hypot(x - hero.x, y - hero.y);
	if (d < 6 || (hero.swing && hero.swing.t >= GEAR[hero.blade].windUp)) return;
	hero.aimX = (x - hero.x) / d;
	hero.aimY = (y - hero.y) / d;
	if (Math.abs(hero.aimX) > 0.12) hero.face = Math.sign(hero.aimX);
}

// Take damage unless a dodge or a recent hurt protects the hero.
export function hurtHero(hero, damage) {
	if (hero.safe > 0 || hero.health <= 0) return false;
	hero.health = Math.max(0, hero.health - damage);
	hero.safe = 0.6;
	hero.flash = 0.25;
	return true;
}

// Drink one wax draught for 40 health.
export function drinkDraught(hero) {
	if (hero.draughts <= 0 || hero.health >= hero.maxHealth) return false;
	hero.draughts -= 1;
	hero.health = Math.min(hero.maxHealth, hero.health + 40);
	return true;
}
