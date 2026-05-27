import { getLeadsPageContext } from '@/lib/leads/context';
import { getMktTestCompanyIds, listCampaigns as listMktCampaigns } from '@/lib/mkt/store-db';
import { listCampaignsDb, listDomainsDb, listICPsDb } from '@/lib/leads/store-db';
import { LeadsCampaigns } from '../_components/LeadsCampaigns';
import '../leads.css';

export const dynamic = 'force-dynamic';

export default async function LeadsCampaignsPage() {
  const context = await getLeadsPageContext();
  const campaigns = await listCampaignsDb(context);
  const domains = await listDomainsDb(context);
  const icps = await listICPsDb(context);
  const mktIds = getMktTestCompanyIds();
  const mktContext = { companyId: mktIds.alpha, moduleSource: 'fbr-portal', userId: mktIds.user };
  const mktCampaigns = (await listMktCampaigns(mktContext, { page_size: 50 })).items;

  return <LeadsCampaigns campaigns={campaigns} domains={domains} icps={icps} mktCampaigns={mktCampaigns} />;
}
