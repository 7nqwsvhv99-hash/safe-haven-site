"use client"

import { useId, useState, type ReactNode } from "react"
import { Pause, Play } from "lucide-react"

type HighlightGroupProps = {
  label: string
  className: string
  containerClassName?: string
  children: ReactNode
}

// Keep card layout and animation timing in the existing CSS. Stopping the
// animation restores the ordinary card appearance rather than freezing a glow.
export function HighlightGroup({ label, className, containerClassName, children }: HighlightGroupProps) {
  const [paused, setPaused] = useState(false)
  const gridId = useId()

  return (
    <div className={containerClassName} data-highlights-paused={paused ? "true" : "false"}>
      <div id={gridId} className={className} data-highlight-grid>
        {children}
      </div>
      <div className="mt-3 flex justify-end motion-reduce:hidden">
        <button
          type="button"
          aria-controls={gridId}
          aria-label={`${paused ? "Resume" : "Pause"} highlights: ${label}`}
          onClick={() => setPaused((current) => !current)}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-700"
        >
          {paused ? <Play className="h-3.5 w-3.5" aria-hidden="true" /> : <Pause className="h-3.5 w-3.5" aria-hidden="true" />}
          {paused ? "Resume highlights" : "Pause highlights"}
        </button>
      </div>
    </div>
  )
}
