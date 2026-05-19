import { createClient } from '@supabase/supabase-js';

async function main() {
  const supabaseUrl = process.env.SUPABASE_URL || '';
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

  console.log('Connecting to:', supabaseUrl);
  const supabase = createClient(supabaseUrl, supabaseKey);

  const { data: rec, error: errRec } = await supabase.from('finance_receivables').select('*').limit(1);
  console.log('finance_receivables:', { rec, errRec });

  const { data: cc, error: errCc } = await supabase.from('finance_cost_centers').select('*').limit(1);
  console.log('finance_cost_centers:', { cc, errCc });
}

main().catch(console.error);
