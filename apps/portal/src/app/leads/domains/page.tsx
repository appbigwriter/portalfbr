import { getLeadsPageContext } from '@/lib/leads/context';
import { listDomainsDb } from '@/lib/leads/store-db';
import { LeadsDomains } from '../_components/LeadsDomains';
import '../leads.css';

export const dynamic = 'force-dynamic';

export default async function LeadsDomainsPage() {
  const context = await getLeadsPageContext();
  const domains = await listDomainsDb(context);

  return <LeadsDomains domains={domains} />;
}
