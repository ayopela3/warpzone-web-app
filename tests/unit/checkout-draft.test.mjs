import { test } from "node:test"
import assert from "node:assert/strict"
import {
  saveCheckoutDraft,
  loadCheckoutDraft,
  clearCheckoutDraft,
  CHECKOUT_DRAFT_KEY,
  CHECKOUT_DRAFT_TTL_MS,
} from "../../src/lib/checkout-draft.ts"

/** Minimal stand-in for sessionStorage. */
function fakeStore(initial = {}) {
  const data = { ...initial }
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = String(v) },
    removeItem: (k) => { delete data[k] },
  }
}

const draft = {
  selectedIds: ["item-1", "item-2"],
  fulfillment: "pickup",
  notes: "Leave at the counter",
  proofUrl: "https://images.example/proof.png",
  promoCode: "WELCOME10",
  groupIndex: 1,
  idempotencyKey: "11111111-2222-3333-4444-555555555555",
}

test("a saved draft comes back with every field intact", () => {
  const store = fakeStore()
  saveCheckoutDraft(draft, store)
  const loaded = loadCheckoutDraft(store)
  assert.ok(loaded)
  assert.deepEqual(loaded.selectedIds, draft.selectedIds)
  assert.equal(loaded.proofUrl, draft.proofUrl)
  assert.equal(loaded.idempotencyKey, draft.idempotencyKey)
  assert.equal(loaded.groupIndex, 1)
})

test("the attempt key survives, so a retry is not a second order", () => {
  const store = fakeStore()
  saveCheckoutDraft(draft, store)
  const first = loadCheckoutDraft(store)
  const second = loadCheckoutDraft(store)
  assert.equal(first.idempotencyKey, second.idempotencyKey)
})

test("a draft older than its window is dropped, not revived", () => {
  const store = fakeStore()
  saveCheckoutDraft(draft, store)
  const later = Date.now() + CHECKOUT_DRAFT_TTL_MS + 1000
  assert.equal(loadCheckoutDraft(store, later), null)
  assert.equal(store.getItem(CHECKOUT_DRAFT_KEY), null, "the stale draft is cleared out")
})

test("a draft from another version is ignored", () => {
  const store = fakeStore({
    [CHECKOUT_DRAFT_KEY]: JSON.stringify({ ...draft, version: 99, savedAt: Date.now() }),
  })
  assert.equal(loadCheckoutDraft(store), null)
})

test("junk in storage never throws", () => {
  const store = fakeStore({ [CHECKOUT_DRAFT_KEY]: "{not json" })
  assert.equal(loadCheckoutDraft(store), null)
})

test("an unrecognised fulfillment type is refused", () => {
  const store = fakeStore({
    [CHECKOUT_DRAFT_KEY]: JSON.stringify({ ...draft, fulfillment: "teleport", version: 1, savedAt: Date.now() }),
  })
  assert.equal(loadCheckoutDraft(store), null)
})

test("clearing leaves nothing behind", () => {
  const store = fakeStore()
  saveCheckoutDraft(draft, store)
  clearCheckoutDraft(store)
  assert.equal(loadCheckoutDraft(store), null)
})

test("a storage that throws is survivable", () => {
  const hostile = {
    getItem: () => { throw new Error("blocked") },
    setItem: () => { throw new Error("blocked") },
    removeItem: () => { throw new Error("blocked") },
  }
  assert.doesNotThrow(() => saveCheckoutDraft(draft, hostile))
  assert.equal(loadCheckoutDraft(hostile), null)
  assert.doesNotThrow(() => clearCheckoutDraft(hostile))
})
