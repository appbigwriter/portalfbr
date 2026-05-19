import { createClient } from '@supabase/supabase-js';

async function main() {
  const supabase = createClient(
    process.env.SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );
  
  const tables = ['redacao_artigos', 'redacao_fontes', 'redacao_ugc', 'redacao_alertas', 'redacao_artigo_history'];
  for (const table of tables) {
    const { data, error } = await supabase.from(table).select('*').limit(1);
    console.log(`${table}:`, { count: data?.length, error: error?.message });
  }
}

main().catch(console.error);
