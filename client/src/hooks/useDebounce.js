import { useEffect, useState } from 'react'
export function useDebounce(value, ms = 280) {
  const [result, setResult] = useState(value)
  useEffect(() => {
    const timer = setTimeout(() => setResult(value), ms)
    return () => clearTimeout(timer)
  }, [value, ms])
  return result
}
