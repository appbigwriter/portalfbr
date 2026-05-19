import { getClickPageContext } from '@/lib/click/context';
import { getKpis, listDeals } from '@/lib/click/store';
import { KpiShell } from './KpiShell';
import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'KPIs & Metricas | FBR-Click' };
export const dynamic = 'force-dynamic';

export default async function KpiPage() {
  const context = await getClickPageContext();
  const [kpis, deals] = await Promise.all([getKpis(context), listDeals(context)]);
  return <KpiShell kpis={kpis} deals={deals} />;
}
