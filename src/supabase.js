import { createClient } from '@supabase/supabase-js';

let runtime = globalThis.__NUTRITION_CONFIG__ || {};
if (!runtime.supabaseUrl) {
  try { runtime = await fetch('/api/client-config').then((response) => response.json()); } catch { runtime = {}; }
}
const url = runtime.supabaseUrl || import.meta.env.VITE_SUPABASE_URL;
const anonKey = runtime.supabaseAnonKey || import.meta.env.VITE_SUPABASE_ANON_KEY;

export const cloudEnabled = Boolean(url && anonKey);
export const supabase = cloudEnabled ? createClient(url, anonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
}) : null;
