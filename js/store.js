/**
 * store.js
 * Load/save for localStorage key 'deadline_haunt_v2'.
 *
 * Rules enforced here:
 *  - V1 key 'deadline-haunt-v1' is never read, written, or deleted.
 *  - Corrupt JSON or schema mismatch returns { ok: false, reason } and never
 *    overwrites the raw stored value.
 *  - Save failures (e.g. QuotaExceededError) are caught and returned as
 *    { ok: false, reason: 'quota' }; never throws.
 *  - Functions accept an optional `storage` argument (defaults to
 *    globalThis.localStorage) for testability.
 *  - visualHistory is written only when prevPhase or prevVisualBand changed.
 */

export const STORAGE_KEY = 'deadline_haunt_v2';
const SCHEMA_VERSION = 2;

// ── Default structure ─────────────────────────────────────────────────────────

/**
 * Returns a fresh default store value (no task, default preferences, default
 * visualHistory). The caller may then set `.task` before saving.
 */
export function defaultStore() {
  return {
    schemaVersion: SCHEMA_VERSION,
    task: null,
    preferences: { soundEnabled: false },
    visualHistory: { prevPhase: null, prevVisualBand: 0 },
  };
}

// ── Validation ────────────────────────────────────────────────────────────────

/**
 * Minimal schema check: presence of required top-level shape.
 * Returns true when the parsed value looks like a v2 store object.
 */
function isValidSchema(parsed) {
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return false;
  }
  if (parsed.schemaVersion !== SCHEMA_VERSION) {
    return false;
  }
  // preferences must be an object with soundEnabled boolean
  if (
    parsed.preferences === null ||
    typeof parsed.preferences !== 'object' ||
    typeof parsed.preferences.soundEnabled !== 'boolean'
  ) {
    return false;
  }
  // visualHistory must be an object with prevPhase (string|null) and prevVisualBand (number)
  if (
    parsed.visualHistory === null ||
    typeof parsed.visualHistory !== 'object' ||
    !(parsed.visualHistory.prevPhase === null || typeof parsed.visualHistory.prevPhase === 'string') ||
    typeof parsed.visualHistory.prevVisualBand !== 'number'
  ) {
    return false;
  }
  return true;
}

// ── Load ──────────────────────────────────────────────────────────────────────

/**
 * loadStore(storage?) → { ok: true, data } | { ok: false, reason }
 *
 * Reads STORAGE_KEY from storage. Returns:
 *  - { ok: true, data } when the value is absent (returns defaultStore()) or
 *    valid.
 *  - { ok: false, reason: 'corrupt' } when the raw value cannot be parsed as
 *    JSON.
 *  - { ok: false, reason: 'schema_mismatch' } when the parsed value fails the
 *    schema check.
 *
 * Never throws. Never touches the V1 key.
 */
export function loadStore(storage = globalThis.localStorage) {
  try {
    const raw = storage.getItem(STORAGE_KEY);

    // Key absent → return fresh default (no existing data to corrupt)
    if (raw === null) {
      return { ok: true, data: defaultStore() };
    }

    // Attempt JSON parse
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      // Raw value is preserved in storage; we just report the error.
      return { ok: false, reason: 'corrupt' };
    }

    // Schema validation
    if (!isValidSchema(parsed)) {
      return { ok: false, reason: 'schema_mismatch' };
    }

    return { ok: true, data: parsed };
  } catch (err) {
    // Unexpected storage error (e.g. SecurityError in private browsing)
    return { ok: false, reason: 'storage_error' };
  }
}

// ── Save ──────────────────────────────────────────────────────────────────────

/**
 * saveStore(data, storage?) → { ok: true } | { ok: false, reason }
 *
 * Serialises `data` and writes it under STORAGE_KEY. Returns:
 *  - { ok: true } on success.
 *  - { ok: false, reason: 'quota' } when storage is full.
 *  - { ok: false, reason: 'storage_error' } for other write failures.
 *
 * Never throws. Never touches the V1 key.
 */
export function saveStore(data, storage = globalThis.localStorage) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(data));
    return { ok: true };
  } catch (err) {
    if (
      err instanceof DOMException &&
      (err.name === 'QuotaExceededError' || err.name === 'NS_ERROR_DOM_QUOTA_REACHED')
    ) {
      return { ok: false, reason: 'quota' };
    }
    return { ok: false, reason: 'storage_error' };
  }
}

// ── Visual history ────────────────────────────────────────────────────────────

/**
 * saveVisualHistory(prevVisualState, nextVisualState, storage?)
 *   → { ok: true } | { ok: false, reason } | { ok: true, skipped: true }
 *
 * Reads the current stored data, updates only visualHistory when prevPhase or
 * prevVisualBand actually changed, and writes back.
 *
 * nextVisualState shape: { prevPhase, prevVisualBand }
 *   (matches the output shape of deriveVisual).
 *
 * Returns { ok: true, skipped: true } with no write when nothing changed.
 * Returns the saveStore result otherwise.
 * Never throws. Never touches the V1 key.
 */
export function saveVisualHistory(prevVisualState, nextVisualState, storage = globalThis.localStorage) {
  const { prevPhase: oldPhase, prevVisualBand: oldBand } = prevVisualState;
  const { prevPhase: newPhase, prevVisualBand: newBand } = nextVisualState;

  // No-op when nothing changed
  if (oldPhase === newPhase && oldBand === newBand) {
    return { ok: true, skipped: true };
  }

  // Load current state
  const loaded = loadStore(storage);
  if (!loaded.ok) {
    // If we can't read the current store (e.g. corrupt), we still want to save
    // what we have, but we don't want to clobber unreadable data with a partial
    // object. Report the load error.
    return loaded;
  }

  const updated = { ...loaded.data, visualHistory: { prevPhase: newPhase, prevVisualBand: newBand } };
  return saveStore(updated, storage);
}
