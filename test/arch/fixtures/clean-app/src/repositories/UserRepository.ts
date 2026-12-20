import { eq } from 'drizzle-orm';
import { BaseRepository, Repository } from '../../../../../../index';
import { users } from '../db/schema';

@Repository({ table: users, databaseService: 'MainDatabase' })
export class UserRepository extends BaseRepository<typeof users> {
  public async findByEmail(email: string) {
    return this.findOne(eq(users.email, email));
  }
}
