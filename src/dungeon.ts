import { STATS, parseTooltipPercentRatings, parseTooltipStats, parseTooltipWeapon, parseTooltipWeaponType, scoreItem } from './compare.ts';
import type { StatValues, WeaponWeights } from './compare.ts';
import { slotGroup, tooltipSlot } from './simc.ts';
import type { GearSlot, SimcItem, WeaponPlaystyle } from './simc.ts';
import type { SearchItem } from './wowhead.ts';

export type DungeonGear = { item: SimcItem; tooltip: string; icon?: string | undefined; quality?: number | undefined };
export type DungeonOffer = { item: SearchItem; dungeon: string; bosses: readonly string[]; slot: GearSlot; gain: number };
export type DungeonRank = { dungeon: string; total: number; best: DungeonOffer[]; offers: DungeonOffer[] };
type GearData = { tooltip: string; id: string };

const armorSlots = new Set(['head', 'shoulder', 'chest', 'wrist', 'hands', 'waist', 'legs', 'feet']);
const ignoredSlots = new Set(['shirt', 'tabard']);
const dungeonWings: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  'dire maul': {
    'alzzin the wildshaper': 'East',
    hydrospawn: 'East',
    isalien: 'East',
    lethtendris: 'East',
    pusillin: 'East',
    "tsu'zee": 'East',
    'zevrim thornhoof': 'East',
    'illyanna ravenoak': 'West',
    "immol'thar": 'West',
    "lord hel'nurath": 'West',
    'magister kalendris': 'West',
    'prince tortheldrin': 'West',
    'shen\'dralar provisioner': 'West',
    'tendris warpwood': 'West',
    'captain kromcrush': 'North',
    "cho'rush the observer": 'North',
    "guard mol'dar, guard fengus, guard slip'kik": 'North',
    "guard mol'dar, guard slip'kik, guard fengus": 'North',
    'king gordok': 'North',
    "knot thimblejack's cache": 'North',
    'stomper kreeg': 'North',
    tribute: 'North',
  },
  stratholme: {
    'archivist galford': 'Live',
    balnazzar: 'Live',
    'cannon master willey': 'Live',
    'crimson hammersmith': 'Live',
    'ezra grimm': 'Live',
    'hearthsinger forresten': 'Live',
    'magistrate barthilas': 'Live',
    'malor the zealous': 'Live',
    'postmaster malown': 'Live',
    "sothos and jarien's heirlooms": 'Live',
    "sothos and jarien's heirlooms, jarien and sothos": 'Live',
    'jarien and sothos': 'Live',
    'sothos and jarien': 'Live',
    'the unforgiven': 'Live',
    'timmy the cruel': 'Live',
    balzaphon: 'Dead',
    'baron rivendare': 'Dead',
    'baroness anastari': 'Dead',
    'black guard swordsmith': 'Dead',
    'maleki the pallid': 'Dead',
    "nerub'enkan": 'Dead',
    'ramstein the gorger': 'Dead',
    skul: 'Dead',
    stonespine: 'Dead',
  },
};

export function hasScorableData(tooltip: string): boolean {
  const ids = new Set<number>(STATS.flatMap(stat => [...stat.ids]));
  const percentRatings = parseTooltipPercentRatings(tooltip);
  return [...tooltip.matchAll(/<!--(?:stat|rtg)(\d+)-->\s*[+-]?[\d,]+(?:\.\d+)?/g)].some(match => ids.has(Number(match[1])))
    || percentRatings.hit !== 0 || percentRatings.crit !== 0
    || (tooltipSlot(tooltip)?.group === 'weapons' && parseTooltipWeapon(tooltip) != null);
}

export function simcCharacter(input: string): { level: number } | null {
  const classes = [...input.matchAll(/^\s*(deathknight|demonhunter|druid|evoker|hunter|mage|monk|paladin|priest|rogue|shaman|warlock|warrior)\s*=/gim)];
  const level = Number(input.match(/^\s*level\s*=\s*(\d+)\s*$/im)?.[1]);
  return classes.length === 1 && classes[0]?.[1]?.toLowerCase() === 'rogue' && Number.isInteger(level) && level > 0 ? { level } : null;
}

