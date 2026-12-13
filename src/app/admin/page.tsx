"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useApp } from "@/components/shared/app-provider"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { AdminStats } from "@/features/admin/components/AdminStats"
import { ApprovalsTab } from "@/features/admin/components/ApprovalsTab"
import { AuctionApprovalsTab } from "@/features/admin/components/AuctionApprovalsTab"
import { ProductsTab } from "@/features/admin/components/ProductsTab"
import { TournamentsTab } from "@/features/admin/components/TournamentsTab"
import { PreOrdersTab } from "@/features/admin/components/PreOrdersTab"
import { PaymentsTab } from "@/features/admin/components/PaymentsTab"
import { SettingsTab } from "@/features/admin/components/SettingsTab"
import { UsersTab } from "@/features/admin/components/UsersTab"
import { SellersTab } from "@/features/admin/components/SellersTab"
import { CashoutsTab } from "@/features/admin/components/CashoutsTab"
import { CategoriesTab } from "@/features/admin/components/CategoriesTab"
import { ReportsTab } from "@/features/admin/components/ReportsTab"
import { RewardsTab } from "@/features/admin/components/RewardsTab"
import { ServiceFeesTab } from "@/features/admin/components/ServiceFeesTab"
import { adminApi, productsApi } from "@/lib/api-client"
import type { Product } from "@/types"

