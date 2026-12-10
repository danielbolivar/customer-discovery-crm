import type * as React from "react"
import {
  mergeProps,
  renderElement,
  type RenderProp,
} from "@ui-sdk/react/primitive"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const badgeVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-1 rounded-[2px] border px-2 py-0.5 font-mono text-[11px] leading-4 font-medium tracking-wide whitespace-nowrap uppercase",
  {
    variants: {
      variant: {
        default: "border-primary/40 bg-[#2a1d06] text-[#fbbf24]",
        secondary: "border-border bg-[#171a21] text-[#d1d5db]",
        success: "border-[#10b981]/40 bg-[#06281e] text-[#34d399]",
        warning: "border-[#f59e0b]/45 bg-[#2a1d06] text-[#fbbf24]",
        destructive: "border-[#ef4444]/45 bg-[#2b0d11] text-[#f87171]",
        outline: "border-border bg-transparent text-muted-foreground",
      },
    },
    defaultVariants: {
      variant: "secondary",
    },
  },
)

function Badge({
  className,
  variant = "secondary",
  render,
  ...props
}: React.ComponentProps<"span"> & { render?: RenderProp } & VariantProps<
    typeof badgeVariants
  >) {
  return renderElement(
    "span",
    mergeProps(
      { "data-slot": "badge", "data-variant": variant },
      { className: cn(badgeVariants({ variant }), className) },
      props,
    ),
    render,
  )
}

export { Badge, badgeVariants }
