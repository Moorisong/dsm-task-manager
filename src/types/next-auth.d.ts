import '@auth/core/jwt';
import '@auth/core/types';
import 'next-auth';
import 'next-auth/jwt';

type AuthUserRole = 'ADMIN' | 'USER';

declare module '@auth/core/types' {
  interface Session {
    user: {
      id: string;
      role: AuthUserRole;
    } & User;
  }

  interface User {
    id?: string;
    role?: AuthUserRole;
  }
}

declare module '@auth/core/jwt' {
  interface JWT {
    role?: AuthUserRole;
    loginAt?: number;
  }
}
