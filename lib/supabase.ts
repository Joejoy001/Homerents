import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { supabaseConfig } from './supabase-config';
export async function getSupabase() {
  const config = supabaseConfig();
  if (!config) return null;
  const store = await cookies();
  return createServerClient(config.url, config.key, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (entries, headers) => {
        // Server Components cannot set response cookies; proxy refreshes them.
        try { for (const { name, value, options } of entries) store.set(name, value, options); } catch {}
        // Non-proxy consumers are dynamic or POST handlers, never publicly cached.
        void headers;
      },
    },
  });
}
