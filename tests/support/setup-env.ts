import { config } from 'dotenv';

import { assertTestDatabase } from './db';

config({ path: '.env.test', override: true });
assertTestDatabase();
