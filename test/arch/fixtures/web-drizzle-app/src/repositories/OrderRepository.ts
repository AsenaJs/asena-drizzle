import { gt } from 'drizzle-orm';
import { BaseRepository, Repository } from '../../../../../../index';
import { orders } from '../db/schema';

@Repository({ table: orders, databaseService: 'MainDatabase' })
export class OrderRepository extends BaseRepository<typeof orders> {
  public async findLarge(min: number) {
    return this.findAll(gt(orders.total, min));
  }
}
