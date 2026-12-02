import { createClient, SupabaseClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '';

export const supabase: SupabaseClient | null = (SUPABASE_URL && SUPABASE_SERVICE_KEY)
  ? createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, {
      auth: { persistSession: false },
    })
  : null;

export function isSupabaseConfigured(): boolean {
  return Boolean(supabase);
}

export async function testSupabaseConnection(): Promise<{ connected: boolean; message: string }> {
  if (!supabase) {
    return {
      connected: false,
      message: 'Supabase server credentials are not configured. Set SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY); the public anon key is intentionally not accepted for private marketplace storage.',
    };
  }

  try {
    const { data, error } = await supabase.from('marketplace_state').select('state_key').eq('state_key', 'primary').limit(1);
    if (error) throw error;
    return { connected: true, message: 'Connected to Supabase PostgreSQL database.' };
  } catch (err: any) {
    return { connected: false, message: `Supabase connection attempt failed: ${err.message}` };
  }
}