export function hasUnsupportedDungeonModifiers(item: SimcItem): boolean {
  return item.modifiers.some(modifier => !/^(?:enchant_id|content_tuning)=\d+$/.test(modifier));
}

function plainText(html: string): string {
  return html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&nbsp;|&#160;/gi, ' ');
}

export function rogueEligible(tooltip: string, level: number): boolean {
  const slot = tooltipSlot(tooltip);
  if (!slot || ignoredSlots.has(slot.group) || !hasScorableData(tooltip)) return false;
  const text = plainText(tooltip);
  const classes = text.match(/Classes:\s*([^\n]+)/i)?.[1];
  if (classes && !/\brogue\b/i.test(classes)) return false;
  const requiredLevel = text.match(/Requires Level\s*(\d+)/i)?.[1];
  if (requiredLevel && Number(requiredLevel) > level) return false;
  if (/\b(?:Races|Race):|\b(?:Alliance|Horde) Only\b/i.test(text) || /\bRequires (?!Level\b)/i.test(text)) return false;
  if (/random enchant|random property|random suffix/i.test(text)) return false;
  if (armorSlots.has(slot.group) && !/<!--scstart4:2-->/i.test(tooltip)) return false;
  if (slot.group === 'weapons') return slot.hand !== 'two' && slot.hand !== 'unknown' && parseTooltipWeaponType(tooltip) !== null && parseTooltipWeapon(tooltip) != null;
  if (slot.group === 'ranged') return /<!--scstart2:(?:2|3|16|18)-->/i.test(tooltip);
  return true;
}

export function eligibleHand(tooltip: string, slot: GearSlot, playstyle: WeaponPlaystyle, daggerOffHand: boolean): boolean {
  const info = tooltipSlot(tooltip);
  if (!info || info.group !== slotGroup(slot)) return false;
  if (info.group !== 'weapons') return true;
  const type = parseTooltipWeaponType(tooltip);
  if (!type || (slot === 'main_hand' && info.hand === 'off') || (slot === 'off_hand' && info.hand === 'main')) return false;
  if (slot === 'main_hand' && (playstyle === 'dagger' || playstyle === 'mutilate') && type !== 'dagger') return false;
  if (slot === 'main_hand' && (playstyle === 'combat' || playstyle === 'subtlety-swap') && type === 'dagger') return false;
  if (slot === 'off_hand' && (daggerOffHand || playstyle === 'mutilate') && type !== 'dagger') return false;
  return true;
}

export function weaponBaselineEligible(gear: DungeonGear, slot: 'main_hand' | 'off_hand', playstyle: WeaponPlaystyle, daggerOffHand: boolean): boolean {
  return rogueWeaponHand(gear.tooltip) && eligibleHand(gear.tooltip, slot, playstyle, daggerOffHand);
}

function rogueWeaponHand(tooltip: string): boolean {
  const info = tooltipSlot(tooltip);
  return info?.group === 'weapons' && (info.hand === 'main' || info.hand === 'off' || info.hand === 'both');
}

export function weaponBaselinesConflict(first: DungeonGear, second: DungeonGear): boolean {
  return first === second || (first.item.id === second.item.id && (/\bUnique(?:-Equipped)?\b/i.test(first.tooltip) || /\bUnique(?:-Equipped)?\b/i.test(second.tooltip)));
}

export function itemScore(tooltip: string, slot: GearSlot, weights: StatValues, weaponWeights: WeaponWeights): number {
  const weapon = parseTooltipWeapon(tooltip);
  const handWeight = slot === 'main_hand' ? weaponWeights.mainHand : slot === 'off_hand' ? weaponWeights.offHand : 0;
  return scoreItem(parseTooltipStats(tooltip), weights, weapon?.dps ?? 0, handWeight);
}

function splitDungeon(name: string, key: string, bosses: readonly string[]): { name: string; key: string } | null {
  const wings = dungeonWings[name.toLocaleLowerCase()];
  if (!wings) return { name, key };
  const bossWings = bosses.map(boss => wings[boss.toLocaleLowerCase()]);
  if (bossWings.some(wing => !wing) || new Set(bossWings).size !== 1) return null;
  const wing = bossWings[0]!;
  return { name: `${name} - ${wing}`, key: `${key}::${wing.toLocaleLowerCase()}` };
}

