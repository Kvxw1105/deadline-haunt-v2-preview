/**
 * tests/store.test.mjs
 * Tests for js/store.js — in-memory fake storage, no DOM required.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  STORAGE_KEY,
  defaultStore,
  loadStore,
  saveStore,
  saveVisualHistory,
} from '../js/store.js';

// ── In-memory fake storage ────────────────────────────────────────────────────

/**
 * Creates a minimal localStorage-compatible object backed by a plain Map.
 * Accepts an optional `items` object to pre-populate keys.
 */
function fakeStorage(items = {}) {
  const store = new Map(Object.entries(items));
  return {
    getItem(key) { return store.has(key) ? store.get(key) : null; },
    setItem(key, value) { store.set(key, value); },
    removeItem(key) { store.delete(key); },
    // Expose the underlying Map for inspection in tests.
    _map: store,
  };
}

/**
 * Creates a fake storage whose setItem always throws a QuotaExceededError.
 */
function quotaStorage() {
  const base = fakeStorage();
  base.setItem = (_key, _value) => {
    const err = new DOMException('QuotaExceededError', 'QuotaExceededError');
    throw err;
  };
  return base;
}

// ── Constants ─────────────────────────────────────────────name────────────────

const V1_KEY = 'deadline-haunt-v1';

// ── Helpers ───────────────────────────────────────────────────────────────────

function makeValidStore(overrides = {}) {
  return {
    ...defaultStore(),
    ...overrides,
  };
}

// ── Round-trip: save then load ────────────────────────────────────────────────

test('round-trip: save then load returns the same data', () => {
  const storage = fakeStorage();
  const data = makeValidStore({
    task: {
      id: 't1',
      title: 'Test task',
      createdAt: 1000,
      startAt: 1000,
      originalDeadlineAt: 5000,
      deadlineAt: 5000,
      completedAt: null,
      steps: [],
      events: [],
    },
    preferences: { soundEnabled: true },
    visualHistory: { prevPhase: 'uneasy', prevVisualBand: 1 },
  });

  const saveResult = saveStore(data, storage);
  assert.equal(saveResult.ok, true, 'save should succeed');

  const loadResult = loadStore(storage);
  assert.equal(loadResult.ok, true, 'load should succeed');
  assert.deepEqual(loadResult.data, data, 'loaded data must equal saved data');
});

test('round-trip: absent key returns default store', () => {
  const storage = fakeStorage();
  const result = loadStore(storage);
  assert.equal(result.ok, true);
  assert.deepEqual(result.data, defaultStore());
});

test('defaultStore has schemaVersion 2, soundEnabled false, and null prevPhase', () => {
  const d = defaultStore();
  assert.equal(d.schemaVersion, 2);
  assert.equal(d.preferences.soundEnabled, false);
  assert.equal(d.visualHistory.prevPhase, null);
  assert.equal(d.visualHistory.prevVisualBand, 0);
});

// ── Corrupt JSON ──────────────────────────────────────────────────────────────

test('corrupt JSON: returns { ok: false, reason: "corrupt" }', () => {
  const raw = '{ not valid json ;;;';
  const storage = fakeStorage({ [STORAGE_KEY]: raw });

  const result = loadStore(storage);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'corrupt');
});

test('corrupt JSON: raw stored value is preserved after failed load', () => {
  const raw = '{ not valid json ;;;';
  const storage = fakeStorage({ [STORAGE_KEY]: raw });

  loadStore(storage);  // attempt load

  // Raw value must be unchanged
  assert.equal(storage.getItem(STORAGE_KEY), raw,
    'corrupt raw value must not be overwritten by loadStore');
});

// ── Schema mismatch ───────────────────────────────────────────────────────────

test('schema mismatch: wrong schemaVersion returns { ok: false, reason: "schema_mismatch" }', () => {
  const data = { ...defaultStore(), schemaVersion: 1 };
  const storage = fakeStorage({ [STORAGE_KEY]: JSON.stringify(data) });

  const result = loadStore(storage);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'schema_mismatch');
});

