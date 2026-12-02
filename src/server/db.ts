import { createClient, SupabaseClient } from '@supabase/supabase-js';

// This client is server-only. Never fall back to a publishable/anon key for
// privileged marketplace persistence or admin operations.
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const SUPABASE_SECRET = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';

export const supabase: SupabaseClient | null = (SUPABASE_URL && SUPABASE_SECRET)
  ? createClient(SUPABASE_URL, SUPABASE_SECRET, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  : null;

export function isSupabaseConfigured(): boolean {
  return Boolean(supabase);
}

export async function testSupabaseConnection(): Promise<{ connected: boolean; message: string }> {
  if (!supabase) {
    return {
      connected: false,
      message: 'Server-side Supabase URL and secret key are not configured.',
    };
  }

  try {
    // This private table is installed by the AllTickets platform migration.
    // A successful query confirms both authentication and schema availability.
    const { error } = await supabase
      .from('marketplace_state')
      .select('state_key')
      .limit(1);
    if (error) throw error;
    return { connected: true, message: 'Connected to the AllTickets Supabase project and private marketplace schema.' };
  } catch (err: any) {
    return {
      connected: false,
      message: `Supabase connection check failed: ${err.message}`,
    };
  }
}
