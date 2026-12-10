"use client"

import * as React from "react"
import { Button as ButtonPrimitive } from "@ui-sdk/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 cursor-pointer items-center justify-center rounded-[4px] border border-transparent text-sm font-medium whitespace-nowrap transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground font-semibold hover:bg-[#fbbf24] active:bg-[#d97706]",
        outline:
          "border-border bg-[#111318] text-foreground hover:border-[#4b5568] hover:bg-[#191d26]",
        secondary:
          "border-border bg-secondary text-secondary-foreground hover:bg-[#222733]",
        ghost:
          "text-muted-foreground hover:bg-[#191d26] hover:text-foreground",
        destructive:
          "border-destructive/40 bg-destructive/15 text-[#fca5a5] hover:bg-destructive/25",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "min-h-10 gap-2 px-3.5 py-2 md:min-h-9",
        xs: "min-h-7 gap-1 px-2 py-1 text-xs",
        sm: "min-h-9 gap-1.5 px-3 py-1.5 text-xs md:min-h-8",
        lg: "min-h-11 gap-2 px-4 py-2.5 text-sm",
        icon: "size-10 md:size-9",
        "icon-sm": "size-9 md:size-8",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: React.ComponentProps<typeof ButtonPrimitive> &
  VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
