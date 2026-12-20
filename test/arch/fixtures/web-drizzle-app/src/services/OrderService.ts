import { sql } from 'drizzle-orm';
import { Service } from '@asenajs/asena/decorators';
import { Inject } from '@asenajs/asena/decorators/ioc';
import { OrderRepository } from '../repositories/OrderRepository';

@Service()
export class OrderService {
  @Inject(OrderRepository)
  private orders!: OrderRepository;

  public async large() {
    return this.orders.findLarge(100);
  }

  public now() {
    return sql`now()`;
  }
}
