import { Effect } from 'effect';
import type { StatValues, WeaponWeights } from './compare';
import { hasUnsupportedDungeonModifiers, itemScore, rankDungeons, rogueEligible, simcCharacter, weaponBaselineEligible, weaponBaselinesConflict } from './dungeon';
import type { DungeonGear } from './dungeon';
import { GEAR_SLOTS, bonusChangesItem, parseSimcExport, slotGroup, tooltipSlot } from './simc';
import type { WeaponPlaystyle } from './simc';
import { fetchWowheadItem, qualityFromTooltip } from './wowhead';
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
  const baselineControls = element<HTMLElement>('#dungeon-baselines');
  const mainBaseline = element<HTMLDetailsElement>('#dungeon-main-baseline');
  const offBaseline = element<HTMLDetailsElement>('#dungeon-off-baseline');
  let version = 0;
  let gear: DungeonGear[] = [];
  let weapons: DungeonGear[] = [];
  let mainChoice = '';
  let offChoice = '';
  let index: readonly SearchItem[] = [];
  let level = 0;
  let issues: string[] = [];
  let ready = false;

  function chosenWeapon(choice: string): DungeonGear | undefined {
    return choice === '' ? undefined : weapons[Number(choice)];
  }

  function weaponLabel(weapon: DungeonGear, slot: 'main_hand' | 'off_hand', weights: StatValues, weaponWeights: WeaponWeights): string {
    const origin = weapon.item.equipped ? `Equipped ${weapon.item.slot.replace('_', ' ')}` : 'Bags';
    const bonus = weapon.item.bonus ? `, bonus ${weapon.item.bonus}` : '';
    const icon = weapon.icon && /^[a-z0-9_]+$/i.test(weapon.icon)
      ? `<img src="https://wow.zamimg.com/images/wow/icons/small/${weapon.icon}.jpg" alt="" loading="lazy">`
      : '<span class="baseline-icon" aria-hidden="true">◆</span>';
    return `<span class="baseline-weapon"${qualityAttribute(weapon.quality)}>${icon}<span class="baseline-weapon-text"><span class="baseline-weapon-name">${escapeHTML(weapon.item.name)}</span><small>${escapeHTML(origin)}, ID ${escapeHTML(weapon.item.id)}${escapeHTML(bonus)} · ${itemScore(weapon.tooltip, slot, weights, weaponWeights).toFixed(2)} EP</small></span></span>`;
  }

  function updateBaselines(setup: WeaponPlaystyle, daggerOffHand: boolean, weights: StatValues, weaponWeights: WeaponWeights) {
    const main = chosenWeapon(mainChoice);
    const off = chosenWeapon(offChoice);
    if (main && !weaponBaselineEligible(main, 'main_hand', setup, daggerOffHand)) mainChoice = '';
    if (off && !weaponBaselineEligible(off, 'off_hand', setup, daggerOffHand)) offChoice = '';
    const selectedMain = chosenWeapon(mainChoice);
    const selectedOff = chosenWeapon(offChoice);
    if (selectedMain && selectedOff && weaponBaselinesConflict(selectedMain, selectedOff)) offChoice = '';
    for (const [picker, slot, choice, otherChoice] of [
      [mainBaseline, 'main_hand', mainChoice, offChoice],
      [offBaseline, 'off_hand', offChoice, mainChoice],
    ] as const) {
      const other = chosenWeapon(otherChoice);
      const selected = chosenWeapon(choice);
      const value = picker.querySelector<HTMLElement>('summary > span');
      const options = picker.querySelector<HTMLElement>('.baseline-options');
      if (!value || !options) throw new Error('Missing dungeon baseline picker content');
      value.innerHTML = selected ? weaponLabel(selected, slot, weights, weaponWeights) : 'Not compared';
      const entries = weapons.flatMap((weapon, i) => {
        if (!weaponBaselineEligible(weapon, slot, setup, daggerOffHand)) return [];
        const disabled = !!other && weaponBaselinesConflict(weapon, other);
        return [`<button type="button" data-choice="${i}" aria-pressed="${choice === String(i)}"${disabled ? ' disabled title="Already selected for the other hand"' : ''}>${weaponLabel(weapon, slot, weights, weaponWeights)}</button>`];
      });
      options.innerHTML = `<button type="button" data-choice="" aria-pressed="${choice === ''}">Not compared</button>${entries.join('')}`;
    }
  }

  function render() {
    dagger.disabled = playstyle.value === 'mutilate';
    if (!ready) return;
    const setup = playstyles.find(value => value === playstyle.value) ?? 'custom';
    const { weights, weaponWeights } = getWeights();
    updateBaselines(setup, dagger.checked || dagger.disabled, weights, weaponWeights);
    const selectedWeapons = ([
      ['main_hand', chosenWeapon(mainChoice)],
      ['off_hand', chosenWeapon(offChoice)],
    ] as const).flatMap(([slot, entry]) => entry ? [{ ...entry, item: { ...entry.item, slot } }] : []);
    const baselines = [...gear, ...selectedWeapons];
    const ranks = rankDungeons(index, baselines, level, weights, weaponWeights, setup, dagger.checked || dagger.disabled);
    const missing = GEAR_SLOTS.filter(slot => slot !== 'shirt' && slot !== 'tabard' && !baselines.some(entry => entry.item.slot === slot));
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
    mainBaseline.open = false;
    offBaseline.open = false;
    baselineControls.hidden = true;
    results.replaceChildren();
    message.textContent = 'Export changed. Run the search again.';
  });
  playstyle.addEventListener('change', render);
  dagger.addEventListener('change', render);
  for (const picker of [mainBaseline, offBaseline]) {
    picker.addEventListener('click', event => {
      const target = event.target instanceof Element ? event.target.closest<HTMLButtonElement>('button[data-choice]') : null;
      if (!target || target.disabled || target.dataset.choice === undefined) return;
      if (picker === mainBaseline) mainChoice = target.dataset.choice;
      else offChoice = target.dataset.choice;
      picker.open = false;
      render();
      picker.querySelector<HTMLElement>('summary')?.focus();
    });
    picker.addEventListener('keydown', event => {
      if (event.key === 'Escape' && picker.open) {
        event.preventDefault();
        picker.open = false;
        picker.querySelector<HTMLElement>('summary')?.focus();
      } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
        event.preventDefault();
        picker.open = true;
        const options = [...picker.querySelectorAll<HTMLButtonElement>('.baseline-options button:not(:disabled)')];
        const current = options.findIndex(option => option === document.activeElement);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
          : event.key === 'ArrowDown' ? Math.min(current + 1, options.length - 1)
            : current < 0 ? options.length - 1 : Math.max(current - 1, 0);
        options[next]?.focus();
      }
    });
    picker.addEventListener('focusout', event => {
      if (event.relatedTarget instanceof Node && !picker.contains(event.relatedTarget)) picker.open = false;
    });
    picker.addEventListener('toggle', () => {
      if (picker.open) (picker === mainBaseline ? offBaseline : mainBaseline).open = false;
    });
  }
  document.addEventListener('click', event => {
    if (event.target instanceof Node && !baselineControls.contains(event.target)) {
      mainBaseline.open = false;
      offBaseline.open = false;
    }
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const currentVersion = ++version;
    ready = false;
    mainBaseline.open = false;
    offBaseline.open = false;
    baselineControls.hidden = true;
    results.replaceChildren();
    const character = simcCharacter(input.value);
    if (!character) { message.textContent = 'Paste a complete Rogue SimC export containing the character class and level.'; return; }
    const items = parseSimcExport(input.value).filter(item => item.equipped ? item.slot !== 'shirt' && item.slot !== 'tabard' : slotGroup(item.slot) === 'weapons');
    const equipped = items.filter(item => item.equipped);
    if (!equipped.length) { message.textContent = 'No equipped items found in this export.'; return; }
    const duplicates = new Set(equipped.filter((item, i) => equipped.findIndex(other => other.slot === item.slot) !== i).map(item => item.slot));
    message.textContent = 'Loading equipped items, bag weapons and the community dungeon index...';
    const itemResults = Promise.all(items.map(async item => {
      const label = item.equipped ? item.slot : `bag ${item.name} (ID ${item.id})`;
      try {
        if (item.equipped && duplicates.has(item.slot)) return { issue: `${label}: duplicate slot` };
        if (hasUnsupportedDungeonModifiers(item)) return { issue: `${label}: unsupported modifiers` };
        const data = await Effect.runPromise(fetchWowheadItem(item.id, item.bonus));
        if (item.bonus) {
          if (item.bonus.includes(':')) return { issue: `${label}: multiple bonuses need verification` };
          const base = await Effect.runPromise(fetchWowheadItem(item.id));
          if (!bonusChangesItem(data.tooltip, base.tooltip)) return { issue: `${label}: bonus could not be verified` };
        }
        const slot = tooltipSlot(data.tooltip);
        if (!slot || slot.group !== slotGroup(item.slot) || (item.equipped && item.slot === 'main_hand' && slot.hand === 'off') || (item.equipped && item.slot === 'off_hand' && slot.hand === 'main') || !rogueEligible(data.tooltip, character.level)) return { issue: `${label}: item or eligibility unknown` };
        return { gear: { item, tooltip: data.tooltip, icon: data.icon, quality: data.quality ?? qualityFromTooltip(data.tooltip) } };
      } catch {
        return { issue: `${label}: item or bonus lookup failed` };
      }
    }));
    try {
      const [loadedIndex, loadedItems] = await Promise.all([loadIndex(), itemResults]);
      if (currentVersion !== version) return;
      index = loadedIndex;
      const loadedGear = loadedItems.flatMap(result => result.gear ? [result.gear] : []);
      gear = loadedGear.filter(entry => slotGroup(entry.item.slot) !== 'weapons');
      weapons = loadedGear.filter(entry => slotGroup(entry.item.slot) === 'weapons');
      const mainIndex = weapons.findIndex(entry => entry.item.equipped && entry.item.slot === 'main_hand');
      const offIndex = weapons.findIndex(entry => entry.item.equipped && entry.item.slot === 'off_hand');
      mainChoice = mainIndex < 0 ? '' : String(mainIndex);
      offChoice = offIndex < 0 ? '' : String(offIndex);
      issues = loadedItems.flatMap(result => result.issue ? [result.issue] : []);
      level = character.level;
      ready = true;
      baselineControls.hidden = false;
      render();
    } catch {
      if (currentVersion === version) message.textContent = 'Could not load the dungeon index. Check your connection and try again.';
    }
  });
  return render;
}
