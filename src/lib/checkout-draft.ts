/**
 * Checkout is pay-first: the customer transfers money by QR and uploads a
 * screenshot before the order exists. Anything that interrupts the page
 * between those two moments — an expired session, a reload, a dropped
 * connection — used to lose the uploaded proof and leave them having paid for
 * nothing they could point at.
 *
 * So the draft is written to sessionStorage as soon as there is something
 * worth keeping, and read back when checkout opens again. It holds no money
 * and no personal detail: item ids, the choices made on the page, and the URL
 * of an already-uploaded image.
 */

export const CHECKOUT_DRAFT_KEY = "warpzone-checkout-draft"

/** Longer than a payment takes, short enough that a stale cart is not revived. */
export const CHECKOUT_DRAFT_TTL_MS = 2 * 60 * 60 * 1000

export type CheckoutDraft = {
  version: 1
  savedAt: number
  /** Cart item ids chosen for this checkout. */
  selectedIds: string[]
  fulfillment: "pickup" | "shipping"
  notes: string
  /** R2 URL of the payment screenshot already uploaded. */
  proofUrl: string | null
  promoCode: string | null
  /** Which seller group was being paid. */
  groupIndex: number
  /**
   * The key the order attempt carries. Kept with the draft so a retry after a
   * re-sign-in is still the same attempt, not a second order.
   */
  idempotencyKey: string
}

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">

function getStore(storage?: StorageLike): StorageLike | null {
  if (storage) return storage
  if (typeof window === "undefined") return null
  try {
    return window.sessionStorage
  } catch {
    // Private-mode browsers can throw on access rather than on use.
    return null
  }
}

export function saveCheckoutDraft(
  draft: Omit<CheckoutDraft, "version" | "savedAt">,
  storage?: StorageLike,
): void {
  const store = getStore(storage)
  if (!store) return
  const payload: CheckoutDraft = { ...draft, version: 1, savedAt: Date.now() }
  try {
    store.setItem(CHECKOUT_DRAFT_KEY, JSON.stringify(payload))
  } catch {
    // A full or disabled store is not worth failing a checkout over.
  }
}

/** Returns the draft only when it is this version, unexpired and well-formed. */
export function loadCheckoutDraft(storage?: StorageLike, now = Date.now()): CheckoutDraft | null {
  const store = getStore(storage)
  if (!store) return null

  let raw: string | null
  try {
    raw = store.getItem(CHECKOUT_DRAFT_KEY)
  } catch {
    return null
  }
  if (!raw) return null

  try {
    const parsed = JSON.parse(raw) as Partial<CheckoutDraft>
    if (parsed.version !== 1) return null
    if (typeof parsed.savedAt !== "number" || now - parsed.savedAt > CHECKOUT_DRAFT_TTL_MS) {
      clearCheckoutDraft(storage)
      return null
    }
    if (!Array.isArray(parsed.selectedIds) || typeof parsed.idempotencyKey !== "string") return null
    if (parsed.fulfillment !== "pickup" && parsed.fulfillment !== "shipping") return null

    return {
      version: 1,
      savedAt: parsed.savedAt,
      selectedIds: parsed.selectedIds.filter((id): id is string => typeof id === "string"),
      fulfillment: parsed.fulfillment,
      notes: typeof parsed.notes === "string" ? parsed.notes : "",
      proofUrl: typeof parsed.proofUrl === "string" ? parsed.proofUrl : null,
      promoCode: typeof parsed.promoCode === "string" ? parsed.promoCode : null,
      groupIndex: Number.isInteger(parsed.groupIndex) ? (parsed.groupIndex as number) : 0,
      idempotencyKey: parsed.idempotencyKey,
    }
  } catch {
    return null
  }
}

export function clearCheckoutDraft(storage?: StorageLike): void {
  const store = getStore(storage)
  if (!store) return
  try {
    store.removeItem(CHECKOUT_DRAFT_KEY)
  } catch {
    // Nothing to do; the draft expires on its own.
  }
}
