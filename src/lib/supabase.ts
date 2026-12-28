import { createClient } from '@supabase/supabase-js';

// URL e chave publicável são PÚBLICAS (vão no bundle): quem protege os dados é o
// login + as policies da tabela. Por isso têm padrão aqui e o deploy não precisa
// de secret novo; as variáveis servem para apontar para outro projeto.
const url = import.meta.env.VITE_SUPABASE_URL || 'https://robwqxgllzxbxwnjkyic.supabase.co';
const key =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  'sb_publishable_ver9EeXJEKDvDGpY7TRACw_sVVY6aoF';

export const supabase = createClient(url, key, {
  db: { schema: 'app_alimentacao' },
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    // O login chega pelo ID token do Google (lib/auth.ts), nunca pela URL.
    detectSessionInUrl: false,
  },
});

export const TABELA = 'registros';
