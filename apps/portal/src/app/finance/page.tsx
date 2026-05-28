import { FinanceShell } from './_components/FinanceShell';
import { getDashboardKpis, getFinanceTestCompanyIds } from '@/lib/finance/store-db';
import './finance.css';

export const dynamic = 'force-dynamic';

export default async function FinancePage() {
  const { alpha, user } = getFinanceTestCompanyIds();
  const context = { companyId: alpha, moduleSource: 'fbr-portal', userId: user };
  const kpis = await getDashboardKpis(context);

  return <FinanceShell companyId={alpha} kpis={kpis} />;
}
