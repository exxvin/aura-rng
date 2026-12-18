// Pure gear logic. No DOM. `gear` = { owned: [ids], slots: { slotId: id | null } }.
// Same result pattern as inventory: { ok, reason?, gear }.
const fail = (gear, reason) => ({ ok: false, reason, gear });
const done = (gear) => ({ ok: true, gear });

export function createGear(slotIds) {
  return { owned: [], slots: Object.fromEntries(slotIds.map((id) => [id, null])) };
}

export function addGear(gear, id) {
  return { ...gear, owned: [...gear.owned, id] };
}

// True if the item is in the bag OR in a slot.
export function hasGear(gear, id) {
  return gear.owned.includes(id) || Object.values(gear.slots).includes(id);
}

// `slotOf(id)` tells us which slot an item belongs to (comes from data).
export function equipGear(gear, id, slotOf) {
  if (!gear.owned.includes(id)) return fail(gear, 'not-owned');
  const slot = slotOf(id);
  if (!(slot in gear.slots)) return fail(gear, 'bad-slot');

  const owned = [...gear.owned];
  owned.splice(owned.indexOf(id), 1);
  const old = gear.slots[slot];
  if (old !== null) owned.push(old); // old item returns to the bag
  return done({ owned, slots: { ...gear.slots, [slot]: id } });
}

export function unequipGear(gear, slot) {
  const id = gear.slots[slot];
  if (id === undefined || id === null) return fail(gear, 'empty-slot');
  return done({ owned: [...gear.owned, id], slots: { ...gear.slots, [slot]: null } });
}

// Combines all equipped items into one { effectName: multiplier } object.
// Same effect on two items multiplies. Missing effects are simply absent,
// so callers should read them as `effects.luck ?? 1`.
export function getGearEffects(gear, effectsOf) {
  const total = {};
  for (const id of Object.values(gear.slots)) {
    if (id === null) continue;
    for (const [key, value] of Object.entries(effectsOf(id))) {
      total[key] = (total[key] ?? 1) * value;
    }
  }
  return total;
}