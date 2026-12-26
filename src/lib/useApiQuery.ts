import { useCallback, useEffect, useState } from 'react'
import { apiGet, errorMessage } from './api'

export interface ApiQueryState<T> {
  data: T | null
  loading: boolean
  error: string | null
  refetch: () => void
  setData: (data: T | null) => void
}

interface QueryState<T> {
  path: string | null
  data: T | null
  loading: boolean
  error: string | null
}

export function useApiQuery<T>(path: string | null): ApiQueryState<T> {
  const [nonce, setNonce] = useState(0)
  const [state, setState] = useState<QueryState<T>>(() => ({
    path,
    data: null,
    loading: Boolean(path),
    error: null,
  }))

  if (state.path !== path) {
    setState({ path, data: null, loading: Boolean(path), error: null })
  }

  useEffect(() => {
    if (!path) return
    let active = true
    apiGet<T>(path)
      .then((data) => {
        if (active) setState({ path, data, loading: false, error: null })
      })
      .catch((error: unknown) => {
        if (active) {
          setState((previous) => ({
            path,
            data: previous.path === path ? previous.data : null,
            loading: false,
            error: errorMessage(error),
          }))
        }
      })
    return () => {
      active = false
    }
  }, [path, nonce])

  const refetch = useCallback(() => {
    setState((previous) => ({ ...previous, loading: Boolean(path), error: null }))
    setNonce((value) => value + 1)
  }, [path])

  const setData = useCallback((data: T | null) => {
    setState((previous) => ({ ...previous, data }))
  }, [])

  return { data: state.data, loading: state.loading, error: state.error, refetch, setData }
}
