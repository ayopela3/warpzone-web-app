"use client"

import { useState } from "react"
import { ShoppingBag } from "lucide-react"
import { cn } from "@/lib/utils"

type Props = {
  src?: string | null
  alt: string
  wrapperClassName?: string
  iconClassName?: string
} & Omit<React.ImgHTMLAttributes<HTMLImageElement>, "src" | "alt" | "onError">

/** Falls back to a placeholder icon when there's no image, or the URL fails to load. */
export function ProductImage({ src, alt, wrapperClassName, iconClassName, className, ...imgProps }: Props) {
  const [failed, setFailed] = useState(false)

  if (!src || failed) {
    return (
      <div className={cn("flex flex-col items-center justify-center gap-2", wrapperClassName ?? className)}>
        <ShoppingBag className={cn("text-muted-foreground/40", iconClassName)} />
        <span className="text-[11px] font-medium text-muted-foreground/60">Photo coming soon</span>
      </div>
    )
  }

  return (
    <img
      src={src}
      alt={alt}
      className={className}
      onError={() => setFailed(true)}
      {...imgProps}
    />
  )
}
