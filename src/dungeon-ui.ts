import { Effect } from 'effect';
import type { StatValues, WeaponWeights } from './compare';
import { rankDungeons, rogueEligible, simcCharacter } from './dungeon';
import type { DungeonGear } from './dungeon';
import { GEAR_SLOTS, bonusChangesItem, parseSimcExport, slotGroup, tooltipSlot } from './simc';
import type { WeaponPlaystyle } from './simc';
import { fetchWowheadItem } from './wowhead';
import type { SearchItem } from './wowhead';

const element = <T extends HTMLElement>(selector: string): T => {
  const found = document.querySelector<T>(selector);
  if (!found) throw new Error(`Missing element: ${selector}`);
  return found;
};
const escapeHTML = (value: string) => value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character] ?? character);
const playstyles: WeaponPlaystyle[] = ['subtlety-swap', 'dagger', 'combat', 'mutilate', 'custom'];
const qualityAttribute = (quality: number | undefined) => quality !== undefined && Number.isInteger(quality) && quality >= 0 && quality <= 7 ? ` data-quality="${quality}"` : '';

export function setupDungeonFinder(getWeights: () => { weights: StatValues; weaponWeights: WeaponWeights }, loadIndex: () => Promise<readonly SearchItem[]>): () => void {
  const form = element<HTMLFormElement>('#dungeon-form');
  const input = element<HTMLTextAreaElement>('#dungeon-simc');
  const message = element<HTMLElement>('#dungeon-message');
  const results = element<HTMLElement>('#dungeon-results');
  const playstyle = element<HTMLSelectElement>('#dungeon-playstyle');
  const dagger = element<HTMLInputElement>('#dungeon-dagger');
  let version = 0;
  let gear: DungeonGear[] = [];
  let index: readonly SearchItem[] = [];
  let level = 0;
  let issues: string[] = [];
  let ready = false;

  function render() {
    dagger.disabled = playstyle.value === 'mutilate';
    if (!ready) return;
    const setup = playstyles.find(value => value === playstyle.value) ?? 'custom';
    const { weights, weaponWeights } = getWeights();
    const ranks = rankDungeons(index, gear, level, weights, weaponWeights, setup, dagger.checked || dagger.disabled);
    const missing = GEAR_SLOTS.filter(slot => slot !== 'shirt' && slot !== 'tabard' && !gear.some(entry => entry.item.slot === slot));
    message.textContent = `${ranks.length} dungeons with estimated upgrades.${issues.length ? ` Excluded: ${issues.join('; ')}.` : ''}${missing.length ? ` Not compared: ${missing.join(', ')}.` : ''}`;
    if (!ranks.length) {
      results.innerHTML = '<div class="inventory-summary">No comparable upgrades found in the indexed boss drops. Missing or excluded gear and missing index entries can change the results.</div>';
      return;
    }
    results.innerHTML = ranks.map((rank, i) => {
      const selected = new Set(rank.best.map(offer => `${offer.item.itemId}:${offer.slot}`));
      const byItem = new Map<number, typeof rank.offers>();
      for (const offer of rank.offers) {
        const offers = byItem.get(offer.item.itemId) ?? [];
        offers.push(offer);
        byItem.set(offer.item.itemId, offers);
      }
      const rows = [...byItem.values()].map(offers => {
        const offer = offers[0]!;
        const slots = [...new Set(offers.map(value => value.slot))];
        const counted = offers.some(value => selected.has(`${value.item.itemId}:${value.slot}`));
        const isWeapon = slots.some(slot => slot === 'main_hand' || slot === 'off_hand');
        const values = isWeapon
          ? offers.map(value => `${value.slot === 'main_hand' ? 'Main hand' : 'Off hand'} +${value.gain.toFixed(2)}`).join(' · ')
          : `+${offer.gain.toFixed(2)}`;
        const slotLabels = slots.map(slot => slot === 'finger1' || slot === 'finger2' ? 'ring' : slot === 'trinket1' || slot === 'trinket2' ? 'trinket' : slot.replaceAll('_', ' '));
        const icon = offer.item.iconName && /^[a-z0-9_]+$/i.test(offer.item.iconName)
          ? `<img src="https://wow.zamimg.com/images/wow/icons/small/${offer.item.iconName}.jpg" alt="" loading="lazy">`
          : '<span aria-hidden="true">◆</span>';
        return `<li><span class="dungeon-item-icon"${qualityAttribute(offer.item.quality)}>${icon}</span><div class="dungeon-item-identity"><a href="https://www.wowhead.com/forever/item=${offer.item.itemId}" data-wowhead="item=${offer.item.itemId}&amp;dataEnv=16"${qualityAttribute(offer.item.quality)} target="_blank" rel="noopener noreferrer">${escapeHTML(offer.item.name)}</a><small>${escapeHTML(offer.bosses.join(', '))} · ${escapeHTML(slotLabels.join(', '))}${counted ? ' · counted in total' : ''}</small></div><strong>${values} EP</strong></li>`;
      }).join('');
      const itemCount = byItem.size;
      return `<details class="dungeon-card"><summary><span><small>#${i + 1} · ${itemCount} ITEM UPGRADE${itemCount === 1 ? '' : 'S'}</small><strong>${escapeHTML(rank.dungeon)}</strong></span><span class="dungeon-total">+${rank.total.toFixed(2)} EP <small>POTENTIAL</small></span></summary><ul>${rows}</ul></details>`;
    }).join('');
    window.$WowheadPower?.refreshLinks();
  }

  input.addEventListener('input', () => {
    version++;
    ready = false;
    results.replaceChildren();
    message.textContent = 'Export changed. Run the search again.';
  });
  playstyle.addEventListener('change', render);
  dagger.addEventListener('change', render);
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const currentVersion = ++version;
    ready = false;
    results.replaceChildren();
    const character = simcCharacter(input.value);
    if (!character) { message.textContent = 'Paste a complete Rogue SimC export containing the character class and level.'; return; }
    const items = parseSimcExport(input.value).filter(item => item.equipped && item.slot !== 'shirt' && item.slot !== 'tabard');
    if (!items.length) { message.textContent = 'No equipped items found in this export.'; return; }
    const duplicates = new Set(items.filter((item, i) => items.findIndex(other => other.slot === item.slot) !== i).map(item => item.slot));
    message.textContent = 'Loading equipped items and the community dungeon index...';
    const itemResults = Promise.all(items.map(async item => {
      try {
        if (duplicates.has(item.slot)) return { issue: `${item.slot}: duplicate slot` };
        if (item.modifiers.some(modifier => !/^enchant_id=\d+$/.test(modifier))) return { issue: `${item.slot}: unsupported modifiers` };
        const data = await Effect.runPromise(fetchWowheadItem(item.id, item.bonus));
        if (item.bonus) {
          if (item.bonus.includes(':')) return { issue: `${item.slot}: multiple bonuses need verification` };
          const base = await Effect.runPromise(fetchWowheadItem(item.id));
          if (!bonusChangesItem(data.tooltip, base.tooltip)) return { issue: `${item.slot}: bonus could not be verified` };
        }
        const slot = tooltipSlot(data.tooltip);
        if (!slot || slot.group !== slotGroup(item.slot) || (item.slot === 'main_hand' && slot.hand === 'off') || (item.slot === 'off_hand' && slot.hand === 'main') || !rogueEligible(data.tooltip, character.level)) return { issue: `${item.slot}: item or eligibility unknown` };
        return { gear: { item, tooltip: data.tooltip } };
      } catch {
        return { issue: `${item.slot}: item or bonus lookup failed` };
      }
    }));
    try {
      const [loadedIndex, loadedItems] = await Promise.all([loadIndex(), itemResults]);
      if (currentVersion !== version) return;
      index = loadedIndex;
      gear = loadedItems.flatMap(result => result.gear ? [result.gear] : []);
      issues = loadedItems.flatMap(result => result.issue ? [result.issue] : []);
      level = character.level;
      ready = true;
      render();
    } catch {
      if (currentVersion === version) message.textContent = 'Could not load the dungeon index. Check your connection and try again.';
    }
  });
  return render;
}
