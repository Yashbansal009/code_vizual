import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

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
