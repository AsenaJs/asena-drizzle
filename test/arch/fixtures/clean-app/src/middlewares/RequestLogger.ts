import { Middleware } from '@asenajs/asena/decorators';

@Middleware()
export class RequestLogger {
  public async handle(_ctx: unknown, next: () => Promise<void>) {
    await next();
  }
}
