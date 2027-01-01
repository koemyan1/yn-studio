import { createClient } from '@supabase/supabase-js';
import { progressFetch } from './motion/upload';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY. Add them to .env.local and Render.');
}

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key',
  {
    global: { fetch: progressFetch },
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  }
);

// Ask the browser not to clear the saved login when the phone is low on storage (iOS/Android home-screen app especially).
try { if (typeof navigator !== 'undefined') navigator.storage?.persist?.().catch(() => {}); } catch { /* ignore */ }
