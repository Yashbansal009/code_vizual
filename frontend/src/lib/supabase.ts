import { createClient } from '@supabase/supabase-js';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string) || 'https://cnulrzxqwlgggsuhpydb.supabase.co';
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string) || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNudWxyenhxd2xnZ2dzdWhweWRiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIyNDY1MzUsImV4cCI6MjEwNzgyMjUzNX0.RiO4WsVD3-HYlJJwElIt35bfVsaD1OwEBcHDq0IVB38';

export const isSupabaseConfigured = Boolean(
  import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY
);

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export interface ProjectRow {
  id: string;
  name: string;
  nodes: unknown;
  connections: unknown;
  provider: string;
  region: string;
  created_at: string;
  updated_at: string;
}
