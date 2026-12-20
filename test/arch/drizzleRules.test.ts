import { beforeAll, describe, expect, test } from 'bun:test';
import * as path from 'node:path';
import { loadArchProject, presets, type ArchProject, type ArchViolation } from '@asenajs/asena/arch';
import { Component, Controller, Middleware, Service } from '@asenajs/asena/decorators';
import { Get } from '@asenajs/asena/decorators/http';
import { Implements, Inject, Strategy } from '@asenajs/asena/decorators/ioc';
import { pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { BaseRepository, Repository, Transaction } from '../../index';
import { TRANSACTION_METADATA_KEY } from '../../lib/transaction/TransactionOptions';
import {
  drizzleRules,
  noDrizzleOrmInWebComponents,
  repositoriesOnlyInjectedIntoServices,
  transactionsOnlyInServices,
} from '../../lib/arch';

const FIXTURES = path.join(import.meta.dir, 'fixtures');

const loadFixture = (name: string): Promise<ArchProject> =>
  loadArchProject({ root: path.join(FIXTURES, name), sourceFolder: 'src', rootFile: 'src/index.ts' });

const summarize = (violations: readonly ArchViolation[]) =>
  violations.map(({ subject, message, file, line }) => ({ subject, message, file, line }));

const accounts = pgTable('accounts', {
  id: uuid('id').primaryKey().defaultRandom(),
  email: text('email').notNull(),
});

const audits = pgTable('audits', {
  id: uuid('id').primaryKey().defaultRandom(),
  event: text('event').notNull(),
});

@Repository({ table: accounts, databaseService: 'MainDatabase' })
class AccountRepository extends BaseRepository<typeof accounts> {
  @Transaction()
  public async replaceEmail(email: string) {
    return this.findAll();
  }
}

@Repository({ table: audits, databaseService: 'MainDatabase' })
class AuditRepository extends BaseRepository<typeof audits> {
  @Inject(AccountRepository)
  private accounts!: AccountRepository;
}

@Implements('AuditSink')
@Repository({ table: audits, databaseService: 'MainDatabase', name: 'AuditSinkRepository' })
class AuditSinkRepository extends BaseRepository<typeof audits> {}

@Service()
class AccountService {
  @Inject(AccountRepository)
  private accounts!: AccountRepository;

  @Transaction()
  public async register(email: string) {
    return this.accounts.replaceEmail(email);
  }
}

class TransactionalBase {
  @Transaction()
  public async save() {
    return true;
  }
}

@Service()
class InheritingService extends TransactionalBase {}

describe('transactionsOnlyInServices', () => {
  test('a @Transaction on a controller or a plain component is reported, because the boundary belongs to a service', async () => {
    @Controller('/accounts')
    class AccountController {
      @Transaction()
      public async create() {
        return true;
      }
    }

    @Component()
    class AuditTrail {
      @Transaction()
      public async record() {
        return true;
      }
    }

    const app = await loadArchProject({ components: [AccountController, AuditTrail, AccountService] });

    expect(summarize(transactionsOnlyInServices(app).check())).toEqual([
      {
        subject: 'AccountController.create',
        message:
          'AccountController.create is a @Transaction method on a controller; ' +
          'move it into a @Service and call that service from AccountController',
        file: null,
        line: null,
      },
      {
        subject: 'AuditTrail.record',
        message:
          'AuditTrail.record is a @Transaction method on a component; ' +
          'move it into a @Service and call that service from AuditTrail',
        file: null,
        line: null,
      },
    ]);
  });

  test('a @Transaction inherited from a base class is reported on the controller that inherits it', async () => {
    @Controller('/inherited')
    class InheritingController extends TransactionalBase {}

    const app = await loadArchProject({ components: [InheritingController, InheritingService] });

    expect(
      transactionsOnlyInServices(app)
        .check()
        .map((v) => v.subject),
    ).toEqual(['InheritingController.save']);
  });

  test('services, repositories and inherited service methods pass, since repositories register as services', async () => {
    const app = await loadArchProject({ components: [AccountService, AccountRepository, InheritingService] });

    expect(
      app
        .methods()
        .withMetadata(TRANSACTION_METADATA_KEY)
        .toArray()
        .map((m) => `${m.component.name}.${m.name}`),
    ).toEqual(['AccountRepository.replaceEmail', 'AccountService.register', 'InheritingService.save']);
    expect(transactionsOnlyInServices(app).check()).toEqual([]);
  });
});

describe('repositoriesOnlyInjectedIntoServices', () => {
  test('a controller or middleware injecting a repository is reported, because data access goes through a service', async () => {
    @Controller('/leaky')
    class LeakyController {
      @Inject(AccountRepository)
      private accounts!: AccountRepository;

      @Get('/')
      public list() {
        return this.accounts.findAll();
      }
    }

    @Middleware()
    class TenantMiddleware {
      @Inject('AccountRepository')
      private accounts!: AccountRepository;

      public async handle(_ctx: unknown, next: () => Promise<void>) {
        await next();
      }
    }

    const app = await loadArchProject({
      components: [LeakyController, TenantMiddleware, AccountRepository, AccountService],
    });

    expect(summarize(repositoriesOnlyInjectedIntoServices(app).check())).toEqual([
      {
        subject: 'LeakyController',
        message:
          'LeakyController injects repository AccountRepository (field accounts); ' +
          'inject a @Service that uses AccountRepository instead',
        file: null,
        line: null,
      },
      {
        subject: 'TenantMiddleware',
        message:
          'TenantMiddleware injects repository AccountRepository (field accounts); ' +
          'inject a @Service that uses AccountRepository instead',
        file: null,
        line: null,
      },
    ]);
  });

  test('a repository reached through @Strategy is an injection too', async () => {
    @Component()
    class AuditFanout {
      @Strategy('AuditSink')
      private sinks!: AuditSinkRepository[];
    }

    const app = await loadArchProject({ components: [AuditFanout, AuditSinkRepository] });

    expect(
      repositoriesOnlyInjectedIntoServices(app)
        .check()
        .map((v) => v.message),
    ).toEqual([
      'AuditFanout injects repository AuditSinkRepository (field sinks); inject a @Service that uses AuditSinkRepository instead',
    ]);
  });

  test('services and repositories composing repositories pass', async () => {
    const app = await loadArchProject({ components: [AccountService, AccountRepository, AuditRepository] });

    expect(
      app
        .repositories()
        .toArray()
        .map((c) => c.name),
    ).toEqual(['AccountRepository', 'AuditRepository']);
    expect(repositoriesOnlyInjectedIntoServices(app).check()).toEqual([]);
  });

  test('a controller that imports a repository class only to name a type does not inject it', async () => {
    const app = await loadFixture('web-drizzle-app');
    const report = app.controllers().named('ReportController').toArray()[0];

    expect(report.dependencies.map((d) => `${d.kind}:${d.targetName}`)).toContain('import:OrderRepository');
    expect(repositoriesOnlyInjectedIntoServices(app).check()).toEqual([]);
  });
});

describe('noDrizzleOrmInWebComponents', () => {
  test('controllers, middlewares and websockets that import drizzle-orm at runtime are reported, because queries belong in repositories', async () => {
    const app = await loadFixture('web-drizzle-app');

    expect(summarize(noDrizzleOrmInWebComponents(app).check())).toEqual([
      {
        subject: 'ReportController',
        message:
          "ReportController imports 'drizzle-orm'; move the query into a @Repository and call it through a @Service",
        file: 'src/controllers/ReportController.ts',
        line: 1,
      },
      {
        subject: 'TenantMiddleware',
        message:
          "TenantMiddleware imports 'drizzle-orm'; move the query into a @Repository and call it through a @Service",
        file: 'src/middlewares/TenantMiddleware.ts',
        line: 2,
      },
      {
        subject: 'FeedSocket',
        message:
          "FeedSocket imports 'drizzle-orm/pg-core'; move the query into a @Repository and call it through a @Service",
        file: 'src/websockets/FeedSocket.ts',
        line: 7,
      },
    ]);
  });

  test('repositories and services may import drizzle-orm, and a type-only import in a controller passes', async () => {
    const app = await loadFixture('clean-app');
    const controllerFile = app.files().named('UserController.ts').toArray()[0];

    expect(controllerFile.imports.filter((imp) => imp.package === 'drizzle-orm').map((imp) => imp.typeOnly)).toEqual([
      true,
    ]);
    expect(noDrizzleOrmInWebComponents(app).check()).toEqual([]);
  });
});

describe('drizzleRules.recommended', () => {
  test('bundles every rule', async () => {
    const app = await loadFixture('clean-app');

    expect(drizzleRules.recommended(app)).toHaveLength(3);
  });

  test('a well-formed drizzle app passes the recommended rules next to the core preset', async () => {
    const app = await loadFixture('clean-app');

    expect(
      app
        .repositories()
        .toArray()
        .map((c) => c.name),
    ).toEqual(['UserRepository']);
    expect(() => app.verify([...presets.recommended(app), ...drizzleRules.recommended(app)])).not.toThrow();
  });

  test('an app that does not use drizzle passes, because every rule allows an empty selection', async () => {
    @Service()
    class GreetingService {
      public greet() {
        return 'hello';
      }
    }

    const app = await loadArchProject({ components: [GreetingService] });

    expect(app.methods().withMetadata(TRANSACTION_METADATA_KEY).toArray()).toEqual([]);
    expect(app.components().except(app.services()).toArray()).toEqual([]);
    expect(app.controllers().or(app.websockets()).or(app.middlewares()).toArray()).toEqual([]);
    expect(drizzleRules.recommended(app).flatMap((rule) => rule.check())).toEqual([]);
  });

  test('the violating fixture fails verify with the rule rationale', async () => {
    const app = await loadFixture('web-drizzle-app');

    expect(() => app.verify(drizzleRules.recommended(app))).toThrow(
      'queries belong in repositories, not in the web layer',
    );
  });
});
