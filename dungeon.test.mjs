import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { defaultWeaponWeights, emptyStats } from './src/compare.ts';
import { hasScorableData, rankDungeons, rogueEligible, simcCharacter } from './src/dungeon.ts';

const weights = { ...emptyStats(), agility: 1 };
const armor = (slot, kind, agility, extra = '') => `<td>${slot}</td><!--scstart4:${kind}--><!--stat3-->+${agility} Agility<br>Requires Level <!--rlvl-->10${extra}`;
const ring = agility => `<td>Finger</td><!--stat3-->+${agility} Agility`;
const weapon = (type, hand, dps) => `<td>${hand}</td><!--scstart2:${type}--><!--dps-->(${dps} damage per second)`;
const equipped = (slot, id, tooltip) => ({ item: { slot, id: String(id), name: `Item ${id}`, equipped: true, modifiers: [] }, tooltip });
const drop = (itemId, tooltipHtml, dungeon = 'Deadmines', bosses = ['Boss']) => ({
  itemId, name: `Item ${itemId}`, tooltipHtml, sourceKeys: [`forever::dungeon::${dungeon}`],
  sourceLabels: [dungeon], sourceTypes: ['Dungeon'], bossNames: bosses,
});
const rank = (items, gear, setup = 'custom') => rankDungeons(items, gear, 60, weights, defaultWeaponWeights(), setup, false);

test('requires a single Rogue character and a valid level', () => {
  assert.deepEqual(simcCharacter('rogue="name"\nlevel=60\n'), { level: 60 });
  assert.equal(simcCharacter('mage="name"\nlevel=60'), null);
  assert.equal(simcCharacter('rogue="name"\n'), null);
  assert.equal(simcCharacter('rogue="name"\nlevel=0'), null);
  assert.equal(simcCharacter('rogue="a"\nrogue="b"\nlevel=60'), null);
});

test('excludes inappropriate armor, class, level, requirements and unknown data', () => {
  assert.equal(rogueEligible(armor('Head', 2, 10), 60), true);
  for (const kind of [1, 3, 4]) assert.equal(rogueEligible(armor('Head', kind, 10), 60), false);
  assert.equal(rogueEligible(armor('Head', 2, 10, '<br>Classes: Mage, Priest'), 60), false);
  assert.equal(rogueEligible(armor('Head', 2, 10, '<br>Classes: Rogue, Warrior'), 60), true);
  assert.equal(rogueEligible(armor('Head', 2, 10), 9), false);
  assert.equal(rogueEligible(armor('Head', 2, 10, '<br>Requires Engineering (300)'), 60), false);
  assert.equal(rogueEligible(armor('Head', 2, 10, '<br>Races: Orc'), 60), false);
  assert.equal(rogueEligible(armor('Head', 2, 10, '<br>Horde Only'), 60), false);
  assert.equal(rogueEligible('<td>Trinket</td><br>Equip: Some unknown effect', 60), false);
  assert.equal(hasScorableData(weapon(15, 'One-Hand', 10)), true);
  assert.equal(rogueEligible(weapon(8, 'Two-Hand', 100), 60), false);
});

test('sums the best distinct upgrades per slot and sorts dungeons by gain', () => {
  const gear = [equipped('head', 1, armor('Head', 2, 10)), equipped('finger1', 2, ring(4)), equipped('finger2', 3, ring(8))];
  const items = [drop(10, armor('Head', 2, 15)), drop(11, ring(12)), drop(12, ring(10)), drop(13, armor('Head', 2, 30), 'Other')];
  const result = rank(items, gear);
  assert.equal(result[0].dungeon, 'Other');
  assert.equal(result[0].total, 20);
  assert.equal(result[1].total, 15);
  assert.deepEqual(new Set(result[1].best.map(offer => offer.item.itemId)), new Set([10, 11, 12]));
  assert.equal(result[1].offers.length, 5);
});

test('does not count the same drop twice, unknown baselines or ambiguous sources', () => {
  const gear = [equipped('finger1', 2, ring(4)), equipped('finger2', 3, ring(8))];
  const ambiguous = { ...drop(11, ring(100)), sourceTypes: ['Dungeon', 'Dungeon'], sourceKeys: ['a', 'b'], sourceLabels: ['One', 'Two'] };
  const noBoss = drop(12, ring(100), 'Other', []);
  const noBaseline = drop(13, armor('Head', 2, 100));
  const result = rank([drop(10, ring(12)), ambiguous, noBoss, noBaseline], gear);
  assert.equal(result.length, 1);
  assert.equal(result[0].total, 8);
  assert.equal(result[0].best.length, 1);
});

test('filters weapons by hand and chosen setup and prevents duplicate unique equipment', () => {
  const gear = [equipped('main_hand', 1, weapon(15, 'One-Hand', 10)), equipped('off_hand', 2, weapon(15, 'One-Hand', 10))];
  const items = [drop(3, weapon(7, 'Main Hand', 20)), drop(4, weapon(15, 'Off Hand', 20))];
  assert.deepEqual(rank(items, gear, 'mutilate')[0].offers.map(offer => offer.item.itemId), [4]);
  assert.deepEqual(rank(items, gear, 'combat')[0].offers.map(offer => offer.item.itemId), [3, 4]);
  const unique = { ...drop(2, `${weapon(15, 'One-Hand', 20)}<br>Unique-Equipped`) };
  assert.equal(rank([unique], gear).length, 0);
});
