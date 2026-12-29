import { jsonOk } from '@/server/http/respond';
import { withApiHandler } from '@/server/http/with-api-handler';
import { listUsers } from '@/server/users/user.service';

export const GET = withApiHandler(
  {
    access: 'user',
    mutation: false,
    action: 'LIST_USERS',
  },
  async () => {
    const users = await listUsers();
    return jsonOk({ users });
  },
);
