import { createClient as createSupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL =
	import.meta.env.NEXT_PUBLIC_SUPABASE_URL ||
	import.meta.env.VITE_SUPABASE_URL ||
	"";
const SUPABASE_ANON_KEY =
	import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
	import.meta.env.VITE_SUPABASE_ANON_KEY ||
	"";

let browserClient = null;

export function createClient() {
	if (!browserClient) {
		browserClient = createSupabaseClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
			auth: {
				flowType: "pkce",
				autoRefreshToken: true,
				persistSession: true,
				detectSessionInUrl: true,
			},
		});
	}
	return browserClient;
}
