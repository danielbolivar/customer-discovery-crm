"use client"

import * as React from "react"
import { Textarea as TextareaPrimitive } from "@ui-sdk/react/textarea"
import { cn } from "cn"

function Textarea({
  className,
  ...props
}: React.ComponentProps<typeof TextareaPrimitive>) {
  return (
    <TextareaPrimitive
      className={cn(
        "flex min-h-20 w-full min-w-0 rounded-[8px] border border-input bg-background px-3 py-2 text-[14px] text-foreground transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/25 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive md:text-[13px]",
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
