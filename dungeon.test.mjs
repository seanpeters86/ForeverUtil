import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { defaultWeaponWeights, emptyStats } from './src/compare.ts';
import { hasScorableData, hasUnsupportedDungeonModifiers, itemScore, rankDungeons, rogueEligible, simcCharacter, weaponBaselineEligible, weaponBaselinesConflict } from './src/dungeon.ts';
import { parseSimcExport } from './src/simc.ts';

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

test('allows numeric content tuning for dungeon baselines without accepting other modifiers', () => {
  const items = parseSimcExport('rogue="Pub Reaper"\nlevel=53\nmain_hand=,id=9467,content_tuning=5255\noff_hand=,id=17752,content_tuning=5243');
  assert.deepEqual(items.map(item => item.modifiers), [['content_tuning=5255'], ['content_tuning=5243']]);
  assert.ok(items.every(item => !hasUnsupportedDungeonModifiers(item)));
  const gear = items.map(item => ({ item, tooltip: weapon(15, 'One-Hand', 10) }));
  const result = rank([drop(3, weapon(15, 'One-Hand', 20))], gear, 'mutilate');
  assert.deepEqual(result[0].offers.map(offer => offer.slot), ['main_hand', 'off_hand']);
  for (const modifier of ['content_tuning=', 'content_tuning=abc', 'content_tuning=1:2', 'upgrade_id=123']) {
    assert.equal(hasUnsupportedDungeonModifiers({ ...items[0], modifiers: [modifier] }), true);
  }
  assert.equal(hasUnsupportedDungeonModifiers({ ...items[0], modifiers: ['enchant_id=8487', 'content_tuning=5255'] }), false);
  assert.equal(hasUnsupportedDungeonModifiers({ ...items[0], modifiers: ['content_tuning=5255', 'upgrade_id=123'] }), true);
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

test('ranks items whose only scorable data is equipped hit or crit', () => {
  const hit = '<td>Finger</td><span class="q2">Equip: Improves your chance to hit by 1.0%.</span><!--itemEffects:1-->';
  const crit = '<td>Finger</td><span class="q2">Equip: Improves your chance to get a critical strike by 1.0%.</span><!--itemEffects:1-->';
  assert.equal(hasScorableData(hit), true);
  assert.equal(rogueEligible(crit, 60), true);
  const gear = [equipped('finger1', 1, hit)];
  const result = rankDungeons([drop(2, crit)], gear, 60, { ...emptyStats(), hit: 1, crit: 1 }, defaultWeaponWeights(), 'custom', false);
  assert.equal(result[0]?.total, 4);
});

test('sums the best distinct upgrades per slot and sorts dungeons by gain', () => {
  const gear = [equipped('head', 1, armor('Head', 2, 10)), equipped('finger1', 2, ring(4)), equipped('finger2', 3, ring(8))];
  const items = [drop(10, armor('Head', 2, 15)), drop(11, ring(12)), drop(12, ring(10)), drop(13, armor('Head', 2, 30), 'Other')];
  const result = rank(items, gear);
  assert.equal(result[0].dungeon, 'Other');
  assert.equal(result[0].total, 20);
  assert.equal(result[1].total, 13);
  assert.deepEqual(new Set(result[1].best.map(offer => offer.item.itemId)), new Set([10, 11]));
  assert.equal(result[1].offers.length, 3);
});

test('splits Dire Maul and Stratholme drops by wing', () => {
  const gear = [equipped('finger1', 1, ring(4)), equipped('finger2', 2, ring(8))];
  const items = [
    drop(10, ring(10), 'Dire Maul', ['Hydrospawn']),
    drop(15, ring(11), 'Dire Maul', ['Alzzin the Wildshaper']),
    drop(11, ring(12), 'Dire Maul', ['Tendris Warpwood']),
    drop(12, ring(14), 'Dire Maul', ['King Gordok']),
    drop(13, ring(10), 'Stratholme', ['Balnazzar']),
    drop(14, ring(12), 'Stratholme', ['Baron Rivendare']),
    drop(16, ring(11), 'Stratholme', ["Sothos and Jarien's Heirlooms", 'Jarien and Sothos']),
  ];
  const results = rank(items, gear);
  assert.deepEqual(results.map(result => result.dungeon).sort(), [
    'Dire Maul - East',
    'Dire Maul - North',
    'Dire Maul - West',
    'Stratholme - Dead',
    'Stratholme - Live',
  ]);
  assert.equal(results.find(result => result.dungeon === 'Dire Maul - East')?.offers.length, 2);
  assert.equal(results.find(result => result.dungeon === 'Stratholme - Live')?.offers.length, 2);
});

test('does not assign unknown or mixed-wing boss sources to a dungeon wing', () => {
  const gear = [equipped('finger1', 1, ring(4))];
  const result = rank([
    drop(10, ring(10), 'Dire Maul', ['Hydrospawn', 'King Gordok']),
    drop(11, ring(10), 'Stratholme', ['Unknown boss']),
  ], gear);
  assert.equal(result.length, 0);
});

test('compares rings and trinkets only against the weakest equipped item in each pair', () => {
  const gear = [
    equipped('finger1', 1, ring(4)), equipped('finger2', 2, ring(8)),
    equipped('trinket1', 3, '<td>Trinket</td><!--stat3-->+2 Agility'),
    equipped('trinket2', 4, '<td>Trinket</td><!--stat3-->+6 Agility'),
  ];
  const items = [
    drop(10, ring(10)), drop(11, ring(12)),
    drop(12, '<td>Trinket</td><!--stat3-->+10 Agility'),
  ];
  const [result] = rank(items, gear);
  assert.equal(result?.total, 16);
  assert.deepEqual(result?.offers.map(offer => [offer.item.itemId, offer.slot, offer.gain]).sort((a, b) => a[0] - b[0]), [
    [10, 'finger1', 6], [11, 'finger1', 8], [12, 'trinket1', 8],
  ]);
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
  const items = [drop(3, weapon(7, 'Main Hand', 20)), drop(4, weapon(15, 'Off Hand', 20)), drop(5, weapon(7, 'One-Hand', 20))];
  assert.deepEqual(rank(items, gear, 'mutilate')[0].offers.map(offer => offer.item.itemId), [4]);
  assert.deepEqual(rank(items, gear, 'combat')[0].offers.map(offer => offer.item.itemId), [3, 5, 4, 5]);
  const bothHands = rank(items, gear, 'combat')[0]?.offers.filter(offer => offer.item.itemId === 5);
  assert.deepEqual(bothHands?.map(offer => [offer.slot, Number(offer.gain.toFixed(2))]), [['main_hand', 98.1], ['off_hand', 19.2]]);
  const unique = { ...drop(2, `${weapon(15, 'One-Hand', 20)}<br>Unique-Equipped`) };
  assert.equal(rank([unique], gear).length, 0);
});

test('bag weapon baselines respect hands, setup and distinct owned items', () => {
  const dagger = equipped('main_hand', 10, weapon(15, 'One-Hand', 10));
  const sword = equipped('main_hand', 11, weapon(7, 'Main Hand', 12));
  const offDagger = equipped('off_hand', 12, weapon(15, 'Off Hand', 8));
  assert.equal(weaponBaselineEligible(dagger, 'main_hand', 'mutilate', true), true);
  assert.equal(weaponBaselineEligible(dagger, 'off_hand', 'mutilate', true), true);
  assert.equal(weaponBaselineEligible(sword, 'main_hand', 'mutilate', true), false);
  assert.equal(weaponBaselineEligible(sword, 'main_hand', 'combat', false), true);
  assert.equal(weaponBaselineEligible(sword, 'off_hand', 'combat', false), false);
  assert.equal(weaponBaselineEligible(offDagger, 'main_hand', 'mutilate', true), false);
  assert.equal(weaponBaselineEligible(offDagger, 'off_hand', 'mutilate', true), true);
  assert.equal(weaponBaselineEligible(equipped('main_hand', 13, weapon(15, 'Two-Hand', 20)), 'main_hand', 'custom', false), false);
  assert.equal(weaponBaselinesConflict(dagger, dagger), true);
  assert.equal(weaponBaselinesConflict(dagger, { ...dagger }), false);
  const unique = { ...dagger, tooltip: `${dagger.tooltip}<br>Unique-Equipped` };
  assert.equal(weaponBaselinesConflict(unique, { ...unique }), true);
  assert.equal(weaponBaselinesConflict(unique, offDagger), false);
});

test('selected bag weapon score is used as the chosen hand baseline', () => {
  const [bag] = parseSimcExport('rogue="name"\nlevel=53\n### Gear from Bags\n# Bag dagger (50)\n# main_hand=,id=42');
  const baseline = { item: { ...bag, slot: 'off_hand' }, tooltip: weapon(15, 'One-Hand', 15) };
  const result = rank([drop(43, weapon(15, 'One-Hand', 20))], [baseline], 'mutilate');
  assert.deepEqual(result[0].offers.map(offer => [offer.slot, Number(offer.gain.toFixed(2))]), [['off_hand', 9.6]]);
});

test('baseline EP uses stats and the selected hand weapon weight', () => {
  const tooltip = `${weapon(15, 'One-Hand', 10)}<!--stat3-->+5 Agility`;
  assert.equal(Number(itemScore(tooltip, 'main_hand', weights, defaultWeaponWeights()).toFixed(2)), 103.1);
  assert.equal(Number(itemScore(tooltip, 'off_hand', weights, defaultWeaponWeights()).toFixed(2)), 24.2);
  assert.equal(Number(itemScore(tooltip, 'off_hand', weights, { mainHand: 2, offHand: 4 }).toFixed(2)), 45);
});
