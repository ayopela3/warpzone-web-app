"use client"

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react"
import { toast } from "sonner"
import type { CartItem } from "@/types"
import { settingsApi, setUnauthorizedHandler } from "@/lib/api-client"

type AuthOutcome = {
  success: boolean
  error?: string
  /** Seconds to wait, when the answer was a rate limit. */
  retryAfter?: number
  profileComplete?: boolean
}

type SessionSnapshot = {
  authenticated: boolean
  userId?: string | null
  userRole?: string | null
  profileComplete?: boolean
  reason?: string
  banReason?: string | null
}

type AppContextValue = {
  cartItems: CartItem[]
  cartCount: number
  cartTotal: number
  isAuthenticated: boolean
  /** False until the server has been asked who this is. */
  authResolved: boolean
  userId: string | null
  userRole: string | null
  fiatSymbol: string
  setFiatSymbol: (symbol: string) => void
  addToCart: (item: Omit<CartItem, "quantity">, qty?: number, maxQuantity?: number) => void
  removeFromCart: (id: string) => void
  updateCartQuantity: (id: string, quantity: number) => void
  clearCart: () => void
  signUp: (email: string, password: string) => Promise<AuthOutcome>
  signIn: (email: string, password: string) => Promise<AuthOutcome>
  signOut: () => Promise<void>
  /**
   * Re-read the session from the server; also re-issues the role cookie.
   * `hop` marks the call made by the middleware's /auth/refresh detour, which
   * arms a short-lived guard against redirect loops.
   */
  refreshSession: (options?: { hop?: boolean }) => Promise<SessionSnapshot>
  requireAuth: () => boolean
}

/** Paths that are useless without a session, so a 401 should bounce to sign-in. */
const SESSION_REQUIRED_PATHS = ["/checkout", "/dashboard", "/seller", "/admin", "/auth/complete-profile"]

const AppContext = createContext<AppContextValue | undefined>(undefined)

const cartStorageKey = "warpzone-cart"
/**
 * Legacy key. The session id used to live here and be sent as a Bearer token,
 * which both defeated the httpOnly cookie and outlived the session itself —
 * the browser kept claiming to be signed in for as long as the key existed.
 * The cookie is the credential now; this is only ever removed.
 */