test('schema mismatch: missing preferences returns schema_mismatch', () => {
  const data = { schemaVersion: 2, task: null, visualHistory: { prevPhase: null, prevVisualBand: 0 } };
  const storage = fakeStorage({ [STORAGE_KEY]: JSON.stringify(data) });

  const result = loadStore(storage);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'schema_mismatch');
});

test('schema mismatch: missing visualHistory returns schema_mismatch', () => {
  const data = { schemaVersion: 2, task: null, preferences: { soundEnabled: false } };
  const storage = fakeStorage({ [STORAGE_KEY]: JSON.stringify(data) });

  const result = loadStore(storage);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'schema_mismatch');
});

test('schema mismatch: raw value is preserved after failed load', () => {
  const data = { ...defaultStore(), schemaVersion: 99 };
  const raw = JSON.stringify(data);
  const storage = fakeStorage({ [STORAGE_KEY]: raw });

  loadStore(storage);

  assert.equal(storage.getItem(STORAGE_KEY), raw,
    'mismatched raw value must not be overwritten by loadStore');
});

// ── V1 key isolation ──────────────────────────────────────────────────────────

test('V1 key is not read by loadStore even when present', () => {
  const v1Data = JSON.stringify({ schemaVersion: 1, task: null });
  const storage = fakeStorage({
    [V1_KEY]: v1Data,
    // No V2 key present
  });

  // loadStore must not interact with the V1 key
  const result = loadStore(storage);

  // Should return default store (key absent), not the V1 data
  assert.equal(result.ok, true);
  assert.equal(result.data.schemaVersion, 2, 'must return V2 default, not V1 data');
});

test('V1 key is not written by saveStore', () => {
  const storage = fakeStorage({ [V1_KEY]: 'original-v1-data' });

  saveStore(defaultStore(), storage);

  assert.equal(storage.getItem(V1_KEY), 'original-v1-data',
    'V1 key must be unchanged after saveStore');
  assert.equal(storage._map.has(V1_KEY), true, 'V1 key must still exist');
});

test('V1 key is not deleted or modified by any store operation', () => {
  const v1Sentinel = '{"schemaVersion":1}';
  const storage = fakeStorage({ [V1_KEY]: v1Sentinel });

  // Run all store operations
  saveStore(defaultStore(), storage);
  loadStore(storage);
  saveVisualHistory(
    { prevPhase: null, prevVisualBand: 0 },
    { prevPhase: 'uneasy', prevVisualBand: 1 },
    storage,
  );

  assert.equal(storage.getItem(V1_KEY), v1Sentinel,
    'V1 key must remain exactly as set after all store operations');
});

// ── visualHistory: no-op when unchanged ──────────────────────────────────────

test('saveVisualHistory is a no-op (no write) when prevPhase and prevVisualBand are unchanged', () => {
  const storage = fakeStorage();
  // Seed the store
  saveStore(defaultStore(), storage);

  const rawBefore = storage.getItem(STORAGE_KEY);

  const result = saveVisualHistory(
    { prevPhase: null, prevVisualBand: 0 },
    { prevPhase: null, prevVisualBand: 0 },
    storage,
  );

  assert.equal(result.ok, true);
  assert.equal(result.skipped, true, 'should be skipped when nothing changed');

  // Raw value must not have been updated (no write occurred)
  assert.equal(storage.getItem(STORAGE_KEY), rawBefore,
    'storage must not be written when visualHistory is unchanged');
});

test('saveVisualHistory writes when prevPhase changes', () => {
  const storage = fakeStorage();
  saveStore(defaultStore(), storage);

  const result = saveVisualHistory(
    { prevPhase: null, prevVisualBand: 0 },
    { prevPhase: 'uneasy', prevVisualBand: 0 },
    storage,
  );

  assert.equal(result.ok, true);
  assert.equal(result.skipped, undefined, 'should not be skipped when phase changed');

  const loaded = loadStore(storage);
  assert.equal(loaded.ok, true);
  assert.equal(loaded.data.visualHistory.prevPhase, 'uneasy');
  assert.equal(loaded.data.visualHistory.prevVisualBand, 0);
});

