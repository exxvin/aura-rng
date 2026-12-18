// Pure inventory logic. No DOM. Every function returns a NEW inventory
// instead of editing the old one, so state stays easy to test and save.

export const DEFAULT_CAPACITY = 20;

export function createInventory(capacity = DEFAULT_CAPACITY) {
  return {
    capacity,
    items: [],        // stored Aura ids (duplicates allowed)
    equipped: null,   // one Aura id, or null
    pending: null,    // the Aura you just rolled, waiting for a decision
    discovered: {},   // auraId -> times rolled (feeds the collection index)
  };
}

// Every action returns { ok, reason?, inventory }.
const fail = (inventory, reason) => ({ ok: false, reason, inventory });
const done = (inventory) => ({ ok: true, inventory });

// A fresh roll arrives. It becomes "pending" and counts as discovered,
// even if you trash it later.
export function receiveAura(inv, auraId) {
  if (inv.pending !== null) return fail(inv, "pending");
  const seen = inv.discovered[auraId] ?? 0;
  return done({
    ...inv,
    pending: auraId,
    discovered: { ...inv.discovered, [auraId]: seen + 1 },
  });
}

export function storePending(inv) {
  if (inv.pending === null) return fail(inv, "nothing-pending");
  if (inv.items.length >= inv.capacity) return fail(inv, "full");
  return done({ ...inv, items: [...inv.items, inv.pending], pending: null });
}

export function trashPending(inv) {
  if (inv.pending === null) return fail(inv, "nothing-pending");
  return done({ ...inv, pending: null });
}

// Equip the rolled Aura. The old equipped Aura goes to storage,
// so storage needs a free slot if something is already equipped.
export function equipPending(inv) {
  if (inv.pending === null) return fail(inv, "nothing-pending");
  const items = [...inv.items];
  if (inv.equipped !== null) {
    if (items.length >= inv.capacity) return fail(inv, "full");
    items.push(inv.equipped);
  }
  return done({ ...inv, items, equipped: inv.pending, pending: null });
}

// Equip a stored Aura. It swaps with the equipped one, so size never grows.
export function equipFromInventory(inv, index) {
  if (!isValidIndex(inv, index)) return fail(inv, "bad-index");
  const items = inv.items.filter((_, i) => i !== index);
  if (inv.equipped !== null) items.push(inv.equipped);
  return done({ ...inv, items, equipped: inv.items[index] });
}

export function trashFromInventory(inv, index) {
  if (!isValidIndex(inv, index)) return fail(inv, "bad-index");
  return done({ ...inv, items: inv.items.filter((_, i) => i !== index) });
}

function isValidIndex(inv, index) {
  return Number.isInteger(index) && index >= 0 && index < inv.items.length;
}