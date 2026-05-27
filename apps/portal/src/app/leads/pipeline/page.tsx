import { getLeadsPageContext } from '@/lib/leads/context';
import { listLeadsDb, listSystemPipelineStagesDb } from '@/lib/leads/store-db';
import { LeadsPipeline } from '../_components/LeadsPipeline';
import '../leads.css';

export const dynamic = 'force-dynamic';

export default async function LeadsPipelinePage() {
  const context = await getLeadsPageContext();
  const leads = (await listLeadsDb(context, { page_size: 100 })).items;
  const stages = listSystemPipelineStagesDb();

  return <LeadsPipeline initialLeads={leads} initialStages={stages} />;
}
