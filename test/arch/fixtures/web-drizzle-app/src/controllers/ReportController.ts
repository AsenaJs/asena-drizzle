import { sql } from 'drizzle-orm';
import { Controller } from '@asenajs/asena/decorators';
import { Get } from '@asenajs/asena/decorators/http';
import { Inject } from '@asenajs/asena/decorators/ioc';
import { OrderRepository } from '../repositories/OrderRepository';
import { OrderService } from '../services/OrderService';

@Controller('/reports')
export class ReportController {
  @Inject(OrderService)
  private orderService!: OrderService;

  @Get('/large')
  public async large(): Promise<Awaited<ReturnType<OrderRepository['findLarge']>>> {
    return this.orderService.large();
  }

  @Get('/count')
  public count() {
    return sql`count(*)`;
  }
}