export function rankDungeons(index: readonly SearchItem[], equipped: readonly DungeonGear[], level: number, weights: StatValues, weaponWeights: WeaponWeights, playstyle: WeaponPlaystyle, daggerOffHand: boolean): DungeonRank[] {
  const gear = new Map<GearSlot, GearData>();
  for (const entry of equipped) gear.set(entry.item.slot, { tooltip: entry.tooltip, id: entry.item.id });
  const comparisonSlots = new Map<string, GearSlot>();
  for (const group of ['finger', 'trinket'] as const) {
    const candidates = [...gear.entries()].filter(([slot]) => slotGroup(slot) === group);
    const worst = candidates.sort(([, left], [, right]) => scoreItem(parseTooltipStats(left.tooltip), weights) - scoreItem(parseTooltipStats(right.tooltip), weights))[0];
    if (worst) comparisonSlots.set(group, worst[0]);
  }
  const dungeons = new Map<string, DungeonOffer[]>();
  for (const item of index) {
    const tooltip = item.tooltipHtml;
    if (!tooltip || !rogueEligible(tooltip, level) || item.sourceTypes?.includes('Recipe') || !item.bossNames?.length) continue;
    const sources = (item.sourceTypes ?? []).flatMap((type, i) => type === 'Dungeon' && item.sourceLabels?.[i] && item.sourceKeys?.[i] ? [{ name: item.sourceLabels[i]!, key: item.sourceKeys[i]! }] : []);
    // The cache does not associate individual boss names with individual sources.
    if (sources.length !== 1 || item.sourceTypes?.some(type => type === 'Raid' || type === 'WorldBoss')) continue;
    const source = sources[0]!;
    const dungeon = splitDungeon(source.name, source.key, item.bossNames);
    if (!dungeon) continue;
    const group = tooltipSlot(tooltip)!.group;
    const comparisonSlot = comparisonSlots.get(group);
    const candidates = [...gear.entries()].filter(([slot]) => eligibleHand(tooltip, slot, playstyle, daggerOffHand) && (!comparisonSlot || slot === comparisonSlot));
    for (const [slot, current] of candidates) {
      if (current.id === String(item.itemId)) continue;
      if (/\bUnique(?:-Equipped)?\b/i.test(tooltip) && [...gear.entries()].some(([otherSlot, other]) => otherSlot !== slot && other.id === String(item.itemId))) continue;
      const gain = itemScore(tooltip, slot, weights, weaponWeights) - itemScore(current.tooltip, slot, weights, weaponWeights);
      if (gain <= 0.005) continue;
      const offer = { item, dungeon: dungeon.name, bosses: item.bossNames, slot, gain };
      const list = dungeons.get(dungeon.key) ?? [];
      list.push(offer);
      dungeons.set(dungeon.key, list);
    }
  }
  return [...dungeons.values()].map(offers => {
    const byGroup = new Map<string, DungeonOffer[]>();
    for (const offer of offers) {
      const group = slotGroup(offer.slot);
      const list = byGroup.get(group) ?? [];
      list.push(offer);
      byGroup.set(group, list);
    }
    const best: DungeonOffer[] = [];
    for (const group of byGroup.values()) {
      const ordered = [...group].sort((a, b) => b.gain - a.gain);
      let selection: DungeonOffer[] = ordered[0] ? [ordered[0]] : [];
      let value = selection[0]?.gain ?? 0;
      for (let i = 0; i < ordered.length; i++) for (let j = i + 1; j < ordered.length; j++) {
        const a = ordered[i]!, b = ordered[j]!;
        if (a.slot === b.slot || a.item.itemId === b.item.itemId) continue;
        if (a.gain + b.gain > value) { selection = [a, b]; value = a.gain + b.gain; }
      }
      best.push(...selection);
    }
    return { dungeon: offers[0]!.dungeon, total: best.reduce((sum, offer) => sum + offer.gain, 0), best, offers: offers.sort((a, b) => b.gain - a.gain) };
  }).sort((a, b) => b.total - a.total || a.dungeon.localeCompare(b.dungeon));
}
