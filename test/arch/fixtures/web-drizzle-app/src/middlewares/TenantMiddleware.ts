import { Middleware } from '@asenajs/asena/decorators';
import { getTableName } from 'drizzle-orm';
import { orders } from '../db/schema';

@Middleware()
export class TenantMiddleware {
  public async handle(_ctx: unknown, next: () => Promise<void>) {
    getTableName(orders);
    await next();
  }
}
