/**
 * Part of the OSRS Wiki's DPS calculator by its contributors, GPL-3.0.
 * Written by scripts/update-wiki-calculator.ts, so do not change it here.
 * Its source, from 2026-11-23: https://github.com/weirdgloop/osrs-dps-calc/tree/69eb3b45194c34c35a7f6aa976baea4f9b925ac4
 */
// @ts-nocheck
import gear from "./wiki-gear.json" with { type: "json" };
// node_modules/d3-array/dist/d3-array.mjs
function ascending(a, b) {
	return a == null || b == null ? NaN : a < b ? -1 : a > b ? 1 : a >= b ? 0 : NaN;
}
function descending(a, b) {
	return a == null || b == null ? NaN : b < a ? -1 : b > a ? 1 : b >= a ? 0 : NaN;
}
function bisector(f) {
	let compare1, compare2, delta;
	if (f.length !== 2) {
		compare1 = ascending;
		compare2 = (d, x) => ascending(f(d), x);
		delta = (d, x) => f(d) - x;
	} else {
		compare1 = f === ascending || f === descending ? f : zero;
		compare2 = f;
		delta = f;
	}
	function left(a, x, lo = 0, hi = a.length) {
		if (lo < hi) {
			if (compare1(x, x) !== 0) return hi;
			do {
				const mid = lo + hi >>> 1;
				if (compare2(a[mid], x) < 0) lo = mid + 1;
				else hi = mid;
			} while (lo < hi);
		}
		return lo;
	}
	function right(a, x, lo = 0, hi = a.length) {
		if (lo < hi) {
			if (compare1(x, x) !== 0) return hi;
			do {
				const mid = lo + hi >>> 1;
				if (compare2(a[mid], x) <= 0) lo = mid + 1;
				else hi = mid;
			} while (lo < hi);
		}
		return lo;
	}
	function center(a, x, lo = 0, hi = a.length) {
		const i = left(a, x, lo, hi - 1);
		return i > lo && delta(a[i - 1], x) > -delta(a[i], x) ? i - 1 : i;
	}
	return {
		left,
		center,
		right
	};
}
function zero() {
	return 0;
}
function number(x) {
	return x === null ? NaN : +x;
}
const ascendingBisect = bisector(ascending);
ascendingBisect.right;
ascendingBisect.left;
bisector(number).center;
function length$1(array) {
	return array.length | 0;
}
function empty(length) {
	return !(length > 0);
}
function arrayify(values) {
	return typeof values !== "object" || "length" in values ? values : Array.from(values);
}
function reducer(reduce) {
	return (values) => reduce(...values);
}
function cross(...values) {
	const reduce = typeof values[values.length - 1] === "function" && reducer(values.pop());
	values = values.map(arrayify);
	const lengths = values.map(length$1);
	const j = values.length - 1;
	const index = new Array(j + 1).fill(0);
	const product = [];
	if (j < 0 || lengths.some(empty)) return product;
	while (true) {
		product.push(index.map((j, i) => values[i][j]));
		let i = j;
		while (++index[i] === lengths[i]) {
			if (i === 0) return reduce ? product.map(reduce) : product;
			index[i--] = 0;
		}
	}
}
function max(values, valueof) {
	let max;
	if (valueof === void 0) {
		for (const value of values) if (value != null && (max < value || max === void 0 && value >= value)) max = value;
	} else {
		let index = -1;
		for (let value of values) if ((value = valueof(value, ++index, values)) != null && (max < value || max === void 0 && value >= value)) max = value;
	}
	return max;
}
function min(values, valueof) {
	let min;
	if (valueof === void 0) {
		for (const value of values) if (value != null && (min > value || min === void 0 && value >= value)) min = value;
	} else {
		let index = -1;
		for (let value of values) if ((value = valueof(value, ++index, values)) != null && (min > value || min === void 0 && value >= value)) min = value;
	}
	return min;
}
function range(start, stop, step) {
	start = +start, stop = +stop, step = (n = arguments.length) < 2 ? (stop = start, start = 0, 1) : n < 3 ? 1 : +step;
	var i = -1, n = Math.max(0, Math.ceil((stop - start) / step)) | 0, range = new Array(n);
	while (++i < n) range[i] = start + i * step;
	return range;
}
function sum(values, valueof) {
	let sum = 0;
	if (valueof === void 0) {
		for (let value of values) if (value = +value) sum += value;
	} else {
		let index = -1;
		for (let value of values) if (value = +valueof(value, ++index, values)) sum += value;
	}
	return sum;
}
function some(values, test) {
	if (typeof test !== "function") throw new TypeError("test is not a function");
	let index = -1;
	for (const value of values) if (test(value, ++index, values)) return true;
	return false;
}
// src/lib/HitDist.ts
const DEFAULT_TRANSFORM_OPTS = { transformInaccurate: true };
var Hitsplat = class Hitsplat {
	damage;
	accurate;
	static INACCURATE = new Hitsplat(0, false);
	constructor(damage, accurate = true) {
		this.damage = damage;
		this.accurate = accurate;
	}
	transform(t, opts = DEFAULT_TRANSFORM_OPTS) {
		if (!this.accurate && !opts.transformInaccurate) return new HitDistribution([new WeightedHit(1, [this])]);
		return t(this);
	}
};
var WeightedHit = class WeightedHit {
	probability;
	hitsplats;
	constructor(probability, hitsplats) {
		this.probability = probability;
		this.hitsplats = hitsplats;
	}
	scale(factor) {
		return new WeightedHit(this.probability * factor, [...this.hitsplats]);
	}
	zip(other) {
		return new WeightedHit(this.probability * other.probability, [...this.hitsplats, ...other.hitsplats]);
	}
	shift() {
		return [new WeightedHit(this.probability, [this.hitsplats[0]]), new WeightedHit(1, this.hitsplats.slice(1))];
	}
	transform(t, opts = DEFAULT_TRANSFORM_OPTS) {
		if (this.hitsplats.length === 1) return this.hitsplats[0].transform(t, opts).scaleProbability(this.probability);
		const [head, tail] = this.shift();
		return head.transform(t, opts).zip(tail.transform(t, opts));
	}
	anyAccurate() {
		return some(this.hitsplats, (h) => h.accurate);
	}
	_sum;
	getSum() {
		if (this._sum === void 0) this._sum = sum(this.hitsplats, (h) => h.damage);
		return this._sum;
	}
	getExpectedValue() {
		return this.probability * this.getSum();
	}
	getHash() {
		let acc = 0n;
		for (const hitsplat of this.hitsplats) {
			acc <<= 8n;
			acc |= BigInt(hitsplat.damage);
			acc <<= 1n;
			acc |= hitsplat.accurate ? 1n : 0n;
		}
		return acc;
	}
	toString() {
		return `WeightedHit(p: ${this.probability}, h: [${this.hitsplats.map((h) => h.damage).join(",")}], s: ${this.getSum()})`;
	}
};
var HitDistribution = class HitDistribution {
	hits;
	constructor(hits) {
		this.hits = hits;
	}
	addHit(w) {
		this.hits.push(w);
	}
	addHits(w) {
		this.hits.push(...w);
	}
	zip(other) {
		return new HitDistribution(cross(this.hits, other.hits).map((hits) => hits[0].zip(hits[1])));
	}
	wideTransform(t, opts = DEFAULT_TRANSFORM_OPTS) {
		const d = new HitDistribution([]);
		for (const h of this.hits) for (const transformed of h.transform(t, opts).hits) d.addHit(transformed);
		return d;
	}
	transform(t, opts = DEFAULT_TRANSFORM_OPTS) {
		return this.wideTransform(t, opts).flatten();
	}
	scaleProbability(factor) {
		return new HitDistribution(this.hits.map((h) => h.scale(factor)));
	}
	scaleDamage(factor, divisor = 1) {
		return new HitDistribution(this.hits.map((h) => new WeightedHit(h.probability, h.hitsplats.map((s) => new Hitsplat(Math.trunc(s.damage * factor / divisor), s.accurate)))));
	}
	/**
	* Merges the probabilities of hits with identical damage values
	*/
	flatten() {
		const acc = /* @__PURE__ */ new Map();
		const hitLists = /* @__PURE__ */ new Map();
		for (const hit of this.hits) {
			const hash = hit.getHash();
			const prev = acc.get(hash);
			if (prev === void 0) {
				acc.set(hash, hit.probability);
				hitLists.set(hash, hit.hitsplats);
			} else acc.set(hash, prev + hit.probability);
		}
		const d = new HitDistribution([]);
		for (const [hash, prob] of acc.entries()) if (prob > 0) d.addHit(new WeightedHit(prob, hitLists.get(hash)));
		return d;
	}
	/**
	* Converts multi-hits into a single cumulative damage total.
	*/
	cumulative() {
		const d = new HitDistribution([]);
		const acc = /* @__PURE__ */ new Map();
		for (const hit of this.hits) {
			const key = hit.anyAccurate() ? hit.getSum() : ~hit.getSum();
			const prev = acc.get(key);
			if (prev === void 0) acc.set(key, hit.probability);
			else acc.set(key, prev + hit.probability);
		}
		for (const [key, prob] of acc.entries()) {
			const accurate = key >= 0;
			const dmg = accurate ? key : ~key;
			if (prob > 0) d.addHit(new WeightedHit(prob, [new Hitsplat(dmg, accurate)]));
		}
		return d;
	}
	expectedHit() {
		return sum(this.hits.map((h) => h.getExpectedValue()));
	}
	size() {
		return this.hits.length;
	}
	getMin() {
		return min(this.hits.map((h) => h.getSum()));
	}
	getMax() {
		return max(this.hits.map((h) => h.getSum()));
	}
	withProbabilisticDelays(delayProvider) {
		const hits = [];
		this.hits.forEach((wh) => {
			delayProvider(wh).forEach(([probability, delay]) => hits.push([new WeightedHit(wh.probability * probability, [new Hitsplat(wh.getSum(), wh.anyAccurate())]), delay]));
		});
		const d = [];
		const acc = /* @__PURE__ */ new Map();
		for (const [wh, delay] of hits) {
			const key = wh.getSum() & 0xffffff | delay << 24;
			const prev = acc.get(key);
			if (prev === void 0) acc.set(key, wh.probability);
			else acc.set(key, prev + wh.probability);
		}
		for (const [key, prob] of acc.entries()) {
			const delay = (key & 0x8f000000) >> 24;
			const dmg = key & 0xffffff;
			d.push([new WeightedHit(prob, [new Hitsplat(dmg, true)]), delay]);
		}
		return d;
	}
	static linear(accuracy, minimum, maximum) {
		const d = new HitDistribution([]);
		const hitProb = accuracy / (maximum - minimum + 1);
		for (let i = minimum; i <= maximum; i++) d.addHit(new WeightedHit(hitProb, [new Hitsplat(i)]));
		d.addHit(new WeightedHit(1 - accuracy, [Hitsplat.INACCURATE]));
		return d;
	}
	static single(accuracy, hitsplats) {
		const d = new HitDistribution([new WeightedHit(accuracy, hitsplats)]);
		if (accuracy !== 1) d.addHit(new WeightedHit(1 - accuracy, [Hitsplat.INACCURATE]));
		return d;
	}
};
var AttackDistribution = class AttackDistribution {
	dists;
	_zipped;
	get zipped() {
		if (!this._zipped) this._zipped = this.dists.reduce((prev, curr) => prev.zip(curr));
		return this._zipped;
	}
	_singleHitsplat;
	get singleHitsplat() {
		if (!this._singleHitsplat) this._singleHitsplat = this.dists.reduce((prev, curr) => prev.zip(curr).cumulative());
		return this._singleHitsplat;
	}
	constructor(dists) {
		this.dists = dists;
	}
	addDist(d) {
		this.dists.push(d);
	}
	transform(t, opts = DEFAULT_TRANSFORM_OPTS) {
		return this.map((d) => d.transform(t, opts));
	}
	flatten() {
		return this.map((d) => d.flatten());
	}
	scaleProbability(factor) {
		return this.map((d) => d.scaleProbability(factor));
	}
	scaleDamage(factor, divisor = 1) {
		return this.map((d) => d.scaleDamage(factor, divisor));
	}
	getMin() {
		return sum(this.dists.map((d) => d.getMin())) || 0;
	}
	getMax() {
		return sum(this.dists.map((d) => d.getMax())) || 0;
	}
	getExpectedDamage() {
		return sum(this.dists.map((d) => d.expectedHit())) || 0;
	}
	asHistogram(hideMisses = false) {
		const dist = this.singleHitsplat;
		const hitMap = /* @__PURE__ */ new Map();
		dist.hits.forEach((h) => {
			if (!hideMisses || h.anyAccurate()) hitMap.set(h.getSum(), (hitMap.get(h.getSum()) || 0) + h.probability);
		});
		const ret = [];
		for (let i = 0; i <= dist.getMax(); i++) {
			const prob = hitMap.get(i);
			if (prob === void 0) ret.push({
				name: i.toString(),
				value: 0
			});
			else ret.push({
				name: i.toString(),
				value: prob
			});
		}
		return ret;
	}
	firstHitMax() {
		if (this.dists.length === 0) return this;
		const firstDist = this.dists[0];
		const firstMax = max(firstDist.hits.filter((h) => h.hitsplats[0]?.accurate).map((h) => h.hitsplats[0].damage)) ?? 0;
		const maxedFirstDist = new HitDistribution(firstDist.hits.map((h) => {
			if (!h.hitsplats[0]?.accurate) return h;
			return new WeightedHit(h.probability, [new Hitsplat(firstMax, true), ...h.hitsplats.slice(1)]);
		})).flatten();
		return new AttackDistribution([maxedFirstDist, ...this.dists.slice(1)]);
	}
	firstHitAccurate() {
		if (this.dists.length === 0) return this;
		const accurateFirstDist = new HitDistribution(this.dists[0].hits.filter((h) => h.hitsplats[0]?.accurate).map((h) => new WeightedHit(h.probability, [...h.hitsplats])));
		const totalProbability = sum(accurateFirstDist.hits, (h) => h.probability);
		return new AttackDistribution([accurateFirstDist.scaleProbability(1 / totalProbability), ...this.dists.slice(1)]);
	}
	firstHitMinimum(minimum) {
		if (this.dists.length === 0) return this;
		const newFirstDist = this.dists[0].transform((h) => HitDistribution.single(1, [new Hitsplat(Math.max(h.damage, minimum), h.accurate)]), { transformInaccurate: false });
		return new AttackDistribution([newFirstDist, ...this.dists.slice(1)]).flatten();
	}
	map(m) {
		return new AttackDistribution(this.dists.map(m));
	}
};
function flatLimitTransformer(maximum, minimum = 0) {
	return (h) => new HitDistribution([new WeightedHit(1, [new Hitsplat(Math.max(minimum, Math.min(h.damage, maximum)), h.accurate)])]);
}
function linearMinTransformer(maximum, offset = 0) {
	return (h) => {
		const d = new HitDistribution([]);
		const prob = 1 / (maximum + 1);
		for (let i = 0; i <= maximum; i++) d.addHit(new WeightedHit(prob, [new Hitsplat(Math.min(h.damage, i + offset), h.accurate)]));
		return d.flatten();
	};
}
function linearMaxTransformer(maximum, offset = 0) {
	return (h) => {
		const d = new HitDistribution([]);
		const prob = 1 / (maximum + 1);
		for (let i = 0; i <= maximum; i++) d.addHit(new WeightedHit(prob, [new Hitsplat(Math.max(h.damage, i + offset), h.accurate)]));
		return d.flatten();
	};
}
function cappedRerollTransformer(limit, rollMax, offset = 0) {
	return (h) => {
		if (h.damage <= limit) return new HitDistribution([new WeightedHit(1, [h])]);
		const d = new HitDistribution([]);
		const prob = 1 / (rollMax + 1);
		for (let i = 0; i <= rollMax; i++) d.addHit(new WeightedHit(prob, [new Hitsplat(h.damage > limit ? i + offset : h.damage, h.accurate)]));
		return d.flatten();
	};
}
function multiplyTransformer(numerator, divisor = 1, minimum = 0) {
	return (h) => {
		let dmg = Math.trunc(numerator * h.damage / divisor);
		if (minimum !== 0) {
			if (h.damage >= minimum) dmg = Math.max(minimum, dmg);
			else dmg = Math.max(h.damage, dmg);
		}
		return new HitDistribution([new WeightedHit(1, [new Hitsplat(dmg, h.accurate)])]);
	};
}
function divisionTransformer(divisor, minimum = 0) {
	return multiplyTransformer(1, divisor, minimum);
}
function flatAddTransformer(addend, minimum = 0) {
	return (h) => new HitDistribution([new WeightedHit(1, [new Hitsplat(Math.max(minimum, h.damage + addend), h.accurate)])]);
}
// src/types/Spell.ts
const spells = [
	{
		"name": "Bind",
		"image": "Bind.png",
		"max_hit": 0,
		"spellbook": "standard",
		"element": null
	},
	{
		"name": "Blood Barrage",
		"image": "Blood Barrage.png",
		"max_hit": 29,
		"spellbook": "ancient",
		"element": null
	},
	{
		"name": "Blood Blitz",
		"image": "Blood Blitz.png",
		"max_hit": 25,
		"spellbook": "ancient",
		"element": null
	},
	{
		"name": "Blood Burst",
		"image": "Blood Burst.png",
		"max_hit": 21,
		"spellbook": "ancient",
		"element": null
	},
	{
		"name": "Blood Rush",
		"image": "Blood Rush.png",
		"max_hit": 15,
		"spellbook": "ancient",
		"element": null
	},
	{
		"name": "Claws of Guthix",
		"image": "Claws of Guthix.png",
		"max_hit": 20,
		"spellbook": "standard",
		"element": null
	},
	{
		"name": "Confuse",
		"image": "Confuse.png",
		"max_hit": 0,
		"spellbook": "standard",
		"element": null
	},
	{
		"name": "Crumble Undead",
		"image": "Crumble Undead.png",
		"max_hit": 15,
		"spellbook": "standard",
		"element": null
	},
	{
		"name": "Curse",
		"image": "Curse.png",
		"max_hit": 0,
		"spellbook": "standard",
		"element": null
	},
	{
		"name": "Dark Demonbane",
		"image": "Dark Demonbane.png",
		"max_hit": 30,
		"spellbook": "arceuus",
		"element": null
	},
	{
		"name": "Dark Lure",
		"image": "Dark Lure.png",
		"max_hit": 0,
		"spellbook": "arceuus",
		"element": null
	},
	{
		"name": "Earth Blast",
		"image": "Earth Blast.png",
		"max_hit": 15,
		"spellbook": "standard",
		"element": "earth"
	},
	{
		"name": "Earth Bolt",
		"image": "Earth Bolt.png",
		"max_hit": 11,
		"spellbook": "standard",
		"element": "earth"
	},
	{
		"name": "Earth Strike",
		"image": "Earth Strike.png",
		"max_hit": 6,
		"spellbook": "standard",
		"element": "earth"
	},
	{
		"name": "Earth Surge",
		"image": "Earth Surge.png",
		"max_hit": 23,
		"spellbook": "standard",
		"element": "earth"
	},
	{
		"name": "Earth Wave",
		"image": "Earth Wave.png",
		"max_hit": 19,
		"spellbook": "standard",
		"element": "earth"
	},
	{
		"name": "Enfeeble",
		"image": "Enfeeble.png",
		"max_hit": 0,
		"spellbook": "standard",
		"element": null
	},
	{
		"name": "Entangle",
		"image": "Entangle.png",
		"max_hit": 5,
		"spellbook": "standard",
		"element": null
	},
	{
		"name": "Fire Blast",
		"image": "Fire Blast.png",
		"max_hit": 16,
		"spellbook": "standard",
		"element": "fire"
	},
	{
		"name": "Fire Bolt",
		"image": "Fire Bolt.png",
		"max_hit": 12,
		"spellbook": "standard",
		"element": "fire"
	},
	{
		"name": "Fire Strike",
		"image": "Fire Strike.png",
		"max_hit": 8,
		"spellbook": "standard",
		"element": "fire"
	},
	{
		"name": "Fire Surge",
		"image": "Fire Surge.png",
		"max_hit": 24,
		"spellbook": "standard",
		"element": "fire"
	},
	{
		"name": "Fire Wave",
		"image": "Fire Wave.png",
		"max_hit": 20,
		"spellbook": "standard",
		"element": "fire"
	},
	{
		"name": "Flames of Zamorak",
		"image": "Flames of Zamorak.png",
		"max_hit": 20,
		"spellbook": "standard",
		"element": null
	},
	{
		"name": "Ghostly Grasp",
		"image": "Ghostly Grasp.png",
		"max_hit": 12,
		"spellbook": "arceuus",
		"element": null
	},
	{
		"name": "Greater Corruption",
		"image": "Greater Corruption.png",
		"max_hit": 0,
		"spellbook": "arceuus",
		"element": null
	},
	{
		"name": "Iban Blast",
		"image": "Iban Blast.png",
		"max_hit": 25,
		"spellbook": "standard",
		"element": null
	},
	{
		"name": "Ice Barrage",
		"image": "Ice Barrage.png",
		"max_hit": 30,
		"spellbook": "ancient",
		"element": null
	},
	{
		"name": "Ice Blitz",
		"image": "Ice Blitz.png",
		"max_hit": 26,
		"spellbook": "ancient",
		"element": null
	},
	{
		"name": "Ice Burst",
		"image": "Ice Burst.png",
		"max_hit": 22,
		"spellbook": "ancient",
		"element": null
	},
	{
		"name": "Ice Rush",
		"image": "Ice Rush.png",
		"max_hit": 16,
		"spellbook": "ancient",
		"element": null
	},
	{
		"name": "Inferior Demonbane",
		"image": "Inferior Demonbane.png",
		"max_hit": 16,
		"spellbook": "arceuus",
		"element": null
	},
	{
		"name": "Lesser Corruption",
		"image": "Lesser Corruption.png",
		"max_hit": 0,
		"spellbook": "arceuus",
		"element": null
	},
	{
		"name": "Magic Dart",
		"image": "Magic Dart.png",
		"max_hit": 0,
		"spellbook": "standard",
		"element": null
	},
	{
		"name": "Saradomin Strike",
		"image": "Saradomin Strike.png",
		"max_hit": 20,
		"spellbook": "standard",
		"element": null
	},
	{
		"name": "Shadow Barrage",
		"image": "Shadow Barrage.png",
		"max_hit": 28,
		"spellbook": "ancient",
		"element": null
	},
	{
		"name": "Shadow Blitz",
		"image": "Shadow Blitz.png",
		"max_hit": 24,
		"spellbook": "ancient",
		"element": null
	},
	{
		"name": "Shadow Burst",
		"image": "Shadow Burst.png",
		"max_hit": 18,
		"spellbook": "ancient",
		"element": null
	},
	{
		"name": "Shadow Rush",
		"image": "Shadow Rush.png",
		"max_hit": 14,
		"spellbook": "ancient",
		"element": null
	},
	{
		"name": "Skeletal Grasp",
		"image": "Skeletal Grasp.png",
		"max_hit": 17,
		"spellbook": "arceuus",
		"element": null
	},
	{
		"name": "Smoke Barrage",
		"image": "Smoke Barrage.png",
		"max_hit": 27,
		"spellbook": "ancient",
		"element": null
	},
	{
		"name": "Smoke Blitz",
		"image": "Smoke Blitz.png",
		"max_hit": 23,
		"spellbook": "ancient",
		"element": null
	},
	{
		"name": "Smoke Burst",
		"image": "Smoke Burst.png",
		"max_hit": 17,
		"spellbook": "ancient",
		"element": null
	},
	{
		"name": "Smoke Rush",
		"image": "Smoke Rush.png",
		"max_hit": 13,
		"spellbook": "ancient",
		"element": null
	},
	{
		"name": "Snare",
		"image": "Snare.png",
		"max_hit": 3,
		"spellbook": "standard",
		"element": null
	},
	{
		"name": "Stun",
		"image": "Stun.png",
		"max_hit": 0,
		"spellbook": "standard",
		"element": null
	},
	{
		"name": "Superior Demonbane",
		"image": "Superior Demonbane.png",
		"max_hit": 23,
		"spellbook": "arceuus",
		"element": null
	},
	{
		"name": "Tele Block",
		"image": "Tele Block.png",
		"max_hit": 0,
		"spellbook": "standard",
		"element": null
	},
	{
		"name": "Undead Grasp",
		"image": "Undead Grasp.png",
		"max_hit": 24,
		"spellbook": "arceuus",
		"element": null
	},
	{
		"name": "Vulnerability",
		"image": "Vulnerability.png",
		"max_hit": 0,
		"spellbook": "standard",
		"element": null
	},
	{
		"name": "Water Blast",
		"image": "Water Blast.png",
		"max_hit": 14,
		"spellbook": "standard",
		"element": "water"
	},
	{
		"name": "Water Bolt",
		"image": "Water Bolt.png",
		"max_hit": 10,
		"spellbook": "standard",
		"element": "water"
	},
	{
		"name": "Water Strike",
		"image": "Water Strike.png",
		"max_hit": 4,
		"spellbook": "standard",
		"element": "water"
	},
	{
		"name": "Water Surge",
		"image": "Water Surge.png",
		"max_hit": 22,
		"spellbook": "standard",
		"element": "water"
	},
	{
		"name": "Water Wave",
		"image": "Water Wave.png",
		"max_hit": 18,
		"spellbook": "standard",
		"element": "water"
	},
	{
		"name": "Weaken",
		"image": "Weaken.png",
		"max_hit": 0,
		"spellbook": "standard",
		"element": null
	},
	{
		"name": "Wind Blast",
		"image": "Wind Blast.png",
		"max_hit": 13,
		"spellbook": "standard",
		"element": "air"
	},
	{
		"name": "Wind Bolt",
		"image": "Wind Bolt.png",
		"max_hit": 9,
		"spellbook": "standard",
		"element": "air"
	},
	{
		"name": "Wind Strike",
		"image": "Wind Strike.png",
		"max_hit": 2,
		"spellbook": "standard",
		"element": "air"
	},
	{
		"name": "Wind Surge",
		"image": "Wind Surge.png",
		"max_hit": 21,
		"spellbook": "standard",
		"element": "air"
	},
	{
		"name": "Wind Wave",
		"image": "Wind Wave.png",
		"max_hit": 17,
		"spellbook": "standard",
		"element": "air"
	}
];
function spellByName(name) {
	return spells.find((s) => s.name === name) || null;
}
function isBindSpell(spell) {
	return spell !== null && [
		"Bind",
		"Snare",
		"Entangle"
	].includes(spell.name);
}
function isFreezeSpell(spell) {
	return spell !== null && (isBindSpell(spell) || [
		"Ice Rush",
		"Ice Burst",
		"Ice Blitz",
		"Ice Barrage",
		"Ghostly Grasp",
		"Skeletal Grasp",
		"Undead Grasp"
	].includes(spell.name));
}
function canUseSunfireRunes(spell) {
	return spell?.element === "fire";
}
// src/enums/Prayer.ts
let Prayer = /* @__PURE__ */ function(Prayer) {
	Prayer[Prayer["BURST_OF_STRENGTH"] = 0] = "BURST_OF_STRENGTH";
	Prayer[Prayer["CLARITY_OF_THOUGHT"] = 1] = "CLARITY_OF_THOUGHT";
	Prayer[Prayer["SHARP_EYE"] = 2] = "SHARP_EYE";
	Prayer[Prayer["MYSTIC_WILL"] = 3] = "MYSTIC_WILL";
	Prayer[Prayer["SUPERHUMAN_STRENGTH"] = 4] = "SUPERHUMAN_STRENGTH";
	Prayer[Prayer["IMPROVED_REFLEXES"] = 5] = "IMPROVED_REFLEXES";
	Prayer[Prayer["HAWK_EYE"] = 6] = "HAWK_EYE";
	Prayer[Prayer["MYSTIC_LORE"] = 7] = "MYSTIC_LORE";
	Prayer[Prayer["ULTIMATE_STRENGTH"] = 8] = "ULTIMATE_STRENGTH";
	Prayer[Prayer["INCREDIBLE_REFLEXES"] = 9] = "INCREDIBLE_REFLEXES";
	Prayer[Prayer["EAGLE_EYE"] = 10] = "EAGLE_EYE";
	Prayer[Prayer["MYSTIC_MIGHT"] = 11] = "MYSTIC_MIGHT";
	Prayer[Prayer["CHIVALRY"] = 12] = "CHIVALRY";
	Prayer[Prayer["PIETY"] = 13] = "PIETY";
	Prayer[Prayer["RIGOUR"] = 14] = "RIGOUR";
	Prayer[Prayer["AUGURY"] = 15] = "AUGURY";
	Prayer[Prayer["THICK_SKIN"] = 16] = "THICK_SKIN";
	Prayer[Prayer["ROCK_SKIN"] = 17] = "ROCK_SKIN";
	Prayer[Prayer["STEEL_SKIN"] = 18] = "STEEL_SKIN";
	Prayer[Prayer["DEADEYE"] = 19] = "DEADEYE";
	Prayer[Prayer["MYSTIC_VIGOUR"] = 20] = "MYSTIC_VIGOUR";
	Prayer[Prayer["ZEAL"] = 21] = "ZEAL";
	return Prayer;
}({});
const PrayerMap = {
	[0]: {
		renderOrder: 1,
		name: "Burst of Strength",
		image: void 0,
		drainRate: 1,
		combatStyle: "melee",
		factorStrength: [105, 100]
	},
	[1]: {
		renderOrder: 2,
		name: "Clarity of Thought",
		image: void 0,
		drainRate: 1,
		combatStyle: "melee",
		factorAccuracy: [105, 100]
	},
	[2]: {
		renderOrder: 3,
		name: "Sharp Eye",
		image: void 0,
		drainRate: 1,
		combatStyle: "ranged",
		factorAccuracy: [105, 100],
		factorStrength: [105, 100]
	},
	[3]: {
		renderOrder: 4,
		name: "Mystic Will",
		image: void 0,
		drainRate: 1,
		combatStyle: "magic",
		factorAccuracy: [105, 100],
		factorDefenceMagic: [105, 100]
	},
	[4]: {
		renderOrder: 5,
		name: "Superhuman Strength",
		image: void 0,
		drainRate: 6,
		combatStyle: "melee",
		factorStrength: [110, 100]
	},
	[5]: {
		renderOrder: 6,
		name: "Improved Reflexes",
		image: void 0,
		drainRate: 6,
		combatStyle: "melee",
		factorAccuracy: [110, 100]
	},
	[6]: {
		renderOrder: 7,
		name: "Hawk Eye",
		image: void 0,
		drainRate: 6,
		combatStyle: "ranged",
		factorAccuracy: [110, 100],
		factorStrength: [110, 100]
	},
	[7]: {
		renderOrder: 8,
		name: "Mystic Lore",
		image: void 0,
		drainRate: 6,
		combatStyle: "magic",
		magicDamageBonus: 10,
		factorAccuracy: [110, 100],
		factorDefenceMagic: [110, 100]
	},
	[8]: {
		renderOrder: 9,
		name: "Ultimate Strength",
		image: void 0,
		drainRate: 12,
		combatStyle: "melee",
		factorStrength: [115, 100]
	},
	[9]: {
		renderOrder: 10,
		name: "Incredible Reflexes",
		image: void 0,
		drainRate: 12,
		combatStyle: "melee",
		factorAccuracy: [115, 100]
	},
	[10]: {
		renderOrder: 11,
		name: "Eagle Eye",
		image: void 0,
		drainRate: 12,
		combatStyle: "ranged",
		factorAccuracy: [115, 100],
		factorStrength: [115, 100]
	},
	[11]: {
		renderOrder: 12,
		name: "Mystic Might",
		image: void 0,
		drainRate: 12,
		combatStyle: "magic",
		magicDamageBonus: 20,
		factorAccuracy: [115, 100],
		factorDefenceMagic: [115, 100]
	},
	[12]: {
		renderOrder: 14,
		name: "Chivalry",
		image: void 0,
		drainRate: 24,
		combatStyle: "melee",
		factorAccuracy: [115, 100],
		factorStrength: [118, 100],
		factorDefence: [120, 100]
	},
	[13]: {
		renderOrder: 18,
		name: "Piety",
		image: void 0,
		drainRate: 24,
		combatStyle: "melee",
		factorAccuracy: [120, 100],
		factorStrength: [123, 100],
		factorDefence: [125, 100]
	},
	[21]: {
		renderOrder: 22,
		name: "Zeal",
		image: void 0,
		drainRate: 24,
		combatStyle: "melee",
		factorAccuracy: [125, 100],
		factorStrength: [128, 100],
		factorDefence: [125, 100]
	},
	[14]: {
		renderOrder: 19,
		name: "Rigour",
		image: void 0,
		drainRate: 24,
		combatStyle: "ranged",
		factorAccuracy: [120, 100],
		factorStrength: [123, 100],
		factorDefence: [125, 100]
	},
	[15]: {
		renderOrder: 20,
		name: "Augury",
		image: void 0,
		drainRate: 24,
		combatStyle: "magic",
		magicDamageBonus: 40,
		factorAccuracy: [125, 100],
		factorDefence: [125, 100],
		factorDefenceMagic: [125, 100]
	},
	[16]: {
		renderOrder: 13,
		name: "Thick Skin",
		image: void 0,
		drainRate: 1,
		factorDefence: [105, 100]
	},
	[17]: {
		renderOrder: 17,
		name: "Rock Skin",
		image: void 0,
		drainRate: 6,
		factorDefence: [110, 100]
	},
	[18]: {
		renderOrder: 21,
		name: "Steel Skin",
		image: void 0,
		drainRate: 12,
		factorDefence: [115, 100]
	},
	[19]: {
		renderOrder: 15,
		name: "Deadeye",
		image: void 0,
		drainRate: 12,
		combatStyle: "ranged",
		factorAccuracy: [118, 100],
		factorStrength: [118, 100],
		factorDefence: [105, 100]
	},
	[20]: {
		renderOrder: 16,
		name: "Mystic Vigour",
		image: void 0,
		drainRate: 12,
		combatStyle: "magic",
		magicDamageBonus: 30,
		factorAccuracy: [118, 100],
		factorDefenceMagic: [118, 100],
		factorDefence: [105, 100]
	}
};
Object.entries(PrayerMap).sort(([, a], [, b]) => a.renderOrder - b.renderOrder);
// src/enums/MonsterAttribute.ts
const isVampyre = (attr) => {
	if (Array.isArray(attr)) return attr.some((a) => isVampyre(a));
	return [
		"vampyre1",
		"vampyre2",
		"vampyre3"
	].includes(attr);
};
// src/lib/constants.ts
const BLOWPIPE_IDS = [
	12926,
	28688,
	31575,
	31579,
	31583
];
const AKKHA_IDS = [
	11789,
	11790,
	11791,
	11792,
	11793,
	11794,
	11795,
	11796
];
const AKKHA_SHADOW_IDS = [
	11797,
	11798,
	11799
];
const BABA_IDS = [
	11778,
	11779,
	11780
];
const BABA_MONKEY_ROOM_IDS = [
	11781,
	11709,
	11712,
	11711,
	11714,
	11715,
	11718,
	11710,
	11713,
	11717,
	11716
];
const KEPHRI_SHIELDED_IDS = [11719];
const KEPHRI_UNSHIELDED_IDS = [11721];
const KEPHRI_OVERLORD_IDS = [
	11724,
	11725,
	11726
];
const ZEBAK_IDS = [
	11730,
	11732,
	11733
];
const TOA_OBELISK_IDS = [
	11751,
	11750,
	11752
];
const P2_WARDEN_IDS = [
	11753,
	11754,
	11756,
	11757
];
const P3_WARDEN_IDS = [
	11761,
	11763,
	11762,
	11764
];
const TOA_WARDEN_CORE_EJECTED_IDS = [11755, 11758];
/**
* IDs of monsters that are present in Tombs of Amascut and are affected by path level.
*/
const TOMBS_OF_AMASCUT_PATH_MONSTER_IDS = [
	...AKKHA_IDS,
	...AKKHA_SHADOW_IDS,
	...BABA_IDS,
	...KEPHRI_SHIELDED_IDS,
	...KEPHRI_UNSHIELDED_IDS,
	...KEPHRI_OVERLORD_IDS,
	...ZEBAK_IDS
];
/** IDs of monsters that are present in Tombs of Amascut * */
const TOMBS_OF_AMASCUT_MONSTER_IDS = [
	...TOMBS_OF_AMASCUT_PATH_MONSTER_IDS,
	...BABA_MONKEY_ROOM_IDS,
	...TOA_OBELISK_IDS,
	...P2_WARDEN_IDS,
	...TOA_WARDEN_CORE_EJECTED_IDS,
	...P3_WARDEN_IDS
];
const VERZIK_P1_IDS = [
	10830,
	10831,
	10832,
	8369,
	8370,
	8371,
	10847,
	10848,
	10849
];
const VERZIK_IDS = [
	...VERZIK_P1_IDS,
	10833,
	10834,
	10835,
	8372,
	8373,
	8374,
	10850,
	10851,
	10852
];
const SOTETSEG_IDS = [
	8387,
	8388,
	10867,
	10868
];
/** IDs of monsters that are present in Theatre of Blood * */
const TOB_MONSTER_IDS = [
	...VERZIK_P1_IDS,
	8360,
	8361,
	8362,
	8363,
	8364,
	8365,
	8366,
	8367,
	8359,
	8342,
	8343,
	8344,
	8345,
	8346,
	8347,
	8348,
	8349,
	8350,
	8351,
	8352,
	8353,
	8355,
	8356,
	8357,
	...SOTETSEG_IDS,
	8339,
	8340,
	8372,
	8373,
	8374,
	8376,
	8381,
	8382,
	8383,
	8384,
	8385,
	10822,
	10823,
	10824,
	10825,
	10826,
	10827,
	10828,
	10829,
	10813,
	10791,
	10792,
	10793,
	10794,
	10795,
	10796,
	10797,
	10798,
	10799,
	10800,
	10801,
	10802,
	10804,
	10805,
	10806,
	10808,
	10809,
	10810,
	10770,
	10771,
	10772,
	10850,
	10851,
	10852,
	10854,
	10858,
	10859,
	10860,
	10861,
	10862
];
/** IDs of monsters that are present in Theatre of Blood Entry Mode.
* Separated from norm + hmt due to different health scaling rules. * */
const TOB_EM_MONSTER_IDS = [
	10814,
	10815,
	10816,
	10817,
	10818,
	10819,
	10820,
	10821,
	10812,
	10774,
	10775,
	10776,
	10777,
	10778,
	10779,
	10780,
	10781,
	10782,
	10783,
	10784,
	10785,
	10787,
	10788,
	10789,
	10864,
	10865,
	10767,
	10768,
	10833,
	10834,
	10835,
	10837,
	10841,
	10842,
	10843,
	10844,
	10845
];
/**
* IDs of Tekton from the Chambers of Xeric.
* Separated due to different defence scaling rules.
*/
const TEKTON_IDS = [
	7540,
	7543,
	7544,
	7545
];
/**
* IDs of Guardians from the Chambers of Xeric.
* Separated due to different health scaling rules.
*/
const GUARDIAN_IDS = [
	7569,
	7571,
	7570,
	7572
];
/**
* IDs of the Great Olm's head from the Chambers of Xeric.
* Separated due to different health scaling rules.
*/
const OLM_HEAD_IDS = [7551, 7554];
/**
* IDs of the Great Olm's melee hand from the Chambers of Xeric.
*/
const OLM_MELEE_HAND_IDS = [7552, 7555];
/**
* IDs of the Great Olm's mage hand from the Chambers of Xeric.
*/
const OLM_MAGE_HAND_IDS = [7550, 7553];
/**
* IDs of the Great Olm from the Chambers of Xeric.
* Separated due to different health, offence, and defence scaling rules.
*/
const OLM_IDS = [
	...OLM_HEAD_IDS,
	...OLM_MELEE_HAND_IDS,
	...OLM_MAGE_HAND_IDS
];
/**
* IDs of Scavenger beasts from the Chambers of Xeric.
* Separated due to different health scaling rules.
*/
const SCAVENGER_BEAST_IDS = [7548, 7549];
/**
* IDs of Vespula's Abyssal portal from the Chambers of Xeric.
* Separated due to different offence scaling rules.
*/
const ABYSSAL_PORTAL_IDS = [7533];
/**
* IDs of Vasa's Glowing crystal from the Chambers of Xeric.
* Separated due to different health and defence scaling rules.
*/
const GLOWING_CRYSTAL_IDS = [7568];
/**
* IDs of the Ice demon from the Chambers of Xeric.
*/
const ICE_DEMON_IDS = [7584, 7585];
const VESPINE_SOLDIER_IDS = [7538, 7539];
const DEATHLY_RANGER_IDS = [7559];
const VESPULA_IDS = [
	7530,
	7531,
	7532
];
const COX_MAGIC_IS_DEFENSIVE_IDS = [
	...DEATHLY_RANGER_IDS,
	...TEKTON_IDS,
	...ABYSSAL_PORTAL_IDS,
	...VESPULA_IDS,
	...VESPINE_SOLDIER_IDS,
	...OLM_MELEE_HAND_IDS,
	...OLM_MAGE_HAND_IDS
];
const COX_USE_SINGLES_SCALING_IDS = [...SCAVENGER_BEAST_IDS, ...VESPINE_SOLDIER_IDS];
/**
* IDs of the Fragment of Seren.
*/
const FRAGMENT_OF_SEREN_IDS = [
	8917,
	8918,
	8919,
	8920
];
const NIGHTMARE_IDS = [
	378,
	9425,
	9426,
	9427,
	9428,
	9429,
	9430,
	9431,
	9432,
	9433,
	9460,
	377,
	9423,
	9416,
	9417,
	9418,
	9419,
	9420,
	9421,
	9422,
	9424,
	11153,
	11154,
	11155
];
/**
* IDs of the totems in the Nightmare / Phosani's Nightmare fight.
* They take double damage from magic sources.
*
* @see https://oldschool.runescape.wiki/w/Totem_(The_Nightmare)#Uncharged
*/
const NIGHTMARE_TOTEM_IDS = [
	9434,
	9437,
	9440,
	9443,
	9435,
	9438,
	9441,
	9444
];
const NEX_IDS = [
	11278,
	11279,
	11280,
	11281,
	11282
];
/**
* IDs of monsters that calculate their magical defence using the defence stat.
* https://twitter.com/JagexAsh/status/1689566945635438592
* */
const USES_DEFENCE_LEVEL_FOR_MAGIC_DEFENCE_NPC_IDS = [
	...ICE_DEMON_IDS,
	...VERZIK_IDS,
	...FRAGMENT_OF_SEREN_IDS,
	11709,
	11712,
	9118
];
/**
* IDs of Dusk.
*/
const DUSK_IDS = [
	7851,
	7854,
	7855,
	7882,
	7883,
	7886,
	7887,
	7888,
	7889
];
const WARRIORS_GUILD_CYCLOPES = [
	2463,
	2465,
	2467,
	2464,
	2466,
	2468,
	2137,
	2138,
	2139,
	2140,
	2141,
	2142
];
const ZULRAH_IDS = [
	2042,
	2043,
	2044
];
/**
* Monsters immune to melee damage.
*/
const IMMUNE_TO_MELEE_DAMAGE_NPC_IDS = [
	494,
	...ABYSSAL_PORTAL_IDS,
	7706,
	7708,
	12214,
	12215,
	12219,
	...ZULRAH_IDS
];
const IMMUNE_TO_NON_SALAMANDER_MELEE_DAMAGE_NPC_IDS = [
	3169,
	3170,
	3171,
	3172,
	3173,
	3174,
	3175,
	3176,
	3177,
	3178,
	3179,
	3180,
	3181,
	3182,
	3183,
	7037
];
/**
* Monsters immune to ranged damage.
*/
const IMMUNE_TO_RANGED_DAMAGE_NPC_IDS = [
	...TEKTON_IDS,
	...DUSK_IDS,
	...GLOWING_CRYSTAL_IDS,
	...WARRIORS_GUILD_CYCLOPES
];
const IMMUNE_TO_BURN_DAMAGE_NPC_IDS = [
	...TEKTON_IDS,
	...DUSK_IDS,
	...GLOWING_CRYSTAL_IDS,
	...WARRIORS_GUILD_CYCLOPES
];
/**
* Monsters immune to magic damage.
*/
const IMMUNE_TO_MAGIC_DAMAGE_NPC_IDS = [...DUSK_IDS, ...WARRIORS_GUILD_CYCLOPES];
[
	...TOMBS_OF_AMASCUT_MONSTER_IDS,
	...TOB_MONSTER_IDS,
	...TOB_EM_MONSTER_IDS
];
const BA_ATTACKER_MONSTERS = [
	1667,
	5739,
	5740,
	5741,
	5742,
	5743,
	5744,
	5745,
	5746,
	5747,
	1668,
	5757,
	5758,
	5759,
	5760,
	5761,
	5762,
	5763,
	5764,
	5765
];
const VARDORVIS_IDS = [
	12223,
	12224,
	12228,
	12425,
	12426,
	13656
];
const TITAN_BOSS_IDS = [12596, 14147];
const TITAN_ELEMENTAL_IDS = [14150, 14151];
const UNDERWATER_MONSTERS = [7796];
const YAMA_VOID_FLARE_IDS = [14179];
const CAST_STANCES = [...["Autocast", "Defensive Autocast"], "Manual Cast"];
/**
* NPCs that will always die in one hit from a player attack
*/
const ONE_HIT_MONSTERS = [
	7223,
	8584,
	11193
];
/**
* NPCs that will the player always max hits with using the correct combat style
*/
const ALWAYS_MAX_HIT_MONSTERS = {
	melee: [
		11710,
		11713,
		12814,
		...TOA_WARDEN_CORE_EJECTED_IDS,
		...YAMA_VOID_FLARE_IDS,
		14180
	],
	ranged: [
		11711,
		11714,
		12815,
		11717,
		11715,
		...YAMA_VOID_FLARE_IDS,
		14180
	],
	magic: [
		11709,
		11712,
		12816,
		14151,
		14150,
		...YAMA_VOID_FLARE_IDS,
		14180
	]
};
/**
* NPCs that the player has 100% accuracy against
*/
const GUARANTEED_ACCURACY_MONSTERS = [5916, 14180];
const SECONDS_PER_TICK = .6;
const TTK_DIST_MAX_ITER_ROUNDS = 1e3;
const MONSTER_PHASES_BY_ID = {};
const TD_IDS = [
	13599,
	13600,
	13601,
	13602,
	13603,
	13604,
	13605,
	13606
];
const TD_PHASES = [
	"Shielded",
	"Shielded (Defenceless)",
	"Unshielded"
];
TD_IDS.forEach((id) => {
	MONSTER_PHASES_BY_ID[id] = TD_PHASES;
});
const ARAXXOR_IDS = [13668];
const ARAXXOR_PHASES = ["Standard", "Enraged"];
ARAXXOR_IDS.forEach((id) => {
	MONSTER_PHASES_BY_ID[id] = ARAXXOR_PHASES;
});
const HUEYCOATL_HEAD_IDS = [
	14009,
	14010,
	14013
];
const HUEYCOATL_BODY_IDS = [14017];
const HUEYCOATL_TAIL_IDS = [14014];
const HUEYCOATL_IDS = [
	...HUEYCOATL_HEAD_IDS,
	...HUEYCOATL_BODY_IDS,
	...HUEYCOATL_TAIL_IDS
];
const HUEYCOATL_PHASES = ["Without Pillar", "With Pillar"];
const HUEYCOATL_PHASE_IDS = [...HUEYCOATL_HEAD_IDS, ...HUEYCOATL_TAIL_IDS];
HUEYCOATL_PHASE_IDS.forEach((id) => {
	MONSTER_PHASES_BY_ID[id] = HUEYCOATL_PHASES;
});
const ROYAL_TITANS_PHASES = ["In Melee Range", "Out of Melee Range"];
TITAN_BOSS_IDS.forEach((id) => {
	MONSTER_PHASES_BY_ID[id] = ROYAL_TITANS_PHASES;
});
const DOOM_OF_MOKHAIOTL_IDS = [14707];
const DOOM_OF_MOKHAIOTL_PHASES = [
	"Normal",
	"Shielded",
	"Burrowing"
];
DOOM_OF_MOKHAIOTL_IDS.forEach((id) => {
	MONSTER_PHASES_BY_ID[id] = DOOM_OF_MOKHAIOTL_PHASES;
});
const ABYSSAL_SIRE_PHASES = ["Standard", "Transition"];
const ABYSSAL_SIRE_TRANSITION_IDS = [
	5886,
	5889,
	5891
];
ABYSSAL_SIRE_TRANSITION_IDS.forEach((id) => {
	MONSTER_PHASES_BY_ID[id] = ABYSSAL_SIRE_PHASES;
});
const YAMA_IDS = [14176];
const YAMA_PHASES = ["Tank using magic", "Tank not using magic"];
YAMA_IDS.forEach((id) => {
	MONSTER_PHASES_BY_ID[id] = YAMA_PHASES;
});
const MAGGOT_KING_ID = [15742];
const MAGGOT_KING_PHASES = ["Standard", "Melee Punish"];
MAGGOT_KING_ID.forEach((id) => {
	MONSTER_PHASES_BY_ID[id] = MAGGOT_KING_PHASES;
});
const MAD_ANGEL_IDS = [
	16309,
	16315,
	16305,
	16314
];
const MAD_ANGEL_PHASES = [
	"Standard",
	"Sword Cleave",
	"Perfect Lightning"
];
MAD_ANGEL_IDS.forEach((id) => {
	MONSTER_PHASES_BY_ID[id] = MAD_ANGEL_PHASES;
});
const INFINITE_HEALTH_MONSTERS = [14779];
const ECLIPSE_MOON_IDS = [13012];
const BORK_IDS = [16640];
const BORK_PHASES = [
	"Smork HP 100% - 75%",
	"Smork HP 75% - 50%",
	"Smork HP 50% - 25%",
	"Smork HP 25% - 0%",
	"Stunned"
];
BORK_IDS.forEach((id) => {
	MONSTER_PHASES_BY_ID[id] = BORK_PHASES;
});
const OCELLUS_P3_IDS = [16677];
const OCELLUS_P3_PHASES = [
	"Phase 3",
	"Phase 3 Untethered",
	"Phase 4 Standard",
	"Phase 4 Explosions - With Speed-Up",
	"Phase 4 Explosions - No Speed-Up"
];
OCELLUS_P3_IDS.forEach((id) => {
	MONSTER_PHASES_BY_ID[id] = OCELLUS_P3_PHASES;
});
const TFA_DEF_FLOOR_NPCS = [
	16659,
	16660,
	...BORK_IDS,
	16652,
	16667,
	16684,
	16673,
	16674,
	...OCELLUS_P3_IDS
];
const TANGLEFOOT_IDS = [
	5848,
	5853,
	5854,
	6291,
	6353
];
const FREEZE_THRESHOLD_NPCS = {
	10820: 140,
	8366: 140,
	10828: 140,
	12814: 140,
	12815: 140,
	12816: 140,
	[16687]: 75
};
// src/lib/CalcDetails.ts
const HIGHLIGHTS = [
	"Player defence roll",
	"NPC defence roll",
	"Player accuracy roll",
	"Max hit",
	"Player accuracy",
	"NPC accuracy roll",
	"Dist final"
];
var CalcDetails = class {
	entries = /* @__PURE__ */ new Map();
	_lines = [];
	dirty = true;
	track(label, value, textOverride) {
		if (this.entries.get(label) !== void 0) return;
		let stringValue;
		if (textOverride) stringValue = textOverride;
		else if (typeof value === "number") {
			if (Number.isInteger(value)) stringValue = value.toString();
			else stringValue = value.toFixed(4);
		} else if (typeof value === "string") stringValue = value;
		else if (typeof value === "object" && "dists" in value) {
			stringValue = `m = ${value.getMin()}, M = ${value.getMax()}, E = ${value.getExpectedDamage().toFixed(2)}`;
			value = stringValue;
		} else if (typeof value === "object" && "hits" in value) {
			stringValue = `m = ${value.getMin()}, M = ${value.getMax()}, E = ${value.expectedHit().toFixed(2)}`;
			value = stringValue;
		} else stringValue = `${value[0]} / ${value[1]}`;
		this.dirty = true;
		this.entries.set(label, {
			label,
			value,
			displayValue: stringValue,
			highlight: HIGHLIGHTS.includes(label)
		});
	}
	get lines() {
		if (this.dirty) {
			this._lines = [...this.entries.values()];
			this.dirty = false;
		}
		return this._lines;
	}
};
// src/lib/Math.ts
const lerp = (curr, srcStart, srcEnd, dstStart, dstEnd) => {
	const srcRange = srcEnd - srcStart;
	const dstRange = dstEnd - dstStart;
	const currNorm = curr - srcStart;
	return Math.trunc(currNorm * dstRange / srcRange + dstStart);
};
const iSqrt = (x) => Math.trunc(Math.sqrt(x));
const iLerp = (x1, x2, y1, y2, yc) => x1 + Math.trunc((x2 - x1) * (yc - y1) / (y2 - y1));
const addPercent = (x, pct) => x + Math.trunc(x * pct / 100);
/**
* Count of permutations of k selections from n items
* @param n number of items to choose from
* @param k number of selections
*/
const choose = (k, n) => {
	let acc = 1;
	for (let i = 1; i <= k; i++) {
		acc *= n - i + 1;
		acc /= i;
	}
	return acc;
};
/**
* Chance of exactly k events happening in n trials
* @param p probability of an event happening
* @param n number of trials
* @param k number of events
*/
const binomal = (p, k, n) => {
	const permutations = choose(k, n);
	const chanceAllHappen = p ** k;
	const chanceExtrasDontHappen = (1 - p) ** (n - k);
	return permutations * chanceAllHappen * chanceExtrasDontHappen;
};
// src/enums/Potion.ts
var Potion = /* @__PURE__ */ function(Potion) {
	Potion[Potion["ANCIENT"] = 0] = "ANCIENT";
	Potion[Potion["ATTACK"] = 1] = "ATTACK";
	Potion[Potion["FORGOTTEN_BREW"] = 2] = "FORGOTTEN_BREW";
	Potion[Potion["IMBUED_HEART"] = 3] = "IMBUED_HEART";
	Potion[Potion["MAGIC"] = 4] = "MAGIC";
	Potion[Potion["OVERLOAD"] = 5] = "OVERLOAD";
	Potion[Potion["OVERLOAD_PLUS"] = 6] = "OVERLOAD_PLUS";
	Potion[Potion["RANGING"] = 7] = "RANGING";
	Potion[Potion["SATURATED_HEART"] = 8] = "SATURATED_HEART";
	Potion[Potion["SMELLING_SALTS"] = 9] = "SMELLING_SALTS";
	Potion[Potion["STRENGTH"] = 10] = "STRENGTH";
	Potion[Potion["SUPER_ATTACK"] = 11] = "SUPER_ATTACK";
	Potion[Potion["SUPER_STRENGTH"] = 12] = "SUPER_STRENGTH";
	Potion[Potion["SUPER_RANGING"] = 13] = "SUPER_RANGING";
	Potion[Potion["SUPER_COMBAT"] = 14] = "SUPER_COMBAT";
	Potion[Potion["SUPER_MAGIC"] = 15] = "SUPER_MAGIC";
	Potion[Potion["DEFENCE"] = 16] = "DEFENCE";
	Potion[Potion["SUPER_DEFENCE"] = 17] = "SUPER_DEFENCE";
	Potion[Potion["MOONLIGHT"] = 18] = "MOONLIGHT";
	Potion[Potion["RUBY_HARVEST"] = 19] = "RUBY_HARVEST";
	Potion[Potion["BLACK_WARLOCK"] = 20] = "BLACK_WARLOCK";
	Potion[Potion["SAPPHIRE_GLACIALIS"] = 21] = "SAPPHIRE_GLACIALIS";
	return Potion;
}(Potion || {});
// src/utils.ts
function isDefined(id) {
	return !!id;
}
const keys = (o) => Object.keys(o);
const PotionMap = {
	[6]: {
		name: "Overload (+)",
		order: 0,
		image: void 0,
		calculateFn: (skills) => ({
			atk: Math.floor(6 + skills.atk * .16),
			str: Math.floor(6 + skills.str * .16),
			def: Math.floor(6 + skills.def * .16),
			magic: Math.floor(6 + skills.magic * .16),
			ranged: Math.floor(6 + skills.ranged * .16)
		})
	},
	[9]: {
		name: "Smelling salts",
		order: 1,
		image: void 0,
		calculateFn: (skills) => ({
			atk: Math.floor(11 + skills.atk * .16),
			str: Math.floor(11 + skills.str * .16),
			def: Math.floor(11 + skills.def * .16),
			magic: Math.floor(11 + skills.magic * .16),
			ranged: Math.floor(11 + skills.ranged * .16)
		})
	},
	[14]: {
		name: "Super combat",
		order: 2,
		image: void 0,
		calculateFn: (skills) => ({
			atk: Math.floor(5 + skills.atk * .15),
			str: Math.floor(5 + skills.str * .15),
			def: Math.floor(5 + skills.def * .15)
		})
	},
	[7]: {
		name: "Ranging potion",
		order: 3,
		image: void 0,
		calculateFn: (skills) => ({ ranged: Math.floor(4 + skills.ranged * .1) })
	},
	[8]: {
		name: "Saturated heart",
		order: 4,
		image: void 0,
		calculateFn: (skills) => ({ magic: Math.floor(4 + skills.magic * .1) })
	},
	[3]: {
		name: "Imbued heart",
		order: 5,
		image: void 0,
		calculateFn: (skills) => ({ magic: Math.floor(1 + skills.magic * .1) })
	},
	[2]: {
		name: "Forgotten brew",
		order: 6,
		image: void 0,
		calculateFn: (skills) => ({
			magic: Math.floor(3 + skills.magic * .08),
			atk: Math.floor(-2 - skills.atk * .1),
			str: Math.floor(-2 - skills.str * .1),
			def: Math.floor(-2 - skills.def * .1)
		})
	},
	[11]: {
		name: "Super attack",
		order: 7,
		image: void 0,
		calculateFn: (skills) => ({ atk: Math.floor(5 + skills.atk * .15) })
	},
	[12]: {
		name: "Super strength",
		order: 8,
		image: void 0,
		calculateFn: (skills) => ({ str: Math.floor(5 + skills.str * .15) })
	},
	[0]: {
		name: "Ancient brew",
		order: 9,
		image: void 0,
		calculateFn: (skills) => ({
			magic: Math.floor(2 + skills.magic * .05),
			atk: Math.floor(-2 - skills.atk * .1),
			str: Math.floor(-2 - skills.str * .1),
			def: Math.floor(-2 - skills.def * .1)
		})
	},
	[5]: {
		name: "Overload",
		order: 10,
		image: void 0,
		calculateFn: (skills) => ({
			atk: Math.floor(5 + skills.atk * .13),
			str: Math.floor(5 + skills.str * .13),
			def: Math.floor(5 + skills.def * .13),
			magic: Math.floor(5 + skills.magic * .13),
			ranged: Math.floor(5 + skills.ranged * .13)
		})
	},
	[4]: {
		name: "Magic potion",
		order: 11,
		image: void 0,
		calculateFn: () => ({ magic: 4 })
	},
	[1]: {
		name: "Attack potion",
		order: 12,
		image: void 0,
		calculateFn: (skills) => ({ atk: Math.floor(3 + skills.atk * .1) })
	},
	[10]: {
		name: "Strength potion",
		order: 13,
		image: void 0,
		calculateFn: (skills) => ({ str: Math.floor(3 + skills.str * .1) })
	},
	[13]: {
		name: "Super ranging",
		order: 14,
		image: void 0,
		calculateFn: (skills) => ({ ranged: Math.floor(5 + skills.ranged * .15) })
	},
	[15]: {
		name: "Super magic",
		order: 15,
		image: void 0,
		calculateFn: (skills) => ({ magic: Math.floor(5 + skills.magic * .15) })
	},
	[16]: {
		name: "Defence potion",
		order: 16,
		image: void 0,
		calculateFn: (skills) => ({ def: Math.floor(3 + skills.def * .1) })
	},
	[17]: {
		name: "Super defence",
		order: 17,
		image: void 0,
		calculateFn: (skills) => ({ def: Math.floor(5 + skills.def * .15) })
	},
	[19]: {
		name: "Ruby Harvest",
		order: 18,
		image: void 0,
		calculateFn: (skills) => ({ atk: Math.floor(4 + skills.atk * .15) })
	},
	[20]: {
		name: "Black Warlock",
		order: 19,
		image: void 0,
		calculateFn: (skills) => ({ str: Math.floor(4 + skills.str * .15) })
	},
	[21]: {
		name: "Sapphire Glacialis",
		order: 20,
		image: void 0,
		calculateFn: (skills) => ({ def: Math.floor(4 + skills.def * .15) })
	},
	[18]: {
		name: "Moonlight potion",
		order: 21,
		image: void 0,
		calculateFn: (skills) => {
			let atk;
			let str;
			let def;
			if (skills.herblore >= 45) atk = Math.trunc(5 + skills.atk * .15);
			else if (skills.herblore >= 3) atk = Math.trunc(3 + skills.atk * .1);
			if (skills.herblore >= 55) str = Math.trunc(5 + skills.str * .15);
			else if (skills.herblore >= 12) str = Math.trunc(3 + skills.str * .1);
			if (skills.herblore >= 70) def = Math.trunc(7 + skills.def * .2);
			else if (skills.herblore >= 66) def = Math.trunc(5 + skills.def * .15);
			else if (skills.herblore >= 30) def = Math.trunc(3 + skills.def * .1);
			return {
				atk,
				str,
				def
			};
		}
	}
};
/**
* Returns the available combat styles when provided an equipment category.
* @param style
*/
const getCombatStylesForCategory = (style) => {
	let ret = [];
	switch (style) {
		case "2h Sword":
			ret = [
				{
					name: "Chop",
					type: "slash",
					stance: "Accurate"
				},
				{
					name: "Slash",
					type: "slash",
					stance: "Aggressive"
				},
				{
					name: "Smash",
					type: "crush",
					stance: "Aggressive"
				},
				{
					name: "Block",
					type: "slash",
					stance: "Defensive"
				}
			];
			break;
		case "Banner":
			ret = [
				{
					name: "Lunge",
					type: "stab",
					stance: "Accurate"
				},
				{
					name: "Swipe",
					type: "slash",
					stance: "Aggressive"
				},
				{
					name: "Pound",
					type: "crush",
					stance: "Controlled"
				},
				{
					name: "Block",
					type: "stab",
					stance: "Defensive"
				}
			];
			break;
		case "Bladed Staff":
			ret = [
				{
					name: "Jab",
					type: "stab",
					stance: "Accurate"
				},
				{
					name: "Swipe",
					type: "slash",
					stance: "Aggressive"
				},
				{
					name: "Fend",
					type: "crush",
					stance: "Defensive"
				},
				{
					name: "Spell",
					type: "magic",
					stance: "Defensive Autocast"
				},
				{
					name: "Spell",
					type: "magic",
					stance: "Autocast"
				}
			];
			break;
		case "Blaster": return [];
		case "Bow":
		case "Crossbow":
		case "Thrown":
			ret = [
				{
					name: "Accurate",
					type: "ranged",
					stance: "Accurate"
				},
				{
					name: "Rapid",
					type: "ranged",
					stance: "Rapid"
				},
				{
					name: "Longrange",
					type: "ranged",
					stance: "Longrange"
				}
			];
			break;
		case "Gun":
			ret = [{
				name: "Kick",
				type: "crush",
				stance: "Aggressive"
			}];
			break;
		case "Bulwark":
			ret = [{
				name: "Pummel",
				type: "crush",
				stance: "Accurate"
			}, {
				name: "Block",
				type: null,
				stance: null
			}];
			break;
		case "Multi-Melee":
			ret = [
				{
					name: "Poke",
					type: "stab",
					stance: "Accurate"
				},
				{
					name: "Slash",
					type: "slash",
					stance: "Aggressive"
				},
				{
					name: "Pound",
					type: "crush",
					stance: "Aggressive"
				},
				{
					name: "Block",
					type: "slash",
					stance: "Defensive"
				}
			];
			break;
		case "Partisan":
			ret = [
				{
					name: "Stab",
					type: "stab",
					stance: "Accurate"
				},
				{
					name: "Lunge",
					type: "stab",
					stance: "Aggressive"
				},
				{
					name: "Pound",
					type: "crush",
					stance: "Aggressive"
				},
				{
					name: "Block",
					type: "stab",
					stance: "Defensive"
				}
			];
			break;
		case "Pickaxe":
			ret = [
				{
					name: "Spike",
					type: "stab",
					stance: "Accurate"
				},
				{
					name: "Impale",
					type: "stab",
					stance: "Aggressive"
				},
				{
					name: "Smash",
					type: "crush",
					stance: "Aggressive"
				},
				{
					name: "Block",
					type: "stab",
					stance: "Defensive"
				}
			];
			break;
		case "Polearm":
			ret = [
				{
					name: "Jab",
					type: "stab",
					stance: "Controlled"
				},
				{
					name: "Swipe",
					type: "slash",
					stance: "Aggressive"
				},
				{
					name: "Fend",
					type: "stab",
					stance: "Defensive"
				}
			];
			break;
		case "Powered Book":
		case "Powered Staff":
		case "Powered Wand":
			ret = [
				{
					name: "Accurate",
					type: "magic",
					stance: "Accurate"
				},
				{
					name: "Accurate2",
					displayNameOverride: "Accurate",
					type: "magic",
					stance: "Accurate"
				},
				{
					name: "Longrange",
					type: "magic",
					stance: "Longrange"
				}
			];
			break;
		case "Salamander":
			ret = [
				{
					name: "Scorch",
					type: "slash",
					stance: "Aggressive"
				},
				{
					name: "Flare",
					type: "ranged",
					stance: "Rapid"
				},
				{
					name: "Blaze",
					type: "magic",
					stance: "Defensive"
				}
			];
			break;
		case "Chinchompas":
			ret = [
				{
					name: "Short fuse",
					type: "ranged",
					stance: "Accurate"
				},
				{
					name: "Medium fuse",
					type: "ranged",
					stance: "Rapid"
				},
				{
					name: "Long fuse",
					type: "ranged",
					stance: "Longrange"
				}
			];
			break;
		case "Claw":
			ret = [
				{
					name: "Chop",
					type: "slash",
					stance: "Accurate"
				},
				{
					name: "Slash",
					type: "slash",
					stance: "Aggressive"
				},
				{
					name: "Lunge",
					type: "stab",
					stance: "Controlled"
				},
				{
					name: "Block",
					type: "slash",
					stance: "Defensive"
				}
			];
			break;
		case "Bludgeon":
			ret = [
				{
					name: "Pound",
					type: "crush",
					stance: "Aggressive"
				},
				{
					name: "Pummel",
					type: "crush",
					stance: "Aggressive"
				},
				{
					name: "Smash",
					type: "crush",
					stance: "Aggressive"
				}
			];
			break;
		case "Blunt":
			ret = [
				{
					name: "Pound",
					type: "crush",
					stance: "Accurate"
				},
				{
					name: "Pummel",
					type: "crush",
					stance: "Aggressive"
				},
				{
					name: "Block",
					type: "crush",
					stance: "Defensive"
				}
			];
			break;
		case "Polestaff":
			ret = [
				{
					name: "Bash",
					type: "crush",
					stance: "Accurate"
				},
				{
					name: "Pound",
					type: "crush",
					stance: "Aggressive"
				},
				{
					name: "Block",
					type: "crush",
					stance: "Defensive"
				}
			];
			break;
		case "Spiked":
			ret = [
				{
					name: "Pound",
					type: "crush",
					stance: "Accurate"
				},
				{
					name: "Pummel",
					type: "crush",
					stance: "Aggressive"
				},
				{
					name: "Spike",
					type: "stab",
					stance: "Controlled"
				},
				{
					name: "Block",
					type: "crush",
					stance: "Defensive"
				}
			];
			break;
		case "Staff":
			ret = [
				{
					name: "Bash",
					type: "crush",
					stance: "Accurate"
				},
				{
					name: "Pound",
					type: "crush",
					stance: "Aggressive"
				},
				{
					name: "Focus",
					type: "crush",
					stance: "Defensive"
				},
				{
					name: "Spell",
					type: "magic",
					stance: "Defensive Autocast"
				},
				{
					name: "Spell",
					type: "magic",
					stance: "Autocast"
				}
			];
			break;
		case "Axe":
			ret = [
				{
					name: "Chop",
					type: "slash",
					stance: "Accurate"
				},
				{
					name: "Hack",
					type: "slash",
					stance: "Aggressive"
				},
				{
					name: "Smash",
					type: "crush",
					stance: "Aggressive"
				},
				{
					name: "Block",
					type: "slash",
					stance: "Defensive"
				}
			];
			break;
		case "":
		case "Unarmed":
			ret = [
				{
					name: "Punch",
					type: "crush",
					stance: "Accurate"
				},
				{
					name: "Kick",
					type: "crush",
					stance: "Aggressive"
				},
				{
					name: "Block",
					type: "crush",
					stance: "Defensive"
				}
			];
			break;
		case "Scythe":
			ret = [
				{
					name: "Reap",
					type: "slash",
					stance: "Accurate"
				},
				{
					name: "Chop",
					type: "slash",
					stance: "Aggressive"
				},
				{
					name: "Jab",
					type: "crush",
					stance: "Aggressive"
				},
				{
					name: "Block",
					type: "slash",
					stance: "Defensive"
				}
			];
			break;
		case "Slash Sword":
			ret = [
				{
					name: "Chop",
					type: "slash",
					stance: "Accurate"
				},
				{
					name: "Slash",
					type: "slash",
					stance: "Aggressive"
				},
				{
					name: "Lunge",
					type: "stab",
					stance: "Controlled"
				},
				{
					name: "Block",
					type: "slash",
					stance: "Defensive"
				}
			];
			break;
		case "Spear":
			ret = [
				{
					name: "Lunge",
					type: "stab",
					stance: "Controlled"
				},
				{
					name: "Swipe",
					type: "slash",
					stance: "Controlled"
				},
				{
					name: "Pound",
					type: "crush",
					stance: "Controlled"
				},
				{
					name: "Block",
					type: "stab",
					stance: "Defensive"
				}
			];
			break;
		case "Stab Sword":
			ret = [
				{
					name: "Stab",
					type: "stab",
					stance: "Accurate"
				},
				{
					name: "Lunge",
					type: "stab",
					stance: "Aggressive"
				},
				{
					name: "Slash",
					type: "slash",
					stance: "Aggressive"
				},
				{
					name: "Block",
					type: "stab",
					stance: "Defensive"
				}
			];
			break;
		case "Whip":
			ret = [
				{
					name: "Flick",
					type: "slash",
					stance: "Accurate"
				},
				{
					name: "Lash",
					type: "slash",
					stance: "Controlled"
				},
				{
					name: "Deflect",
					type: "slash",
					stance: "Defensive"
				}
			];
			break;
		case "Flail":
			ret = [
				{
					name: "Chop",
					type: "slash",
					stance: "Accurate"
				},
				{
					name: "Slash",
					type: "slash",
					stance: "Aggressive"
				},
				{
					name: "Block",
					type: "slash",
					stance: "Defensive"
				}
			];
			break;
		case "Extending Chain Mace":
			ret = [
				{
					name: "Thrust-Acc",
					displayNameOverride: "Thrust",
					type: "crush",
					stance: "Accurate"
				},
				{
					name: "Thrust-Agg",
					displayNameOverride: "Thrust",
					type: "crush",
					stance: "Aggressive"
				},
				{
					name: "Smash",
					type: "crush",
					stance: "Aggressive"
				}
			];
			break;
		default: ret = [];
	}
	ret.push({
		name: "Spell",
		type: "magic",
		stance: "Manual Cast"
	});
	return ret;
};
typeof window !== "undefined" && /Mac OS X/i.test(navigator.userAgent);
// \0equipment.json
const order = [
	["bonuses", [
		"str",
		"ranged_str",
		"magic_str",
		"prayer"
	]],
	["offensive", [
		"stab",
		"slash",
		"crush",
		"magic",
		"ranged"
	]],
	["defensive", [
		"stab",
		"slash",
		"crush",
		"magic",
		"ranged"
	]]
];
var _equipment_default = gear.map(([id, name, version, slot, stats, category = "", speed = 0, twoHanded = 0]) => {
	let at = 0;
	const groups = order.map(([group, keys]) => [group, Object.fromEntries(keys.map((key) => [key, stats[at++] ?? 0]))]);
	return {
		id,
		name,
		version,
		slot,
		category,
		speed,
		isTwoHanded: !!twoHanded,
		weight: 0,
		image: "",
		...Object.fromEntries(groups)
	};
});
// src/lib/EquipmentAliases.ts
/**
* A map of base item ID -> variant item IDs for items that are identical in function. This includes
* "locked" variants of items, broken/degraded variants of armour and weapons, and cosmetic recolours of equipment.
* @see https://oldschool.runescape.wiki/w/Trouver_parchment
*/
const equipmentAliases$1 = {
	12006: [34619, 26484],
	4151: [
		26482,
		12774,
		12773
	],
	8849: [24141],
	1161: [
		2613,
		2605,
		10296,
		10298,
		10300,
		10302,
		10304
	],
	1199: [
		22127,
		22129,
		22131,
		22133,
		22135,
		22137,
		22139,
		22141,
		22143,
		22145,
		22147,
		22149,
		22151,
		22153,
		22155,
		22157,
		2611,
		2603,
		7334,
		7340,
		7346,
		7352,
		7358
	],
	1123: [
		2607,
		23392,
		23395,
		23398,
		23401,
		23404,
		2599
	],
	1073: [2609, 2601],
	1091: [3475, 3474],
	9772: [13341],
	9771: [13340],
	4708: [
		4860,
		4856,
		4859,
		4858,
		4857,
		30543,
		30519,
		30537,
		30531,
		30525,
		30445
	],
	4714: [
		4878,
		4874,
		4877,
		4876,
		4875,
		30547,
		30523,
		30541,
		30535,
		30529,
		30449
	],
	4712: [
		4872,
		4868,
		4871,
		4870,
		4869,
		30545,
		30521,
		30539,
		30533,
		30527,
		30447
	],
	4710: [
		4866,
		4862,
		4865,
		4864,
		4863,
		30574,
		30570,
		30573,
		30572,
		30571,
		30568
	],
	1729: [23309],
	6585: [12436],
	1704: [
		19707,
		1706,
		1708,
		1710,
		1712,
		11976,
		11978,
		10360,
		10358,
		10356,
		10354,
		11966,
		11964,
		10362
	],
	1727: [10366],
	1731: [23354],
	29801: [29804],
	19553: [20366],
	21018: [24664],
	21024: [24668],
	21021: [24666],
	24201: [24203],
	27624: [27626],
	11771: [26768, 25260],
	11830: [26716],
	11802: [29605, 20368],
	24192: [24194],
	11826: [26714],
	21898: [24135],
	22109: [
		24222,
		27359,
		27376,
		27374
	],
	22322: [24186],
	11836: [26720],
	11832: [34611],
	11804: [20370],
	24195: [24197],
	11834: [26719],
	25641: [25643],
	11128: [23240],
	11773: [26770, 25264],
	2503: [12381, 12385],
	2497: [12383, 12387],
	22284: [34615],
	8847: [24139],
	1165: [
		2595,
		2587,
		10306,
		10308,
		10310,
		10312,
		10314
	],
	1195: [
		2597,
		2589,
		7332,
		7338,
		7344,
		7350,
		7356
	],
	8901: [
		8919,
		8917,
		8915,
		8913,
		8911,
		8909,
		8907,
		8905,
		8903,
		8921
	],
	11774: [
		11783,
		25275,
		26780,
		25266,
		26771,
		11782,
		25274,
		26779,
		11781,
		25273,
		26778,
		11780,
		25272,
		26777,
		11779,
		25271,
		26776,
		11778,
		25270,
		26775,
		11777,
		25269,
		26774,
		11776,
		25268,
		26773,
		11775,
		25267,
		26772,
		11784,
		25276,
		26781
	],
	1125: [
		2591,
		23366,
		23369,
		23372,
		23375,
		23378,
		2583
	],
	1077: [2593, 2585],
	1089: [3473, 3472],
	1015: [12445, 12447],
	24551: [
		25882,
		25876,
		25878,
		25872,
		25870,
		25880,
		25874
	],
	28955: [28957],
	29022: [29043],
	29028: [29047],
	29025: [29045],
	28260: [28473],
	29013: [29037],
	29019: [29041],
	29016: [29039],
	2499: [7374, 7376],
	2493: [7382, 7384],
	1011: [7386, 7388],
	579: [7394, 7396],
	577: [7390, 7392],
	3844: [26488],
	12612: [26490],
	12610: [26492],
	12608: [26494],
	25867: [
		25896,
		25890,
		25892,
		25886,
		25884,
		25894,
		25888,
		33021
	],
	24204: [24206],
	8844: [24136],
	1155: [12211, 12221],
	1189: [12213, 12223],
	1117: [12205, 12215],
	1075: [12207, 12217],
	1087: [12209, 12219],
	19991: [20059],
	26755: [26756],
	26749: [26750],
	26721: [26722],
	3105: [23413],
	22711: [30593],
	23975: [
		27769,
		27745,
		27757,
		27697,
		27721,
		27709,
		27733,
		33023
	],
	23977: [
		27771,
		27747,
		27759,
		27699,
		27723,
		27711,
		27735,
		33025
	],
	23971: [
		27777,
		27753,
		27765,
		27705,
		27729,
		27717,
		27741,
		33031
	],
	23973: [
		27779,
		27755,
		27767,
		27707,
		27731,
		27719,
		27743,
		33033
	],
	23979: [
		27773,
		27749,
		27761,
		27701,
		27725,
		27713,
		27737,
		33027
	],
	23981: [
		27775,
		27751,
		27763,
		27703,
		27727,
		27715,
		27739,
		33029
	],
	24288: [27123],
	24294: [27127],
	24291: [27125],
	11235: [
		12766,
		12765,
		12768,
		12767
	],
	4509: [24158],
	4510: [24159],
	11895: [24162],
	11898: [24165],
	11897: [24164],
	11896: [24163],
	11901: [24168],
	11900: [24167],
	11899: [24166],
	25171: [25173],
	25174: [25176],
	4511: [24160],
	4512: [24161],
	4508: [24157],
	4718: [
		4890,
		4886,
		4889,
		4888,
		4887
	],
	4716: [
		4884,
		4880,
		4883,
		4882,
		4881
	],
	4720: [
		4896,
		4892,
		4895,
		4894,
		4893
	],
	4722: [
		4902,
		4898,
		4901,
		4900,
		4899
	],
	21015: [28682],
	28902: [28906],
	28951: [28953],
	28947: [28949],
	7158: [28051],
	6739: [25378, 30352],
	1377: [28037],
	11840: [
		34621,
		28055,
		22234
	],
	3140: [28065, 12414],
	13652: [28039, 26708],
	21902: [28053],
	1231: [28021],
	5680: [28023],
	5698: [28025],
	1215: [28019],
	12954: [
		24143,
		27008,
		19722
	],
	11335: [12417],
	3204: [28049],
	21028: [25373, 30349],
	21012: [25918, 25916],
	21895: [22244],
	1305: [28033],
	1434: [28027],
	1149: [28057],
	11920: [23677, 12797],
	23677: [25376, 30351],
	21892: [22242],
	4087: [28061, 12415],
	4585: [28063, 12416],
	4587: [28031, 2e4],
	21009: [28029],
	1263: [28043],
	5716: [28045],
	5730: [28047],
	1249: [28041],
	1187: [28059, 12418],
	13576: [28035, 26710],
	29004: [29031],
	29010: [29035],
	29007: [29033],
	20595: [27119],
	20520: [27117],
	20517: [27115],
	21003: [27100],
	27251: [27253],
	26759: [26760],
	26753: [26754],
	13073: [
		24180,
		27004,
		26471
	],
	13072: [
		24178,
		27003,
		26469
	],
	10548: [24173],
	10551: [
		24175,
		34613,
		28069,
		28067
	],
	6570: [24223],
	13329: [24134],
	27550: [27551],
	27552: [27553],
	22324: [25734],
	4153: [12848],
	21752: [26685, 25193],
	1135: [7370, 7372],
	1099: [7378, 7380],
	31181: [31190],
	4730: [
		4926,
		4922,
		4925,
		4924,
		4923
	],
	4724: [
		4908,
		4904,
		4907,
		4906,
		4905
	],
	4728: [
		4920,
		4916,
		4919,
		4918,
		4917
	],
	4726: [
		4914,
		4910,
		4913,
		4912,
		4911
	],
	12639: [24171],
	10547: [24172],
	19481: [26712],
	10828: [28070],
	3840: [26496],
	1410: [33333],
	1409: [33330],
	12658: [33332],
	28262: [28474],
	21793: [24249, 29615],
	21784: [24234],
	21791: [24248, 29617],
	21776: [24232],
	21795: [24250, 29613],
	21780: [24233],
	34633: [34637, 34607],
	21295: [24224],
	21285: [24133],
	6924: [12459, 12421],
	6918: [12457, 12419],
	6916: [12458, 12420],
	8845: [24137],
	1153: [12241, 12231],
	1191: [12243, 12233],
	1115: [12235, 12225],
	1067: [12237, 12227],
	1081: [12239, 12229],
	4732: [
		4932,
		4928,
		4931,
		4930,
		4929
	],
	4734: [
		4938,
		4934,
		4937,
		4936,
		4935
	],
	4738: [
		4950,
		4946,
		4949,
		4948,
		4947,
		34609
	],
	4736: [
		4944,
		4940,
		4943,
		4942,
		4941
	],
	26741: [26742],
	26739: [26740],
	26737: [26738],
	3053: [21198],
	1129: [23381],
	1095: [23384],
	11924: [12806],
	26745: [26746],
	26747: [26748],
	26743: [26744],
	27363: [27365],
	8848: [24140],
	1159: [12283, 12293],
	1197: [12281, 12291],
	1121: [12277, 12287],
	1071: [12279, 12289],
	1085: [12285, 12295],
	542: [20202, 23306],
	544: [20199, 23303],
	4097: [
		4107,
		23059,
		4117,
		26539
	],
	4095: [
		4105,
		23056,
		4115,
		26537
	],
	4089: [
		4099,
		23047,
		4109,
		26531
	],
	3054: [21200],
	4093: [
		4103,
		23053,
		4113,
		26535
	],
	4091: [
		4101,
		23050,
		4111,
		26533
	],
	11789: [12796],
	19547: [22249],
	30753: [30779],
	30750: [30777],
	30756: [30781],
	6568: [20050],
	12002: [19720],
	11926: [12807],
	26219: [27246],
	10555: [24176],
	10550: [24174],
	2501: [12327, 12331],
	2495: [12329, 12333],
	20657: [25248, 26762],
	19710: [25246, 26761],
	13202: [26764, 25252],
	9185: [26486],
	8850: [
		24142,
		27009,
		23230
	],
	1163: [
		2619,
		2627,
		10286,
		10288,
		10290,
		10292,
		10294
	],
	1201: [
		8714,
		8716,
		8718,
		8720,
		8722,
		8724,
		8726,
		8728,
		8730,
		8732,
		8734,
		8736,
		8738,
		8740,
		8742,
		8744,
		2621,
		2629,
		7336,
		7342,
		7348,
		7354,
		7360
	],
	1127: [
		2615,
		23209,
		23212,
		23215,
		23218,
		23221,
		2623
	],
	1079: [2617, 2625],
	1093: [3476, 3477],
	1333: [
		23330,
		23332,
		23334
	],
	10549: [24533],
	26731: [26732],
	26735: [26736],
	26733: [26734],
	12018: [26782, 25278],
	12017: [26763, 25250],
	22323: [25731],
	22481: [25733],
	11806: [20372],
	12637: [24169],
	22325: [25736, 25739],
	22486: [25738, 25741],
	11770: [26767, 25258],
	24198: [24200],
	28266: [28476],
	11864: [
		29816,
		19639,
		19643,
		33066,
		23073,
		33338,
		21264,
		33340,
		19647,
		21888,
		24370,
		25910,
		25898,
		25904
	],
	11865: [
		29822,
		29818,
		29820,
		26675,
		19641,
		25179,
		26676,
		19645,
		25181,
		33072,
		33068,
		33070,
		26680,
		23075,
		25189,
		33443,
		33439,
		33441,
		26678,
		21266,
		25185,
		33449,
		33445,
		33447,
		26677,
		19649,
		25183,
		26674,
		25177,
		26679,
		21890,
		25187,
		26681,
		24444,
		25191,
		26684,
		25912,
		25914,
		26682,
		25900,
		25902,
		26683,
		25906,
		25908
	],
	28264: [28475],
	28338: [33335],
	11787: [12795],
	8846: [24138],
	1157: [20178, 20193],
	1193: [
		8746,
		8748,
		8750,
		8752,
		8754,
		8756,
		8758,
		8760,
		8762,
		8764,
		8766,
		8768,
		8770,
		8772,
		8774,
		8776,
		20181,
		20196
	],
	1119: [20169, 20184],
	1069: [20172, 20187],
	1083: [20175, 20190],
	1133: [7362, 7364],
	1097: [7366, 7368],
	26757: [26758],
	26751: [26752],
	31193: [31202],
	4747: [
		4962,
		4958,
		4961,
		4960,
		4959
	],
	4745: [
		4956,
		4952,
		4955,
		4954,
		4953
	],
	4749: [
		4968,
		4964,
		4967,
		4966,
		4965
	],
	4751: [
		4974,
		4970,
		4973,
		4972,
		4971
	],
	19544: [23444],
	26382: [28254, 34617],
	26384: [28256],
	26386: [28258],
	12926: [28688],
	12924: [28687],
	12692: [26766, 25256],
	11907: [33322],
	22288: [33326],
	22290: [33328],
	12899: [33314],
	12900: [33316],
	22292: [33318],
	22294: [33320],
	12691: [26765, 25254],
	6528: [23235],
	3842: [26498],
	27610: [30434],
	27612: [30436],
	4757: [
		4992,
		4988,
		4991,
		4990,
		4989
	],
	4755: [
		4986,
		4982,
		4985,
		4984,
		4983
	],
	4753: [
		4980,
		4976,
		4979,
		4978,
		4977
	],
	4759: [
		4998,
		4994,
		4997,
		4996,
		4995
	],
	26241: [30437],
	26245: [30441],
	26243: [30439],
	8842: [
		24182,
		27002,
		26467
	],
	8841: [24181],
	8840: [
		24179,
		27001,
		26465
	],
	8839: [
		24177,
		27e3,
		26463
	],
	11663: [
		24183,
		27005,
		26473
	],
	11665: [
		24185,
		27007,
		26477
	],
	11664: [
		24184,
		27006,
		26475
	],
	11666: [
		11673,
		11672,
		11671,
		11670,
		11669,
		11668,
		11667
	],
	27690: [29607],
	24424: [29609],
	11772: [26769, 25262],
	1171: [20166],
	26725: [26726],
	26723: [26724],
	26729: [26730],
	26727: [26728],
	11808: [20374],
	12638: [24170]
};
// src/lib/Equipment.ts
/**
* All available equipment that a player can equip.
*/
const availableEquipment = _equipment_default;
/**
* A map of base item ID -> variant item IDs for items that are identical in function. This includes
* "locked" variants of items, broken/degraded variants of armour and weapons, and cosmetic recolours of equipment.
* @see https://oldschool.runescape.wiki/w/Trouver_parchment
*/
const equipmentAliases = equipmentAliases$1;
const commonAmmoCategories = () => {
	const ret = {
		bow_t1: [
			882,
			883,
			5616,
			5622,
			598,
			942,
			33553,
			884,
			885,
			5617,
			5623,
			2532,
			2533,
			33559,
			22227,
			22228,
			22229,
			22230
		],
		cb_t1: [
			877,
			878,
			6061,
			6062,
			879,
			9236
		],
		javelin: [
			825,
			831,
			5642,
			5648,
			826,
			832,
			5643,
			5649,
			827,
			833,
			5644,
			5650,
			828,
			834,
			5645,
			5651,
			829,
			835,
			5646,
			5652,
			830,
			836,
			5647,
			5653,
			21318,
			21320,
			21322,
			21324,
			19484,
			19486,
			19488,
			19490
		]
	};
	ret.bow_t5 = [
		...ret.bow_t1,
		886,
		887,
		5618,
		5624,
		2534,
		2535,
		33565
	];
	ret.bow_t20 = [
		...ret.bow_t5,
		888,
		889,
		5619,
		5625,
		2536,
		2537,
		33571
	];
	ret.bow_t30 = [
		...ret.bow_t20,
		890,
		891,
		5620,
		5626,
		2538,
		2539,
		33577
	];
	ret.bow_t40 = [
		...ret.bow_t30,
		892,
		893,
		5621,
		5627,
		78,
		2540,
		2541,
		33583
	];
	ret.bow_t50 = [
		...ret.bow_t40,
		21326,
		21332,
		21334,
		21336,
		4160,
		21328,
		21330,
		33589,
		33601
	];
	ret.bow_t60 = [
		...ret.bow_t50,
		11212,
		11227,
		11228,
		11229,
		11217,
		11222,
		33595
	];
	ret.cb_t16 = [
		...ret.cb_t1,
		9139,
		9286,
		9293,
		9300,
		9335,
		9237
	];
	ret.cb_t26 = [
		...ret.cb_t16,
		9140,
		9287,
		9294,
		9301,
		880,
		9238,
		9145,
		9292,
		9299,
		9306
	];
	ret.cb_t31 = [
		...ret.cb_t26,
		9141,
		9288,
		9295,
		9302,
		9336,
		9239
	];
	ret.cb_t36 = [
		...ret.cb_t31,
		9142,
		9289,
		9296,
		9303,
		9337,
		9240,
		9338,
		9241
	];
	ret.cb_t46 = [
		...ret.cb_t36,
		9143,
		9290,
		9297,
		9304,
		9339,
		9242,
		9340,
		9243
	];
	ret.cb_t61 = [
		...ret.cb_t46,
		9144,
		9291,
		9298,
		9305,
		11875,
		21316,
		9341,
		9244,
		9342,
		9245
	];
	ret.cb_t64 = [
		...ret.cb_t61,
		21905,
		21924,
		21926,
		21928,
		21955,
		21932,
		21957,
		21934,
		21959,
		21936,
		21961,
		21938,
		21963,
		21940,
		21965,
		21942,
		21967,
		21944,
		21969,
		21946,
		21971,
		21948,
		21973,
		21950
	];
	return ret;
};
/**
* A map of item ID -> array of item IDs for which ranged weapons can use which specific types of ammo.
* Empty arrays indicate that the item should not be used with any ammo in the ammo slot at all.
*/
const ammoForRangedWeapons = {
	11708: commonAmmoCategories().bow_t1,
	23357: commonAmmoCategories().bow_t1,
	9705: [9706],
	841: commonAmmoCategories().bow_t1,
	839: commonAmmoCategories().bow_t1,
	843: commonAmmoCategories().bow_t5,
	845: commonAmmoCategories().bow_t5,
	4236: commonAmmoCategories().bow_t5,
	849: commonAmmoCategories().bow_t20,
	847: commonAmmoCategories().bow_t20,
	10280: commonAmmoCategories().bow_t20,
	853: commonAmmoCategories().bow_t30,
	851: commonAmmoCategories().bow_t30,
	2883: [
		2866,
		4773,
		4778,
		4783,
		4788,
		4793
	],
	4827: [
		2866,
		4773,
		4778,
		4783,
		4788,
		4793,
		4798,
		4803
	],
	857: commonAmmoCategories().bow_t40,
	855: commonAmmoCategories().bow_t40,
	10282: commonAmmoCategories().bow_t40,
	28794: commonAmmoCategories().bow_t50,
	6724: commonAmmoCategories().bow_t50,
	861: commonAmmoCategories().bow_t50,
	12788: commonAmmoCategories().bow_t50,
	859: commonAmmoCategories().bow_t50,
	10284: commonAmmoCategories().bow_t50,
	11235: commonAmmoCategories().bow_t60,
	27853: commonAmmoCategories().bow_t60,
	12424: commonAmmoCategories().bow_t60,
	27610: commonAmmoCategories().bow_t60,
	27612: commonAmmoCategories().bow_t60,
	20997: commonAmmoCategories().bow_t60,
	29591: commonAmmoCategories().bow_t60,
	837: commonAmmoCategories().cb_t1,
	767: commonAmmoCategories().cb_t1,
	9174: commonAmmoCategories().cb_t1,
	9176: commonAmmoCategories().cb_t16,
	9177: commonAmmoCategories().cb_t26,
	9179: commonAmmoCategories().cb_t31,
	9181: commonAmmoCategories().cb_t36,
	9183: commonAmmoCategories().cb_t46,
	9185: commonAmmoCategories().cb_t61,
	21902: commonAmmoCategories().cb_t64,
	19478: commonAmmoCategories().javelin,
	19481: commonAmmoCategories().javelin,
	8880: [
		...commonAmmoCategories().cb_t16,
		9140,
		9287,
		9294,
		9301,
		8882
	],
	10156: [10158, 10159],
	4734: [4740],
	21012: commonAmmoCategories().cb_t64,
	11785: commonAmmoCategories().cb_t64,
	26374: commonAmmoCategories().cb_t64,
	33251: commonAmmoCategories().cb_t64,
	12924: [],
	12926: [],
	22547: [],
	22550: [],
	23983: [],
	23985: [],
	24123: [],
	27652: [],
	27655: [],
	25862: [],
	25865: [],
	10149: [10142],
	10146: [10143],
	10147: [10144],
	10148: [10145],
	28834: [28837],
	28869: [28872, 28878],
	29e3: [28991],
	33245: commonAmmoCategories().bow_t60,
	34681: [
		34684,
		34690,
		34696,
		34702,
		34708
	]
};
/**
* Returns whether the given ammo item ID is valid ammo for the given ranged weapon ID.
* Will return true if no weapon is equipped, or no ranged weapon is equipped.
* @param weaponId - the item ID of the ranged weapon
* @param ammoId - the item ID of the ammo (such as bronze arrows)
*/
const ammoApplicability = (weaponId, ammoId) => {
	const validAmmo = ammoForRangedWeapons[weaponId || -1];
	if (!validAmmo || validAmmo.length === 0) return 1;
	if (ammoId !== void 0 && validAmmo.includes(ammoId)) return 0;
	return 2;
};
/**
* Returns the canonical (base) item ID for a given item ID. This is useful if there are variants of each item.
* @param itemId
*/
const getCanonicalItemId = (itemId) => {
	for (const [k, v] of Object.entries(equipmentAliases)) if (v.includes(itemId)) return parseInt(k);
	return itemId;
};
const getCanonicalItem = (equipmentPiece) => {
	const canonicalId = getCanonicalItemId(equipmentPiece.id);
	if (equipmentPiece.id === canonicalId) return equipmentPiece;
	const canonicalItem = availableEquipment.find((e) => e.id === canonicalId);
	if (!canonicalItem) return equipmentPiece;
	return {
		...canonicalItem,
		itemVars: { ...equipmentPiece.itemVars }
	};
};
const getCanonicalEquipment = (inputEq) => {
	let canonicalized = inputEq;
	for (const k of keys(inputEq)) {
		const v = inputEq[k];
		if (!v) continue;
		const canonical = getCanonicalItem(v);
		if (v.id !== canonical.id) canonicalized = {
			...canonicalized,
			[k]: canonical
		};
	}
	return canonicalized;
};
/**
* Calculates the player's attack speed using current stance and equipment.
*/
const calculateAttackSpeed = (player, monster) => {
	let attackSpeed = player.equipment.weapon?.speed || 4;
	if (player.style.type === "ranged" && player.style.stance === "Rapid") attackSpeed -= 1;
	else if (player.equipment.weapon?.name === "Obligator" && player.style.name === "Smash") attackSpeed = 3;
	else if (CAST_STANCES.includes(player.style.stance)) {
		if (player.equipment.weapon?.name === "Harmonised Nightmare staff" && player.spell?.spellbook === "standard" && player.style.stance !== "Manual Cast") attackSpeed = 4;
		else if (player.equipment.weapon?.name === "Twinflame staff") attackSpeed = 6;
		else attackSpeed = 5;
	}
	if (monster.id === 7223 && player.style.stance !== "Manual Cast") {
		if ([
			"Bone mace",
			"Bone shortbow",
			"Bone staff"
		].includes(player.equipment.weapon?.name || "")) attackSpeed = 1;
	}
	return Math.max(attackSpeed, 1);
};
const calculateEquipmentBonusesFromGear = (player, monster) => {
	const totals = {
		bonuses: {
			str: 0,
			magic_str: 0,
			ranged_str: 0,
			prayer: 0
		},
		offensive: {
			slash: 0,
			stab: 0,
			crush: 0,
			ranged: 0,
			magic: 0
		},
		defensive: {
			slash: 0,
			stab: 0,
			crush: 0,
			ranged: 0,
			magic: 0
		},
		attackSpeed: 4
	};
	const playerEquipment = getCanonicalEquipment(player.equipment);
	keys(playerEquipment).forEach((slot) => {
		const piece = playerEquipment[slot];
		if (!piece) return;
		const applyRangedStats = piece.slot !== "ammo" || ammoApplicability(playerEquipment.weapon?.id, piece.id) === 0;
		keys(piece.bonuses).forEach((stat) => {
			if (stat === "ranged_str" && !applyRangedStats) return;
			totals.bonuses[stat] += piece.bonuses[stat] || 0;
		});
		keys(piece.offensive).forEach((stat) => {
			if (stat === "ranged" && !applyRangedStats) return;
			totals.offensive[stat] += piece.offensive[stat] || 0;
		});
		keys(piece.defensive).forEach((stat) => {
			totals.defensive[stat] += piece.defensive[stat] || 0;
		});
	});
	if (BLOWPIPE_IDS.includes(playerEquipment.weapon?.id || 0)) {
		const dart = availableEquipment.find((e) => e.id === playerEquipment.weapon?.itemVars?.blowpipeDartId);
		if (dart) totals.bonuses.ranged_str += dart.bonuses.ranged_str;
	}
	if (playerEquipment.weapon?.name === "Tumeken's shadow" && player.style.stance !== "Manual Cast") {
		const factor = TOMBS_OF_AMASCUT_MONSTER_IDS.includes(monster.id) ? 4 : 3;
		totals.bonuses.magic_str = Math.min(1e3, totals.bonuses.magic_str * factor);
		totals.offensive.magic *= factor;
	}
	if (playerEquipment.weapon?.name === "Keris partisan of amascut" && !TOMBS_OF_AMASCUT_MONSTER_IDS.includes(monster.id)) {
		totals.bonuses.str -= 22;
		totals.offensive.stab -= 50;
	}
	if (playerEquipment.weapon?.name === "Dinh's bulwark" || playerEquipment.weapon?.name === "Dinh's blazing bulwark") {
		const defensives = totals.defensive;
		const defenceSum = defensives.stab + defensives.slash + defensives.crush + defensives.ranged;
		totals.bonuses.str += Math.max(0, Math.trunc((defenceSum - 800) / 12) - 38);
	}
	if (player.spell?.spellbook === "ancient" && CAST_STANCES.includes(player.style.stance)) {
		const virtusPieces = sum([
			playerEquipment.head?.name,
			playerEquipment.body?.name,
			playerEquipment.legs?.name
		], (i) => i?.includes("Virtus") ? 1 : 0);
		totals.bonuses.magic_str += 30 * virtusPieces;
	}
	if (playerEquipment.head?.name === "Void mage helm" && playerEquipment.body?.name === "Elite void top" && playerEquipment.legs?.name === "Elite void robe" && playerEquipment.hands?.name === "Void knight gloves") totals.bonuses.magic_str += 50;
	const cape = playerEquipment.cape;
	const dizanasQuiverCharged = cape?.name === "Dizana's max cape" || cape?.name === "Blessed Dizana's quiver" || cape?.name === "Dizana's quiver" && cape?.version === "Charged";
	const weapon = playerEquipment.weapon;
	const firesQuiverAmmo = !!weapon && ["Bow", "Crossbow"].includes(weapon.category) && ![
		"Heavy ballista",
		"Light ballista",
		"Eclipse atlatl"
	].includes(weapon.name);
	if (dizanasQuiverCharged && firesQuiverAmmo && ammoApplicability(player.equipment.weapon?.id, player.equipment.ammo?.id) === 0) {
		totals.offensive.ranged += 10;
		totals.bonuses.ranged_str += 1;
	}
	totals.attackSpeed = calculateAttackSpeed(player, monster);
	return totals;
};
const getHighestOffensiveStyle = (offensive) => Object.keys(offensive).reduce((highest, style) => offensive[style] > offensive[highest] ? style : highest);
const WEAPON_SPEC_COSTS = {
	"Abyssal dagger": 25,
	"Dragon dagger": 25,
	"Dragon longsword": 25,
	"Dragon mace": 25,
	"Osmumten's fang": 25,
	"Osmumten's fang (or)": 25,
	"Dual macuahuitl": 25,
	"Scorching bow": 25,
	"Dragon knife": 25,
	"Purging staff": 25,
	"Rosewood blowpipe": 25,
	"Dragon halberd": 30,
	"Crystal halberd": 30,
	"Burning claws": 35,
	"Arkan blade": 30,
	"Dawnbringer": 35,
	"Magic longbow": 35,
	"Magic comp bow": 35,
	"Dragon sword": 40,
	"Elder maul": 50,
	"Dragon warhammer": 50,
	"Bandos godsword": 50,
	"Saradomin godsword": 50,
	"Accursed sceptre": 50,
	"Accursed sceptre (a)": 50,
	"Arclight": 50,
	"Emberlight": 50,
	"Tonalztics of Ralos": 50,
	"Dragon claws": 50,
	"Voidwaker": 50,
	"Toxic blowpipe": 50,
	"Blazing blowpipe": 50,
	"Webweaver bow": 50,
	"Magic shortbow (i)": 50,
	"Ancient godsword": 50,
	"Armadyl godsword": 50,
	"Zamorak godsword": 50,
	"Abyssal bludgeon": 50,
	"Abyssal whip": 50,
	"Barrelchest anchor": 50,
	"Eye of Ayak": 50,
	"Crimson kisten": 50,
	"Sunspear": 50,
	"Zorya's tome": 50,
	"Magic shortbow": 55,
	"Dark bow": 55,
	"Eldritch Nightmare staff": 55,
	"Volatile Nightmare staff": 55,
	"Dragon scimitar": 55,
	"Granite hammer": 60,
	"Heavy ballista": 65,
	"Light ballista": 65,
	"Saradomin's blessed sword": 65,
	"Brine sabre": 75,
	"Zaryte crossbow": 75,
	"Saradomin sword": 100,
	"Seercull": 100
};
// src/lib/scaling/ChambersOfXeric.ts
const CM_SCALE_PERCENT = 50;
const getSkillMeta = (m) => {
	const magicIsDefensive = COX_MAGIC_IS_DEFENSIVE_IDS.includes(m.id);
	const offensivesAll = [
		"atk",
		"str",
		"ranged"
	];
	const defensivesAll = ["def"];
	if (magicIsDefensive) defensivesAll.push("magic");
	else offensivesAll.push("magic");
	const offensives = offensivesAll.filter((k) => m.skills[k] !== 1);
	const defensives = defensivesAll.filter((k) => m.skills[k] !== 1);
	return {
		offensives,
		baseOffensive: max(offensives, (k) => m.skills[k]) ?? 1,
		defensives,
		baseDefensive: max(defensives, (k) => m.skills[k]) ?? 1,
		baseHp: GUARDIAN_IDS.includes(m.id) ? 151 + Math.trunc(m.inputs.partySumMiningLevel / m.inputs.partySize) : m.skills.hp
	};
};
const applySinglesCoxScaling = (m) => {
	const { inputs, skills } = m;
	const { offensives, baseOffensive, defensives, baseDefensive, baseHp } = getSkillMeta(m);
	let hpScaler = Math.max(Math.min(inputs.partyMaxCombatLevel, 126), 60);
	let statScaler = Math.max(Math.min(inputs.partyMaxHpLevel, 99), 55);
	if (inputs.isFromCoxCm) {
		statScaler = addPercent(statScaler, CM_SCALE_PERCENT);
		hpScaler = addPercent(hpScaler, CM_SCALE_PERCENT);
	}
	const statChanges = {};
	statChanges.hp = Math.max(Math.trunc(baseHp * hpScaler / 126), 5);
	for (const o of offensives) statChanges[o] = Math.max(Math.trunc(baseOffensive * statScaler / 99), 1);
	for (const d of defensives) statChanges[d] = Math.max(Math.trunc(baseDefensive * statScaler / 99), 1);
	return {
		...m,
		skills: {
			...skills,
			...statChanges
		}
	};
};
const applyMultiCoxScaling = (m) => {
	const { inputs, skills, id } = m;
	const { offensives, baseOffensive, defensives, baseDefensive, baseHp } = getSkillMeta(m);
	const partySize = Math.min(Math.max(inputs.partySize, 1), 100);
	const partySizeM1 = partySize - 1;
	const highestComLevel = Math.max(Math.min(inputs.partyMaxCombatLevel, 126), 60);
	const highestHp = Math.max(Math.min(55 + Math.trunc(44 * inputs.partyMaxHpLevel / 99), 99), 55);
	let offensive = Math.trunc(baseOffensive * highestHp / 99);
	let defensive = Math.trunc(baseDefensive * highestHp / 99);
	let hp = Math.trunc(baseHp * highestComLevel / 126);
	const offensiveScalePct = 100 + iSqrt(partySizeM1) * 7 + partySizeM1;
	offensive = Math.trunc(offensive * offensiveScalePct / 100);
	const defensiveScalePct = 100 + iSqrt(partySizeM1) + Math.trunc(partySizeM1 * 7 / 10);
	defensive = Math.trunc(defensive * defensiveScalePct / 100);
	hp += hp * Math.trunc(partySize * 50 / 100);
	if (inputs.isFromCoxCm) {
		offensive = addPercent(offensive, CM_SCALE_PERCENT);
		if (!GLOWING_CRYSTAL_IDS.includes(id)) hp = addPercent(hp, CM_SCALE_PERCENT);
		if (GLOWING_CRYSTAL_IDS.includes(id)) {} else if (TEKTON_IDS.includes(id)) {
			if (partySize < 4) defensive = addPercent(defensive, 20);
			else defensive = addPercent(defensive, 35);
		} else defensive = addPercent(defensive, CM_SCALE_PERCENT);
	}
	const statChanges = {};
	statChanges.hp = Math.max(Math.min(hp, 3e4), 50);
	for (const o of offensives) statChanges[o] = Math.max(Math.min(offensive, 5e3), 50);
	for (const d of defensives) statChanges[d] = Math.max(Math.min(defensive, 2e4), 50);
	return {
		...m,
		skills: {
			...skills,
			...statChanges
		}
	};
};
const applyOlmScaling = (m) => {
	const lhand = OLM_MELEE_HAND_IDS.includes(m.id);
	const rhand = OLM_MAGE_HAND_IDS.includes(m.id);
	const partySizeScaleFactor = Math.min(m.inputs.partySize - 1, 50) - 3 * Math.trunc(Math.min(m.inputs.partySize, 50) / 8);
	const base = applyMultiCoxScaling(m);
	const magic = rhand ? Math.trunc(base.skills.magic / 2) : base.skills.magic;
	const hp = lhand || rhand ? 600 + 300 * partySizeScaleFactor : 800 + 400 * partySizeScaleFactor;
	return {
		...base,
		skills: {
			...base.skills,
			hp,
			magic
		}
	};
};
const applyCoxScaling = (m) => {
	if (!m.attributes.includes("xerician")) return m;
	if (COX_USE_SINGLES_SCALING_IDS.includes(m.id)) return applySinglesCoxScaling(m);
	if (OLM_IDS.includes(m.id)) return applyOlmScaling(m);
	return applyMultiCoxScaling(m);
};
// src/lib/scaling/TheatreOfBlood.ts
const ENTRY_MODE_SCALING = {
	1: [10, 40],
	2: [19, 40],
	3: [27, 40],
	4: [34, 40],
	5: [40, 40]
};
const applyTobScaling = (m) => {
	const { inputs } = m;
	if (TOB_MONSTER_IDS.includes(m.id)) {
		const partySize = Math.min(5, Math.max(3, inputs.partySize));
		return {
			...m,
			skills: {
				...m.skills,
				hp: Math.trunc(m.skills.hp * (partySize + 3) / 8)
			}
		};
	}
	if (TOB_EM_MONSTER_IDS.includes(m.id)) {
		const partySize = Math.min(5, Math.max(1, inputs.partySize));
		const factor = ENTRY_MODE_SCALING[partySize];
		return {
			...m,
			skills: {
				...m.skills,
				hp: Math.trunc(m.skills.hp * factor[0] / factor[1])
			}
		};
	}
	return m;
};
// src/lib/scaling/TombsOfAmascut.ts
const applyToaScaling = (m) => {
	const { inputs } = m;
	if (!TOMBS_OF_AMASCUT_MONSTER_IDS.includes(m.id)) return m;
	if (BABA_MONKEY_ROOM_IDS.includes(m.id)) return m;
	let newHp = m.skills.hp;
	if (TOA_WARDEN_CORE_EJECTED_IDS.includes(m.id)) newHp = 4500;
	const invoFactor = Math.trunc((TOA_WARDEN_CORE_EJECTED_IDS.includes(m.id) ? 1 : 4) * inputs.toaInvocationLevel / 10);
	newHp += Math.trunc(newHp * invoFactor / 100);
	const pathLevel = Math.min(6, Math.max(0, inputs.toaPathLevel));
	if (TOMBS_OF_AMASCUT_PATH_MONSTER_IDS.includes(m.id) && pathLevel >= 1) {
		const pathLevelFactor = 3 + 5 * inputs.toaPathLevel;
		newHp = Math.trunc(newHp * (100 + pathLevelFactor) / 100);
	}
	const partySize = Math.min(8, Math.max(1, inputs.partySize));
	if (partySize >= 2) {
		let partyFactor = 9 * (partySize >= 3 ? 2 : 1);
		if (partySize >= 4) partyFactor += 6 * (partySize - 3);
		newHp = Math.trunc(newHp * (10 + partyFactor) / 10);
	}
	if (newHp > 100) {
		const roundTo = newHp > 300 ? 10 : 5;
		newHp = Math.trunc((newHp + Math.trunc(roundTo / 2)) / roundTo) * roundTo;
	}
	return {
		...m,
		skills: {
			...m.skills,
			hp: newHp
		}
	};
};
// src/lib/scaling/Vardorvis.ts
const getVardNumbers = (m) => {
	switch (m.version) {
		case "Quest": return {
			maxHp: 500,
			str: [210, 280],
			def: [180, 130]
		};
		case "Awakened": return {
			maxHp: 1400,
			str: [391, 522],
			def: [268, 181]
		};
		default: return {
			maxHp: 700,
			str: [270, 360],
			def: [215, 145]
		};
	}
};
const applyVardScaling = (m) => {
	const { inputs } = m;
	if (m.name !== "Vardorvis") return m;
	const vardRanges = getVardNumbers(m);
	const currHp = Number.isFinite(inputs.monsterCurrentHp) ? inputs.monsterCurrentHp : vardRanges.maxHp;
	return {
		...m,
		skills: {
			...m.skills,
			str: lerp(currHp, vardRanges.maxHp, 0, vardRanges.str[0], vardRanges.str[1]),
			def: lerp(currHp, vardRanges.maxHp, 0, vardRanges.def[0], vardRanges.def[1])
		}
	};
};
// src/lib/scaling/DefenceReduction.ts
const getDefenceFloor = (m) => {
	if (VERZIK_IDS.includes(m.id) || VARDORVIS_IDS.includes(m.id)) return m.skills.def;
	if (SOTETSEG_IDS.includes(m.id)) return 100;
	if (NIGHTMARE_IDS.includes(m.id)) return 120;
	if (AKKHA_IDS.includes(m.id)) return 70;
	if (BABA_IDS.includes(m.id)) return 60;
	if (KEPHRI_UNSHIELDED_IDS.includes(m.id) || KEPHRI_SHIELDED_IDS.includes(m.id)) return 60;
	if (ZEBAK_IDS.includes(m.id)) return 50;
	if (P3_WARDEN_IDS.includes(m.id)) return 120;
	if (TOA_OBELISK_IDS.includes(m.id)) return 60;
	if (NEX_IDS.includes(m.id)) return 250;
	if (ARAXXOR_IDS.includes(m.id)) return 90;
	if (HUEYCOATL_IDS.includes(m.id)) return 120;
	if (YAMA_IDS.includes(m.id)) return 145;
	if (OCELLUS_P3_IDS.includes(m.id)) return 150;
	if (TFA_DEF_FLOOR_NPCS.includes(m.id)) return Math.trunc(m.skills.def * 6 / 10);
	return 0;
};
const applyDefenceReductions = (m) => {
	const baseSkills = m.skills;
	const defenceFloor = getDefenceFloor(m);
	const reductions = m.inputs.defenceReductions;
	const newSkills = (current, skills) => {
		keys(skills).forEach((k) => {
			skills[k] = Math.max(k === "def" ? defenceFloor : 0, skills[k]);
		});
		return {
			...current,
			skills: {
				...current.skills,
				...skills
			}
		};
	};
	if (reductions.accursed) m = newSkills(m, {
		def: Math.trunc(m.skills.def * 17 / 20),
		magic: Math.trunc(m.skills.magic * 17 / 20)
	});
	else if (reductions.vulnerability) m = newSkills(m, { def: Math.trunc(m.skills.def * 9 / 10) });
	for (let i = 0; i < reductions.elderMaul; i++) m = newSkills(m, { def: m.skills.def - Math.trunc(m.skills.def * 35 / 100) });
	for (let i = 0; i < reductions.dwh; i++) m = newSkills(m, { def: m.skills.def - Math.trunc(m.skills.def * 3 / 10) });
	const reduceArclight = (monster, iter, [num, den]) => {
		if (iter === 0) return monster;
		return newSkills(monster, {
			atk: monster.skills.atk - iter * (Math.trunc(num * baseSkills.atk / den) + 1),
			str: monster.skills.str - iter * (Math.trunc(num * baseSkills.str / den) + 1),
			def: monster.skills.def - iter * (Math.trunc(num * baseSkills.def / den) + 1)
		});
	};
	m = reduceArclight(m, reductions.arclight, m.attributes.includes("demon") ? [2, 20] : [1, 20]);
	m = reduceArclight(m, reductions.emberlight, m.attributes.includes("demon") ? [3, 20] : [1, 20]);
	for (let i = 0; i < reductions.tonalztic; i++) m = newSkills(m, { def: m.skills.def - Math.trunc(m.skills.magic / 8) });
	if (reductions.seercull > 0) m = newSkills(m, { magic: m.skills.magic - reductions.seercull });
	let bgsDmg = reductions.bgs;
	if (bgsDmg > 0) {
		const applyBgsDmg = (monster, k) => {
			const startLevel = monster.skills[k];
			const newMonster = newSkills(monster, { [k]: startLevel - bgsDmg });
			if (newMonster.skills[k] > 0) bgsDmg = 0;
			else bgsDmg -= startLevel;
			return newMonster;
		};
		m = applyBgsDmg(m, "def");
		m = applyBgsDmg(m, "str");
		m = applyBgsDmg(m, "atk");
		m = applyBgsDmg(m, "magic");
		m = applyBgsDmg(m, "ranged");
	}
	if (reductions.ayak > 0 && m.defensive.magic > 0) {
		const newMagicDef = Math.max(0, m.defensive.magic - reductions.ayak);
		m = {
			...m,
			defensive: {
				...m.defensive,
				magic: newMagicDef
			}
		};
	}
	return m;
};
// src/lib/scaling/Phases.ts
const applyMonsterPhases = (m) => {
	if (!m.inputs.phase) return m;
	if (ARAXXOR_IDS.includes(m.id) && m.inputs.phase === "Enraged") return {
		...m,
		skills: {
			...m.skills,
			def: m.skills.def + 35,
			magic: m.skills.magic + 28,
			ranged: m.skills.ranged + 31
		}
	};
	if (YAMA_IDS.includes(m.id) && m.version !== "Phase 3") {
		const mdef = m.inputs.phase === "Tank using magic" ? 60 : -30;
		return {
			...m,
			defensive: {
				...m.defensive,
				magic: mdef
			}
		};
	}
	if (BORK_IDS.includes(m.id)) {
		const phase = m.inputs.phase ?? BORK_PHASES[0];
		if (phase === "Stunned") return {
			...m,
			defensive: {
				...m.defensive,
				stab: m.defensive.stab - 100,
				slash: m.defensive.slash - 100,
				crush: m.defensive.crush - 50
			}
		};
		const magicResist = 2 * BORK_PHASES.indexOf(phase);
		const flatArmour = magicResist + 8;
		return {
			...m,
			defensive: {
				...m.defensive,
				flat_armour: flatArmour,
				magic_resistance: magicResist
			}
		};
	}
	if (OCELLUS_P3_IDS.includes(m.id)) {
		if (m.inputs.phase === "Phase 3") return m;
		return {
			...m,
			skills: {
				...m.skills,
				def: m.inputs.phase.startsWith("Phase 4") ? 166 : m.skills.def
			},
			defensive: {
				...m.defensive,
				light: 100,
				standard: 100,
				heavy: 100,
				magic: 100
			}
		};
	}
	return m;
};
// src/lib/MonsterScaling.ts
const ORDER_OF_OPERATIONS = [
	applyCoxScaling,
	applyTobScaling,
	applyToaScaling,
	applyVardScaling,
	applyMonsterPhases,
	applyDefenceReductions
];
const scaleMonster = (m) => {
	for (const transformer of ORDER_OF_OPERATIONS) m = transformer(m);
	return m;
};
const scaleMonsterHpOnly = (m) => {
	if (m.name === "Vardorvis") return applyVardScaling(m);
	return m;
};
// src/types/PlayerCombatStyle.ts
const CombatStyleTypes = [
	"stab",
	"slash",
	"crush",
	"magic",
	"ranged"
];
function isCombatStyleType(s) {
	if (s === void 0) return false;
	return s === null || CombatStyleTypes.includes(s);
}
function getRangedDamageType(category) {
	switch (category) {
		case "Thrown": return "light";
		case "Bow": return "standard";
		case "Crossbow":
		case "Chinchompas": return "heavy";
		case "Salamander": return "mixed";
		default: throw new Error(`Not a ranged weapon category: ${category}`);
	}
}
// src/lib/BaseCalc.ts
const DEFAULT_OPTS = {
	loadoutName: "unknown",
	detailedOutput: false,
	disableMonsterScaling: false,
	usingSpecialAttack: false,
	noInit: false,
	overrides: {}
};
/**
* Base class which the other calculators extend.
*/
var BaseCalc = class {
	opts;
	_details;
	player;
	monster;
	baseMonster;
	allEquippedItems = [];
	userIssues = [];
	constructor(player, monster, opts = {}) {
		this.opts = {
			...DEFAULT_OPTS,
			...opts
		};
		if (this.opts.detailedOutput) this._details = new CalcDetails();
		this.player = player;
		this.baseMonster = monster;
		this.monster = this.opts.disableMonsterScaling || this.opts.noInit ? monster : scaleMonster(monster);
		if (!this.opts.noInit) {
			this.canonicalizeEquipment();
			this.allEquippedItems = Object.values(this.player.equipment).filter((v) => v !== null).flat(1).map((eq) => eq?.name || "");
			this.sanitizeInputs();
		}
	}
	track(label, value, textOverride) {
		this._details?.track(label, value, textOverride);
		return value;
	}
	trackFactor(label, base, factor) {
		const result = Math.trunc(base * factor[0] / factor[1]);
		const multStr = factor[0] !== 1 ? ` * ${factor[0]}` : "";
		const divStr = factor[1] !== 1 ? ` / ${factor[1]}` : "";
		this.track(label, result, `${base}${multStr}${divStr} = ${result}`);
		return result;
	}
	trackMaxHitFromEffective(label, effectiveLevel, gearBonus) {
		const result = Math.trunc((effectiveLevel * gearBonus + 320) / 640);
		this.track(label, result, `(${effectiveLevel} * ${gearBonus} + 320) / 640 = ${result}`);
		return result;
	}
	trackAdd(label, base, addend) {
		const result = Math.trunc(base + addend);
		this.track(label, result, `${base} ${addend >= 0 ? `+ ${addend}` : `- ${-addend}`} = ${result}`);
		return result;
	}
	trackAddFactor(label, base, factor) {
		const addend = Math.trunc(base * factor[0] / factor[1]);
		const result = Math.trunc(base + addend);
		const multStr = factor[0] !== 1 ? ` * ${factor[0]}` : "";
		const divStr = factor[1] !== 1 ? ` / ${factor[1]}` : "";
		this.track(label, result, `${base} + (${base}${multStr}${divStr} = ${addend}) = ${result}`);
		return result;
	}
	trackDist(label, dist, textOverride) {
		this.track(label, dist, textOverride);
		return dist;
	}
	get details() {
		return this._details?.lines || [];
	}
	canonicalizeEquipment() {
		this.player = {
			...this.player,
			equipment: getCanonicalEquipment(this.player.equipment)
		};
	}
	static getNormalAccuracyRoll(atk, def) {
		const stdRoll = (attack, defence) => attack > defence ? 1 - (defence + 2) / (2 * (attack + 1)) : attack / (2 * (defence + 1));
		if (atk < 0) atk = Math.min(0, atk + 2);
		if (def < 0) def = Math.min(0, def + 2);
		if (atk >= 0 && def >= 0) return stdRoll(atk, def);
		if (atk >= 0 && def < 0) return 1 - 1 / (-def + 1) / (atk + 1);
		if (atk < 0 && def >= 0) return 0;
		if (atk < 0 && def < 0) return stdRoll(-def, -atk);
		return 0;
	}
	static getFangAccuracyRoll(atk, def) {
		const stdRoll = (attack, defence) => attack > def ? 1 - (defence + 2) * (2 * defence + 3) / (attack + 1) / (attack + 1) / 6 : attack * (4 * attack + 5) / 6 / (attack + 1) / (defence + 1);
		const rvRoll = (attack, defence) => attack < def ? attack * (defence * 6 - 2 * attack + 5) / 6 / (defence + 1) / (defence + 1) : 1 - (defence + 2) * (2 * defence + 3) / 6 / (defence + 1) / (attack + 1);
		if (atk < 0) atk = Math.min(0, atk + 2);
		if (def < 0) def = Math.min(0, def + 2);
		if (atk >= 0 && def >= 0) return stdRoll(atk, def);
		if (atk >= 0 && def < 0) return 1 - 1 / (-def + 1) / (atk + 1);
		if (atk < 0 && def >= 0) return 0;
		if (atk < 0 && def < 0) return rvRoll(-def, -atk);
		return 0;
	}
	static getConflictionGauntletsAccuracyRoll(atk, def) {
		const singleRoll = this.getNormalAccuracyRoll(atk, def);
		const doubleRoll = this.getFangAccuracyRoll(atk, def);
		return doubleRoll / (1 + doubleRoll - singleRoll);
	}
	/**
	* Helper function that calculates the hit chance for mechanics that force a specific attack roll, but still use a random defence roll.
	* @param atk Attack roll of the player
	* @param def Max defence roll of the NPC
	* @returns Hit chance of the attack
	*/
	static getFixedAttackHitChance(atk, def) {
		const stdRoll = (attack, defence) => attack > defence ? 1 : attack / (defence + 1);
		if (atk < 0) atk = Math.min(0, atk + 2);
		if (def < 0) def = Math.min(0, def + 2);
		if (atk >= 0 && def >= 0) return stdRoll(atk, def);
		if (atk >= 0 && def < 0) return 1;
		if (atk < 0 && def >= 0) return 0;
		if (atk < 0 && def < 0) return stdRoll(-def, -atk);
		return 0;
	}
	/**
	* Simple utility function for checking if an item name is equipped. If an array of string is passed instead, this
	* function will return a boolean indicating whether ANY of the provided items are equipped.
	* @param item - item name
	*/
	wearing(item) {
		if (Array.isArray(item)) return item.some((i) => this.allEquippedItems.includes(i));
		return this.allEquippedItems.includes(item);
	}
	/**
	* Simple utility function for checking if ALL passed items are equipped.
	* @param items - array of item names
	*/
	wearingAll(items) {
		return items.every((i) => this.allEquippedItems.includes(i));
	}
	/**
	* Whether the player is using either a slash, crush, or stab combat style.
	*/
	isUsingMeleeStyle() {
		return [
			"slash",
			"crush",
			"stab"
		].includes(this.player.style.type || "");
	}
	/**
	* Whether the player is wearing the full void set, excluding the helmet.
	* @see https://oldschool.runescape.wiki/w/Void_Knight_equipment
	*/
	isWearingVoidRobes() {
		return this.wearing([
			"Void knight top",
			"Void knight top (or)",
			"Elite void top",
			"Elite void top (or)"
		]) && this.wearing([
			"Void knight robe",
			"Void knight robe (or)",
			"Elite void robe",
			"Elite void robe (or)"
		]) && this.wearing("Void knight gloves");
	}
	/**
	* Whether the player is wearing the full elite void set, excluding the helmet.
	* @see https://oldschool.runescape.wiki/w/Void_Knight_equipment
	*/
	isWearingEliteVoidRobes() {
		return this.wearing(["Elite void top", "Elite void top (or)"]) && this.wearing(["Elite void robe", "Elite void robe (or)"]) && this.wearing("Void knight gloves");
	}
	/**
	* Whether the player is wearing the full melee void set.
	* @see https://oldschool.runescape.wiki/w/Void_Knight_equipment
	*/
	isWearingMeleeVoid() {
		return this.isWearingVoidRobes() && this.wearing(["Void melee helm", "Void melee helm (or)"]);
	}
	/**
	* Whether the player is wearing the full elite ranged void set.
	* @see https://oldschool.runescape.wiki/w/Elite_Void_Knight_equipment
	*/
	isWearingEliteRangedVoid() {
		return this.isWearingEliteVoidRobes() && this.wearing(["Void ranger helm", "Void ranger helm (or)"]);
	}
	/**
	* Whether the player is wearing the full elite magic void set.
	* @see https://oldschool.runescape.wiki/w/Elite_Void_Knight_equipment
	*/
	isWearingEliteMagicVoid() {
		return this.isWearingEliteVoidRobes() && this.wearing(["Void mage helm", "Void mage helm (or)"]);
	}
	/**
	* Whether the player is wearing the full ranged void set.
	* @see https://oldschool.runescape.wiki/w/Void_Knight_equipment
	*/
	isWearingRangedVoid() {
		return this.isWearingVoidRobes() && this.wearing(["Void ranger helm", "Void ranger helm (or)"]);
	}
	/**
	* Whether the player is wearing the full magic void set.
	* @see https://oldschool.runescape.wiki/w/Void_Knight_equipment
	*/
	isWearingMagicVoid() {
		return this.isWearingVoidRobes() && this.wearing(["Void mage helm", "Void mage helm (or)"]);
	}
	/**
	* Whether the player is wearing *any* slayer helmet
	* @see https://oldschool.runescape.wiki/w/Slayer_helmet
	*/
	isWearingSlayerHelmet() {
		return this.wearing(["Slayer helmet", "Slayer helmet (i)"]);
	}
	/**
	* Whether the player is wearing any item that acts as a black mask for the purpose of its effect.
	* @see https://oldschool.runescape.wiki/w/Black_mask
	*/
	isWearingBlackMask() {
		return this.isWearingImbuedBlackMask() || this.wearing(["Black mask", "Slayer helmet"]);
	}
	/**
	* Whether the player is wearing any item that acts as an imbued black mask for the purpose of its effect.
	* @see https://oldschool.runescape.wiki/w/Black_mask_(i)
	*/
	isWearingImbuedBlackMask() {
		return this.wearing([
			"Black mask (i)",
			"Slayer helmet (i)",
			"V's helm"
		]);
	}
	/**
	* Whether the player is using a smoke battlestaff or mystic smoke staff.
	* @see https://oldschool.runescape.wiki/w/Smoke_battlestaff
	*/
	isWearingSmokeStaff() {
		return this.wearing([
			"Smoke battlestaff",
			"Mystic smoke staff",
			"Twinflame staff"
		]);
	}
	/**
	* Whether the player is using a Tzhaar weapon.
	* @see https://oldschool.runescape.wiki/w/Obsidian_equipment
	*/
	isWearingTzhaarWeapon() {
		return this.wearing([
			"Tzhaar-ket-em",
			"Tzhaar-ket-om",
			"Tzhaar-ket-om (t)",
			"Toktz-xil-ak",
			"Toktz-xil-ek",
			"Toktz-mej-tal"
		]);
	}
	/**
	* Whether the player is wearing the entire set of obsidian armour.
	* @see https://oldschool.runescape.wiki/w/Obsidian_equipment
	*/
	isWearingObsidian() {
		return this.wearingAll([
			"Obsidian helmet",
			"Obsidian platelegs",
			"Obsidian platebody"
		]);
	}
	/**
	* Whether the player is wearing a Berserker necklace.
	* @see https://oldschool.runescape.wiki/w/Berserker_necklace
	*/
	isWearingBerserkerNecklace() {
		return this.wearing(["Berserker necklace", "Berserker necklace (or)"]);
	}
	/**
	* Whether the player is using an item that acts as a crystal bow for the purpose of its effect.
	* @see https://oldschool.runescape.wiki/w/Crystal_bow
	*/
	isWearingCrystalBow() {
		return this.wearing("Crystal bow") || this.allEquippedItems.some((ei) => ei.includes("Bow of Faerdhinen"));
	}
	/**
	* Whether the player is using any variant of Osmumten's fang.
	* @see https://oldschool.runescape.wiki/w/Osmumten%27s_fang
	*/
	isWearingFang() {
		return this.wearing(["Osmumten's fang", "Osmumten's fang (or)"]);
	}
	isWearingAccursedSceptre() {
		return this.wearing(["Accursed sceptre", "Accursed sceptre (a)"]);
	}
	isWearingBlowpipe() {
		return this.wearing(["Toxic blowpipe", "Blazing blowpipe"]);
	}
	isWearingGodsword() {
		return this.wearing([
			"Ancient godsword",
			"Armadyl godsword",
			"Bandos godsword",
			"Saradomin godsword",
			"Zamorak godsword"
		]);
	}
	/**
	* Whether the player is using any variant of the scythe of vitur.
	* @see https://oldschool.runescape.wiki/w/Scythe_of_vitur
	*/
	isWearingScythe() {
		return this.wearing("Scythe of Vitur") || this.allEquippedItems.some((ei) => ei.includes("of vitur") || ei.includes("of Vitur"));
	}
	/**
	* Standard roll two-hit weapons
	*/
	isWearingTwoHitWeapon() {
		return this.wearing([
			"Torag's hammers",
			"Sulphur blades",
			"Glacial temotli",
			"Earthbound tecpatl"
		]);
	}
	/**
	* Whether the player is using the Keris dagger.
	* @see https://oldschool.runescape.wiki/w/Keris
	*/
	isWearingKeris() {
		return this.allEquippedItems.some((ei) => ei.includes("Keris"));
	}
	/**
	* Whether the player is wearing the entire Dharok the Wretched's equipment set.
	* @see https://oldschool.runescape.wiki/w/Dharok_the_Wretched%27s_equipment
	*/
	isWearingDharok() {
		return this.wearingAll([
			"Dharok's helm",
			"Dharok's platebody",
			"Dharok's platelegs",
			"Dharok's greataxe"
		]);
	}
	/**
	* Whether the player is wearing the entire Verac the Defiled's equipment set.
	* @see https://oldschool.runescape.wiki/w/Verac_the_Defiled%27s_equipment
	*/
	isWearingVeracs() {
		return this.wearingAll([
			"Verac's helm",
			"Verac's brassard",
			"Verac's plateskirt",
			"Verac's flail"
		]);
	}
	/**
	* Whether the player is wearing the entire Karil the Tainted's equipment set including a damned item.
	* @see https://oldschool.runescape.wiki/w/Karil_the_Tainted%27s_equipment
	*/
	isWearingKarils() {
		return this.wearingAll([
			"Karil's coif",
			"Karil's leathertop",
			"Karil's leatherskirt",
			"Karil's crossbow",
			"Amulet of the Damned"
		]);
	}
	/**
	* Whether the player is wearing the entire Ahrim the Blighted's equipment set including a damned item.
	* @see https://oldschool.runescape.wiki/w/Ahrim_the_Blighted%27s_equipment
	*/
	isWearingAhrims() {
		return this.wearingAll([
			"Ahrim's staff",
			"Ahrim's hood",
			"Ahrim's robetop",
			"Ahrim's robeskirt",
			"Amulet of the Damned"
		]);
	}
	/**
	* Whether the player is wearing the entire Torag the Corrupted's equipment set including a damned item.
	* @see https://oldschool.runescape.wiki/w/Torag_the_Corrupted%27s_equipment
	*/
	isWearingTorags() {
		return this.wearingAll([
			"Torag's helm",
			"Torag's platebody",
			"Torag's platelegs",
			"Torag's hammers",
			"Amulet of the Damned"
		]);
	}
	isWearingBloodMoonSet() {
		return this.wearingAll([
			"Dual macuahuitl",
			"Blood Moon helm",
			"Blood Moon chestplate",
			"Blood Moon tassets"
		]);
	}
	/**
	* Whether the player is wearing a silver weapon.
	* @see https://oldschool.runescape.wiki/w/Silver_weaponry
	*/
	isWearingSilverWeapon() {
		if (this.player.style.type === "ranged" && this.wearing(["Silver bolts", "Blisterwood stake"])) return true;
		return this.isUsingMeleeStyle() && this.wearing([
			"Blessed axe",
			"Ivandis flail",
			"Blisterwood flail",
			"Hallowed flail",
			"Silver sickle",
			"Silver sickle (b)",
			"Emerald sickle",
			"Emerald sickle (b)",
			"Enchanted emerald sickle (b)",
			"Ruby sickle (b)",
			"Enchanted ruby sickle (b)",
			"Blisterwood sickle",
			"Silverlight",
			"Darklight",
			"Arclight",
			"Rod of Ivandis",
			"Wolfbane"
		]);
	}
	/**
	* Whether the player is using a vampyrebane weapon capable of full damage against t2 or t3 vampyres
	* @see https://oldschool.runescape.wiki/w/Silver_weaponry
	*/
	wearingVampyrebane(tier) {
		const t2 = tier === "vampyre2";
		if (this.player.style.type === "ranged" && this.player.equipment.weapon?.name === "Blisterwood stake") return true;
		return (t2 || this.isUsingMeleeStyle()) && this.wearing([
			...t2 ? ["Rod of Ivandis"] : [],
			"Ivandis flail",
			"Blisterwood sickle",
			"Blisterwood flail",
			"Hallowed flail",
			"Sunspear"
		]);
	}
	isWearingMsb() {
		return this.wearing(["Magic shortbow", "Magic shortbow (i)"]);
	}
	isWearingMlb() {
		return this.wearing(["Magic longbow", "Magic comp bow"]);
	}
	/**
	* Whether the player is wearing a leaf-bladed weapon capable of harming leafy monsters.
	* @see https://oldschool.runescape.wiki/w/Leafy_(attribute)
	*/
	isWearingLeafBladedWeapon() {
		if (this.isUsingMeleeStyle() && this.wearing([
			"Leaf-bladed battleaxe",
			"Leaf-bladed spear",
			"Leaf-bladed sword"
		])) return true;
		if (this.player.spell?.name === "Magic Dart") return true;
		if (this.wearing([
			"Broad arrows",
			"Broad bolts",
			"Amethyst broad bolts",
			"Seeking broad arrows"
		]) && this.player.style.type === "ranged") return true;
		return false;
	}
	/**
	* Whether the player is wearing a weapon capable of dealing full damage to the Corporeal Beast.
	* @see https://oldschool.runescape.wiki/w/Corpbane_weapons
	*/
	isWearingCorpbaneWeapon() {
		const { weapon } = this.player.equipment;
		const isStab = this.player.style.type === "stab";
		if (!weapon) return false;
		if (this.isWearingFang()) return isStab;
		if (weapon.name.endsWith("halberd")) return isStab;
		if (weapon.name.includes("spear") && weapon.name !== "Blue Moon spear") return isStab;
		if (this.player.style.type === "magic") return true;
		return false;
	}
	isRevWeaponBuffApplicable() {
		if (!this.player.buffs.inWilderness || this.player.equipment.weapon?.version !== "Charged") return false;
		switch (this.player.style.type) {
			case "magic": return this.wearing([
				"Accursed sceptre",
				"Accursed sceptre (a)",
				"Thammaron's sceptre",
				"Thammaron's sceptre (a)"
			]);
			case "ranged": return this.wearing(["Craw's bow", "Webweaver bow"]);
			default: return this.wearing(["Ursine chainmace", "Viggora's chainmace"]);
		}
	}
	/**
	* Whether the player is wearing a leaf-bladed weapon capable of harming rat monsters.
	* @see https://oldschool.runescape.wiki/w/Rat_(attribute)
	*/
	isWearingRatBoneWeapon() {
		return this.wearing([
			"Bone mace",
			"Bone shortbow",
			"Bone staff"
		]);
	}
	isChargeSpellApplicable() {
		if (!this.player.buffs.chargeSpell) return false;
		switch (this.player.spell?.name) {
			case "Saradomin Strike": return this.wearing([
				"Saradomin cape",
				"Imbued Saradomin cape",
				"Saradomin max cape",
				"Imbued Saradomin max cape"
			]);
			case "Claws of Guthix": return this.wearing([
				"Guthix cape",
				"Imbued Guthix cape",
				"Guthix max cape",
				"Imbued Guthix max cape"
			]);
			case "Flames of Zamorak": return this.wearing([
				"Zamorak cape",
				"Imbued Zamorak cape",
				"Zamorak max cape",
				"Imbued Zamorak max cape"
			]);
			default: return false;
		}
	}
	getSpellement() {
		return this.player.spell?.element ?? null;
	}
	hasMatchingElementalAmulet() {
		const spellement = this.getSpellement();
		if (!spellement) return false;
		if (this.wearing("Elemental amulet")) return true;
		return this.wearing({
			air: "Amulet of air",
			water: "Amulet of water",
			earth: "Amulet of earth",
			fire: "Amulet of fire"
		}[spellement]);
	}
	/**
	* Whether the player is wearing the full set of Justiciar armour.
	* @see https://oldschool.runescape.wiki/w/Justiciar_armour
	*/
	isWearingJusticiarArmour() {
		return this.wearingAll([
			"Justiciar faceguard",
			"Justiciar chestguard",
			"Justiciar legguards"
		]);
	}
	isUsingDemonbane() {
		switch (this.player.style.type) {
			case "magic": return this.player.spell?.name.includes("Demonbane") || false;
			case "ranged": return this.wearing(["Scorching bow"]);
			default: return this.wearing([
				"Silverlight",
				"Darklight",
				"Arclight",
				"Emberlight",
				"Bone claws",
				"Burning claws"
			]);
		}
	}
	isUsingAbyssal() {
		return this.isUsingMeleeStyle() && this.wearing([
			"Abyssal bludgeon",
			"Abyssal dagger",
			"Abyssal whip",
			"Abyssal tentacle"
		]);
	}
	isWearingOgreBow() {
		return this.wearing(["Ogre bow", "Comp ogre bow"]);
	}
	tdUnshieldedBonusApplies() {
		if (this.monster.name !== "Tormented Demon" || this.monster.inputs.phase !== "Unshielded") return false;
		switch (this.player.style.type) {
			case "magic": return isDefined(this.player.spell);
			case "ranged": return getRangedDamageType(this.player.equipment.weapon.category) === "heavy";
			case "crush": return true;
			default: return false;
		}
	}
	isAmmoInvalid() {
		return ammoApplicability(this.player.equipment.weapon?.id, this.player.equipment.ammo?.id) === 2;
	}
	isImmuneToNormalBurns() {
		return this.monster.immunities.burn === "Normal" || this.isImmuneToStrongBurns();
	}
	isImmuneToStrongBurns() {
		return this.monster.immunities.burn === "Strong" || IMMUNE_TO_BURN_DAMAGE_NPC_IDS.includes(this.monster.id);
	}
	isSlayerMonster() {
		return this.monster.is_slayer_monster || this.monster.id === -1;
	}
	getsObligatorPassive() {
		return this.wearing("Obligator") && this.player.equipment.weapon?.version === "Charged" && this.player.style.name !== "Smash" && this.isUsingMeleeStyle();
	}
	isUsingFreeze() {
		return this.player.style.type === "magic" && (isFreezeSpell(this.player.spell) || this.monster.id === 16687 && this.getSpellement() === "water");
	}
	addIssue(type, message) {
		this.userIssues.push({
			type,
			message
		});
	}
	demonbaneVulnerability() {
		if (this.monster.id === -1 && this.monster.inputs.demonbaneVulnerability !== void 0) return this.monster.inputs.demonbaneVulnerability;
		if (this.monster.name === "Duke Sucellus") return 70;
		if (["Ocellus", "Xarth"].includes(this.monster.name)) return 80;
		if (this.monster.name === "Dreadnoth the Jellied" || this.monster.id === 16666) return 25;
		if (YAMA_IDS.includes(this.monster.id)) return 120;
		if (YAMA_VOID_FLARE_IDS.includes(this.monster.id)) return 200;
		if (ICE_DEMON_IDS.includes(this.monster.id)) return 115;
		return 100;
	}
	sanitizeInputs() {
		const eq = this.player.equipment;
		if (this.player.equipment.shield?.name === "Rondache") this.addIssue("equipment_slot_shield_unsupported_effect", "The Rondache's special attack is not yet implemented.");
		if (this.player.equipment.weapon?.name === "Zorya's tome") this.addIssue("equipment_slot_weapon_unsupported_effect", "The bonus follow up attacks from Zorya's tome's special attack are not implemented.");
		if (this.monster.attributes.includes("demon")) this.monster = {
			...this.monster,
			inputs: {
				...this.monster.inputs,
				demonbaneVulnerability: this.demonbaneVulnerability()
			}
		};
		if (!this.monster.inputs.monsterCurrentHp || this.monster.inputs.monsterCurrentHp > this.monster.skills.hp) this.monster = {
			...this.monster,
			inputs: {
				...this.monster.inputs,
				monsterCurrentHp: this.monster.skills.hp
			}
		};
		if (this.opts.usingSpecialAttack) {
			if (this.player.style.stance === "Manual Cast") this.player = {
				...this.player,
				style: getCombatStylesForCategory(eq.weapon?.category || "Unarmed")[0],
				spell: null
			};
			if ([
				"Accursed sceptre (a)",
				"Eldritch Nightmare staff",
				"Volatile Nightmare staff"
			].includes(eq.weapon?.name || "")) this.player = {
				...this.player,
				style: getCombatStylesForCategory("Powered Staff")[0],
				spell: null
			};
		}
		if (!CAST_STANCES.includes(this.player.style.stance)) this.player = {
			...this.player,
			spell: null
		};
		if (this.player.style.stance !== "Manual Cast" && this.isAmmoInvalid()) {
			if (eq.ammo?.name) this.addIssue("equipment_slot_ammo_wrong", "This ammo does not work with your current weapon.");
			else this.addIssue("equipment_slot_ammo_missing", "Your weapon requires ammo to use.");
		}
		const spellName = this.player.spell?.name;
		if (spellName === "Iban Blast" && !this.wearing(["Iban's staff", "Iban's staff (u)"]) || spellName === "Saradomin Strike" && !this.wearing(["Saradomin staff", "Staff of Light"]) || spellName === "Claws of Guthix" && !this.wearing([
			"Guthix staff",
			"Void knight mace",
			"Staff of Balance"
		]) || spellName === "Flames of Zamorak" && !this.wearing([
			"Zamorak staff",
			"Staff of the Dead",
			"Toxic Staff of the Dead",
			"Thammaron's sceptre (a)",
			"Accursed sceptre (a)"
		]) || spellName === "Magic Dart" && !this.wearing([
			"Slayer's staff",
			"Slayer's staff (e)",
			"Staff of the Dead",
			"Toxic Staff of the Dead",
			"Staff of Light",
			"Staff of Balance"
		])) {
			this.player = {
				...this.player,
				spell: null
			};
			this.addIssue("spell_wrong_weapon", "This spell needs a specific weapon equipped to cast.");
		}
		if (spellName?.includes("Demonbane") && !this.monster.attributes.includes("demon") || spellName === "Crumble Undead" && !this.monster.attributes.includes("undead")) {
			this.player = {
				...this.player,
				spell: null
			};
			this.addIssue("spell_wrong_monster", "This spell cannot be cast on the selected monster.");
		}
		if (this.wearing("Dawnbringer") && (this.monster.name !== "Verzik Vitur" || !this.monster.version?.includes("Phase 1")) || this.wearing("Holy water") && !this.monster.attributes.includes("demon")) this.addIssue("equipment_slot_weapon_wrong_monster", "This weapon cannot be used against the select monster.");
		if (this.wearingAll([
			"Blue Moon helm",
			"Blue Moon chestplate",
			"Blue Moon tassets",
			"Blue Moon spear"
		]) || this.wearingAll([
			"Eclipse Moon helm",
			"Eclipse Moon chestplate",
			"Eclipse Moon tassets",
			"Eclipse atlatl"
		])) this.addIssue("equipment_slot_body_unsupported_set_effect", "The calculator currently does not account for your equipment set effect.");
		if (this.wearing("Ring of recoil") || this.wearing("Ring of suffering (i)") || this.wearing("Ring of suffering")) this.addIssue("equipment_slot_ring_recoil", "The calculator does not account for recoil damage.");
		if (this.wearing("Echo boots")) this.addIssue("equipment_slot_feet_recoil", "The calculator does not account for recoil damage.");
	}
};
// src/lib/dists/bolts.ts
const kandarinFactor = ({ kandarinDiary }) => kandarinDiary ? 1.1 : 1;
const ascensionsFactor = ({ ascensions }) => ascensions ? .5 : 1;
const bonusDamageTransform = ({ zcb, spec }, chance, bonusDmg, accurateOnly) => (h) => {
	if (h.accurate && zcb && spec) return HitDistribution.single(1, [new Hitsplat(h.damage + bonusDmg)]);
	if (!h.accurate && accurateOnly) return new HitDistribution([new WeightedHit(1, [h])]);
	return new HitDistribution([new WeightedHit(chance, [new Hitsplat(h.damage + bonusDmg, h.accurate)]), new WeightedHit(1 - chance, [new Hitsplat(h.damage, h.accurate)])]);
};
const opalBolts = (ctx) => {
	const { rangedLvl, zcb } = ctx;
	const chance = .05 * kandarinFactor(ctx);
	const bonusDmg = Math.trunc(rangedLvl / (zcb ? 9 : 10));
	return bonusDamageTransform(ctx, chance, bonusDmg, false);
};
const pearlBolts = (ctx) => {
	const { rangedLvl, zcb, monster } = ctx;
	const chance = .06 * kandarinFactor(ctx);
	const divisor = monster.attributes.includes("fiery") ? 15 : 20;
	const bonusDmg = Math.trunc(rangedLvl / (zcb ? divisor - 2 : divisor));
	return bonusDamageTransform(ctx, chance, bonusDmg, false);
};
const diamondBolts = (ctx) => {
	const { maxHit, zcb, spec } = ctx;
	const chance = .1 * kandarinFactor(ctx) * ascensionsFactor(ctx);
	const effectMax = Math.trunc(maxHit * (zcb ? 126 : 115) / 100);
	const effectDist = HitDistribution.linear(1, 0, effectMax);
	return (h) => {
		if (h.accurate && zcb && spec) return effectDist;
		return new HitDistribution([...effectDist.scaleProbability(chance).hits, new WeightedHit(1 - chance, [new Hitsplat(h.damage, h.accurate)])]);
	};
};
const dragonstoneBolts = (ctx) => {
	const { rangedLvl, zcb, monster } = ctx;
	if (some(monster.attributes, (attr) => attr === "fiery" || attr === "dragon")) return (h) => new HitDistribution([new WeightedHit(1, [h])]);
	const chance = .06 * kandarinFactor(ctx);
	const bonusDmg = Math.trunc(rangedLvl * 2 / (zcb ? 9 : 10));
	return bonusDamageTransform(ctx, chance, bonusDmg, true);
};
const onyxBolts = (ctx) => {
	const { maxHit, zcb, spec, monster } = ctx;
	if (monster.attributes.includes("undead")) return (h) => new HitDistribution([new WeightedHit(1, [h])]);
	const chance = .11 * kandarinFactor(ctx) * ascensionsFactor(ctx);
	const effectMax = Math.trunc(maxHit * (zcb ? 132 : 120) / 100);
	const effectDist = HitDistribution.linear(1, 0, effectMax);
	return (h) => {
		if (!h.accurate) return new HitDistribution([new WeightedHit(1, [h])]);
		if (zcb && spec) return effectDist;
		return new HitDistribution([...effectDist.scaleProbability(chance).hits, new WeightedHit(1 - chance, [new Hitsplat(h.damage, h.accurate)])]);
	};
};
const rubyBolts = (ctx) => {
	const { zcb, spec, monster } = ctx;
	const chance = .06 * kandarinFactor(ctx);
	let cap;
	if (INFINITE_HEALTH_MONSTERS.includes(ctx.monster.id)) cap = zcb ? 66 : 60;
	else cap = zcb ? 110 : 100;
	const effectDmg = Math.trunc(monster.inputs.monsterCurrentHp * (zcb ? 22 : 20) / 100);
	const effectHit = HitDistribution.single(1, [new Hitsplat(Math.min(cap, effectDmg))]);
	return (h) => {
		if (h.accurate && zcb && spec) return effectHit;
		return new HitDistribution([...effectHit.scaleProbability(chance).hits, new WeightedHit(1 - chance, [new Hitsplat(h.damage, h.accurate)])]);
	};
};
// src/lib/dists/claws.ts
const generateTotals = (accRoll, totalRolls, acc, max, highOffset) => {
	const low = Math.trunc(max * (totalRolls - accRoll) / 4);
	const high = max + low + highOffset;
	return [
		(1 - acc) ** accRoll * acc / (high - low + 1),
		low,
		high
	];
};
const dClawDist = (acc, max) => {
	const dist = new HitDistribution([]);
	for (let accRoll = 0; accRoll < 4; accRoll++) {
		const [chancePerDmg, low, high] = generateTotals(accRoll, 4, acc, max, -1);
		for (let dmg = low; dmg <= high; dmg++) switch (accRoll) {
			case 0:
				dist.addHit(new WeightedHit(chancePerDmg, [
					new Hitsplat(Math.trunc(dmg / 2)),
					new Hitsplat(Math.trunc(dmg / 4)),
					new Hitsplat(Math.trunc(dmg / 8)),
					new Hitsplat(Math.trunc(dmg / 8) + 1)
				]));
				break;
			case 1:
				dist.addHit(new WeightedHit(chancePerDmg, [
					new Hitsplat(Math.trunc(dmg / 2)),
					new Hitsplat(Math.trunc(dmg / 4)),
					new Hitsplat(Math.trunc(dmg / 4) + 1),
					Hitsplat.INACCURATE
				]));
				break;
			case 2:
				dist.addHit(new WeightedHit(chancePerDmg, [
					new Hitsplat(Math.trunc(dmg / 2)),
					new Hitsplat(Math.trunc(dmg / 2) + 1),
					Hitsplat.INACCURATE,
					Hitsplat.INACCURATE
				]));
				break;
			default: dist.addHit(new WeightedHit(chancePerDmg, [
				new Hitsplat(dmg + 1),
				Hitsplat.INACCURATE,
				Hitsplat.INACCURATE,
				Hitsplat.INACCURATE
			]));
		}
	}
	const chanceAllFail = (1 - acc) ** 4;
	dist.addHit(new WeightedHit(chanceAllFail * 2 / 3, [
		new Hitsplat(1, false),
		new Hitsplat(1, false),
		Hitsplat.INACCURATE,
		Hitsplat.INACCURATE
	]));
	dist.addHit(new WeightedHit(chanceAllFail / 3, [
		Hitsplat.INACCURATE,
		Hitsplat.INACCURATE,
		Hitsplat.INACCURATE,
		Hitsplat.INACCURATE
	]));
	return new AttackDistribution([dist]);
};
const burningClawSpec = (acc, max) => {
	const dist = new HitDistribution([]);
	for (let accRoll = 0; accRoll < 3; accRoll++) {
		const [chancePerDmg, low, high] = generateTotals(accRoll, 3, acc, max, 0);
		for (let dmg = low; dmg <= high; dmg++) switch (accRoll) {
			case 0:
				dist.addHit(new WeightedHit(chancePerDmg, [
					new Hitsplat(Math.trunc(dmg / 2)),
					new Hitsplat(Math.trunc(dmg / 4)),
					new Hitsplat(Math.trunc(dmg / 4))
				]));
				break;
			case 1:
				dist.addHit(new WeightedHit(chancePerDmg, [
					new Hitsplat(Math.trunc(dmg / 2) - 1),
					new Hitsplat(Math.trunc(dmg / 2) - 1),
					new Hitsplat(2)
				]));
				break;
			default: dist.addHit(new WeightedHit(chancePerDmg, [
				new Hitsplat(dmg - 2),
				new Hitsplat(1),
				new Hitsplat(1)
			]));
		}
	}
	const chanceAllFail = (1 - acc) ** 3;
	dist.addHit(new WeightedHit(chanceAllFail / 5, [
		Hitsplat.INACCURATE,
		Hitsplat.INACCURATE,
		Hitsplat.INACCURATE
	]));
	dist.addHit(new WeightedHit(2 * chanceAllFail / 5, [
		new Hitsplat(1, false),
		Hitsplat.INACCURATE,
		Hitsplat.INACCURATE
	]));
	dist.addHit(new WeightedHit(2 * chanceAllFail / 5, [
		new Hitsplat(1, false),
		new Hitsplat(1, false),
		Hitsplat.INACCURATE
	]));
	return new AttackDistribution([dist]);
};
const BURN_MATRIX = [
	[
		0,
		0,
		0
	],
	[
		0,
		0,
		1
	],
	[
		0,
		1,
		0
	],
	[
		0,
		1,
		1
	],
	[
		1,
		0,
		0
	],
	[
		1,
		0,
		1
	],
	[
		1,
		1,
		0
	],
	[
		1,
		1,
		1
	]
];
const BURN_EXPECTED = [
	0,
	1,
	2
].map((accRoll) => sum(BURN_MATRIX, (row) => {
	const burnChance = .15 * (accRoll + 1);
	const burn1 = row[0] === 1 ? burnChance : 1 - burnChance;
	const burn2 = row[1] === 1 ? burnChance : 1 - burnChance;
	const burn3 = row[2] === 1 ? burnChance : 1 - burnChance;
	const chanceOfRow = burn1 * burn2 * burn3;
	let damage = sum(row, (entry) => entry * 10);
	if (row[0] === 1 && row[1] === 1) damage -= 1;
	return chanceOfRow * damage;
}));
const burningClawDoT = (acc) => {
	let accumulator = 0;
	for (let accRoll = 0; accRoll < 3; accRoll++) {
		const thisRollHits = (1 - acc) ** accRoll * acc;
		accumulator += thisRollHits * BURN_EXPECTED[accRoll];
	}
	return accumulator;
};
// src/types/SpellMax.ts
function getSpellMaxHit(player) {
	const { spell } = player;
	if (!spell) return 0;
	if (!spell.element) return spell.max_hit;
	const spellClass = spell.name.split(/ /)[1];
	const magicLevel = player.skills.magic;
	let max = 0;
	switch (spellClass) {
		case "Strike":
			if (magicLevel >= 13) max = spellByName(`Fire ${spellClass}`).max_hit;
			else if (magicLevel >= 9) max = spellByName(`Earth ${spellClass}`).max_hit;
			else if (magicLevel >= 5) max = spellByName(`Water ${spellClass}`).max_hit;
			else max = spellByName(`Wind ${spellClass}`).max_hit;
			break;
		case "Bolt":
			if (magicLevel >= 35) max = spellByName(`Fire ${spellClass}`).max_hit;
			else if (magicLevel >= 29) max = spellByName(`Earth ${spellClass}`).max_hit;
			else if (magicLevel >= 23) max = spellByName(`Water ${spellClass}`).max_hit;
			else max = spellByName(`Wind ${spellClass}`).max_hit;
			break;
		case "Blast":
			if (magicLevel >= 59) max = spellByName(`Fire ${spellClass}`).max_hit;
			else if (magicLevel >= 53) max = spellByName(`Earth ${spellClass}`).max_hit;
			else if (magicLevel >= 47) max = spellByName(`Water ${spellClass}`).max_hit;
			else max = spellByName(`Wind ${spellClass}`).max_hit;
			break;
		case "Wave":
			if (magicLevel >= 75) max = spellByName(`Fire ${spellClass}`).max_hit;
			else if (magicLevel >= 70) max = spellByName(`Earth ${spellClass}`).max_hit;
			else if (magicLevel >= 65) max = spellByName(`Water ${spellClass}`).max_hit;
			else max = spellByName(`Wind ${spellClass}`).max_hit;
			break;
		case "Surge":
			if (magicLevel >= 95) max = spellByName(`Fire ${spellClass}`).max_hit;
			else if (magicLevel >= 90) max = spellByName(`Earth ${spellClass}`).max_hit;
			else if (magicLevel >= 85) max = spellByName(`Water ${spellClass}`).max_hit;
			else max = spellByName(`Wind ${spellClass}`).max_hit;
			break;
		default: throw new Error(`No dynamic max hit available for ${spell}`);
	}
	if (spell.element === "fire" && player.buffs.fragmentOfFire) max += 2;
	else if (spell.element === "earth" && player.buffs.fragmentOfEarth) max += 2;
	else if (spell.element === "water" && player.buffs.fragmentOfWater) max += 2;
	else if (spell.element === "air" && player.buffs.fragmentOfWind) max += 2;
	return max;
}
// src/lib/PlayerVsNPCCalc.ts
const PARTIALLY_IMPLEMENTED_SPECS = ["Ancient godsword", "Zorya's tome"];
const UNIMPLEMENTED_SPECS = [
	"Abyssal tentacle",
	"Ancient mace",
	"Armadyl crossbow",
	"Blue Moon spear",
	"Bone dagger",
	"Brine sabre",
	"Darklight",
	"Dinh's bulwark",
	"Dorgeshuun crossbow",
	"Dragon 2h sword",
	"Dragon crossbow",
	"Dragon hasta",
	"Dragon spear",
	"Dragon thrownaxe",
	"Eclipse atlatl",
	"Excalibur",
	"Granite maul",
	"Rune claws",
	"Staff of Balance",
	"Staff of Light",
	"Staff of the Dead",
	"Toxic Staff of the Dead",
	"Ursine chainmace",
	"Zamorakian hasta",
	"Zamorakian spear"
];
/**
* Class for computing various player-vs-NPC metrics.
*/
var PlayerVsNPCCalc = class PlayerVsNPCCalc extends BaseCalc {
	memoizedDist;
	constructor(player, monster, opts = {}) {
		super(player, monster, opts);
		if (!this.opts.noInit && this.isSpecSupported() === 2) this.addIssue("pvm_results_weapon_unsupported_spec", "This loadout's weapon special attack is not yet supported in the calculator.");
	}
	/**
	* Get the NPC defence roll for this loadout, which is based on the player's current combat style
	*/
	getNPCDefenceRoll() {
		if (this.opts.overrides?.defenceRoll !== void 0) return this.track("NPC defence roll", this.opts.overrides.defenceRoll);
		let defenceStyle = this.player.style.type;
		if (this.opts.usingSpecialAttack) {
			if (this.wearing([
				"Dragon claws",
				"Dragon dagger",
				"Dragon halberd",
				"Dragon longsword",
				"Dragon scimitar",
				"Crystal halberd",
				"Abyssal dagger",
				"Saradomin sword",
				"Arkan blade"
			]) || this.isWearingGodsword()) defenceStyle = "slash";
			else if (this.wearing([
				"Arclight",
				"Emberlight",
				"Dragon sword"
			])) defenceStyle = "stab";
			else if (this.wearing(["Voidwaker", "Saradomin's blessed sword"])) defenceStyle = "magic";
			else if (this.wearing(["Dragon mace", "Crimson kisten"])) defenceStyle = "crush";
		}
		const level = this.track("NPC defence level", defenceStyle === "magic" && !USES_DEFENCE_LEVEL_FOR_MAGIC_DEFENCE_NPC_IDS.includes(this.monster.id) ? this.monster.skills.magic : this.monster.skills.def);
		const effectiveLevel = this.trackAdd("NPC defence effective level", level, 9);
		let bonus;
		if (defenceStyle === "ranged") {
			const rangedType = getRangedDamageType(this.player.equipment.weapon.category);
			bonus = rangedType === "mixed" ? Math.trunc((this.monster.defensive.light + this.monster.defensive.standard + this.monster.defensive.heavy) / 3) : this.monster.defensive[rangedType];
		} else bonus = this.monster.defensive[defenceStyle || "crush"];
		const statBonus = this.trackAdd("NPC defence stat bonus", defenceStyle ? bonus : 0, 64);
		let defenceRoll = this.trackFactor("NPC defence base roll", effectiveLevel, [statBonus, 1]);
		const isCustomMonster = this.monster.id === -1;
		if ((TOMBS_OF_AMASCUT_MONSTER_IDS.includes(this.monster.id) && !KEPHRI_OVERLORD_IDS.includes(this.monster.id) || isCustomMonster) && this.monster.inputs.toaInvocationLevel) defenceRoll = this.trackFactor("NPC defence ToA roll", defenceRoll, [250 + this.monster.inputs.toaInvocationLevel, 250]);
		return this.track("NPC defence roll", defenceRoll);
	}
	getPlayerMaxMeleeAttackRoll() {
		const { style } = this.player;
		let effectiveLevel = this.trackAdd("Damage level", this.player.skills.atk, this.player.boosts.atk);
		for (const p of this.getCombatPrayers("factorAccuracy")) effectiveLevel = this.trackFactor("Player accuracy level prayer", effectiveLevel, p.factorAccuracy);
		let stanceBonus = 8;
		if (style.stance === "Accurate") stanceBonus += 3;
		else if (style.stance === "Controlled") stanceBonus += 1;
		effectiveLevel = this.trackAdd("Player accuracy effective level", effectiveLevel, stanceBonus);
		if (this.isWearingMeleeVoid()) effectiveLevel = this.trackFactor("Player accuracy void effective level", effectiveLevel, [11, 10]);
		const gearBonus = this.trackAdd("Player accuracy gear bonus", style.type ? this.player.offensive[style.type] : 0, 64);
		const baseRoll = this.trackFactor("Player accuracy base roll", effectiveLevel, [gearBonus, 1]);
		let attackRoll = baseRoll;
		const mattrs = this.monster.attributes;
		const { buffs } = this.player;
		if (this.wearing("Amulet of avarice") && this.monster.name.startsWith("Revenant")) {
			const factor = [buffs.forinthrySurge ? 27 : 24, 20];
			attackRoll = this.trackFactor("Player accuracy forinthry surge", attackRoll, factor);
		} else if (this.wearing(["Salve amulet (e)", "Salve amulet(ei)"]) && mattrs.includes("undead")) attackRoll = this.trackFactor("Player accuracy salve amulet", attackRoll, [6, 5]);
		else if (this.wearing(["Salve amulet", "Salve amulet(i)"]) && mattrs.includes("undead")) attackRoll = this.trackFactor("Player accuracy salve amulet", attackRoll, [7, 6]);
		else if (this.isWearingBlackMask() && this.isSlayerMonster() && buffs.onSlayerTask) attackRoll = this.trackFactor("Player accuracy black mask", attackRoll, [7, 6]);
		if (this.isWearingTzhaarWeapon() && this.isWearingObsidian()) {
			const obsidianBonus = this.trackFactor("Player accuracy obsidian", baseRoll, [1, 10]);
			attackRoll = this.trackAdd("Player accuracy obsidian", attackRoll, obsidianBonus);
		}
		if (this.isRevWeaponBuffApplicable()) attackRoll = this.trackFactor("Player accuracy revenant weapon", attackRoll, [3, 2]);
		if (this.wearing(["Arclight", "Emberlight"]) && mattrs.includes("demon")) attackRoll = this.trackAddFactor("Player accuracy demonbane", attackRoll, this.demonbaneFactor(70));
		if (this.wearing(["Silverlight", "Darklight"]) && mattrs.includes("demon")) attackRoll = this.trackAddFactor("Player accuracy demonbane", attackRoll, this.demonbaneFactor(60));
		if (this.wearing(["Bone claws", "Burning claws"]) && mattrs.includes("demon")) attackRoll = this.trackAddFactor("Player accuracy demonbane", attackRoll, this.demonbaneFactor(5));
		if (mattrs.includes("dragon")) {
			if (this.wearing("Dragon hunter lance")) attackRoll = this.trackFactor("Player accuracy dragonhunter", attackRoll, [6, 5]);
			else if (this.wearing("Dragon hunter wand")) attackRoll = this.trackFactor("Player accuracy dragonhunter", attackRoll, [7, 4]);
		}
		if (this.wearing("Keris partisan of breaching") && mattrs.includes("kalphite")) attackRoll = this.trackFactor("Player accuracy keris", attackRoll, [133, 100]);
		if (this.wearing("Keris partisan of the sun") && TOMBS_OF_AMASCUT_MONSTER_IDS.includes(this.monster.id) && this.monster.inputs.monsterCurrentHp < Math.trunc(this.monster.skills.hp / 4)) attackRoll = this.trackFactor("Player accuracy keris", attackRoll, [5, 4]);
		if (this.wearing(["Blisterwood flail", "Blisterwood sickle"]) && isVampyre(mattrs)) attackRoll = this.trackFactor("Player accuracy vampyrebane", attackRoll, [105, 100]);
		if (this.wearing(["Hallowed flail", "Sunspear"]) && isVampyre(mattrs)) attackRoll = this.trackFactor("Player accuracy vampyrebane", attackRoll, [125, 100]);
		if (this.isWearingSilverWeapon() && this.wearing("Efaritay's aid") && isVampyre(mattrs)) attackRoll = this.trackFactor("Player accuracy efaritay's aid", attackRoll, [23, 20]);
		if (this.wearing("Granite hammer") && mattrs.includes("golem")) attackRoll = this.trackFactor("Player accuracy golembane", attackRoll, [13, 10]);
		if (style.type === "crush") {
			let inqBonus = 0;
			if (this.wearing("Inquisitor's great helm")) inqBonus += 1;
			if (this.wearing("Inquisitor's hauberk")) inqBonus += 2;
			if (this.wearing("Inquisitor's plateskirt")) inqBonus += 2;
			if (inqBonus > 0) attackRoll = this.trackFactor("Player accuracy inquisitor's", attackRoll, [200 + inqBonus, 200]);
		}
		if (this.opts.usingSpecialAttack) {
			if (this.isWearingGodsword()) attackRoll = this.trackFactor("Player accuracy spec", attackRoll, [2, 1]);
			else if (this.isWearingFang() || this.wearing("Arkan blade") || this.wearing("Granite hammer")) attackRoll = this.trackFactor("Player accuracy spec", attackRoll, [3, 2]);
			else if (this.wearing([
				"Elder maul",
				"Dragon mace",
				"Dragon sword",
				"Dragon scimitar",
				"Abyssal whip"
			])) attackRoll = this.trackFactor("Player accuracy spec", attackRoll, [5, 4]);
			else if (this.wearing("Dragon dagger")) attackRoll = this.trackFactor("Player accuracy spec", attackRoll, [23, 20]);
			else if (this.wearing("Abyssal dagger")) attackRoll = this.trackFactor("Player accuracy spec", attackRoll, [5, 4]);
			else if (this.wearing("Soulreaper axe")) {
				const stacks = Math.max(0, Math.min(5, this.player.buffs.soulreaperStacks));
				attackRoll = this.trackFactor("Player accuracy spec", attackRoll, [100 + 12 * stacks, 100]);
			} else if (this.wearing("Brine sabre")) attackRoll = this.trackFactor("Player accuracy spec", attackRoll, [2, 1]);
			else if (this.wearing("Barrelchest anchor")) attackRoll = this.trackFactor("Player accuracy spec", attackRoll, [2, 1]);
			else if (this.isSunspearFinisher()) attackRoll = this.trackFactor("Player accuracy spec", attackRoll, [7, 10]);
			else if (this.isWearingBloodMoonSet()) attackRoll = this.trackFactor("Player accuracy spec", attackRoll, [5, 4]);
		}
		return attackRoll;
	}
	/**
	* Get the player's max melee hit
	*/
	getPlayerMaxMeleeHit() {
		const { style } = this.player;
		const { buffs } = this.player;
		const baseLevel = this.trackAdd("Damage level", this.player.skills.str, this.player.boosts.str);
		const gearBonus = this.trackAdd("Damage gear bonus", this.player.bonuses.str, 64);
		if (TANGLEFOOT_IDS.includes(this.monster.id) && this.wearing(["Magic secateurs", "Magic secateurs (nz)"])) {
			const farmingLevel = this.player.skills.farming + this.player.boosts.farming;
			const farmingBonus = Math.trunc(farmingLevel / 5);
			const farmingGearBonus = this.track("Damage gear bonus farming", gearBonus + farmingBonus, `${gearBonus} + (${farmingLevel} / 5) = ${gearBonus + farmingBonus}`);
			const baseMax = this.trackMaxHitFromEffective("Base max hit", baseLevel, farmingGearBonus);
			return [0, this.track("Max hit Tanglefoot", Math.max(0, baseMax - 1), `max(0, ${baseMax} - 1) = ${Math.max(0, baseMax - 1)}`)];
		}
		let effectiveLevel = baseLevel;
		for (const p of this.getCombatPrayers()) if (p.name === "Burst of Strength" && effectiveLevel <= 20) effectiveLevel = this.trackAdd("Damage level prayer", effectiveLevel, 1);
		else effectiveLevel = this.trackFactor("Damage level prayer", effectiveLevel, p.factorStrength);
		if (this.wearing("Soulreaper axe") && !this.opts.usingSpecialAttack) {
			const stacks = Math.max(0, Math.min(5, buffs.soulreaperStacks));
			const bonus = this.trackFactor("Damage level soulreaper axe bonus", baseLevel, [stacks * 6, 100]);
			effectiveLevel = this.trackAdd("Damage level soulreaper axe", effectiveLevel, bonus);
		}
		let stanceBonus = 8;
		if (style.stance === "Aggressive") stanceBonus += 3;
		else if (style.stance === "Controlled") stanceBonus += 1;
		effectiveLevel = this.trackAdd("Damage effective level", effectiveLevel, stanceBonus);
		if (this.isWearingMeleeVoid()) effectiveLevel = this.trackFactor("Damage void effective level", effectiveLevel, [11, 10]);
		const baseMax = this.trackMaxHitFromEffective("Base max hit", effectiveLevel, gearBonus);
		let [minHit, maxHit] = [0, baseMax];
		if (this.wearing("Crystal blessing")) {
			const crystalPieces = (this.wearing("Crystal helm") ? 1 : 0) + (this.wearing("Crystal legs") ? 2 : 0) + (this.wearing("Crystal body") ? 3 : 0);
			maxHit = Math.trunc(maxHit * (40 + crystalPieces) / 40);
		}
		const mattrs = this.monster.attributes;
		if (this.wearing("Amulet of avarice") && this.monster.name.startsWith("Revenant")) {
			const factor = [buffs.forinthrySurge ? 27 : 24, 20];
			maxHit = this.trackFactor("Max hit forinthry surge", maxHit, factor);
		} else if (this.wearing(["Salve amulet (e)", "Salve amulet(ei)"]) && mattrs.includes("undead")) maxHit = this.trackFactor("Max hit salve amulet", maxHit, [6, 5]);
		else if (this.wearing(["Salve amulet", "Salve amulet(i)"]) && mattrs.includes("undead")) maxHit = this.trackFactor("Max hit salve amulet", maxHit, [7, 6]);
		else if (this.isWearingBlackMask() && this.isSlayerMonster() && buffs.onSlayerTask) maxHit = this.trackFactor("Max hit black mask", maxHit, [7, 6]);
		if (this.wearing(["Arclight", "Emberlight"]) && mattrs.includes("demon")) maxHit = this.trackAddFactor("Max hit demonbane", maxHit, this.demonbaneFactor(70));
		if (this.wearing(["Bone claws", "Burning claws"]) && mattrs.includes("demon")) maxHit = this.trackAddFactor("Max hit demonbane", maxHit, this.demonbaneFactor(5));
		if (this.isWearingTzhaarWeapon() && this.isWearingObsidian()) {
			const obsidianBonus = this.trackFactor("Max hit obsidian", baseMax, [1, 10]);
			maxHit = this.trackAdd("Max hit obsidian", maxHit, obsidianBonus);
		}
		if (this.wearing("Dragon hunter lance") && mattrs.includes("dragon")) maxHit = this.trackFactor("Max hit dragonhunter", maxHit, [6, 5]);
		if (this.wearing("Dragon hunter wand") && mattrs.includes("dragon")) maxHit = this.trackFactor("Max hit dragonhunter", maxHit, [7, 5]);
		if (this.isWearingKeris() && mattrs.includes("kalphite")) {
			if (this.wearing("Keris partisan of amascut")) maxHit = this.trackFactor("Max hit keris", maxHit, [115, 100]);
			else maxHit = this.trackFactor("Max hit keris", maxHit, [133, 100]);
		}
		if (this.wearing("Barronite mace") && mattrs.includes("golem")) maxHit = this.trackFactor("Max hit golembane", maxHit, [23, 20]);
		if (this.wearing("Granite hammer") && mattrs.includes("golem")) maxHit = this.trackFactor("Max hit golembane", maxHit, [13, 10]);
		if (this.isRevWeaponBuffApplicable()) maxHit = this.trackFactor("Max hit revenant weapon", maxHit, [3, 2]);
		if (this.wearing([
			"Silverlight",
			"Darklight",
			"Silverlight (dyed)"
		]) && mattrs.includes("demon")) maxHit = this.trackAddFactor("Max hit demonbane", maxHit, this.demonbaneFactor(60));
		if (this.wearing("Leaf-bladed battleaxe") && mattrs.includes("leafy")) maxHit = this.trackFactor("Max hit leafy", maxHit, [47, 40]);
		if (this.wearing("Colossal blade")) maxHit = this.trackAdd("Max hit colossal blade", maxHit, Math.min(this.monster.size * 2, 10));
		if (this.isWearingRatBoneWeapon() && mattrs.includes("rat")) maxHit = this.trackAdd("Max hit ratbane", maxHit, 10);
		if (style.type === "crush") {
			let inqBonus = 0;
			if (this.wearing("Inquisitor's great helm")) inqBonus += 1;
			if (this.wearing("Inquisitor's hauberk")) inqBonus += 2;
			if (this.wearing("Inquisitor's plateskirt")) inqBonus += 2;
			if (inqBonus > 0) maxHit = this.trackFactor("Max hit inquisitor's", maxHit, [200 + inqBonus, 200]);
		}
		if (this.isWearingFang()) {
			const shrink = Math.trunc(maxHit * 3 / 20);
			minHit = this.track("Min hit fang", shrink);
			if (this.opts.usingSpecialAttack) this.track("Max hit spec", maxHit);
			else maxHit = this.trackAdd("Max hit fang", maxHit, -shrink);
		}
		if (this.getsObligatorPassive() && this.monster.size >= 2) {
			const bonus = this.monster.size === 2 ? 20 : 40;
			maxHit = this.trackFactor("Max hit obligator", maxHit, [100 + bonus, 100]);
		}
		if (this.opts.usingSpecialAttack) {
			if (this.isWearingGodsword()) maxHit = this.trackFactor("Max hit godsword spec", maxHit, [11, 10]);
			if (this.wearing(["Bandos godsword", "Saradomin sword"])) maxHit = this.trackFactor("Max hit spec", maxHit, [11, 10]);
			else if (this.wearing([
				"Armadyl godsword",
				"Dragon sword",
				"Dragon longsword",
				"Saradomin's blessed sword"
			])) maxHit = this.trackFactor("Max hit spec", maxHit, [5, 4]);
			else if (this.wearing([
				"Dragon mace",
				"Dragon warhammer",
				"Arkan blade"
			])) maxHit = this.trackFactor("Max hit spec", maxHit, [3, 2]);
			else if (this.wearing("Voidwaker")) {
				minHit = this.trackFactor("Min hit spec", maxHit, [1, 2]);
				maxHit = this.trackAdd("Max hit spec", maxHit, minHit);
			} else if (this.wearing(["Dragon halberd", "Crystal halberd"])) maxHit = this.trackFactor("Max hit spec", maxHit, [11, 10]);
			else if (this.wearing("Dragon dagger")) maxHit = this.trackFactor("Max hit spec", maxHit, [23, 20]);
			else if (this.wearing("Abyssal dagger")) maxHit = this.trackFactor("Max hit spec", maxHit, [17, 20]);
			else if (this.wearing("Abyssal bludgeon")) {
				const prayerMissing = Math.max(-this.player.boosts.prayer, 0);
				maxHit = this.trackFactor("Max hit spec", maxHit, [100 + prayerMissing / 2, 100]);
			} else if (this.wearing("Barrelchest anchor")) maxHit = this.trackFactor("Max hit spec", maxHit, [110, 100]);
			else if (this.isWearingBloodMoonSet()) maxHit = this.trackFactor("Max hit spec", maxHit, [5, 4]);
			else if (this.wearing("Soulreaper axe")) {
				const stacks = Math.max(0, Math.min(5, this.player.buffs.soulreaperStacks));
				minHit = this.trackFactor("Min hit spec", maxHit, [6 * stacks, 100]);
				maxHit = this.trackFactor("Max hit spec", maxHit, [100 + 6 * stacks, 100]);
			}
		}
		if (this.monster.name === "Respiratory system") minHit = this.trackAdd("Respiratory system minimum hit", minHit, Math.trunc(maxHit / 2));
		if (this.monster.version?.includes("Glyphic Attenuation")) maxHit = this.trackFactor("Max hit glyphic attenuation", maxHit, this.getGlyphicAttenuationFactor());
		return [minHit, maxHit];
	}
	getPlayerMaxRangedAttackRoll() {
		const { style } = this.player;
		let effectiveLevel = this.track("Player accuracy level", this.player.skills.ranged + this.player.boosts.ranged);
		for (const p of this.getCombatPrayers("factorAccuracy")) {
			const factor = p.factorAccuracy;
			effectiveLevel = this.trackFactor("Player accuracy level prayer", effectiveLevel, factor);
		}
		if (style.stance === "Accurate") effectiveLevel += 3;
		effectiveLevel += 8;
		if (this.isWearingRangedVoid()) effectiveLevel = Math.trunc(effectiveLevel * 11 / 10);
		let attackRoll = effectiveLevel * (this.player.offensive.ranged + 64);
		if (this.isWearingCrystalBow()) {
			const crystalPieces = (this.wearing("Crystal helm") ? 1 : 0) + (this.wearing("Crystal legs") ? 2 : 0) + (this.wearing("Crystal body") ? 3 : 0);
			attackRoll = Math.trunc(attackRoll * (20 + crystalPieces) / 20);
		}
		const mattrs = this.monster.attributes;
		const { buffs } = this.player;
		if (this.wearing("Amulet of avarice") && this.monster.name.startsWith("Revenant")) {
			const factor = [buffs.forinthrySurge ? 27 : 24, 20];
			attackRoll = this.trackFactor("Player accuracy forinthry surge", attackRoll, factor);
		} else if (this.wearing("Salve amulet(ei)") && mattrs.includes("undead")) attackRoll = Math.trunc(attackRoll * 6 / 5);
		else if (this.wearing("Salve amulet(i)") && mattrs.includes("undead")) attackRoll = Math.trunc(attackRoll * 7 / 6);
		else if (this.isWearingImbuedBlackMask() && this.isSlayerMonster() && buffs.onSlayerTask) attackRoll = Math.trunc(attackRoll * 23 / 20);
		if (this.wearing("Twisted bow")) {
			const cap = mattrs.includes("xerician") ? 350 : 250;
			const tbowMagic = Math.min(cap, Math.max(this.monster.skills.magic, this.monster.offensive.magic));
			attackRoll = PlayerVsNPCCalc.tbowScaling(attackRoll, tbowMagic, true);
			if (P2_WARDEN_IDS.includes(this.monster.id)) attackRoll = PlayerVsNPCCalc.tbowScaling(attackRoll, tbowMagic, true);
		}
		if (this.isRevWeaponBuffApplicable()) attackRoll = Math.trunc(attackRoll * 3 / 2);
		if (this.wearing("Dragon hunter crossbow") && mattrs.includes("dragon")) attackRoll = Math.trunc(attackRoll * 13 / 10);
		if (this.player.equipment.weapon?.category === "Chinchompas") {
			const distance = Math.min(7, Math.max(1, this.player.buffs.chinchompaDistance));
			let numerator = 4;
			if (style.name === "Short fuse") {
				if (distance >= 7) numerator = 2;
				else if (distance >= 4) numerator = 3;
			} else if (style.name === "Medium fuse") {
				if (distance < 4 || distance >= 7) numerator = 3;
			} else if (style.name === "Long fuse") {
				if (distance < 4) numerator = 2;
				else if (distance < 7) numerator = 3;
			}
			attackRoll = this.trackFactor("Player accuracy chinchompa distance", attackRoll, [numerator, 4]);
		}
		if (this.wearing("Scorching bow") && mattrs.includes("demon")) attackRoll = this.trackAddFactor("Player accuracy demonbane", attackRoll, this.demonbaneFactor(30));
		if (this.opts.usingSpecialAttack) {
			if (this.wearing(["Zaryte crossbow", "Webweaver bow"]) || this.isWearingBlowpipe()) attackRoll = this.trackFactor("Player accuracy spec", attackRoll, [2, 1]);
			else if (this.isWearingMsb()) attackRoll = this.trackFactor("Player accuracy spec", attackRoll, [10, 7]);
			else if (this.wearing(["Heavy ballista", "Light ballista"])) attackRoll = this.trackFactor("Player accuracy spec", attackRoll, [5, 4]);
			else if (this.wearing("Tonalztics of Ralos")) attackRoll = this.trackFactor("Player accuracy spec", attackRoll, [150, 100]);
		}
		if (TITAN_BOSS_IDS.includes(this.monster.id) && this.monster.inputs.phase === "Out of Melee Range") attackRoll = this.trackFactor("Player accuracy Royal Titans ranged", attackRoll, [6, 1]);
		return attackRoll;
	}
	/**
	* Get the player's max ranged hit
	*/
	getPlayerMaxRangedHit() {
		const { style } = this.player;
		let effectiveLevel = this.player.skills.ranged + this.player.boosts.ranged;
		const scalesWithStr = this.wearing(["Eclipse atlatl", "Hunter's spear"]);
		if (scalesWithStr) effectiveLevel = this.player.skills.str + this.player.boosts.str;
		this.track("Damage level", effectiveLevel);
		if (this.wearing("Holy water")) {
			if (!this.monster.attributes.includes("demon")) return [0, 0];
			effectiveLevel = this.trackAdd("Damage effective level holy water", effectiveLevel, 10);
			const str = 64 + this.player.equipment.weapon.bonuses.ranged_str;
			let maxHit = this.trackMaxHitFromEffective("Base max hit", effectiveLevel, str);
			if (this.monster.attributes.includes("demon")) maxHit = this.trackAddFactor("Max hit demonbane", maxHit, this.demonbaneFactor(60));
			if (this.monster.name === "Nezikchened") maxHit = this.trackAdd("Max hit Nezikchened", maxHit, 5);
			return [0, maxHit];
		}
		if (this.opts.usingSpecialAttack && (this.isWearingMsb() || this.isWearingMlb() || this.wearing("Seercull")) || this.isWearingOgreBow()) {
			effectiveLevel += 10;
			const bonusStr = this.player.equipment.ammo?.bonuses.ranged_str || 0;
			return [0, Math.trunc((effectiveLevel * (bonusStr + 64) + 320) / 640)];
		}
		for (const p of this.getCombatPrayers()) if (p.name === "Sharp Eye" && effectiveLevel <= 20) effectiveLevel = this.trackAdd("Damage level prayer", effectiveLevel, 1);
		else effectiveLevel = this.trackFactor("Damage level prayer", effectiveLevel, p.factorStrength);
		if (style.stance === "Accurate") effectiveLevel += 3;
		effectiveLevel += 8;
		if (this.isWearingEliteRangedVoid()) effectiveLevel = Math.trunc(effectiveLevel * 9 / 8);
		else if (this.isWearingRangedVoid()) effectiveLevel = Math.trunc(effectiveLevel * 11 / 10);
		const bonusStr = scalesWithStr ? this.player.bonuses.str : this.player.bonuses.ranged_str;
		let [minHit, maxHit] = [0, this.trackMaxHitFromEffective("Base max hit", effectiveLevel, 64 + bonusStr)];
		if (this.isWearingCrystalBow()) {
			const crystalPieces = (this.wearing("Crystal helm") ? 1 : 0) + (this.wearing("Crystal legs") ? 2 : 0) + (this.wearing("Crystal body") ? 3 : 0);
			maxHit = Math.trunc(maxHit * (40 + crystalPieces) / 40);
		}
		const mattrs = this.monster.attributes;
		let needRevWeaponBonus = this.isRevWeaponBuffApplicable();
		let needDragonbane = this.wearing("Dragon hunter crossbow") && mattrs.includes("dragon");
		let needDemonbane = this.wearing("Scorching bow") && mattrs.includes("demon");
		const { buffs } = this.player;
		if (this.wearing("Amulet of avarice") && this.monster.name.startsWith("Revenant")) {
			const factor = [buffs.forinthrySurge ? 27 : 24, 20];
			maxHit = this.trackFactor("Max hit forinthry surge", maxHit, factor);
		} else if ((this.wearing("Salve amulet(ei)") || scalesWithStr && this.wearing("Salve amulet (e)")) && mattrs.includes("undead")) maxHit = Math.trunc(maxHit * 6 / 5);
		else if ((this.wearing("Salve amulet(i)") || scalesWithStr && this.wearing("Salve amulet")) && mattrs.includes("undead")) maxHit = Math.trunc(maxHit * 7 / 6);
		else if (scalesWithStr && this.isWearingBlackMask() && this.isSlayerMonster() && buffs.onSlayerTask) maxHit = Math.trunc(maxHit * 7 / 6);
		else if (this.isWearingImbuedBlackMask() && this.isSlayerMonster() && buffs.onSlayerTask) {
			let numerator = 23;
			if (needRevWeaponBonus) {
				needRevWeaponBonus = false;
				numerator += 10;
			}
			if (needDragonbane) {
				needDragonbane = false;
				numerator += 5;
			}
			if (needDemonbane) {
				needDemonbane = false;
				numerator += 6;
			}
			maxHit = this.trackFactor("Max hit black mask", maxHit, [numerator, 20]);
		}
		if (this.wearing("Twisted bow")) {
			const cap = mattrs.includes("xerician") ? 350 : 250;
			const tbowMagic = Math.min(cap, Math.max(this.monster.skills.magic, this.monster.offensive.magic));
			maxHit = PlayerVsNPCCalc.tbowScaling(maxHit, tbowMagic, false);
		}
		if (needRevWeaponBonus) maxHit = Math.trunc(maxHit * 3 / 2);
		if (needDragonbane) maxHit = Math.trunc(maxHit * 5 / 4);
		if (needDemonbane) maxHit = this.trackAddFactor("Max hit demonbane", maxHit, this.demonbaneFactor(30));
		if (this.isWearingRatBoneWeapon() && mattrs.includes("rat")) maxHit = this.trackAdd("Max hit ratbane", maxHit, 10);
		if (this.wearing("Tonalztics of Ralos")) {
			const maxReduction = Math.trunc(maxHit * 1 / 4);
			maxHit = this.trackAdd("Max hit tonalztics", maxHit, -maxReduction);
		}
		if (this.opts.usingSpecialAttack) {
			if (this.isWearingBlowpipe()) maxHit = this.trackFactor("Max hit spec", maxHit, [3, 2]);
			else if (this.wearing("Webweaver bow")) {
				const maxReduction = Math.trunc(maxHit * 6 / 10);
				maxHit = this.trackAdd("Max hit spec", maxHit, -maxReduction);
			} else if (this.wearing(["Heavy ballista", "Light ballista"])) maxHit = this.trackFactor("Max hit spec", maxHit, [5, 4]);
		}
		if (this.opts.usingSpecialAttack) {
			if (this.wearing("Dark bow")) {
				const descentOfDragons = this.wearing("Dragon arrow");
				minHit = this.track("Min hit spec", descentOfDragons ? 8 : 5);
				const dmgFactor = descentOfDragons ? 15 : 13;
				maxHit = this.trackFactor("Max hit spec", maxHit, [dmgFactor, 10]);
			}
		}
		if (P2_WARDEN_IDS.includes(this.monster.id)) [minHit, maxHit] = this.applyP2WardensDamageModifier([minHit, maxHit]);
		if (this.monster.name === "Respiratory system") minHit = this.trackAdd("Respiratory system minimum hit", minHit, Math.trunc(maxHit / 2));
		if (this.monster.version?.includes("Glyphic Attenuation")) maxHit = this.trackFactor("Max hit glyphic attenuation", maxHit, this.getGlyphicAttenuationFactor());
		return [minHit, maxHit];
	}
	getPlayerMaxMagicAttackRoll() {
		const { style } = this.player;
		let effectiveLevel = this.track("Player accuracy level", this.player.skills.magic + this.player.boosts.magic);
		for (const p of this.getCombatPrayers("factorAccuracy")) effectiveLevel = this.trackFactor("Player accuracy level prayer", effectiveLevel, p.factorAccuracy);
		if (style.stance === "Accurate") effectiveLevel += 2;
		effectiveLevel += 9;
		if (this.isWearingMagicVoid()) effectiveLevel = Math.trunc(effectiveLevel * 29 / 20);
		const mattrs = this.monster.attributes;
		const { buffs } = this.player;
		const magicBonus = this.player.offensive.magic;
		const baseRoll = effectiveLevel * (magicBonus + 64);
		let attackRoll = baseRoll;
		let additiveBonus = 0;
		let blackMaskBonus = false;
		if (this.wearing("Amulet of avarice") && this.monster.name.startsWith("Revenant")) additiveBonus = this.trackAdd("Player accuracy forinthry surge", additiveBonus, buffs.forinthrySurge ? 35 : 20);
		else if (this.wearing("Salve amulet(ei)") && mattrs.includes("undead")) additiveBonus = this.trackAdd("Player accuracy salve amulet", additiveBonus, 20);
		else if (this.wearing("Salve amulet(i)") && mattrs.includes("undead")) additiveBonus = this.trackAdd("Player accuracy salve amulet", additiveBonus, 15);
		else if (this.isWearingImbuedBlackMask() && this.isSlayerMonster() && buffs.onSlayerTask) blackMaskBonus = true;
		if (this.wearing("Efaritay's aid") && isVampyre(mattrs) && this.isWearingSilverWeapon()) additiveBonus = this.trackAdd("Player accuracy efaritay's aid", additiveBonus, 15);
		if (this.isWearingSmokeStaff() && this.player.spell?.spellbook === "standard") additiveBonus = this.trackAdd("Player accuracy smoke battlestaff", additiveBonus, 10);
		if (additiveBonus !== 0) attackRoll = this.trackFactor("Player accuracy magic %", attackRoll, [100 + additiveBonus, 100]);
		if (mattrs.includes("dragon")) {
			if (this.wearing("Dragon hunter crossbow")) attackRoll = this.trackFactor("Max hit dragonhunter", attackRoll, [13, 10]);
			else if (this.wearing("Dragon hunter lance")) attackRoll = this.trackFactor("Max hit dragonhunter", attackRoll, [6, 5]);
			else if (this.wearing("Dragon hunter wand")) attackRoll = this.trackFactor("Max hit dragonhunter", attackRoll, [7, 4]);
		}
		if (blackMaskBonus) attackRoll = this.trackFactor("Player accuracy black mask", attackRoll, [23, 20]);
		if (this.player.spell?.name.includes("Demonbane") && mattrs.includes("demon")) {
			let demonbanePercent = buffs.markOfDarknessSpell ? 40 : 20;
			if (this.wearing("Purging staff")) demonbanePercent *= 2;
			attackRoll = this.trackAddFactor("Player accuracy demonbane", attackRoll, this.demonbaneFactor(demonbanePercent));
		}
		if (this.isRevWeaponBuffApplicable()) attackRoll = this.trackFactor("Player accuracy revenant weapon", attackRoll, [3, 2]);
		if (this.wearing("Tome of Water") && (this.getSpellement() === "water" || isBindSpell(this.player.spell))) attackRoll = this.trackFactor("Player accuracy tome", attackRoll, [6, 5]);
		if (this.opts.usingSpecialAttack) {
			if (this.isWearingAccursedSceptre()) attackRoll = this.trackFactor("Player accuracy spec", attackRoll, [3, 2]);
			else if (this.wearing("Volatile Nightmare staff")) attackRoll = this.trackFactor("Player accuracy spec", attackRoll, [3, 2]);
			else if (this.wearing("Eye of Ayak")) attackRoll = this.trackFactor("Player accuracy spec", attackRoll, [2, 1]);
			else if (this.wearing("Zorya's tome")) attackRoll = this.trackFactor("Player accuracy spec", attackRoll, [250, 100]);
		}
		const spellement = this.getSpellement();
		const weakness = this.getMonsterWeakness();
		if (spellement && spellement === weakness?.element) {
			const bonus = this.trackFactor("Player accuracy spellement weakness bonus", baseRoll, [weakness.severity, 100]);
			attackRoll = this.trackAdd("Player accuracy spellement weakness", attackRoll, bonus);
		}
		return attackRoll;
	}
	/**
	* Get the player's max magic hit
	*/
	getPlayerMaxMagicHit() {
		let [minHit, maxHit] = [0, 0];
		const magicLevel = this.player.skills.magic + this.player.boosts.magic;
		const { spell } = this.player;
		const mattrs = this.monster.attributes;
		const { buffs } = this.player;
		if (spell) {
			maxHit = getSpellMaxHit(this.player);
			if (spell?.name === "Magic Dart") {
				if (this.wearing("Slayer's staff (e)") && this.isSlayerMonster() && buffs.onSlayerTask) maxHit = Math.trunc(13 + magicLevel / 6);
				else maxHit = Math.trunc(10 + magicLevel / 10);
			}
		} else if (this.wearing("Starter staff")) maxHit = 8;
		else if (this.wearing(["Trident of the Seas", "Trident of the Seas (e)"])) maxHit = Math.max(1, Math.trunc(magicLevel / 3 - 5));
		else if (this.wearing("Thammaron's sceptre")) maxHit = Math.max(1, Math.trunc(magicLevel / 3 - 8));
		else if (this.wearing("Accursed sceptre") || this.wearing("Accursed sceptre (a)") && this.opts.usingSpecialAttack) maxHit = Math.max(1, Math.trunc(magicLevel / 3 - 6));
		else if (this.wearing(["Trident of the Swamp", "Trident of the Swamp (e)"])) maxHit = Math.max(1, Math.trunc(magicLevel / 3 - 2));
		else if (this.wearing(["Sanguinesti staff", "Holy sanguinesti staff"])) maxHit = Math.max(1, Math.trunc(magicLevel / 3));
		else if (this.wearing("Dawnbringer")) {
			maxHit = Math.max(1, Math.trunc(magicLevel / 3 - 2));
			if (this.opts.usingSpecialAttack) return [75, 150];
		} else if (this.wearing("Tumeken's shadow")) maxHit = Math.max(1, Math.trunc(magicLevel / 3) + 1);
		else if (this.wearing("Eye of Ayak")) maxHit = Math.max(1, Math.trunc(magicLevel / 3) - 6);
		else if (this.wearing("Zorya's tome")) maxHit = Math.max(1, Math.trunc(magicLevel / 3) - 10);
		else if (this.wearing("Warped sceptre")) maxHit = Math.max(1, Math.trunc((8 * magicLevel + 96) / 37));
		else if (this.wearing("Bone staff")) maxHit = Math.max(1, Math.trunc(magicLevel / 3) - 5) + 10;
		else if (this.wearing("Eldritch Nightmare staff") && this.opts.usingSpecialAttack) maxHit = Math.max(1, Math.min(44, Math.trunc((99 + 44 * magicLevel) / 99)));
		else if (this.wearing("Volatile Nightmare staff") && this.opts.usingSpecialAttack) maxHit = Math.max(1, Math.min(58, Math.trunc((99 + 58 * magicLevel) / 99)));
		else if (this.wearing(["Crystal staff (basic)", "Corrupted staff (basic)"])) maxHit = 23;
		else if (this.wearing(["Crystal staff (attuned)", "Corrupted staff (attuned)"])) maxHit = 31;
		else if (this.wearing(["Crystal staff (perfected)", "Corrupted staff (perfected)"])) maxHit = 39;
		else if (this.wearing("Swamp lizard")) maxHit = Math.trunc((magicLevel * 120 + 320) / 640);
		else if (this.wearing("Orange salamander")) maxHit = Math.trunc((magicLevel * 123 + 320) / 640);
		else if (this.wearing("Red salamander")) maxHit = Math.trunc((magicLevel * 141 + 320) / 640);
		else if (this.wearing("Black salamander")) maxHit = Math.trunc((magicLevel * 156 + 320) / 640);
		else if (this.wearing("Tecu salamander")) maxHit = Math.trunc((magicLevel * 168 + 320) / 640);
		if (maxHit === 0) return [0, 0];
		this.track("Base max hit", maxHit);
		if (this.opts.usingSpecialAttack && this.wearing("Eye of Ayak")) maxHit = this.trackFactor("Max hit spec", maxHit, [13, 10]);
		if (this.wearing("Chaos gauntlets") && spell?.name.toLowerCase().includes("bolt")) maxHit += 3;
		if (this.isChargeSpellApplicable()) maxHit += 10;
		if (this.hasMatchingElementalAmulet()) maxHit += 2;
		const baseMax = maxHit;
		let magicDmgBonus = this.player.bonuses.magic_str;
		if (this.isWearingSmokeStaff() && spell?.spellbook === "standard") magicDmgBonus += 100;
		let blackMaskBonus = false;
		if (this.wearing("Salve amulet(ei)") && mattrs.includes("undead")) magicDmgBonus += 200;
		else if (this.wearing("Salve amulet(i)") && mattrs.includes("undead")) magicDmgBonus += 150;
		else if (this.wearing("Amulet of avarice") && this.monster.name.startsWith("Revenant")) magicDmgBonus += buffs.forinthrySurge ? 350 : 200;
		else if (this.isWearingImbuedBlackMask() && this.isSlayerMonster() && buffs.onSlayerTask) blackMaskBonus = true;
		for (const p of this.getCombatPrayers("magicDamageBonus")) magicDmgBonus += p.magicDamageBonus;
		maxHit = this.trackAddFactor("Max hit magic damage bonus", maxHit, [magicDmgBonus, 1e3]);
		if (blackMaskBonus) maxHit = Math.trunc(maxHit * 23 / 20);
		if (this.wearing("Dawnbringer")) maxHit = Math.max(2, Math.trunc(maxHit / 2));
		if (mattrs.includes("dragon")) {
			if (this.wearing("Dragon hunter lance")) maxHit = this.trackFactor("Max hit dragonhunter", maxHit, [6, 5]);
			else if (this.wearing("Dragon hunter wand")) maxHit = this.trackFactor("Max hit dragonhunter", maxHit, [7, 5]);
			else if (this.wearing("Dragon hunter crossbow")) maxHit = this.trackFactor("Max hit dragonhunter", maxHit, [5, 4]);
		}
		if (this.isRevWeaponBuffApplicable()) maxHit = Math.trunc(maxHit * 3 / 2);
		if (this.opts.usingSpecialAttack) {
			if (this.isWearingAccursedSceptre()) maxHit = this.trackFactor("Max hit spec", maxHit, [3, 2]);
			else if (this.wearing("Zorya's tome")) maxHit = this.trackFactor("Max hit spec", maxHit, [160, 100]);
		}
		const spellement = this.getSpellement();
		const weakness = this.getMonsterWeakness();
		if (spellement && spellement === weakness?.element) maxHit += Math.trunc(baseMax * (weakness.severity / 100));
		if (this.player.buffs.usingSunfireRunes && canUseSunfireRunes(this.player.spell)) minHit = this.trackFactor("Min hit sunfire runes", maxHit, [1, 10]);
		if (this.wearing("Tome of Fire") && this.player.equipment.shield?.version === "Charged" && this.getSpellement() === "fire" || this.wearing("Tome of Water") && this.player.equipment.shield?.version === "Charged" && this.getSpellement() === "water" || this.wearing("Tome of Earth") && this.player.equipment.shield?.version === "Charged" && this.getSpellement() === "earth") maxHit = this.trackFactor("Max hit tome", maxHit, [11, 10]);
		if (P2_WARDEN_IDS.includes(this.monster.id)) [minHit, maxHit] = this.applyP2WardensDamageModifier([minHit, maxHit]);
		if (this.monster.name === "Respiratory system") minHit = this.trackAdd("Respiratory system minimum hit", minHit, Math.trunc(maxHit / 2));
		if (this.monster.version?.includes("Glyphic Attenuation")) maxHit = this.trackFactor("Max hit glyphic attenuation", maxHit, this.getGlyphicAttenuationFactor());
		return [minHit, maxHit];
	}
	/**
	* Get the "combat" prayers for the current combat style. These are prayers that aren't overheads.
	*/
	getCombatPrayers(filter = "factorStrength") {
		const style = this.player.style.type;
		let prayers = this.player.prayers.map((p) => PrayerMap[p]);
		if (this.isUsingMeleeStyle()) prayers = prayers.filter((p) => p.combatStyle === "melee");
		else if (style === "ranged") prayers = prayers.filter((p) => p.combatStyle === "ranged");
		else prayers = prayers.filter((p) => p.combatStyle === "magic");
		return prayers.filter((p) => p[filter]);
	}
	/**
	* Get the min and max hit for this loadout, which is based on the player's current combat style.
	* Don't use this for player-facing values! Use `getMax()`
	*/
	getMinAndMax() {
		if (this.player.style.stance !== "Manual Cast" && this.isAmmoInvalid()) return [0, 0];
		const style = this.player.style.type;
		let minMax = [0, 0];
		if (this.isUsingMeleeStyle()) minMax = this.getPlayerMaxMeleeHit();
		if (style === "ranged") minMax = this.getPlayerMaxRangedHit();
		if (style === "magic") minMax = this.getPlayerMaxMagicHit();
		if (minMax[0] > minMax[1]) minMax[1] = minMax[0];
		if (minMax[0] <= 0) minMax[0] = 0;
		if (minMax[1] <= 0) minMax[1] = 0;
		this.track("Min hit", minMax[0]);
		this.track("Max hit", minMax[1]);
		return minMax;
	}
	/**
	* Get the max attack roll for this loadout, which is based on the player's current combat style
	*/
	getMaxAttackRoll() {
		if (this.opts.overrides?.attackRoll !== void 0) return this.track("Player accuracy roll", this.opts.overrides?.attackRoll);
		if (this.player.style.stance !== "Manual Cast" && this.isAmmoInvalid()) return this.track("Player accuracy roll", 0);
		const style = this.player.style.type;
		let atkRoll = 0;
		if (this.isUsingMeleeStyle()) atkRoll = this.getPlayerMaxMeleeAttackRoll();
		if (style === "ranged") atkRoll = this.getPlayerMaxRangedAttackRoll();
		if (style === "magic") atkRoll = this.getPlayerMaxMagicAttackRoll();
		return this.track("Player accuracy roll", atkRoll);
	}
	getDisplayHitChance() {
		let hitChance = this.getHitChance();
		if (hitChance === 1 || hitChance === 0) return hitChance;
		const atk = this.getMaxAttackRoll();
		const def = this.getNPCDefenceRoll();
		if (this.isUsingMeleeStyle() && MAGGOT_KING_ID.includes(this.monster.id) && this.monster.inputs.phase === "Melee Punish" && this.player.style.type === "crush") {
			const reducedDefRoll = this.trackFactor("NPC defence maggot king punish", def, [15, 100]);
			hitChance = this.noInitSubCalc(this.player, this.monster, { overrides: { defenceRoll: reducedDefRoll } }).getHitChance();
		}
		if (this.player.style.type === "magic" && this.wearing("Brimstone ring")) {
			const effectHitChance = this.track("Player accuracy brimstone ring", BaseCalc.getNormalAccuracyRoll(atk, Math.trunc(def * 9 / 10)));
			hitChance = .75 * hitChance + .25 * effectHitChance;
		}
		return hitChance;
	}
	getHitChance() {
		if (this.opts.overrides?.accuracy) return this.track("Player accuracy", this.opts.overrides.accuracy);
		if (GUARANTEED_ACCURACY_MONSTERS.includes(this.monster.id)) return this.track("Player accuracy", 1);
		if (DOOM_OF_MOKHAIOTL_IDS.includes(this.monster.id) && this.monster.inputs.phase !== "Normal") return this.track("Player accuracy", 1);
		if (VERZIK_P1_IDS.includes(this.monster.id) && this.wearing("Dawnbringer")) {
			this.track("Player accuracy override dawnbringer", 1);
			return this.track("Player accuracy", 1);
		}
		if (P2_WARDEN_IDS.includes(this.monster.id)) return this.track("Player accuracy", 1);
		if (this.monster.id === 7223 && this.player.style.stance !== "Manual Cast") {
			this.track("Player accuracy override giant rat", 1);
			return this.track("Player accuracy", 1);
		}
		if (this.monster.name === "Tormented Demon" && this.monster.inputs.phase !== "Shielded") {
			this.track("Player accuracy override tormented demon", 1);
			return this.track("Player accuracy", 1);
		}
		if (TITAN_ELEMENTAL_IDS.includes(this.monster.id) && this.player.style.type === "magic") {
			let accuracy = Math.min(1, Math.max(0, this.player.offensive.magic) / 100 + .3);
			if (this.isWearingEliteMagicVoid() || this.isWearingMagicVoid()) accuracy = Math.min(1, accuracy * 1.45);
			this.track("Player accuracy override titan elemental", accuracy);
			return this.track("Player accuracy", accuracy);
		}
		if (ECLIPSE_MOON_IDS.includes(this.monster.id) && this.monster.version === "Clone" && this.isUsingMeleeStyle()) return this.track("Player accuracy", 1);
		if (this.player.style.type === "magic" && ALWAYS_MAX_HIT_MONSTERS.magic.includes(this.monster.id)) return this.track("Player accuracy", 1);
		if (this.player.style.type === "ranged" && ALWAYS_MAX_HIT_MONSTERS.ranged.includes(this.monster.id)) return this.track("Player accuracy", 1);
		if (this.isUsingMeleeStyle() && ALWAYS_MAX_HIT_MONSTERS.melee.includes(this.monster.id)) return this.track("Player accuracy", 1);
		if (this.opts.usingSpecialAttack && this.wearing(["Voidwaker", "Dawnbringer"])) return this.track("Player accuracy", 1);
		if (this.opts.usingSpecialAttack && (this.wearing("Seercull") || this.isWearingMlb())) {
			if (this.isAmmoInvalid()) return this.track("Player accuracy", 0);
			return this.track("Player accuracy", 1);
		}
		if (this.monster.name === "Acidic Araxyte" || this.monster.name === "Mirrorback Araxyte") {
			if (this.player.equipment.weapon?.name === "Noxious halberd") return this.track("Player accuracy", 1);
			if (this.player.style.type === "ranged" && getHighestOffensiveStyle(this.player.offensive) === "ranged" && !this.isAmmoInvalid() && (this.wearing(["Heavy ballista", "Light ballista"]) || this.player.equipment.weapon?.category === "Crossbow")) return this.track("Player accuracy", 1);
			if (this.player.style.type === "crush" && getHighestOffensiveStyle(this.player.offensive) === "crush") return this.track("Player accuracy", 1);
		}
		if (BORK_IDS.includes(this.monster.id) && this.monster.inputs.phase === "Stunned" && this.isUsingMeleeStyle()) return this.track("Player accuracy", 1);
		const atk = this.getMaxAttackRoll();
		const def = this.getNPCDefenceRoll();
		let hitChance = this.track("Player accuracy base", BaseCalc.getNormalAccuracyRoll(atk, def));
		if (this.isSunspearFinisher()) return this.track("Player accuracy Sunspear", BaseCalc.getFixedAttackHitChance(atk, def));
		if (this.isWearingFang() && this.player.style.type === "stab") {
			if (TOMBS_OF_AMASCUT_MONSTER_IDS.includes(this.monster.id)) hitChance = this.track("Player accuracy fang toa", 1 - (1 - hitChance) ** 2);
			else hitChance = this.track("Player accuracy fang", BaseCalc.getFangAccuracyRoll(atk, def));
		}
		if (this.wearing("Confliction gauntlets") && this.player.style.type === "magic" && !this.player.equipment.weapon?.isTwoHanded) hitChance = this.track("Player accuracy confliction gauntlets", BaseCalc.getConflictionGauntletsAccuracyRoll(atk, def));
		const threshold = FREEZE_THRESHOLD_NPCS[this.monster.id];
		if (threshold !== void 0 && this.isUsingFreeze()) {
			const level = this.player.skills.magic + 9;
			const minRoll = level * 64;
			const maxRoll = level * (threshold + 64);
			hitChance = this.track("Player accuracy freeze threshold", Math.max(0, Math.min(1, (atk - minRoll + 1) / (maxRoll - minRoll))));
		}
		return this.track("Player accuracy", hitChance);
	}
	getDoTExpected() {
		let ret = 0;
		if (this.opts.usingSpecialAttack) {
			if (this.wearing(["Bone claws", "Burning claws"]) && !this.isImmuneToNormalBurns()) ret = burningClawDoT(this.getHitChance());
			else if (this.wearing("Scorching bow") && !this.isImmuneToNormalBurns()) ret = this.monster.attributes.includes("demon") ? 5 : 1;
			else if (this.wearing("Arkan blade") && !this.isImmuneToNormalBurns()) ret = 10 * this.getHitChance();
		}
		if (ret !== 0) this.track("Damage over time expected", ret);
		return ret;
	}
	getDoTMax() {
		let ret = 0;
		if (this.opts.usingSpecialAttack) {
			if (this.wearing(["Bone claws", "Burning claws"]) && !this.isImmuneToNormalBurns()) ret = 29;
			else if (this.wearing("Scorching bow") && !this.isImmuneToNormalBurns()) ret = this.monster.attributes.includes("demon") ? 5 : 1;
			else if (this.wearing("Arkan blade") && !this.isImmuneToNormalBurns()) ret = 10;
		}
		if (ret !== 0) this.track("Damage over time max", ret);
		return ret;
	}
	getMax() {
		return this.getDistribution().getMax() + this.getDoTMax();
	}
	getExpectedDamage() {
		return this.getDistribution().getExpectedDamage() + this.getDoTExpected();
	}
	getDistribution() {
		if (this.memoizedDist === void 0) {
			this.memoizedDist = this.getDistributionImpl();
			this.trackDist("Dist final", this.memoizedDist);
		}
		return this.memoizedDist;
	}
	getDistributionImpl() {
		let attackerDist = this.getAttackerDist();
		let styleType = this.player.style.type;
		if (this.opts.usingSpecialAttack && this.wearing("Voidwaker")) styleType = "magic";
		if (MAD_ANGEL_IDS.includes(this.monster.id) && (this.monster.inputs.phase === "Sword Cleave" || this.monster.inputs.phase === "Perfect Lightning")) {
			attackerDist = attackerDist.firstHitAccurate();
			if (this.monster.inputs.phase === "Perfect Lightning") attackerDist = attackerDist.firstHitMax();
			else if (this.monster.inputs.phase === "Sword Cleave" && this.player.equipment.weapon?.name !== "Dual macuahuitl") {
				const minimum = this.trackFactor("Min hit mad angel", attackerDist.getMax(), [1, 2]);
				attackerDist = attackerDist.firstHitMinimum(minimum);
			}
		}
		return attackerDist.transform(this.applyNpcTransforms(styleType));
	}
	getAttackerDist() {
		const mattrs = this.monster.attributes;
		let acc = this.getHitChance();
		const [min, max] = this.getMinAndMax();
		const style = this.player.style.type;
		if (max === 0) return new AttackDistribution([new HitDistribution([new WeightedHit(1, [Hitsplat.INACCURATE])])]);
		const isMaggotKingMeleePunish = MAGGOT_KING_ID.includes(this.monster.id) && this.monster.inputs.phase === "Melee Punish" && style === "crush";
		const isMultiHitMeleeWeapon = this.isWearingScythe() || this.isWearingTwoHitWeapon() || this.wearing("Dual macuahuitl");
		const baseAccuracy = acc;
		if (isMaggotKingMeleePunish) {
			const normalDefRoll = this.getNPCDefenceRoll();
			const reducedDefRoll = Math.trunc(normalDefRoll * 15 / 100);
			acc = this.noInitSubCalc(this.player, this.monster, { overrides: { defenceRoll: reducedDefRoll } }).getHitChance();
		}
		const standardHitDist = HitDistribution.linear(acc, min, max);
		let dist = new AttackDistribution([standardHitDist]);
		if (ONE_HIT_MONSTERS.includes(this.monster.id)) return new AttackDistribution([HitDistribution.single(1, [new Hitsplat(this.monster.skills.hp)])]);
		if (this.wearing("Sunspear") && this.opts.usingSpecialAttack) {
			const effectDmg = Math.trunc(max * 7 / 10) + 1;
			this.track("Max hit spec", effectDmg, `(${max} * 7 / 10) + 1 = ${effectDmg}`);
			dist = new AttackDistribution([HitDistribution.single(acc, [new Hitsplat(effectDmg)])]);
		}
		if (this.monster.name === "Respiratory system" && this.isUsingDemonbane()) return new AttackDistribution([HitDistribution.single(acc, [new Hitsplat(this.monster.skills.hp)])]);
		if (style === "ranged" && this.wearing("Tonalztics of Ralos") && this.player.equipment.weapon?.version === "Charged") {
			if (!this.opts.usingSpecialAttack) dist = new AttackDistribution([standardHitDist, standardHitDist]);
			else {
				const loweredDefHitAccuracy = this.noInitSubCalc(this.player, scaleMonster({
					...this.baseMonster,
					inputs: {
						...this.baseMonster.inputs,
						defenceReductions: {
							...this.baseMonster.inputs.defenceReductions,
							tonalztic: this.baseMonster.inputs.defenceReductions.tonalztic + 1
						}
					}
				})).getHitChance();
				const loweredDefHitDist = HitDistribution.linear(loweredDefHitAccuracy, min, max);
				dist = dist.transform((firstHit) => {
					const firstHitDist = HitDistribution.single(1, [firstHit]);
					const secondHitDist = firstHit.accurate ? loweredDefHitDist : standardHitDist;
					return firstHitDist.zip(secondHitDist);
				});
			}
		}
		if (this.getsObligatorPassive()) {
			const rerolls = 2 + (this.monster.defensive.stab > this.monster.defensive.crush ? 1 : 0) + (this.monster.defensive.slash > this.monster.defensive.crush ? 1 : 0);
			for (let i = 1; i < rerolls; i++) dist = dist.transform(linearMaxTransformer(max), { transformInaccurate: false });
		}
		if (this.isUsingMeleeStyle() && this.wearing("Crimson kisten") && this.opts.usingSpecialAttack) {
			const effectDist = new HitDistribution([]);
			effectDist.addHit(new WeightedHit((1 - acc) ** 4, [Hitsplat.INACCURATE]));
			for (let i = 0; i < 4; i++) {
				const chanceThisProc = binomal(acc, i + 1, 4);
				const effectMin = Math.trunc(max * (70 + i * 20) / 100);
				const effectMax = Math.trunc(max * (110 + i * 20) / 100);
				if (i === 0) this.track("Min hit spec", effectMin, `${max} * 70 / 100 = ${effectMin}`);
				if (i === 3) this.track("Max hit spec", effectMax, `${max} * 170 / 100 = ${effectMax}`);
				effectDist.addHits(HitDistribution.linear(1, effectMin, effectMax).scaleProbability(chanceThisProc).hits);
			}
			dist = new AttackDistribution([effectDist]);
		}
		if (this.isUsingMeleeStyle() && this.wearing("Gadderhammer") && mattrs.includes("shade")) dist = new AttackDistribution([new HitDistribution([...standardHitDist.scaleProbability(.95).scaleDamage(5, 4).hits, ...standardHitDist.scaleProbability(.05).scaleDamage(2).hits])]);
		if (style === "ranged" && this.wearing("Dark bow")) {
			dist = new AttackDistribution([standardHitDist, standardHitDist]);
			if (this.opts.usingSpecialAttack) dist = dist.transform(flatLimitTransformer(48, min));
		}
		let accurateZeroApplicable = true;
		if (this.opts.usingSpecialAttack) {
			if (this.wearing("Dragon claws")) {
				accurateZeroApplicable = false;
				dist = dClawDist(acc, max);
			} else if (this.wearing(["Bone claws", "Burning claws"])) {
				accurateZeroApplicable = false;
				dist = burningClawSpec(acc, max);
			}
		}
		if (this.opts.usingSpecialAttack && this.wearing(["Dragon halberd", "Crystal halberd"]) && this.monster.size > 1) {
			const secondHitAttackRoll = Math.trunc(this.getMaxAttackRoll() * 3 / 4);
			const secondHitAcc = this.noInitSubCalc(this.player, this.monster, { overrides: { attackRoll: secondHitAttackRoll } }).getHitChance();
			dist = new AttackDistribution([standardHitDist, HitDistribution.linear(secondHitAcc, min, max)]);
		}
		if (this.opts.usingSpecialAttack) {
			let hitCount = 1;
			if (this.wearing([
				"Dragon dagger",
				"Dragon knife",
				"Rosewood blowpipe"
			]) || this.isWearingMsb()) hitCount = 2;
			else if (this.wearing("Webweaver bow")) hitCount = 4;
			if (hitCount !== 1) dist = new AttackDistribution(Array(hitCount).fill(standardHitDist));
		}
		if (this.opts.usingSpecialAttack && this.wearing("Abyssal dagger")) {
			const secondHit = HitDistribution.linear(1, min, max);
			dist = dist.transform((h) => new HitDistribution([new WeightedHit(1, [h])]).zip(secondHit), { transformInaccurate: false });
		}
		if (this.opts.usingSpecialAttack && this.wearing("Saradomin sword")) {
			const magicHit = HitDistribution.linear(1, 1, 16);
			dist = dist.transform((h) => {
				if (h.accurate && !IMMUNE_TO_MAGIC_DAMAGE_NPC_IDS.includes(this.monster.id)) return new HitDistribution([new WeightedHit(1, [h])]).zip(magicHit);
				return new HitDistribution([new WeightedHit(1, [h, Hitsplat.INACCURATE])]);
			});
		}
		if (this.opts.usingSpecialAttack && this.wearing("Granite hammer")) dist = dist.transform(flatAddTransformer(5), { transformInaccurate: true });
		this.opts.usingSpecialAttack && this.wearing("Purging staff");
		if (this.isUsingMeleeStyle() && this.isWearingVeracs()) dist = new AttackDistribution([new HitDistribution([...standardHitDist.scaleProbability(.75).hits, ...HitDistribution.linear(1, 1, max + 1).scaleProbability(.25).hits])]);
		if (style === "ranged" && this.isWearingKarils()) dist = dist.transform((h) => new HitDistribution([new WeightedHit(.75, [h]), new WeightedHit(.25, [h, new Hitsplat(Math.trunc(h.damage / 2))])]), { transformInaccurate: false });
		if (this.monster.name === "Acidic Araxyte" || this.monster.name === "Mirrorback Araxyte") {
			if (this.player.equipment.weapon?.name === "Noxious halberd") return new AttackDistribution([HitDistribution.single(1, [new Hitsplat(max)])]);
			if (style === "ranged" && getHighestOffensiveStyle(this.player.offensive) === "ranged" && (this.wearing(["Heavy ballista", "Light ballista"]) || this.player.equipment.weapon?.category === "Crossbow")) return new AttackDistribution([HitDistribution.single(1, [new Hitsplat(max)])]);
			if (style === "crush" && getHighestOffensiveStyle(this.player.offensive) === "crush") return new AttackDistribution([HitDistribution.single(1, [new Hitsplat(max)])]);
		}
		if (this.isUsingMeleeStyle() && this.isWearingScythe()) {
			const hits = [];
			for (let i = 0; i < Math.min(Math.max(this.monster.size, 1), 3); i++) {
				const splatMax = Math.trunc(max / 2 ** i);
				const splatAcc = i === 0 ? acc : baseAccuracy;
				let splatDist = HitDistribution.linear(splatAcc, min, Math.max(min, splatMax));
				if (isMaggotKingMeleePunish && i === 0) splatDist = splatDist.scaleDamage(150, 100);
				hits.push(splatDist);
			}
			dist = new AttackDistribution(hits);
		}
		if (this.isUsingMeleeStyle() && this.wearing("Dual macuahuitl")) {
			const firstMax = Math.trunc(max / 2);
			const secondMax = max - firstMax;
			let firstHit = new AttackDistribution([HitDistribution.linear(acc, min, Math.max(min, firstMax))]);
			if (isMaggotKingMeleePunish) firstHit = firstHit.scaleDamage(150, 100);
			if (MAD_ANGEL_IDS.includes(this.monster.id) && this.monster.inputs.phase === "Sword Cleave") {
				const minimum = this.trackFactor("Min hit mad angel", firstMax, [1, 2]);
				firstHit = firstHit.firstHitMinimum(minimum);
			}
			const secondHit = HitDistribution.linear(baseAccuracy, min, Math.max(min, secondMax));
			const independentAccuracy = this.opts.usingSpecialAttack && this.isWearingBloodMoonSet();
			dist = firstHit.transform((h) => {
				if (h.accurate || independentAccuracy) return new HitDistribution([new WeightedHit(1, [h])]).zip(secondHit);
				return new HitDistribution([new WeightedHit(1, [h, Hitsplat.INACCURATE])]);
			});
		}
		if (this.isUsingMeleeStyle() && this.isWearingTwoHitWeapon()) {
			const firstMax = Math.trunc(max / 2);
			const secondMax = max - firstMax;
			let firstDist = HitDistribution.linear(acc, min, Math.max(min, firstMax));
			if (isMaggotKingMeleePunish) firstDist = firstDist.scaleDamage(150, 100);
			dist = new AttackDistribution([firstDist, HitDistribution.linear(baseAccuracy, min, Math.max(min, secondMax))]);
		}
		if (this.isUsingMeleeStyle() && this.isWearingKeris() && mattrs.includes("kalphite")) dist = new AttackDistribution([new HitDistribution([...standardHitDist.scaleProbability(50 / 51).hits, ...standardHitDist.scaleProbability(1 / 51).scaleDamage(3).hits])]);
		if (this.isUsingMeleeStyle() && GUARDIAN_IDS.includes(this.monster.id) && this.player.equipment.weapon?.category === "Pickaxe") {
			const pickBonus = {
				"Bronze pickaxe": 1,
				"Iron pickaxe": 1,
				"Steel pickaxe": 6,
				"Black pickaxe": 11,
				"Mithril pickaxe": 21,
				"Adamant pickaxe": 31,
				"Rune pickaxe": 41,
				"Gilded pickaxe": 41
			}[this.player.equipment.weapon.name] || 61;
			const factor = 50 + this.player.skills.mining + pickBonus;
			const divisor = 150;
			this.track("Guardians hit multiplier", factor / divisor);
			dist = dist.transform(multiplyTransformer(factor, divisor));
		}
		if (this.wearing(["Sanguinesti staff", "Holy sanguinesti staff"])) dist = dist.transform((h) => new HitDistribution([new WeightedHit(.8, [h]), new WeightedHit(.2, [new Hitsplat(h.damage + 8, h.accurate)])]), { transformInaccurate: false });
		if (this.player.buffs.markOfDarknessSpell && this.player.spell?.name.includes("Demonbane") && mattrs.includes("demon")) {
			const demonbaneFactor = this.wearing("Purging staff") ? 50 : 25;
			dist = dist.transform((h) => HitDistribution.single(1, [new Hitsplat(h.damage + Math.trunc(Math.trunc(h.damage * demonbaneFactor / 100) * this.demonbaneVulnerability() / 100), h.accurate)]));
		}
		if (this.player.style.type === "magic" && this.isWearingAhrims()) dist = dist.transform((h) => new HitDistribution([new WeightedHit(.75, [h]), new WeightedHit(.25, [new Hitsplat(Math.trunc(h.damage * 13 / 10), h.accurate)])]));
		if (this.tdUnshieldedBonusApplies()) {
			const bonusDmg = Math.max(0, this.getAttackSpeed() ** 2 - 16);
			dist = dist.transform(flatAddTransformer(bonusDmg), { transformInaccurate: false });
		}
		if (this.isUsingMeleeStyle() && this.isWearingDharok()) {
			const newMax = this.player.skills.hp;
			const curr = this.player.skills.hp + this.player.boosts.hp;
			dist = dist.scaleDamage(1e4 + (newMax - curr) * newMax, 1e4);
		}
		if (this.isUsingMeleeStyle() && this.isWearingBerserkerNecklace() && this.isWearingTzhaarWeapon()) dist = dist.scaleDamage(6, 5);
		if (isMaggotKingMeleePunish && !isMultiHitMeleeWeapon) dist = dist.scaleDamage(150, 100);
		if (isVampyre(mattrs)) {
			const efaritay = this.wearing("Efaritay's aid");
			const doEfaritay = (d) => efaritay ? d.scaleDamage(11, 10) : d;
			if (this.wearing([
				"Blisterwood flail",
				"Hallowed flail",
				"Blisterwood stake"
			])) {
				dist = doEfaritay(dist);
				dist = dist.scaleDamage(125, 100);
			} else if (this.wearing("Sunspear")) {
				dist = doEfaritay(dist);
				dist = dist.scaleDamage(150, 100);
			} else if (this.wearing("Blisterwood sickle")) {
				dist = doEfaritay(dist);
				dist = dist.scaleDamage(23, 20);
			} else if (this.wearing("Ivandis flail")) {
				dist = doEfaritay(dist);
				dist = dist.scaleDamage(6, 5);
			} else if (this.wearing("Rod of Ivandis") && !mattrs.includes("vampyre3")) {
				dist = doEfaritay(dist);
				dist = dist.scaleDamage(11, 10);
			} else if (this.isWearingSilverWeapon() && mattrs.includes("vampyre1")) {
				dist = doEfaritay(dist);
				dist = dist.scaleDamage(11, 10);
			}
		}
		const boltContext = {
			maxHit: max,
			rangedLvl: this.player.skills.ranged + this.player.boosts.ranged,
			zcb: this.wearing("Zaryte crossbow"),
			spec: this.opts.usingSpecialAttack,
			kandarinDiary: this.player.buffs.kandarinDiary,
			ascensions: this.wearing("Ascension crossbows"),
			monster: this.monster
		};
		if (this.player.style.type === "ranged" && this.player.equipment.weapon?.category === "Crossbow") {
			if (this.wearing(["Opal bolts (e)", "Opal dragon bolts (e)"])) dist = dist.transform(opalBolts(boltContext));
			else if (this.wearing(["Pearl bolts (e)", "Pearl dragon bolts (e)"])) dist = dist.transform(pearlBolts(boltContext));
			else if (this.wearing([
				"Diamond bolts (e)",
				"Diamond dragon bolts (e)",
				"Diamond ascension bolts (e)"
			])) dist = dist.transform(diamondBolts(boltContext));
			else if (this.wearing(["Dragonstone bolts (e)", "Dragonstone dragon bolts (e)"])) dist = dist.transform(dragonstoneBolts(boltContext));
			else if (this.wearing([
				"Onyx bolts (e)",
				"Onyx dragon bolts (e)",
				"Onyx ascension bolts (e)"
			]) && !mattrs.includes("undead")) dist = dist.transform(onyxBolts(boltContext));
		}
		if (this.player.spell && this.player.spell.max_hit === 0) accurateZeroApplicable = false;
		if (this.player.style.type === "ranged" && this.player.equipment.ammo?.name.includes("Seeking") && ammoApplicability(this.player.equipment.weapon?.id, this.player.equipment.ammo?.id) === 0) dist = dist.transform((h) => HitDistribution.single(1, [new Hitsplat(Math.max(h.damage, 3), h.accurate)]), { transformInaccurate: false });
		if (accurateZeroApplicable) dist = dist.transform((h) => HitDistribution.single(1, [new Hitsplat(Math.max(h.damage, 1))]), { transformInaccurate: false });
		if (this.player.style.type === "magic" && this.player.spell?.spellbook === "standard") {
			const twinflameCompat = [
				"Bolt",
				"Blast",
				"Wave"
			].some((spellClass) => this.player.spell?.name.includes(spellClass) ?? false);
			if (this.wearing("Twinflame staff") && twinflameCompat) dist = dist.transform((h) => HitDistribution.single(1, [new Hitsplat(h.damage), new Hitsplat(Math.trunc(h.damage * 4 / 10))]));
		}
		if (this.monster.name === "Corporeal Beast" && !this.isWearingCorpbaneWeapon()) dist = dist.transform(divisionTransformer(2));
		if (this.player.style.type === "ranged" && this.player.equipment.weapon?.category === "Crossbow") {
			const currentHp = this.player.skills.hp + this.player.boosts.hp;
			if (this.wearing(["Ruby bolts (e)", "Ruby dragon bolts (e)"]) && currentHp >= 10) dist = dist.transform(rubyBolts(boltContext));
		}
		if (this.player.style.type === "magic" && this.wearing("Brimstone ring") && !this.opts.overrides.defenceRoll) {
			const effectChance = .25;
			const effectDef = this.trackFactor("NPC defence brimstone ring", this.getNPCDefenceRoll(), [9, 10]);
			const effectDist = this.noInitSubCalc(this.player, this.monster, {
				loadoutName: `${this.opts.loadoutName}/brimstone`,
				overrides: { defenceRoll: effectDef }
			}).getAttackerDist();
			const zippedDists = [];
			for (let i = 0; i < dist.dists.length; i++) zippedDists.push(new HitDistribution([...dist.dists[i].scaleProbability(.75).hits, ...effectDist.dists[i].scaleProbability(effectChance).hits]));
			dist = new AttackDistribution(zippedDists).flatten();
		}
		if (this.player.style.type === "magic" && ALWAYS_MAX_HIT_MONSTERS.magic.includes(this.monster.id) || this.isUsingMeleeStyle() && ALWAYS_MAX_HIT_MONSTERS.melee.includes(this.monster.id) || this.player.style.type === "ranged" && ALWAYS_MAX_HIT_MONSTERS.ranged.includes(this.monster.id)) {
			if (YAMA_VOID_FLARE_IDS.includes(this.monster.id) && this.player.buffs.markOfDarknessSpell && this.player.spell?.name.includes("Demonbane")) {
				const demonbaneFactor = this.wearing("Purging staff") ? 50 : 25;
				return new AttackDistribution([HitDistribution.single(1, [new Hitsplat(max + Math.trunc(Math.trunc(max * demonbaneFactor / 100) * this.demonbaneVulnerability() / 100))])]);
			}
			if (this.wearing(["Sanguinesti staff", "Holy sanguinesti staff"])) return new AttackDistribution([new HitDistribution([new WeightedHit(.8, [new Hitsplat(dist.getMax() - 8)]), new WeightedHit(.2, [new Hitsplat(dist.getMax())])])]);
			return new AttackDistribution([HitDistribution.single(1, [new Hitsplat(dist.getMax())])]);
		}
		return dist;
	}
	npcTransformCache = {};
	applyNpcTransforms(styleType) {
		const cached = this.npcTransformCache[styleType];
		if (cached) return cached;
		if (this.isImmune(styleType)) {
			this.npcTransformCache[styleType] = () => HitDistribution.single(1, [Hitsplat.INACCURATE]);
			return this.npcTransformCache[styleType];
		}
		const mattrs = this.monster.attributes;
		const relevantEffects = [];
		if (this.monster.name === "Zulrah") relevantEffects.push([cappedRerollTransformer(50, 5, 45)]);
		if (this.monster.name === "Fragment of Seren") relevantEffects.push([linearMinTransformer(2, 22)]);
		if (["Kraken", "Cave kraken"].includes(this.monster.name) && styleType === "ranged") relevantEffects.push([divisionTransformer(7, 1)]);
		if (VERZIK_P1_IDS.includes(this.monster.id) && !this.wearing("Dawnbringer")) {
			const limit = this.isUsingMeleeStyle() ? 10 : 3;
			relevantEffects.push([linearMinTransformer(limit)]);
		}
		if (TEKTON_IDS.includes(this.monster.id) && styleType === "magic") relevantEffects.push([divisionTransformer(5, 1)]);
		if (GLOWING_CRYSTAL_IDS.includes(this.monster.id) && styleType === "magic") relevantEffects.push([divisionTransformer(3)]);
		if ((OLM_MELEE_HAND_IDS.includes(this.monster.id) || OLM_HEAD_IDS.includes(this.monster.id)) && styleType === "magic") relevantEffects.push([divisionTransformer(3)]);
		if ((OLM_MAGE_HAND_IDS.includes(this.monster.id) || OLM_MELEE_HAND_IDS.includes(this.monster.id)) && styleType === "ranged") relevantEffects.push([divisionTransformer(3)]);
		if (ICE_DEMON_IDS.includes(this.monster.id) && this.getSpellement() !== "fire" && !this.isUsingDemonbane()) relevantEffects.push([divisionTransformer(3)]);
		if (this.monster.name === "Slagilith" && this.player.equipment.weapon?.category !== "Pickaxe") relevantEffects.push([divisionTransformer(3)]);
		if (NIGHTMARE_TOTEM_IDS.includes(this.monster.id) && styleType === "magic") relevantEffects.push([multiplyTransformer(2)]);
		if ([
			"Slash Bash",
			"Zogre",
			"Skogre"
		].includes(this.monster.name)) {
			if (this.player.spell?.name === "Crumble Undead") relevantEffects.push([divisionTransformer(2)]);
			else if (this.player.style.type !== "ranged" || !this.player.equipment.ammo?.name.includes(" brutal") || this.player.equipment.weapon?.name !== "Comp ogre bow") relevantEffects.push([divisionTransformer(4)]);
		}
		if (BA_ATTACKER_MONSTERS.includes(this.monster.id) && this.player.buffs.baAttackerLevel !== 0) relevantEffects.push([flatAddTransformer(this.player.buffs.baAttackerLevel), { transformInaccurate: true }]);
		if (this.monster.name === "Tormented Demon") {
			if (this.monster.inputs.phase !== "Unshielded" && !this.isUsingDemonbane() && !this.isUsingAbyssal()) relevantEffects.push([multiplyTransformer(4, 5, 1)]);
		}
		if (mattrs.includes("vampyre2") && !this.wearingVampyrebane("vampyre2")) {
			if (this.wearing("Efaritay's aid")) relevantEffects.push([divisionTransformer(2)]);
			else if (this.isWearingSilverWeapon()) relevantEffects.push([flatLimitTransformer(10)]);
		}
		if (HUEYCOATL_TAIL_IDS.includes(this.monster.id)) {
			const crush = styleType === "crush" && this.player.offensive.crush > this.player.offensive.slash && this.player.offensive.crush > this.player.offensive.stab;
			const earth = this.getSpellement() === "earth";
			relevantEffects.push([linearMinTransformer(crush || earth ? 9 : 4)]);
			if (crush) relevantEffects.push([(h) => {
				if (h.damage > 0) return HitDistribution.single(1, [h]);
				return HitDistribution.single(1, [new Hitsplat(1)]);
			}]);
		}
		if (HUEYCOATL_PHASE_IDS.includes(this.monster.id) && this.monster.inputs.phase === "With Pillar") relevantEffects.push([multiplyTransformer(13, 10)]);
		if (ABYSSAL_SIRE_TRANSITION_IDS.includes(this.monster.id) && this.monster.inputs.phase === "Transition") relevantEffects.push([divisionTransformer(2)]);
		if (OCELLUS_P3_IDS.includes(this.monster.id) && this.monster.inputs.phase?.startsWith("Phase 4 Explosions")) {
			const factor = 2 / this.getAttackSpeed();
			relevantEffects.push([(h) => {
				const newDamage = Math.trunc(factor * h.damage);
				return new HitDistribution([new WeightedHit(.5, [new Hitsplat(Math.max(0, newDamage))]), new WeightedHit(.5, [new Hitsplat(Math.max(0, newDamage + 1))])]);
			}, { transformInaccurate: false }]);
		}
		const flatArmour = this.monster.defensive.flat_armour;
		if (flatArmour && styleType !== "magic") relevantEffects.push([flatAddTransformer(-flatArmour), { transformInaccurate: false }]);
		const magicResistance = this.monster.defensive.magic_resistance;
		if (magicResistance && styleType === "magic") relevantEffects.push([flatAddTransformer(-magicResistance), { transformInaccurate: false }]);
		const transformer = (hitsplat) => {
			let dist = HitDistribution.single(1, [hitsplat]);
			for (const t of relevantEffects) dist = dist.wideTransform(t[0], t.length > 1 ? t[1] : DEFAULT_TRANSFORM_OPTS);
			return dist.flatten();
		};
		this.npcTransformCache[styleType] = transformer;
		return transformer;
	}
	isImmune(styleType) {
		const monsterId = this.monster.id;
		const mattrs = this.monster.attributes;
		if (IMMUNE_TO_MAGIC_DAMAGE_NPC_IDS.includes(monsterId) && styleType === "magic") return true;
		if (IMMUNE_TO_RANGED_DAMAGE_NPC_IDS.includes(monsterId) && styleType === "ranged") return true;
		if (IMMUNE_TO_MELEE_DAMAGE_NPC_IDS.includes(monsterId) && this.isUsingMeleeStyle()) {
			if (ZULRAH_IDS.includes(monsterId) && this.player.equipment.weapon?.category === "Polearm") return false;
			return true;
		}
		if (mattrs.includes("flying") && this.isUsingMeleeStyle()) {
			if (VESPULA_IDS.includes(this.monster.id)) return true;
			if (this.player.equipment.weapon?.category === "Polearm" || this.player.equipment.weapon?.category === "Salamander") return false;
			return true;
		}
		if (IMMUNE_TO_NON_SALAMANDER_MELEE_DAMAGE_NPC_IDS.includes(monsterId) && this.isUsingMeleeStyle() && this.player.equipment.weapon?.category !== "Salamander") return true;
		if (mattrs.includes("vampyre3") && !this.wearingVampyrebane("vampyre3")) return true;
		if (mattrs.includes("vampyre2") && !this.wearingVampyrebane("vampyre2") && !this.wearing("Efaritay's aid") && !this.isWearingSilverWeapon()) return true;
		if (GUARDIAN_IDS.includes(monsterId) && (!this.isUsingMeleeStyle() || this.player.equipment.weapon?.category !== "Pickaxe")) return true;
		if (mattrs.includes("leafy") && !this.isWearingLeafBladedWeapon()) return true;
		if (DOOM_OF_MOKHAIOTL_IDS.includes(monsterId) && this.monster.inputs.phase === "Shielded" && !this.isUsingDemonbane()) return true;
		if (!mattrs.includes("rat") && this.isWearingRatBoneWeapon()) return true;
		if (this.monster.name === "Fire Warrior of Lesarkus" && (styleType !== "ranged" || this.player.equipment.ammo?.name !== "Ice arrows")) return true;
		if (this.monster.name === "Fareed") {
			if (styleType === "magic" && this.getSpellement() !== "water" || styleType === "ranged" && !this.player.equipment.ammo?.name?.includes("arrow")) return true;
		}
		if (ECLIPSE_MOON_IDS.includes(this.monster.id) && this.monster.version === "Clone" && !this.isUsingMeleeStyle()) return true;
		if (TANGLEFOOT_IDS.includes(this.monster.id) && !(this.wearing(["Magic secateurs", "Magic secateurs (nz)"]) && this.isUsingMeleeStyle())) return true;
		return false;
	}
	/**
	* Returns the player's attack speed.
	*/
	getAttackSpeed() {
		return this.player.attackSpeed ?? calculateAttackSpeed(this.player, this.monster);
	}
	getExpectedAttackSpeed() {
		if (OCELLUS_P3_IDS.includes(this.monster.id) && this.monster.inputs.phase === "Phase 4 Explosions - With Speed-Up") return 2;
		if (this.isWearingBloodMoonSet()) {
			const acc = this.getHitChance();
			const procChance = this.opts.usingSpecialAttack ? 1 - (1 - acc) ** 2 : acc / 3 + acc * acc * 2 / 9;
			return this.getAttackSpeed() - procChance;
		}
		if (this.tdUnshieldedBonusApplies()) return this.getAttackSpeed() - 1;
		if (this.opts.usingSpecialAttack && this.wearing("Eye of Ayak")) return 5;
		return this.getAttackSpeed();
	}
	/**
	* Returns the expected damage per tick, based on the player's attack speed.
	*/
	getDpt() {
		return this.getExpectedDamage() / this.getExpectedAttackSpeed();
	}
	/**
	* Returns the damage-per-second calculation, which is the damage-per-tick divided by the number of seconds per tick.
	*/
	getDps() {
		return this.getDpt() / SECONDS_PER_TICK;
	}
	/**
	* Returns the amount of time (in ticks) that the user can maintain their prayers before running out of prayer points.
	* Does not account for flicking or toggling prayers.
	*/
	getPrayerTicks() {
		const drain = sum(this.player.prayers, (p) => PrayerMap[p].drainRate);
		if (drain === 0) return 1e400;
		const drainResistance = 2 * this.player.bonuses.prayer + 60;
		const totalPrayerUnits = this.player.skills.prayer * drainResistance;
		return Math.ceil(totalPrayerUnits / drain);
	}
	/**
	* Returns the amount of time (in seconds) that the user can maintain their prayers before running out of prayer points.
	* Does not account for flicking or toggling prayers.
	*/
	getPrayerDuration() {
		return this.getPrayerTicks() * SECONDS_PER_TICK;
	}
	/**
	* Returns the average hits-to-kill calculation.
	*/
	getHtk() {
		const dist = this.getDistribution();
		const hist = dist.asHistogram();
		if (hist === void 0 || hist[0] === void 0 || hist[0].value === void 0) throw Error("empty hist1");
		const startHp = this.monster.inputs.monsterCurrentHp;
		const max = Math.min(startHp, dist.getMax());
		if (max === 0) return 0;
		const htk = new Float64Array(startHp + 1);
		for (let hp = 1; hp <= startHp; hp++) {
			let val = 1;
			for (let hit = 1; hit <= Math.min(hp, max); hit++) {
				const p = hist[hit];
				if (p) val += p.value * htk[hp - hit];
			}
			htk[hp] = val / (1 - hist[0].value);
		}
		return htk[startHp];
	}
	/**
	* Returns the average time-to-kill (in seconds) calculation.
	*/
	getTtk() {
		return this.getHtk() * this.getExpectedAttackSpeed() * SECONDS_PER_TICK;
	}
	getSpecDps() {
		if (this.wearing("Soulreaper axe")) {
			const ticksPerSpec = this.getAttackSpeed() * this.player.buffs.soulreaperStacks;
			return this.getDps() * this.getExpectedAttackSpeed() / ticksPerSpec;
		}
		const specCost = this.getSpecCost();
		if (!specCost) {
			console.warn(`Expected spec cost for weapon [${this.player.equipment.weapon?.name}] but was not provided`);
			return 0;
		}
		const ticksPerSpec = specCost * ((this.wearing("Lightbearer") ? 25 : 50) / 10);
		return this.getDps() * this.getExpectedAttackSpeed() / ticksPerSpec;
	}
	getWeaponDelayProvider() {
		const baseSpeed = this.getAttackSpeed();
		if (this.isWearingBloodMoonSet()) return (wh) => {
			if (this.opts.usingSpecialAttack && wh.hitsplats.some((s) => s.accurate)) return [[1, baseSpeed - 1]];
			let chanceNoEffect = 1;
			for (const splat of wh.hitsplats) if (splat.accurate) chanceNoEffect *= .67;
			else break;
			return [[1 - chanceNoEffect, baseSpeed - 1], [chanceNoEffect, baseSpeed]];
		};
		return () => [[1, baseSpeed]];
	}
	/**
	* Returns a distribution of times-to-kill (in ticks) to probabilities.
	* Because the result will not be densely populated (unless attack speed is 1),
	* it is an object where keys are tick counts and values are probabilities.
	*/
	getTtkDistribution() {
		if (this.getDistribution().getExpectedDamage() === 0) return /* @__PURE__ */ new Map();
		const speed = this.getAttackSpeed();
		const iterMax = TTK_DIST_MAX_ITER_ROUNDS * speed;
		const playerDist = this.getDistribution().singleHitsplat.withProbabilisticDelays(this.getWeaponDelayProvider());
		const dists = [playerDist];
		const attackOnTick = dists.map(() => new Float64Array(iterMax + 1));
		attackOnTick.forEach((arr) => {
			arr[1] = 1;
		});
		const h = iterMax + 20;
		const w = this.monster.skills.hp + 1;
		const tickHpsRoot = new Float64Array(h * w);
		const tickHps = range(0, h).map((i) => tickHpsRoot.subarray(w * i, w * (i + 1)));
		tickHps[1][this.monster.inputs.monsterCurrentHp || this.monster.skills.hp] = 1;
		const ttks = /* @__PURE__ */ new Map();
		let epsilon = 1;
		const recalcDistOnHp = this.distIsCurrentHpDependent(this.player, this.monster);
		const hpHitDists = new Array(this.monster.skills.hp + 1);
		hpHitDists[this.monster.skills.hp] = playerDist;
		if (recalcDistOnHp) for (let hp = 0; hp <= this.monster.skills.hp; hp++) hpHitDists[hp] = this.distAtHp(playerDist, hp);
		for (let tick = 1; tick <= iterMax && epsilon >= 1e-4; tick++) for (let distIx = 0; distIx < dists.length; distIx++) {
			if (attackOnTick[distIx][tick] === 0) continue;
			const dist = dists[distIx];
			const hps = tickHps[tick];
			for (const [hp, hpProb] of hps.entries()) {
				const currDist = recalcDistOnHp ? hpHitDists[hp] : dist;
				if (hpProb === 0) continue;
				for (const [wh, delay] of currDist) {
					const dmgProb = wh.probability;
					const dmg = wh.getSum();
					const chanceOfAction = dmgProb * hpProb;
					if (chanceOfAction === 0) continue;
					const newHp = hp - dmg;
					if (newHp <= 0) {
						ttks.set(tick, (ttks.get(tick) || 0) + chanceOfAction);
						epsilon -= chanceOfAction;
					} else {
						tickHps[tick + delay][newHp] += chanceOfAction;
						attackOnTick[distIx][tick + delay] += chanceOfAction;
					}
				}
			}
		}
		return ttks;
	}
	distAtHp(baseDist, hp) {
		if (this.opts.disableMonsterScaling) return baseDist;
		if (!this.distIsCurrentHpDependent(this.player, this.monster) || hp === this.monster.inputs.monsterCurrentHp) return baseDist;
		if (this.player.style.type === "ranged" && this.player.equipment.weapon?.category === "Crossbow" && ["Ruby bolts (e)", "Ruby dragon bolts (e)"].includes(this.player.equipment.ammo?.name || "") && this.monster.inputs.monsterCurrentHp >= 500 && hp >= 500) return baseDist;
		if (this.wearing("Keris partisan of the sun") && TOMBS_OF_AMASCUT_MONSTER_IDS.includes(this.monster.id) && hp >= Math.trunc(this.monster.skills.hp / 4)) return baseDist;
		return this.noInitSubCalc(this.player, scaleMonsterHpOnly({
			...this.baseMonster,
			inputs: {
				...this.baseMonster.inputs,
				monsterCurrentHp: hp
			}
		})).getDistribution().zipped.withProbabilisticDelays(this.getWeaponDelayProvider());
	}
	noInitSubCalc(p, m, opts = {}) {
		const subCalc = new PlayerVsNPCCalc(p, m, {
			...this.opts,
			...opts,
			noInit: true
		});
		subCalc.baseMonster = this.baseMonster;
		subCalc.allEquippedItems = this.allEquippedItems;
		return subCalc;
	}
	/**
	* @param weaponDemonbane as a percent out of 100
	*/
	demonbaneFactor(weaponDemonbane) {
		const vulnerability = this.monster.inputs.demonbaneVulnerability ?? 100;
		return [this.trackFactor("Demonbane factor", weaponDemonbane, [vulnerability, 100]), 100];
	}
	distIsCurrentHpDependent(loadout, monster) {
		if (monster.name === "Vardorvis") return true;
		if (this.player.style.type === "ranged" && loadout.equipment.weapon?.category === "Crossbow" && this.wearing(["Ruby bolts (e)", "Ruby dragon bolts (e)"])) return true;
		if (this.wearing("Keris partisan of the sun") && TOMBS_OF_AMASCUT_MONSTER_IDS.includes(monster.id)) return true;
		return false;
	}
	static tbowScaling = (current, magic, accuracyMode) => {
		const factor = accuracyMode ? 10 : 14;
		const base = accuracyMode ? 140 : 250;
		const clamp = accuracyMode ? 140 : 250;
		const t2 = Math.trunc((3 * magic - factor) / 100);
		const t3 = Math.trunc((Math.trunc(3 * magic / 10) - 10 * factor) ** 2 / 100);
		const bonus = Math.max(0, Math.min(clamp, base + t2 - t3));
		return Math.trunc(current * bonus / 100);
	};
	getSpecCost() {
		const weaponName = this.player.equipment.weapon?.name;
		if (!weaponName) return;
		return WEAPON_SPEC_COSTS[weaponName];
	}
	isSpecSupported() {
		const weaponName = this.player.equipment.weapon?.name;
		if (!weaponName) return 3;
		if (this.wearing("Dual macuahuitl") && !this.isWearingBloodMoonSet()) return 3;
		if (this.wearing("Soulreaper axe")) return this.player.buffs.soulreaperStacks === 0 ? 3 : 0;
		if (this.wearing("Brine sabre")) return UNDERWATER_MONSTERS.includes(this.monster.id) ? 0 : 3;
		if (PARTIALLY_IMPLEMENTED_SPECS.includes(weaponName)) return 1;
		if (this.getSpecCost() !== void 0) return 0;
		if (UNIMPLEMENTED_SPECS.includes(weaponName)) return 2;
		return 3;
	}
	getSpecCalc() {
		switch (this.isSpecSupported()) {
			case 0:
			case 1: return new PlayerVsNPCCalc(this.player, this.baseMonster, {
				...this.opts,
				loadoutName: `${this.opts.loadoutName}/spec`,
				usingSpecialAttack: true
			});
			default: return null;
		}
	}
	applyP2WardensDamageModifier([, max]) {
		const reducedNpcDefence = Math.trunc(this.getNPCDefenceRoll() / 3);
		const accuracyDelta = this.track("Wardens accuracy delta", Math.max(this.getMaxAttackRoll() - reducedNpcDefence, 0));
		const modifier = this.track("Wardens damage modifier", Math.max(Math.min(iLerp(15, 40, 0, 42e3, accuracyDelta), 40), 15));
		return [this.track("Min hit wardens", Math.trunc(max * modifier / 100)), this.track("Max hit wardens", Math.trunc(max * (modifier + 20) / 100))];
	}
	isSunspearFinisher() {
		const [, max] = this.getMinAndMax();
		return this.wearing("Sunspear") && this.opts.usingSpecialAttack && this.monster.inputs.monsterCurrentHp <= Math.trunc(max * 7 / 10) + 1;
	}
	getGlyphicAttenuationFactor() {
		const prayerBonus = this.player.bonuses.prayer;
		let bonus = Math.floor(.85 * prayerBonus);
		if (prayerBonus >= 20) bonus += 7;
		if (prayerBonus >= 30) bonus += 10;
		if (prayerBonus >= 40) bonus += 15;
		if (prayerBonus >= 50) bonus += 15;
		return [100 + bonus, 100];
	}
	getMonsterWeakness() {
		const spellement = this.getSpellement();
		const baseWeakness = this.monster.weakness;
		if (!spellement) return null;
		const usingRightSpell = baseWeakness?.element === spellement;
		return {
			element: spellement,
			severity: baseWeakness && usingRightSpell ? baseWeakness.severity : 0
		};
	}
	leaguesWaterHpBonus() {
		const maxHp = this.player.skills.hp;
		const currentHp = this.player.skills.hp + this.player.boosts.hp;
		return multiplyTransformer(100 + Math.trunc(20 * currentHp / maxHp), 100);
	}
};
// \0monsters.json
var _monsters_default = [
	{
		"id": 13599,
		"name": "Tormented Demon",
		"version": "1",
		"image": "Tormented Demon (1).png",
		"level": 450,
		"speed": 6,
		"style": ["All"],
		"size": 3,
		"max_hit": "<div class=\"plainlist \" >\n*31 (auto)\n*45 (special)\n</div>",
		"skills": {
			"atk": 255,
			"def": 150,
			"hp": 600,
			"magic": 255,
			"ranged": 255,
			"str": 255
		},
		"offensive": {
			"atk": 400,
			"magic": 300,
			"magic_str": 5,
			"ranged": 300,
			"ranged_str": 5,
			"str": 10
		},
		"defensive": {
			"flat_armour": 0,
			"crush": 68,
			"magic": 5,
			"heavy": 90,
			"standard": 150,
			"light": 140,
			"slash": 175,
			"stab": 75
		},
		"attributes": ["demon"],
		"immunities": { "burn": null },
		"is_slayer_monster": true,
		"weakness": {
			"element": "water",
			"severity": 30
		}
	},
	{
		"id": 13600,
		"name": "Tormented Demon",
		"version": "2",
		"image": "Tormented Demon (2).png",
		"level": 450,
		"speed": 6,
		"style": ["All"],
		"size": 3,
		"max_hit": "<div class=\"plainlist \" >\n*31 (auto)\n*45 (special)\n</div>",
		"skills": {
			"atk": 255,
			"def": 150,
			"hp": 600,
			"magic": 255,
			"ranged": 255,
			"str": 255
		},
		"offensive": {
			"atk": 400,
			"magic": 300,
			"magic_str": 5,
			"ranged": 300,
			"ranged_str": 5,
			"str": 10
		},
		"defensive": {
			"flat_armour": 0,
			"crush": 68,
			"magic": 5,
			"heavy": 90,
			"standard": 150,
			"light": 140,
			"slash": 175,
			"stab": 75
		},
		"attributes": ["demon"],
		"immunities": { "burn": null },
		"is_slayer_monster": true,
		"weakness": {
			"element": "water",
			"severity": 30
		}
	},
	{
		"id": 13601,
		"name": "Tormented Demon",
		"version": "3",
		"image": "Tormented Demon (3).png",
		"level": 450,
		"speed": 6,
		"style": ["All"],
		"size": 3,
		"max_hit": "<div class=\"plainlist \" >\n*31 (auto)\n*45 (special)\n</div>",
		"skills": {
			"atk": 255,
			"def": 150,
			"hp": 600,
			"magic": 255,
			"ranged": 255,
			"str": 255
		},
		"offensive": {
			"atk": 400,
			"magic": 300,
			"magic_str": 5,
			"ranged": 300,
			"ranged_str": 5,
			"str": 10
		},
		"defensive": {
			"flat_armour": 0,
			"crush": 68,
			"magic": 5,
			"heavy": 90,
			"standard": 150,
			"light": 140,
			"slash": 175,
			"stab": 75
		},
		"attributes": ["demon"],
		"immunities": { "burn": null },
		"is_slayer_monster": true,
		"weakness": {
			"element": "water",
			"severity": 30
		}
	},
	{
		"id": 13602,
		"name": "Tormented Demon",
		"version": "4",
		"image": "Tormented Demon (4).png",
		"level": 450,
		"speed": 6,
		"style": ["All"],
		"size": 3,
		"max_hit": "<div class=\"plainlist \" >\n*31 (auto)\n*45 (special)\n</div>",
		"skills": {
			"atk": 255,
			"def": 150,
			"hp": 600,
			"magic": 255,
			"ranged": 255,
			"str": 255
		},
		"offensive": {
			"atk": 400,
			"magic": 300,
			"magic_str": 5,
			"ranged": 300,
			"ranged_str": 5,
			"str": 10
		},
		"defensive": {
			"flat_armour": 0,
			"crush": 68,
			"magic": 5,
			"heavy": 90,
			"standard": 150,
			"light": 140,
			"slash": 175,
			"stab": 75
		},
		"attributes": ["demon"],
		"immunities": { "burn": null },
		"is_slayer_monster": true,
		"weakness": {
			"element": "water",
			"severity": 30
		}
	}
];
function getMonsters() {
	return _monsters_default.map((m) => {
		const maxHit = parseInt(m.max_hit.toString());
		const styleStr = m.style?.join(",").toLowerCase() || null;
		return {
			id: m.id,
			name: m.name,
			version: m.version,
			image: m.image,
			size: m.size,
			speed: m.speed,
			style: isCombatStyleType(styleStr) ? styleStr : null,
			maxHit: Number.isNaN(maxHit) ? 0 : maxHit,
			skills: m.skills,
			offensive: m.offensive,
			defensive: m.defensive,
			attributes: m.attributes,
			weakness: m.weakness || null,
			immunities: { burn: m.immunities.burn },
			is_slayer_monster: m.is_slayer_monster || false
		};
	});
}
const INITIAL_MONSTER_INPUTS = {
	isFromCoxCm: false,
	toaInvocationLevel: 0,
	toaPathLevel: 0,
	partyMaxCombatLevel: 126,
	partySumMiningLevel: 99,
	partyMaxHpLevel: 99,
	partySize: 1,
	monsterCurrentHp: 150,
	defenceReductions: {
		vulnerability: false,
		accursed: false,
		elderMaul: 0,
		dwh: 0,
		arclight: 0,
		emberlight: 0,
		bgs: 0,
		tonalztic: 0,
		seercull: 0,
		ayak: 0
	}
};
const createMonsterInputs = (monsterId) => ({
	...INITIAL_MONSTER_INPUTS,
	defenceReductions: { ...INITIAL_MONSTER_INPUTS.defenceReductions },
	phase: MONSTER_PHASES_BY_ID[monsterId]?.[0]
});
({ ...INITIAL_MONSTER_INPUTS });
export { PlayerVsNPCCalc, Potion, PotionMap, Prayer, availableEquipment, calculateAttackSpeed, calculateEquipmentBonusesFromGear, createMonsterInputs, getCanonicalItemId, getCombatStylesForCategory, getMonsters, spellByName };
