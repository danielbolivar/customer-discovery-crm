import type * as React from "react"
import {
  mergeProps,
  renderElement,
  type RenderProp,
} from "@ui-sdk/react/primitive"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const badgeVariants = cva(
  "inline-flex h-[22px] shrink-0 items-center justify-center gap-1 rounded-[6px] border px-2 text-xs leading-none font-medium whitespace-nowrap",
  {
    variants: {
      variant: {
        default:
          "border-(--accent-border) bg-accent text-accent-foreground",
        secondary:
          "border-border bg-secondary text-(--ink-secondary)",
        success:
          "border-(--ok-border) bg-(--ok-bg) text-(--ok-fg)",
        warning:
          "border-(--warn-border) bg-(--warn-bg) text-(--warn-fg)",
        destructive:
          "border-(--err-border) bg-(--err-bg) text-(--err-fg)",
        outline:
          "border-border bg-transparent text-muted-foreground",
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