test('saveVisualHistory writes when prevVisualBand changes', () => {
  const storage = fakeStorage();
  saveStore(defaultStore(), storage);

  const result = saveVisualHistory(
    { prevPhase: null, prevVisualBand: 0 },
    { prevPhase: null, prevVisualBand: 2 },
    storage,
  );

  assert.equal(result.ok, true);
  assert.equal(result.skipped, undefined, 'should not be skipped when band changed');

  const loaded = loadStore(storage);
  assert.equal(loaded.ok, true);
  assert.equal(loaded.data.visualHistory.prevPhase, null);
  assert.equal(loaded.data.visualHistory.prevVisualBand, 2);
});

test('saveVisualHistory writes when both prevPhase and prevVisualBand change', () => {
  const storage = fakeStorage();
  saveStore(defaultStore(), storage);

  saveVisualHistory(
    { prevPhase: null, prevVisualBand: 0 },
    { prevPhase: 'possessed', prevVisualBand: 2 },
    storage,
  );

  const loaded = loadStore(storage);
  assert.equal(loaded.ok, true);
  assert.deepEqual(loaded.data.visualHistory, { prevPhase: 'possessed', prevVisualBand: 2 });
});

test('saveVisualHistory preserves task and preferences when updating visualHistory', () => {
  const storage = fakeStorage();
  const originalData = makeValidStore({
    task: { id: 'task1', title: 'Keep me', steps: [], events: [],
            createdAt: 1, startAt: 1, originalDeadlineAt: 9999,
            deadlineAt: 9999, completedAt: null },
    preferences: { soundEnabled: true },
    visualHistory: { prevPhase: 'safe', prevVisualBand: 0 },
  });
  saveStore(originalData, storage);

  saveVisualHistory(
    { prevPhase: 'safe', prevVisualBand: 0 },
    { prevPhase: 'uneasy', prevVisualBand: 1 },
    storage,
  );

  const loaded = loadStore(storage);
  assert.equal(loaded.ok, true);
  assert.equal(loaded.data.task.title, 'Keep me', 'task must be preserved');
  assert.equal(loaded.data.preferences.soundEnabled, true, 'preferences must be preserved');
  assert.deepEqual(loaded.data.visualHistory, { prevPhase: 'uneasy', prevVisualBand: 1 });
});

// ── Save failure (quota) ──────────────────────────────────────────────────────

test('saveStore does not throw on QuotaExceededError, returns { ok: false, reason: "quota" }', () => {
  const storage = quotaStorage();

  let result;
  assert.doesNotThrow(() => {
    result = saveStore(defaultStore(), storage);
  }, 'saveStore must not throw on quota error');

  assert.equal(result.ok, false);
  assert.equal(result.reason, 'quota');
});

test('saveVisualHistory does not throw when underlying saveStore hits quota', () => {
  // First, seed valid data with a normal storage, then swap to quota storage for the write.
  const readStorage = fakeStorage();
  saveStore(defaultStore(), readStorage);
  const rawData = readStorage.getItem(STORAGE_KEY);

  // Create a storage that can read but throws on write
  const mixedStorage = fakeStorage({ [STORAGE_KEY]: rawData });
  mixedStorage.setItem = (_key, _value) => {
    throw new DOMException('QuotaExceededError', 'QuotaExceededError');
  };

  let result;
  assert.doesNotThrow(() => {
    result = saveVisualHistory(
      { prevPhase: null, prevVisualBand: 0 },
      { prevPhase: 'haunted', prevVisualBand: 3 },
      mixedStorage,
    );
  }, 'saveVisualHistory must not throw on quota error');

  assert.equal(result.ok, false);
  assert.equal(result.reason, 'quota');
});

test('loadStore does not throw, even if storage.getItem throws', () => {
  const errorStorage = {
    getItem() { throw new Error('SecurityError'); },
    setItem() {},
    removeItem() {},
  };

  let result;
  assert.doesNotThrow(() => {
    result = loadStore(errorStorage);
  }, 'loadStore must not throw');

  assert.equal(result.ok, false);
  assert.equal(result.reason, 'storage_error');
});
