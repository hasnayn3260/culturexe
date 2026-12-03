import { createClient } from '@supabase/supabase-js'

// Impersonation deliberately runs in a script-opened, named tab. Keeping that
// tab on sessionStorage prevents Supabase's normal localStorage session from
// replacing the administrator session in the original tab.
const authStorage = window.name === 'culturexe-impersonation-tab'
  ? sessionStorage
  : localStorage

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
  {
    auth: {
      storage:           authStorage,
      persistSession:    true,
      autoRefreshToken:  true,
      detectSessionInUrl: true,
    },
  }
)

export default supabase
