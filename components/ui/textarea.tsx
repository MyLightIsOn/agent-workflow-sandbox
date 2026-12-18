import * as React from "react"

import { cn } from "@/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "field flex field-sizing-content h-auto min-h-16 py-2 leading-relaxed disabled:cursor-not-allowed",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }
