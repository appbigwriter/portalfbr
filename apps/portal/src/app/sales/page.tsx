export const dynamic = 'force-dynamic';

import { SalesDashboard } from './_components/SalesDashboard';
import {
  getSalesTestCompanyIds,
  getDashboardKpis,
  listPartners,
  listEspacos,
  listAnomalies,
  listMediaKits,
} from '@/lib/sales/store';

export default async function SalesPage() {
  const { alpha, user } = getSalesTestCompanyIds();
  const context = { companyId: alpha, moduleSource: 'fbr-portal', userId: user };
  
  const [kpis, partnerResult, espacos, anomalias, mediaKits] = await Promise.all([
    getDashboardKpis(context),
    listPartners(context, { page_size: 100 }),
    listEspacos(context),
    listAnomalies(context, { status: 'pendente_revisao' }),
    listMediaKits(context),
  ]);

  return (
    <SalesDashboard
      initialKpis={kpis}
      initialPartners={partnerResult.items}
      initialEspacos={espacos}
      initialAnomalias={anomalias}
      initialMediaKits={mediaKits}
    />
  );
}