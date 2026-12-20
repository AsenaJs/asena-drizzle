import { WebSocket } from '@asenajs/asena/decorators';
import { AsenaWebSocketService } from '@asenajs/asena/web-socket';

@WebSocket('/feed')
export class FeedSocket extends AsenaWebSocketService<Record<string, never>> {
  public async latest() {
    const { pgTable } = await import('drizzle-orm/pg-core');

    return pgTable;
  }
}
