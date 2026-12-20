import { Service } from '@asenajs/asena/decorators';
import { Inject } from '@asenajs/asena/decorators/ioc';
import { Transaction } from '../../../../../../index';
import { UserRepository } from '../repositories/UserRepository';

@Service()
export class UserService {
  @Inject(UserRepository)
  private users!: UserRepository;

  @Transaction()
  public async register(email: string) {
    return this.users.findByEmail(email);
  }
}
