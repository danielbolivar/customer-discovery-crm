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
        "flex min-h-20 w-full min-w-0 rounded-[4px] border border-input bg-[#0d0f14] px-3 py-2 text-sm text-foreground transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive",
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
