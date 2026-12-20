import type { InferSelectModel } from 'drizzle-orm';
import { Controller } from '@asenajs/asena/decorators';
import { Post } from '@asenajs/asena/decorators/http';
import { Inject } from '@asenajs/asena/decorators/ioc';
import type { users } from '../db/schema';
import { RequestLogger } from '../middlewares/RequestLogger';
import { UserService } from '../services/UserService';

@Controller({ path: '/users', middlewares: [RequestLogger] })
export class UserController {
  @Inject(UserService)
  private userService!: UserService;

  @Post('/')
  public async register(): Promise<InferSelectModel<typeof users> | null> {
    return this.userService.register('ada@example.com');
  }
}
