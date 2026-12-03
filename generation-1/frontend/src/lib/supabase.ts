'use client';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Browser Supabase client, used only for sign-in.
 *
 * Deliberately absent from .env.local for now. The anon key is designed to be public, but
 * "public" is only safe once Row-Level Security is on — without it the key is a read pass
 * for every table, so shipping it to the browser today would widen the hole this work
 * exists to close. Run `db/migrations/001_auth_and_rls.sql` first, then add:
 *
 *   NEXT_PUBLIC_SUPABASE_URL=...
 *   NEXT_PUBLIC_SUPABASE_ANON_KEY=...
 *
 * Until both are set, `supabase` is null and the sign-in screen says so rather than
 * throwing at import time.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const authConfigured = Boolean(url && anonKey);

export const supabase: SupabaseClient | null = authConfigured
  ? createClient(url!, anonKey!, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  : null;

/**
 * The access token to send to the Iris backend, or null when signed out.
 *
 * Read per request rather than cached: the SDK rotates it on refresh, and a stale token is
 * a 401 that looks like a bug.
 */
export async function accessToken(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}
