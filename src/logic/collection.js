// Pure collection logic. No DOM.
// `discovered` is the { auraKey: timesRolled } map from the inventory.
// `keyOf` turns an Aura into its key, so this file doesn't care
// whether Auras are identified by id or name.
export function getCollection(auras, discovered, keyOf) {
  const entries = [...auras]
    .sort((a, b) => a.baseRarity - b.baseRarity)
    .map((aura) => {
      const timesRolled = discovered[keyOf(aura)] ?? 0;
      return { aura, timesRolled, discovered: timesRolled > 0 };
    });
  return {
    entries,
    found: entries.filter((e) => e.discovered).length,
    total: entries.length,
  };
}