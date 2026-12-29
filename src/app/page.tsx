import { redirect } from 'next/navigation';

import { ROUTE_PATHS } from '@/lib/constants/ui.constants';
import { getCurrentUser } from '@/server/users/current-user';

export default async function RootPage() {
  const user = await getCurrentUser();

  if (user) {
    redirect(ROUTE_PATHS.TASKS);
  }

  redirect(ROUTE_PATHS.LOGIN);
}
