// Pure collection logic. No DOM.
// `discovered` is the { auraKey: timesRolled } map from the inventory.
// `keyOf` turns an Aura into its key, so this file doesn't care
// whether Auras are identified by id or name.

// An exclusive Aura only rolls in certain biomes (it has a non-empty `biomes` list).
export const isExclusive = (aura) => Array.isArray(aura.biomes) && aura.biomes.length > 0;

// Entries are sorted by rarity, EXCEPT undiscovered exclusive Auras: they go to the end
// (in data order), so their position can't hint at how rare they are.
// `total` still counts every Aura, so the "found / total" count includes them.
export function getCollection(auras, discovered, keyOf) {
  const timesRolledOf = (aura) => discovered[keyOf(aura)] ?? 0;
  const hiddenExclusive = (aura) => isExclusive(aura) && !(timesRolledOf(aura) > 0);
  const toEntry = (aura) => {
    const timesRolled = timesRolledOf(aura);
    return { aura, timesRolled, discovered: timesRolled > 0 };
  };

  const visible = auras
    .filter((a) => !hiddenExclusive(a))
    .sort((a, b) => a.baseRarity - b.baseRarity);
  const hidden = auras.filter(hiddenExclusive);
  const entries = [...visible, ...hidden].map(toEntry);

  return {
    entries,
    found: entries.filter((e) => e.discovered).length,
    total: entries.length,
  };
}

// What the Index card may show:
//   'full'    = discovered, show everything
//   'locked'  = undiscovered normal Aura (tier and odds are visible, as before)
//   'special' = undiscovered exclusive: show ONLY "???" and a muted "??? • Special" tag
export function cardKind(entry) {
  if (entry.discovered) return 'full';
  return isExclusive(entry.aura) ? 'special' : 'locked';
}