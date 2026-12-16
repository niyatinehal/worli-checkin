import { createClient } from '@supabase/supabase-js'

/**
 * Supabase puts the reason for a bad sign-in link in the address bar. Read it
 * before the client and the router clear it.
 */
export const signInLinkFailed = /error(_code)?=/.test(window.location.hash + window.location.search)

/** Signed-in hosts only. Guests never load this file. */
export const supabase = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY)
