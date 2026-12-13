/** All shared domain types for The Warpzone */

export type UserRole = "regular-user" | "seller" | "admin"

export type ReportReason = "joy_bidding" | "non_payment" | "other"

export type ReportStatus = "pending" | "dismissed" | "banned"

export type UserReport = {
  id: string
  reason: ReportReason
  details: string | null
  reference_type: string | null
  reference_id: string | null
  status: ReportStatus
  admin_note: string | null
  created_at: string
  resolved_at: string | null
  reporter_profile_id: string | null
  reporter_name: string | null
  reporter_email: string | null
  reported_profile_id: string | null
  reported_name: string | null
  reported_is_banned: 0 | 1
  reported_user_id: string
  reported_email: string | null
}

export type AdminUser = {
  user_id: string
  email: string
  created_at: string
  profile_id: string | null
  full_name: string | null
  role: UserRole | null
  business_name: string | null
  is_banned: 0 | 1
  ban_reason: string | null
}

export type ApprovalStatus = "pending" | "approved" | "rejected"

export type AuctionStatus = "upcoming" | "active" | "ended"

export type TournamentStatus = "upcoming" | "open" | "past"

/**
 * Full order status lifecycle:
 *  pending_payment      → buyer placed order, awaiting payment via QR
 *  confirming_payment   → seller is verifying the payment
 *  confirmed            → payment accepted; item reserved for buyer
 *  ready_for_pickup     → item prepared; buyer can collect in-store
 *  shortlisted          → stock may be limited; seller reviewing allocation
 *  out_of_stock         → item unavailable; refund required
 *  cancelled            → order cancelled by either party
 */
export type OrderStatus =
  | "pending_payment"
  | "payment_submitted"
  | "confirming_payment"
  | "confirmed"
  | "processing"
  | "ready_for_pickup"
  | "shortlisted"
  | "out_of_stock"
  | "cancelled"

export type FulfillmentType = "pickup" | "shipping"

export type PromoDiscountType = "percentage" | "fixed"

export type PromoCode = {
  id: string
  seller_id: string
  code: string
  description: string | null
  discount_type: PromoDiscountType
  discount_value: number
  max_discount_amount: number | null
  min_order_amount: number
  usage_limit: number | null
  used_count: number
  per_user_limit: number
  starts_at: string | null
  expires_at: string | null
  is_active: number
  created_at: string
  updated_at: string
}

export type ProductCondition =
  | "NEW"
  | "LIKE NEW"
  | "GOOD"
  | "FAIR"
  | "POOR"
  | "DAMAGED"

// ---------------------------------------------------------------------------
// Product
// ---------------------------------------------------------------------------

export type Product = {
  id: string
  sku: string
  name: string
  category: string
  rarity: string | null
  description: string | null
  image_url: string | null
  condition: ProductCondition
  approval_status: ApprovalStatus
  created_by: string | null
  price: number
  quantity: number
  featured: number
  is_active: number
  created_at: string
  updated_at: string
  /** Joined from profiles */
  seller_name?: string | null
  seller_business?: string | null
  /** Joined from product_listings - the actual seller profile id for checkout */
  listing_seller_id?: string | null
  /** Joined from product_listings - the concrete listing to buy */
  listing_id?: string | null
}

export type ProductListItem = Pick<
  Product,
  | "id"
  | "sku"
  | "name"
  | "category"
  | "rarity"
  | "image_url"
  | "approval_status"
  | "created_at"
  | "price"
  | "quantity"
  | "featured"
  | "is_active"
  | "seller_name"
>

// ---------------------------------------------------------------------------
// Auction
// ---------------------------------------------------------------------------

export type Auction = {
  id: string
  title: string
  description: string | null
  category: string
  condition: string
  rarity: string | null
  image_url: string | null
  starting_price: number
  current_bid: number
  min_bid_increment: number
  start_time: string
  end_time: string
  status: AuctionStatus
  /** Present on seller/admin-scoped responses; absent on the public listing. */
  approval_status?: "pending" | "approved" | "rejected"
  /** Joined from profiles */
  seller_name: string | null
  business_name: string | null
  /** Optional link to a JustTCG card, for the price-reference chart */
  pokemon_card_id?: string | null
  pokemon_card_name?: string | null
  pokemon_card_image?: string | null
}

export type PokemonCardSearchResult = {
  id: string
  name: string
  set_name: string
  image_small: string
}

export type PokemonPriceSnapshot = {
  captured_on: string
  market_price: number | null
  low_price: number | null
  mid_price: number | null
  high_price: number | null
  cardmarket_avg: number | null
}

// ---------------------------------------------------------------------------
// Tournament
// ---------------------------------------------------------------------------

export type Tournament = {
  id: string
  name: string
  tournament_date: string
  location: string | null
  format: string | null
  prize_pool: string | null
  registered_players: number
  player_size: number
  status: TournamentStatus
  preregistration_fee: number
  description: string
  /** 1 if the authenticated user is already registered, 0 or undefined otherwise */
  user_registered?: 0 | 1
}

// ---------------------------------------------------------------------------
// Cart
// ---------------------------------------------------------------------------

