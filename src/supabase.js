import { createClient } from '@supabase/supabase-js';

let runtime = globalThis.__NUTRITION_CONFIG__ || {};
if (!runtime.supabaseUrl) {
  try { runtime = await fetch('/api/client-config').then((response) => response.json()); } catch { runtime = {}; }
}
// A pasted …/rest/v1 suffix would send auth calls to PostgREST, which answers
// PGRST125 "Invalid path specified in request URL". Normalize before use.
const projectOrigin = (value) => String(value || '').trim().replace(/\/rest\/v1\/?$/, '').replace(/\/+$/, '');
const url = projectOrigin(runtime.supabaseUrl || import.meta.env.VITE_SUPABASE_URL);
const anonKey = String(runtime.supabaseAnonKey || import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

export const cloudEnabled = Boolean(url && anonKey);
export const supabase = cloudEnabled ? createClient(url, anonKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
}) : null;
