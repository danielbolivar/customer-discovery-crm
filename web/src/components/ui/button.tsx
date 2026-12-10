"use client"

import * as React from "react"
import { Button as ButtonPrimitive } from "@ui-sdk/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 cursor-pointer items-center justify-center rounded-[8px] border border-transparent text-[13px] font-medium whitespace-nowrap transition-[background-color,border-color,color,transform] duration-150 ease-[cubic-bezier(0.2,0.8,0.2,1)] outline-none select-none active:translate-y-px active:scale-[0.985] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-primary font-semibold text-primary-foreground hover:bg-(--primary-hover)",
        outline:
          "border-input bg-card text-foreground hover:bg-(--hover-surface)",
        secondary:
          "border-border bg-secondary text-secondary-foreground hover:bg-(--hover-surface)",
        ghost:
          "bg-transparent text-muted-foreground hover:bg-(--hover-surface) hover:text-foreground",
        destructive:
          "border-(--err-border) bg-(--err-bg) text-(--err-fg) hover:opacity-90",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "min-h-10 gap-2 px-3.5 py-2 md:min-h-9",
        xs: "min-h-7 gap-1.5 rounded-[6px] px-2.5 py-1 text-xs",
        sm: "min-h-9 gap-1.5 rounded-[6px] px-3 py-1.5 text-xs md:min-h-8",
        lg: "min-h-11 gap-2 px-4 py-2.5 text-sm",
        icon: "size-10 md:size-9",
        "icon-sm": "size-9 rounded-[6px] md:size-8",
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
