import { createClient } from '@supabase/supabase-js';

// Read synchronously, before createClient(): detectSessionInUrl consumes and
// clears the hash, so a failed recovery link ("otp_expired", "access_denied")
// would otherwise leave no trace for the UI to explain.
const linkParams = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.hash.slice(1));
export const authLinkType = linkParams.get('type') || '';
export const authLinkError = linkParams.get('error') || linkParams.get('error_description')
  ? { code: linkParams.get('error_code') || linkParams.get('error') || '', description: linkParams.get('error_description') || '' }
  : null;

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
