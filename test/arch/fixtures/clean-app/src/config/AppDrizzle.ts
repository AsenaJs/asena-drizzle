import { Drizzle, TransactionPostProcessor } from '../../../../../../index';

@Drizzle({ defaultDb: 'MainDatabase' })
export class AppDrizzle extends TransactionPostProcessor {}
