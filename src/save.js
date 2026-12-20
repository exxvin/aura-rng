// Browser save layer (Milestone 8, step 2). Everything it touches from outside (storage, clock,
// timer, notices) is a parameter, so tests can fake them. No DOM in this file.
//
// notify(code, detail) codes, for main.js to turn into text (step 3):
//   'corrupt'        save was unreadable: started fresh, original kept as a backup
//   'repaired'       save was loaded but some values were dropped or fixed: original kept as a backup
//   'backup-failed'  the backup could not be written, so saving is OFF this session (the original is untouched)
//   'newer-version'  save comes from a newer game: not loaded, never overwritten, saving is OFF
//   'unavailable'    localStorage can't be used: the game runs without saving
//   'other-tab'      another tab saved (or reset) since this one loaded: saving is OFF, reload to continue
//   'write-failed'   a write failed (for example storage full): it is retried on the next change; said once
//   'write-ok'       saving works again after 'write-failed'
import { SAVE_VERSION, buildSave, parseSave } from './logic/saveData.js';

export const SAVE_KEY = 'aura-rng-save';
export const BACKUP_KEY = 'aura-rng-save-corrupt';
export const BACKUP_PREV_KEY = 'aura-rng-save-corrupt-prev'; // the backup before the latest one
export const SAVE_DELAY_MS = 1000;

// localStorage, or null when the browser blocks it (reading it can throw).
export function getBrowserStorage() {
  try { return window.localStorage ?? null; } catch { return null; }
}

// The revision number inside stored text. Anything unreadable counts as 0.
function revisionOf(raw) {
  try {
    const revision = JSON.parse(raw)?.revision;
    return Number.isSafeInteger(revision) && revision >= 0 ? revision : 0;
  } catch { return 0; }
}

// `build()` returns the current game state (the same shape buildSave takes). It is called when
// a write happens, never earlier, so the file always holds the latest state.
export function createSaver({
  storage, build, catalog,
  now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout,
  notify = () => {}, delayMs = SAVE_DELAY_MS,
}) {
  let loadedRevision = 0; // revision of the save this tab last read or wrote (0 = none)
  let dirty = false;      // something changed since the last write
  let timer = null;       // at most one pending write
  let locked = false;     // true = never write again this session
  let failing = false;    // a write failed and has not succeeded since

  const stopTimer = () => {
    if (timer !== null) { clearTimer(timer); timer = null; }
  };
  const lock = () => { locked = true; dirty = false; stopTimer(); };

  // Keeps the original text before it can be replaced. Newest in BACKUP_KEY, the one before in
  // BACKUP_PREV_KEY, so at most two small keys. Returns false if it could not be saved.
  function backUp(raw) {
    try {
      const current = storage.getItem(BACKUP_KEY);
      if (current === raw) return true; // same text again (a reload): already kept
      if (current !== null) storage.setItem(BACKUP_PREV_KEY, current);
      storage.setItem(BACKUP_KEY, raw);
      return true;
    } catch { return false; }
  }

  function unavailable() {
    lock();
    notify('unavailable');
    return { status: 'unavailable', state: null, warnings: [], dropped: 0 };
  }

  // Call once at startup. Returns { status, state, warnings, dropped, migratedFrom }.
  // state is null when the game should start fresh.
  function load() {
    if (!storage) return unavailable();
    let raw;
    try { raw = storage.getItem(SAVE_KEY); } catch { return unavailable(); }
    if (raw === null) {
      loadedRevision = 0;
      return { status: 'empty', state: null, warnings: [], dropped: 0 };
    }
    loadedRevision = revisionOf(raw);

    const r = parseSave(raw, catalog, now());
    if (!r.ok && r.reason === 'newer-version') {
      lock(); // never overwrite a save this game doesn't understand
      notify('newer-version', { version: r.version });
      return { status: 'newer-version', state: null, warnings: [], dropped: 0 };
    }

    const status = !r.ok ? 'corrupt' : r.needsBackup ? 'repaired' : 'ok';
    const result = {
      status,
      state: r.ok ? r.state : null,
      warnings: r.warnings ?? [],
      dropped: r.dropped ?? 0,
      migratedFrom: r.migratedFrom ?? null,
    };
    if (status === 'ok') return result;

    // Keep the original BEFORE anything can replace it. No backup, no saving.
    if (backUp(raw)) notify(status, { dropped: result.dropped, warnings: result.warnings });
    else { lock(); notify('backup-failed'); }
    return result;
  }

  // True if another tab wrote (or reset) since this tab last read or wrote.
  function otherTabWrote() {
    const raw = storage.getItem(SAVE_KEY);
    if (raw === null) return loadedRevision > 0; // the save vanished: another tab reset it
    try {
      if (JSON.parse(raw)?.version > SAVE_VERSION) return true; // a newer game wrote it
    } catch { return false; } // unreadable text: nothing worth protecting
    return revisionOf(raw) !== loadedRevision;
  }

  function write() {
    if (locked || !dirty) return false;
    try {
      if (otherTabWrote()) { lock(); notify('other-tab'); return false; }
      const revision = loadedRevision + 1;
      storage.setItem(SAVE_KEY, JSON.stringify(buildSave(build(), revision, now())));
      loadedRevision = revision;
      dirty = false;
      if (failing) { failing = false; notify('write-ok'); }
      return true;
    } catch (error) {
      // dirty stays true, so the next change or flush tries again. No retry loop.
      if (!failing) { failing = true; notify('write-failed', { message: error?.message }); }
      return false;
    }
  }

  // Something changed. Starts a timer only if none is running (a throttle, not a debounce:
  // Auto-Roll changes state every 250 ms, so a timer that restarts each time would never fire).
  function schedule() {
    if (locked) return;
    dirty = true;
    if (timer === null) timer = setTimer(() => { timer = null; write(); }, delayMs);
  }

  // Writes now if anything changed. Safe to call any time, any number of times.
  function flush() {
    stopTimer();
    write();
  }

  // Removes the save and stops all further saving this session (the caller then reloads).
  // Backups are kept. Returns false, still saving normally, if the removal failed.
  function reset() {
    lock();
    try { storage.removeItem(SAVE_KEY); return true; } catch { locked = false; return false; }
  }

  return { load, schedule, flush, reset, isLocked: () => locked };
}