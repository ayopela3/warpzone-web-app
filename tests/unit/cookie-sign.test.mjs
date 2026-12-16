/**
 * Unit tests for the signed role cookie.
 *
 * The regression these lock down: with no COOKIE_SECRET configured,
 * verification used to return the payload unverified, so `wz_role=admin`
 * typed into a browser walked straight past the Edge route guard. In
 * production a missing secret must now fail closed.
 *
 * Run: node --test tests/unit/cookie-sign.test.mjs
 */
import test from "node:test"
import assert from "node:assert/strict"

const SECRET = "test-secret-not-used-anywhere-real"

/** Fresh module instance, so the env is read as the test sets it. */
async function loadWith({ secret, nodeEnv }) {
  const previousSecret = process.env.COOKIE_SECRET
  const previousEnv = process.env.NODE_ENV

  if (secret === undefined) delete process.env.COOKIE_SECRET
  else process.env.COOKIE_SECRET = secret
  process.env.NODE_ENV = nodeEnv

  const module = await import(`../../src/lib/cookie-sign.ts?case=${encodeURIComponent(`${secret}-${nodeEnv}`)}`)

  return {
    module,
    restore() {
      if (previousSecret === undefined) delete process.env.COOKIE_SECRET
      else process.env.COOKIE_SECRET = previousSecret
      process.env.NODE_ENV = previousEnv
    },
  }
}

test("a signed value round-trips", async () => {
  const { module, restore } = await loadWith({ secret: SECRET, nodeEnv: "production" })
  try {
    const signed = await module.signCookieValue("seller")
    assert.notEqual(signed, "seller", "value should carry a signature")
    assert.equal(await module.verifyCookieValue(signed), "seller")
  } finally {
    restore()
  }
})

test("a hand-written or tampered value is rejected", async () => {
  const { module, restore } = await loadWith({ secret: SECRET, nodeEnv: "production" })
  try {
    assert.equal(await module.verifyCookieValue("admin"), null, "unsigned value")

    const signed = await module.signCookieValue("regular-user")
    const [, signature] = signed.split(".")
    assert.equal(await module.verifyCookieValue(`admin.${signature}`), null, "swapped payload")
    assert.equal(await module.verifyCookieValue("admin.not-base64!!"), null, "junk signature")
  } finally {
    restore()
  }
})

test("production without a secret fails closed", async () => {
  const { module, restore } = await loadWith({ secret: undefined, nodeEnv: "production" })
  try {
    assert.equal(await module.verifyCookieValue("admin"), null)
    assert.equal(await module.verifyCookieValue("admin.anything"), null)
  } finally {
    restore()
  }
})

test("development without a secret still works locally", async () => {
  const { module, restore } = await loadWith({ secret: undefined, nodeEnv: "development" })
  try {
    assert.equal(await module.verifyCookieValue("admin"), "admin")
    // A value left over from a signed environment loses its signature part.
    assert.equal(await module.verifyCookieValue("seller.oldsig"), "seller")
  } finally {
    restore()
  }
})
