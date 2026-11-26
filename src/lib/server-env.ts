// Server-only environment lookup that supports both Lovable Cloud runtime vars
// (SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY) and local Vite-prefixed .env vars.

export function getServerSupabaseConfig() {
  const url = process.env["SUPABASE_URL"] || import.meta.env["VITE_SUPABASE_URL"];
  const publishableKey =
    process.env["SUPABASE_PUBLISHABLE_KEY"] || import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
  const serviceRoleKey = process.env["SUPABASE_SERVICE_ROLE_KEY"];
  return { url, publishableKey, serviceRoleKey };
}

export function getLovableApiKey(): string | undefined {
  return process.env["LOVABLE_API_KEY"] || undefined;
}