const legacySessionIdKey = "warpzone-session-id"
const userIdKey = "warpzone-user-id"
const userRoleKey = "warpzone-user-role"

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [cartItems, setCartItems] = useState<CartItem[]>(() => {
    if (typeof window === "undefined") {
      return []
    }
    try {
      const savedCart = window.localStorage.getItem(cartStorageKey)
      return savedCart ? JSON.parse(savedCart) as CartItem[] : []
    } catch {
      return []
    }
  })

  // Optimistic first paint only. The server is asked on mount and wins.
  const [isAuthenticated, setIsAuthenticated] = useState(() => {
    if (typeof window === "undefined") {
      return false
    }
    return !!window.localStorage.getItem(userIdKey)
  })

  const [authResolved, setAuthResolved] = useState(false)

  const [userId, setUserId] = useState<string | null>(() => {
    if (typeof window === "undefined") {
      return null
    }
    return window.localStorage.getItem(userIdKey)
  })

  const [userRole, setUserRole] = useState<string | null>(() => {
    if (typeof window === "undefined") {
      return null
    }
    return window.localStorage.getItem(userRoleKey)
  })

  const [fiatSymbol, setFiatSymbol] = useState("$")

  useEffect(() => {
    settingsApi.getFiat()
      .then((data) => { if (data.success && data.fiatSymbol) setFiatSymbol(data.fiatSymbol) })
      .catch((err) => console.error("Failed to fetch fiat symbol:", err))
  }, [])

  useEffect(() => {
    window.localStorage.setItem(cartStorageKey, JSON.stringify(cartItems))
  }, [cartItems])

  const addToCart = useCallback((item: Omit<CartItem, "quantity">, qty: number = 1, maxQuantity?: number) => {
    setCartItems((currentItems) => {
      const existingItem = currentItems.find((cartItem) => cartItem.id === item.id)

      if (existingItem) {
        const newQuantity = existingItem.quantity + qty
        const capped = maxQuantity !== undefined ? Math.min(newQuantity, maxQuantity) : newQuantity
        return currentItems.map((cartItem) =>
          cartItem.id === item.id
            ? { ...cartItem, quantity: capped }
            : cartItem
        )
      }

      if (maxQuantity === 0) {
        return currentItems
      }

      const initial = maxQuantity !== undefined ? Math.min(qty, maxQuantity) : qty
      return [...currentItems, { ...item, quantity: initial }]
    })
  }, [])

  const removeFromCart = useCallback((id: string) => {
    setCartItems((currentItems) => currentItems.filter((item) => item.id !== id))
  }, [])

  const updateCartQuantity = useCallback((id: string, quantity: number) => {
    if (quantity < 1) {
      removeFromCart(id)
      return
    }

    setCartItems((currentItems) =>
      currentItems.map((item) => {
        if (item.id !== id) return item
        const capped = item.maxQuantity !== undefined
          ? Math.min(quantity, item.maxQuantity)
          : quantity
        return { ...item, quantity: capped }
      })
    )
  }, [removeFromCart])

  const clearCart = useCallback(() => {
    setCartItems([])
  }, [])

  /** Shared by signUp and signIn: both routes answer in the same shape. */
  const adoptSession = useCallback((data: {
    userId?: string
    userRole?: string
    profileComplete?: boolean
  }) => {
    window.localStorage.removeItem(legacySessionIdKey)
    if (data.userId) window.localStorage.setItem(userIdKey, data.userId)
    window.localStorage.setItem(userRoleKey, data.userRole || "regular-user")
    setIsAuthenticated(true)
    setAuthResolved(true)
    setUserId(data.userId ?? null)
    setUserRole(data.userRole || "regular-user")
  }, [])

  const signUp = useCallback(async (email: string, password: string): Promise<AuthOutcome> => {
    try {
      const response = await fetch("/api/auth/signup", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      })
      const data = await response.json()
      if (data.success) {
        // Signing up signs you in — one request, one session.
        adoptSession(data)
        return { success: true, profileComplete: data.profileComplete ?? false }
      }
      return {
        success: false,
        error: data.error || "Sign up failed",
        retryAfter: typeof data.retryAfter === "number" ? data.retryAfter : undefined,
      }
    } catch {
      return { success: false, error: "Network error" }
    }
  }, [adoptSession])

  const signIn = useCallback(async (email: string, password: string): Promise<AuthOutcome> => {
    try {
      const response = await fetch("/api/auth/signin", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      })
      const data = await response.json()
      if (data.success) {
        // The session itself lives in an httpOnly cookie set by the route.
        // Only display state is cached here, for first paint.
        adoptSession(data)
        return { success: true, profileComplete: data.profileComplete as boolean }
      }
      return {
        success: false,
        error: data.error || "Sign in failed",
        retryAfter: typeof data.retryAfter === "number" ? data.retryAfter : undefined,
      }
    } catch {
      return { success: false, error: "Network error" }
    }
  }, [adoptSession])

  /** Drop every trace of the signed-in user on this device. */
  const clearLocalAuth = useCallback(() => {
    window.localStorage.removeItem(legacySessionIdKey)
    window.localStorage.removeItem(userIdKey)
    window.localStorage.removeItem(userRoleKey)
    setIsAuthenticated(false)
    setUserId(null)
    setUserRole(null)
    setAuthResolved(true)
  }, [])

  const signOut = useCallback(async () => {
    try {
      await fetch("/api/auth/signout", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
      })
    } catch {
      // Ignore signout errors — the local state is cleared either way.
    }
    clearLocalAuth()
  }, [clearLocalAuth])

  /**
   * Ask the server who this browser is. This is the authority: it expires
   * stale sessions, picks up a role an admin changed, and re-issues the
   * signed role cookie the Edge middleware reads.
   */
  const refreshSession = useCallback(async (
    options?: { hop?: boolean },
  ): Promise<SessionSnapshot> => {
    try {
      const response = await fetch(options?.hop ? "/api/auth/session?hop=1" : "/api/auth/session", {
        credentials: "same-origin",
        headers: { Accept: "application/json" },
        cache: "no-store",
      })

      // A database blip must not look like a logout — keep what we have.
      if (!response.ok) {
        setAuthResolved(true)
        return { authenticated: isAuthenticated, userId, userRole }
      }

      const data = (await response.json()) as SessionSnapshot & { success: boolean }

      if (data.authenticated) {
        window.localStorage.removeItem(legacySessionIdKey)
        if (data.userId) window.localStorage.setItem(userIdKey, data.userId)
        if (data.userRole) window.localStorage.setItem(userRoleKey, data.userRole)
        setIsAuthenticated(true)
        setUserId(data.userId ?? null)
        setUserRole(data.userRole ?? null)
        setAuthResolved(true)
        return data
      }

      clearLocalAuth()
      return data
    } catch {
      // Offline: leave the current state alone rather than signing out.
      setAuthResolved(true)
      return { authenticated: isAuthenticated, userId, userRole }
    }
  }, [clearLocalAuth, isAuthenticated, userId, userRole])

  // Keep a ref so the 401 handler never has to be re-registered.
  const isAuthenticatedRef = useRef(isAuthenticated)
  useEffect(() => {
    isAuthenticatedRef.current = isAuthenticated
  }, [isAuthenticated])

  // Ask the server who we are, once, on first mount.
  const hydratedRef = useRef(false)
  useEffect(() => {
    if (hydratedRef.current) return
    hydratedRef.current = true
    void refreshSession()
  }, [refreshSession])

  /**
   * Any API call answering 401 means the session is gone. Before this, the
   * UI kept pretending to be signed in and every action failed silently.
   */
  useEffect(() => {
    setUnauthorizedHandler(() => {
      // A guest hitting a protected endpoint is normal, not an expiry.
      if (!isAuthenticatedRef.current) return

      clearLocalAuth()
      toast.error("Your session expired. Please sign in again.")

      const path = window.location.pathname + window.location.search
      const needsSession = SESSION_REQUIRED_PATHS.some(
        (p) => path === p || path.startsWith(`${p}/`) || path.startsWith(`${p}?`),
      )
      if (needsSession) {
        window.location.assign(`/auth/signin?next=${encodeURIComponent(path)}`)
      }
    })

    return () => setUnauthorizedHandler(null)
  }, [clearLocalAuth])

  const requireAuth = useCallback(() => {
    if (isAuthenticated) {
      return true
    }

    toast.error("Please sign in before continuing.")
    return false
  }, [isAuthenticated])

  const value = useMemo<AppContextValue>(() => {
    const cartCount = cartItems.reduce((total, item) => total + item.quantity, 0)
    const cartTotal = cartItems.reduce((total, item) => total + item.price * item.quantity, 0)

    return {
      cartItems,
      cartCount,
      cartTotal,
      isAuthenticated,
      authResolved,
      userId,
      userRole,
      fiatSymbol,
      setFiatSymbol,
      addToCart,
      removeFromCart,
      updateCartQuantity,
      clearCart,
      signUp,
      signIn,
      signOut,
      refreshSession,
      requireAuth,
    }
  }, [cartItems, isAuthenticated, authResolved, userId, userRole, fiatSymbol, setFiatSymbol, addToCart, removeFromCart, updateCartQuantity, clearCart, signUp, signIn, signOut, refreshSession, requireAuth])

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const context = useContext(AppContext)

  if (!context) {
    throw new Error("useApp must be used within AppProvider")
  }

  return context
}
