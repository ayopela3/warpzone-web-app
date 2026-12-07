import Link from "next/link"
import Image from "next/image"
import { Mail } from "lucide-react"

/** Lucide does not include brand icons, so we define a minimal Facebook SVG. */
function FacebookIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
    >
      <path d="M22 12c0-5.523-4.477-10-10-10S2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.878v-6.987h-2.54V12h2.54V9.797c0-2.506 1.492-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46h-1.26c-1.243 0-1.63.771-1.63 1.562V12h2.773l-.443 2.89h-2.33v6.988C18.343 21.128 22 16.991 22 12z" />
    </svg>
  )
}

const footerNavigation = {
  shop: [
    { name: "All products", href: "/shop" },
    { name: "Pokémon", href: "/shop?category=pokemon" },
    { name: "Magic: The Gathering", href: "/shop?category=mtg" },
    { name: "Yu-Gi-Oh!", href: "/shop?category=yugioh" },
    { name: "Sealed products", href: "/shop?category=sealed" },
    { name: "Plushies", href: "/shop?category=Plushies" },
    { name: "Accessories", href: "/shop?category=Accessories" },
    { name: "Others", href: "/shop?category=others" },
  ],
  marketplace: [
    { name: "Live auctions", href: "/auctions" },
    { name: "Tournaments", href: "/tournaments" },
    { name: "Pre-orders", href: "/pre-order" },
    { name: "How pre-orders work", href: "/pre-orders/how-it-works" },
  ],
  account: [
    { name: "Sign in", href: "/auth/signin" },
    { name: "Create an account", href: "/auth/signup" },
    { name: "Your dashboard", href: "/dashboard" },
    { name: "Your orders", href: "/dashboard/orders" },
    { name: "Your cart", href: "/cart" },
    { name: "Sell with us", href: "/auth/become-seller" },
  ],
  support: [
    { name: "Contact us on Facebook", href: "https://www.facebook.com/warpzonePH", external: true },
    { name: "Email us", href: "mailto:warpzone_ph@proton.me", external: true },
  ],
}

const socialLinks = [
  { name: "Email", href: "mailto:warpzone_ph@proton.me", icon: Mail },
  { name: "Facebook", href: "https://www.facebook.com/warpzonePH", icon: FacebookIcon },
]

type FooterLink = { name: string; href: string; external?: boolean }

function FooterColumn({ title, links }: { title: string; links: FooterLink[] }) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      <ul className="mt-5 space-y-4">
        {links.map((item) => (
          <li key={item.name}>
            {item.external ? (
              <a
                href={item.href}
                target={item.href.startsWith("mailto:") ? undefined : "_blank"}
                rel={item.href.startsWith("mailto:") ? undefined : "noopener noreferrer"}
                className="block py-0.5 text-sm text-muted-foreground transition-colors hover:text-primary"
              >
                {item.name}
              </a>
            ) : (
              <Link
                href={item.href}
                prefetch={false}
                className="block py-0.5 text-sm text-muted-foreground transition-colors hover:text-primary"
              >
                {item.name}
              </Link>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Footer() {
  return (
    <footer className="border-t border-border bg-background text-foreground">
      <div className="mx-auto max-w-7xl px-4 py-12 lg:px-8 lg:py-16">
        <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-5 lg:gap-8">
          {/* Brand */}
          <div className="sm:col-span-2 lg:col-span-1">
            <Link href="/" prefetch={false}>
              <Image src="/images/warpzone.png" alt="The Warpzone" width={140} height={40} className="h-9 w-auto object-contain" />
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted-foreground">
              Condition-checked cards, run by people who collect them too.
            </p>
            <div className="mt-5 flex gap-5">
              {socialLinks.map((item) => (
                <a
                  key={item.name}
                  href={item.href}
                  target={item.href.startsWith("mailto:") ? undefined : "_blank"}
                  rel={item.href.startsWith("mailto:") ? undefined : "noopener noreferrer"}
                  className="text-muted-foreground transition-colors hover:text-primary"
                >
                  <span className="sr-only">{item.name}</span>
                  <item.icon className="h-5 w-5" />
                </a>
              ))}
            </div>
          </div>

          <FooterColumn title="Shop" links={footerNavigation.shop} />
          <FooterColumn title="Marketplace" links={footerNavigation.marketplace} />
          <FooterColumn title="Account" links={footerNavigation.account} />
          <FooterColumn title="Support" links={footerNavigation.support} />
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-border pt-7 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-muted-foreground">
            &copy; {new Date().getFullYear()} The Warpzone. All rights reserved.
          </p>
          <p className="text-xs text-muted-foreground">
            Every listing condition-checked in-store before it ships.
          </p>
        </div>
      </div>
    </footer>
  )
}
