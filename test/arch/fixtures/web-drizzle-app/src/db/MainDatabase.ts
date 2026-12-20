import { AsenaDatabaseService, Database } from '../../../../../../index';

@Database({
  type: 'postgresql',
  config: { host: 'localhost', port: 5432, database: 'app', user: 'app', password: 'app' },
})
export class MainDatabase extends AsenaDatabaseService {}
