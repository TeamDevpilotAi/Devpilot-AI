import { useEffect, useState } from 'react'
import { getProjectGenerationProgress } from '../services/projectService'

const POLL_INTERVAL_MS = 2500

export function useProjectGenerationProgress(projectId, active) {
  const [progress, setProgress] = useState(null)

  useEffect(() => {
    if (!active || typeof projectId !== 'string' || !projectId.trim()) {
      setProgress(null)
      return undefined
    }

    let disposed = false
    let inFlight = false

    async function refresh() {
      if (disposed || inFlight) return
      inFlight = true
      try {
        const result = await getProjectGenerationProgress(projectId)
        if (disposed) return
        if (!result || typeof result.generationStatus !== 'string') {
          setProgress(null)
          return
        }
        setProgress({
          ...(result?.active && typeof result.progress?.message === 'string' ? result.progress : {}),
          previewDraftUpdatedAt: result.previewDraftUpdatedAt || null,
          active: result.active === true,
          generationStatus: result.generationStatus,
          generationError: typeof result.generationError === 'string' ? result.generationError : '',
        })
      } catch {
        // The generation request remains authoritative; keep the last visible update.
      } finally {
        inFlight = false
      }
    }

    void refresh()
    const timer = window.setInterval(refresh, POLL_INTERVAL_MS)
    return () => {
      disposed = true
      window.clearInterval(timer)
    }
  }, [active, projectId])

  return progress
}
