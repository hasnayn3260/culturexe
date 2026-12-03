import { useEffect, useState } from 'react'
import { LoaderCircle, ShieldCheck } from 'lucide-react'

import { useAuth } from '@/hooks/useAuth'
import { userErrorMessage } from '@/lib/errors/normaliseClientError'
import type { ImpersonationStartResponse } from './impersonationClient'

type ImpersonationAuth = {
  acceptImpersonation: (issued: ImpersonationStartResponse) => Promise<unknown>
}

const READY_MESSAGE = 'culturexe:impersonation-ready'
const START_MESSAGE = 'culturexe:impersonation-start'
const RESULT_MESSAGE = 'culturexe:impersonation-result'

export default function ImpersonationSessionPage() {
  const { acceptImpersonation } = useAuth() as unknown as ImpersonationAuth
  const [error, setError] = useState('')

  useEffect(() => {
    const opener = window.opener
    if (!opener) {
      setError('This temporary session must be opened from the CultureXe user-management page.')
      return undefined
    }

    const announceReady = () => {
      opener.postMessage({ type: READY_MESSAGE }, window.location.origin)
    }
    const readyInterval = window.setInterval(announceReady, 300)

    const receive = async (event: MessageEvent) => {
      if (
        event.origin !== window.location.origin ||
        event.source !== opener ||
        event.data?.type !== START_MESSAGE
      ) return

      window.clearInterval(readyInterval)

      try {
        await acceptImpersonation(event.data.issued as ImpersonationStartResponse)
        opener.postMessage({ type: RESULT_MESSAGE, ok: true }, window.location.origin)
        window.location.replace('/client?impersonation=1')
      } catch (caught) {
        const message = userErrorMessage(caught, 'The temporary user session could not be started.')
        setError(message)
        opener.postMessage({ type: RESULT_MESSAGE, ok: false, message }, window.location.origin)
      }
    }

    window.addEventListener('message', receive)
    announceReady()
    return () => {
      window.clearInterval(readyInterval)
      window.removeEventListener('message', receive)
    }
  }, [acceptImpersonation])

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#EEF5F9] p-6">
      <section className="w-full max-w-md rounded-2xl border border-[#DDE6EE] bg-white p-8 text-center shadow-[0_20px_60px_rgba(13,31,60,0.12)]">
        <div className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-[#E7F9F7] text-[#087C72]">
          {error
            ? <ShieldCheck className="size-7" />
            : <LoaderCircle className="size-7 animate-spin" />}
        </div>
        <h1 className="mt-5 text-xl font-extrabold text-[#0D1F3C]">
          {error ? 'Impersonation could not start' : 'Starting secure impersonation'}
        </h1>
        <p className="mt-2 text-sm leading-6 text-[#71849C]">
          {error || 'Keep this tab open. CultureXe is preparing the selected user’s isolated session.'}
        </p>
        {error && (
          <button
            type="button"
            onClick={() => window.close()}
            className="mt-5 rounded-lg border border-[#CFDCE8] bg-white px-4 py-2 text-sm font-bold text-[#314966] hover:bg-[#F7F9FC]"
          >
            Close tab
          </button>
        )}
      </section>
    </main>
  )
}

