import { createContext, useContext } from 'react'

export type ToastType = 'success' | 'error'
export type ShowToast = (message: unknown, type?: ToastType) => void

export const CULTUREXE_TOAST_EVENT = 'culturexe:toast'
export const ToastContext = createContext<ShowToast | null>(null)

// A DOM-event fallback keeps non-provider callers safe during application
// startup and development refresh transitions.
const fallbackToast: ShowToast = (message, type = 'success') => {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(CULTUREXE_TOAST_EVENT, {
    detail: { message, type },
  }))
}

export function useToast(): ShowToast {
  const context = useContext(ToastContext)
  return context || fallbackToast
}
