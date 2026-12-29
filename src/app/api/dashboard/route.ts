import { getDashboard } from '@/server/dashboard/dashboard.service';
import { jsonOk } from '@/server/http/respond';
import { withApiHandler } from '@/server/http/with-api-handler';

export const GET = withApiHandler(
  {
    access: 'admin',
    mutation: false,
    action: 'GET_DASHBOARD',
  },
  async () => {
    const { totals, assignees } = await getDashboard();
    return jsonOk({ totals, assignees });
  },
);
