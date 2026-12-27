import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { subscribe, getRouteParamOverrides } from '../services/routeParams'

export function useRouteParamOverrides() {
  return useSyncExternalStore(subscribe, getRouteParamOverrides)
}

export function useMapResource<T>(
  load: (() => Promise<T>) | undefined,
  options?: { keepPreviousData?: boolean; resetKey?: string },
) {
  const resetKey = options?.resetKey
  const [result, setResult] = useState<{ load: typeof load; resetKey?: string; data?: T; error?: string }>()
  const keepPreviousRef = useRef(Boolean(options?.keepPreviousData))
  keepPreviousRef.current = Boolean(options?.keepPreviousData)
  useEffect(() => {
    if (!load) {
      setResult(undefined)
      return
    }
    let current = true
    load().then(
      (data) => {
        if (current) setResult({ load, resetKey, data })
      },
      (error) => {
        if (current) {
          setResult((prev) => ({
            load,
            resetKey,
            data: keepPreviousRef.current && prev?.resetKey === resetKey ? prev?.data : undefined,
            error: String(error),
          }))
        }
      },
    )
    return () => {
      current = false
    }
  }, [load, resetKey])
  if (!load) return undefined
  if (result?.load === load) return result
  if (options?.keepPreviousData && result?.data !== undefined && result.resetKey === resetKey) {
    return { load: result.load, data: result.data }
  }
  return undefined
}
