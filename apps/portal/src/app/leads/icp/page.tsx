import { getLeadsPageContext } from '@/lib/leads/context';
import { listICPsDb } from '@/lib/leads/store-db';
import { LeadsICP } from '../_components/LeadsICP';
import '../leads.css';

export const dynamic = 'force-dynamic';

export default async function LeadsICPPage() {
  const context = await getLeadsPageContext();
  const icps = await listICPsDb(context);

  return <LeadsICP icps={icps} />;
}