export default function AdminDashboard() {
  const router = useRouter()
  const { isAuthenticated, userRole, fiatSymbol, setFiatSymbol } = useApp()

  const [pendingProducts, setPendingProducts] = useState<Product[]>([])
  const [allProducts, setAllProducts] = useState<Product[]>([])
  const [approvalsLoading, setApprovalsLoading] = useState(false)
  const [productsLoading, setProductsLoading] = useState(false)
  const [approvalsView, setApprovalsView] = useState<"grid" | "list">("list")
  const [totalUsers, setTotalUsers] = useState(0)
  const [activeAuctions, setActiveAuctions] = useState(0)

  useEffect(() => {
    if (!isAuthenticated || userRole !== "admin") router.push("/")
  }, [isAuthenticated, userRole, router])

  const fetchPending = useCallback(async () => {
    setApprovalsLoading(true)
    try {
      const data = await adminApi.pendingProducts()
      if (data.success) setPendingProducts(data.products)
    } finally {
      setApprovalsLoading(false)
    }
  }, [])

  const fetchAllProducts = useCallback(async () => {
    setProductsLoading(true)
    try {
      const data = await productsApi.list({ showAll: true })
      if (data.success) setAllProducts(data.products)
    } finally {
      setProductsLoading(false)
    }
  }, [])

  const fetchStats = useCallback(async () => {
    const [usersData, auctionsData] = await Promise.all([
      adminApi.analyticsUsers(),
      adminApi.analyticsAuctions(),
    ])
    if (usersData.success) setTotalUsers(usersData.count)
    if (auctionsData.success) setActiveAuctions(auctionsData.count)
  }, [])

  useEffect(() => {
    fetchPending()
    fetchAllProducts()
    fetchStats()
  }, [fetchPending, fetchAllProducts, fetchStats])

  const handleApprove = async (id: string, status: "approved" | "rejected") => {
    await adminApi.approve(id, status)
    setPendingProducts((prev) => prev.filter((p) => p.id !== id))
    fetchAllProducts()
  }

  const handleToggleFeatured = async (id: string, current: number) => {
    await adminApi.toggleFeatured(id, current === 1 ? 0 : 1)
    fetchAllProducts()
  }

  const handleToggleActive = async (id: string, current: number) => {
    await adminApi.toggleActive(id, current === 1 ? 0 : 1)
    fetchAllProducts()
  }

  const handleDelete = async (id: string) => {
    await productsApi.remove(id)
    setAllProducts((prev) => prev.filter((p) => p.id !== id))
  }

  const handleSaveEdit = async (
    id: string,
    form: {
      sku: string
      name: string
      category: string
      rarity: string
      description: string
      price: string
      quantity: string
    },
  ) => {
    const result = await productsApi.update(id, {
      sku: form.sku,
      name: form.name,
      category: form.category,
      rarity: form.rarity,
      description: form.description,
      price: parseFloat(form.price),
      quantity: parseInt(form.quantity),
      userRole: "admin",
    })
    if (!result.success) throw new Error(result.error ?? "Failed to update")
    fetchAllProducts()
  }

  if (!isAuthenticated || userRole !== "admin") return null

  return (
    <div className='min-h-screen bg-background p-6'>
      <div className='max-w-7xl mx-auto'>
        <div className='mb-8'>
          <h1 className='text-3xl font-black text-foreground'>Admin Dashboard</h1>
          <p className='text-muted-foreground mt-1'>
            Manage products, auctions, tournaments and settings
          </p>
        </div>

        <AdminStats
          totalUsers={totalUsers}
          totalProducts={allProducts.length}
          activeAuctions={activeAuctions}
          pendingCount={pendingProducts.length}
        />

        <Tabs defaultValue='orders' className='space-y-6'>
          <TabsList className='flex w-full max-w-7xl h-auto flex-nowrap justify-start gap-1 overflow-x-auto overflow-y-hidden lg:grid lg:grid-cols-12'>
            <TabsTrigger value='orders' className='shrink-0'>Orders</TabsTrigger>
            <TabsTrigger value='products' className='shrink-0'>Products</TabsTrigger>
            <TabsTrigger value='pre-orders' className='shrink-0'>Pre-Orders</TabsTrigger>
            <TabsTrigger value='sellers' className='shrink-0'>Sellers</TabsTrigger>
            <TabsTrigger value='users' className='shrink-0'>Users</TabsTrigger>
            <TabsTrigger value='tournaments' className='shrink-0'>Tournaments</TabsTrigger>
            <TabsTrigger value='cashouts' className='shrink-0'>Cashouts</TabsTrigger>
            <TabsTrigger value='categories' className='shrink-0'>Categories</TabsTrigger>
            <TabsTrigger value='rewards' className='shrink-0'>Rewards</TabsTrigger>
            <TabsTrigger value='reports' className='shrink-0'>Reports</TabsTrigger>
            <TabsTrigger value='fees' className='shrink-0'>Fees</TabsTrigger>
            <TabsTrigger value='settings' className='shrink-0'>Settings</TabsTrigger>
          </TabsList>

          <TabsContent value='orders'>
            <div className="space-y-6">
              <div>
                <h2 className="text-2xl font-bold text-foreground mb-2">Orders & Payments</h2>
                <p className="text-muted-foreground">Manage customer orders, payments, and product approvals</p>
              </div>
              
              {/* Product Approvals Section */}
              <div>
                <h3 className="text-lg font-semibold text-foreground mb-4">Product Approvals</h3>
                <ApprovalsTab
                  products={pendingProducts}
                  loading={approvalsLoading}
                  view={approvalsView}
                  onViewChange={setApprovalsView}
                  onApprove={handleApprove}
                />
              </div>
              
              {/* Auction Approvals Section */}
              <div>
                <h3 className="text-lg font-semibold text-foreground mb-4">Auction Approvals</h3>
                <AuctionApprovalsTab />
              </div>

              {/* Payments Section */}
              <div>
                <h3 className="text-lg font-semibold text-foreground mb-4">Payment Management</h3>
                <PaymentsTab />
              </div>
            </div>
          </TabsContent>

          <TabsContent value='products'>
            <ProductsTab
              products={allProducts}
              loading={productsLoading}
              fiatSymbol={fiatSymbol}
              onToggleFeatured={handleToggleFeatured}
              onToggleActive={handleToggleActive}
              onDelete={handleDelete}
              onSaveEdit={handleSaveEdit}
            />
          </TabsContent>

          <TabsContent value='pre-orders'>
            <PreOrdersTab fiatSymbol={fiatSymbol} />
          </TabsContent>

          <TabsContent value='sellers'>
            <SellersTab />
          </TabsContent>

          <TabsContent value='users'>
            <UsersTab />
          </TabsContent>

          <TabsContent value='tournaments'>
            <TournamentsTab />
          </TabsContent>

          <TabsContent value='cashouts'>
            <CashoutsTab fiatSymbol={fiatSymbol} />
          </TabsContent>

          <TabsContent value='categories'>
            <CategoriesTab />
          </TabsContent>

          <TabsContent value='rewards'>
            <RewardsTab />
          </TabsContent>

          <TabsContent value='reports'>
            <ReportsTab />
          </TabsContent>

          <TabsContent value='fees'>
            <ServiceFeesTab fiatSymbol={fiatSymbol} />
          </TabsContent>

          <TabsContent value='settings'>
            <SettingsTab fiatSymbol={fiatSymbol} onSaved={setFiatSymbol} />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  )
}
