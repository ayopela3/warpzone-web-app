import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import { Footer } from "@/components/shared/footer";
import { Navbar } from "@/components/shared/navbar";
import { AppProvider } from "@/components/shared/app-provider";
import { Toaster } from "sonner";

export const metadata: Metadata = {
  title: "The Warpzone | Trading Card Hobby Shop",
  description: "Shop trading cards, pre-orders, auctions, and tournaments at The Warpzone.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-background text-foreground">
        <AppProvider>
          <Navbar />
          <main className="flex-1">{children}</main>
          <Footer />
          <Toaster richColors position="top-right" />
        </AppProvider>
      </body>
    </html>
  );
}
