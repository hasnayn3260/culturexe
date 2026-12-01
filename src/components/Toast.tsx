import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'

import {
  captureClientError,
  CULTUREXE_ERROR_EVENT,
  userErrorMessage,
} from '@/lib/errors/normaliseClientError'

type ToastType = 'success' | 'error'
type ShowToast = (message: unknown, type?: ToastType) => void

const CULTUREXE_TOAST_EVENT = 'culturexe:toast'

type ToastItem = {
  id: number
  message: string
  type: ToastType
}

const ToastContext = createContext<ShowToast | null>(null)

// Fast Refresh can briefly leave a refreshed consumer connected to the old
// provider module. Route that transition through a DOM event rather than
// crashing the entire page because the two context objects do not yet match.
const fallbackToast: ShowToast = (message, type = 'success') => {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(CULTUREXE_TOAST_EVENT, {
    detail: { message, type },
  }))
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])

  const showToast = useCallback<ShowToast>((message, type = 'success') => {
    const id = Date.now() + Math.random()
    const displayMessage = type === 'error'
      ? userErrorMessage(message)
      : String(message)
    setToasts((current) => [...current, { id, message: displayMessage, type }])
    window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id))
    }, 3200)
  }, [])

  useEffect(() => {
    const handleWindowError = (event: ErrorEvent) => {
      const normalised = captureClientError(event.error ?? event.message, 'frontend', {
        kind: 'window-error', filename: event.filename, line: event.lineno, column: event.colno,
      })
      showToast(normalised, 'error')
    }
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const normalised = captureClientError(event.reason, 'frontend', { kind: 'unhandled-rejection' })
      showToast(normalised, 'error')
    }
    const handleApplicationError = (event: Event) => {
      showToast((event as CustomEvent<unknown>).detail, 'error')
    }
    const handleToast = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: unknown; type?: ToastType }>).detail
      showToast(detail?.message, detail?.type)
    }

    window.addEventListener('error', handleWindowError)
    window.addEventListener('unhandledrejection', handleUnhandledRejection)
    window.addEventListener(CULTUREXE_ERROR_EVENT, handleApplicationError)
    window.addEventListener(CULTUREXE_TOAST_EVENT, handleToast)
    return () => {
      window.removeEventListener('error', handleWindowError)
      window.removeEventListener('unhandledrejection', handleUnhandledRejection)
      window.removeEventListener(CULTUREXE_ERROR_EVENT, handleApplicationError)
      window.removeEventListener(CULTUREXE_TOAST_EVENT, handleToast)
    }
  }, [showToast])

  return (
    <ToastContext.Provider value={showToast}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed bottom-6 right-6 z-[9999] flex flex-col gap-2.5"
      >
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.type === 'error' ? 'alert' : 'status'}
            className={`pointer-events-auto max-w-[440px] animate-[toast-in_0.22s_ease] rounded-[10px] px-[18px] py-3 text-[13.5px] font-medium leading-6 text-white shadow-[0_4px_20px_rgba(0,0,0,0.18)] ${
              toast.type === 'error' ? 'bg-[var(--coral)]' : 'bg-[var(--teal)]'
            }`}
          >
            {toast.message}
          </div>
        ))}
      </div>
      <style>{`
        @keyframes toast-in {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </ToastContext.Provider>
  )
}

export function useToast(): ShowToast {
  const context = useContext(ToastContext)
  return context || fallbackToast
}