export type CartItem = {
  id: string
  name: string
  price: number
  category: string
  quantity: number
  /** Stock limit — enforced when updating quantity in cart */
  maxQuantity?: number
  /** "product" (default) or "pre_order" */
  itemType?: "product" | "pre_order"
  /** Set when itemType === "pre_order" */
  preOrderId?: string
  /** Seller profile id — needed to look up payment QR */
  seller_id?: string
  /** Concrete product listing id — needed to submit unambiguous product orders */
  listing_id?: string
}

// ---------------------------------------------------------------------------
// Pre-Orders
// ---------------------------------------------------------------------------

export type PreOrderStatus = "active" | "closed"

export type PreOrder = {
  id: string
  title: string
  description: string | null
  game: string
  image_url: string | null
  price: number /** Price shown to buyer (downpayment or full price) */
  full_price: number /** Total price buyer must eventually pay */
  downpayment_amount: number | null /** If set, buyer only pays this amount initially */
  downpayment_pct: number | null /** e.g. 0.30 = 30% downpayment required */
  cutoff_date: string | null /** After this date buyers can no longer reserve */
  release_date: string
  status: PreOrderStatus
  approval_status: ApprovalStatus
  seller_id: string | null
  max_slots: number | null
  created_at: string
  updated_at: string
  /** Joined — seller's display name */
  seller_name?: string | null
  seller_business?: string | null
  /** Joined — total reservations so far */
  reservation_count?: number
  /** Whether the current user has already reserved */
  user_reserved?: boolean
  user_quantity?: number
  /** Joined — user's allocation status */
  user_allocation_status?: 'pending' | 'allocated' | 'shortlisted' | 'refunded'
  /** Joined — user's payment status */
  user_downpayment_paid?: boolean
  user_total_paid?: number
  user_remaining_balance?: number
  /** Joined — customer reservation details for admin/seller dashboards */
  reservations?: string /** Packed: name|email|reservation_id|quantity|is_paid|total_paid|reserved_at */
}

export type PreOrderCustomerInfo = {
  reservationId: string
  customerName: string
  customerEmail: string
  quantity: number
  isPaid: boolean
  totalPaid: number
  reservedAt: string
}

export type PreOrderReservation = {
  id: string
  pre_order_id: string
  user_id: string
  quantity: number
  /** Price snapshot at reservation time */
  unit_price: number
  unit_full_price: number
  reserved_at: string
  /** Legacy paid flag — set by seller via Mark Paid button. 0 | 1 from SQLite */
  paid: number
  /** Downpayment tracking */
  downpayment_paid: boolean
  downpayment_amount: number
  total_paid: number
  remaining_balance: number
  allocation_status: 'pending' | 'allocated' | 'shortlisted' | 'refunded'
  /** Joined from pre_orders */
  title?: string
  game?: string
  image_url?: string | null
  price?: number
  full_price?: number
  downpayment?: number | null
  release_date?: string
  status?: PreOrderStatus
}

// ---------------------------------------------------------------------------
// Wallet
// ---------------------------------------------------------------------------

export type WalletCredit = {
  id: string
  user_id: string
  amount: number
  created_at: string
  updated_at: string
}

export type WalletTransactionType = 'credit' | 'debit' | 'refund_request' | 'refunded'

export type WalletTransaction = {
  id: string
  user_id: string
  type: WalletTransactionType
  amount: number
  source_type: string | null
  source_id: string | null
  seller_id: string | null
  note: string | null
  created_at: string
  /** Joined */
  pre_order_title?: string | null
  seller_name?: string | null
}

/** Extended reservation returned by GET /api/pre-orders/[id] (seller/admin view) */
export type PreOrderReservationDetail = {
  id: string
  pre_order_id: string
  user_id: string
  quantity: number
  /** Price snapshot at reservation time */
  unit_price: number
  unit_full_price: number
  reserved_at: string
  paid: number /** SQLite boolean: 0 | 1 - legacy field */
  /** Downpayment fields */
  downpayment_paid: number /** 0 or 1 */
  downpayment_amount: number
  total_paid: number
  remaining_balance: number
  allocation_status: 'pending' | 'allocated' | 'shortlisted' | 'refunded'
  buyer_name: string | null
  buyer_email: string | null
  user_email: string | null
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

export type OrderItem = {
  id: string
  order_id: string
  product_id: string
  listing_id: string
  seller_id: string
  /** Set when this line item is linked to a pre-order */
  pre_order_id?: string | null
  quantity: number
  price: number
  /** Joined from products (or pre_orders when pre_order_id is set) */
  product_name?: string
  product_image_url?: string | null
  product_category?: string
}

export type Order = {
  id: string
  user_id: string
  seller_id: string
  status: OrderStatus
  total: number
  fulfillment_type: FulfillmentType
  notes: string | null
  payment_proof_url: string | null
  /** Promo code applied to this order, if any */
  promo_code_id: string | null
  /** Amount knocked off by promo_code_id */
  discount_amount: number
  created_at: string
  updated_at: string
  /** Joined from profiles (buyer) */
  buyer_name?: string | null
  buyer_email?: string | null
  buyer_phone?: string | null
  /** Joined from profiles (seller) */
  seller_name?: string | null
  seller_business?: string | null
  seller_payment_qr_url?: string | null
  /** Joined from promo_codes when promo_code_id is set */
  promo_code?: string | null
  /** Items in this order */
  items?: OrderItem[]
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export type AppSettings = {
  fiatSymbol: string
}
