import type { ArchComponent, ArchFile, ArchFinding, ArchProject, ArchRule } from '@asenajs/asena/arch';
import { TRANSACTION_METADATA_KEY } from '../transaction/TransactionOptions';

/**
 * Requires every `@Transaction` method to be declared on a `@Service` component.
 *
 * The transaction boundary belongs to the service layer, where one business operation groups the
 * repository calls that must commit or roll back together. A `@Transaction` on a controller,
 * middleware, websocket or plain `@Component` mixes request handling with transaction control.
 * Repositories and `@Database` classes register as services, so a `@Transaction` method on them
 * passes. Methods inherited from a base class are checked on the component that inherits them.
 *
 * Detected from the `@Transaction` metadata of each component method.
 *
 * @param app - Loaded architecture project
 * @returns Rule reporting each `@Transaction` method declared outside a service
 *
 * @example
 * ```typescript
 * import { loadArchProject } from '@asenajs/asena/arch';
 * import { transactionsOnlyInServices } from '@asenajs/asena-drizzle/arch';
 *
 * const app = await loadArchProject();
 * app.verify([transactionsOnlyInServices(app)]);
 * ```
 */
export const transactionsOnlyInServices = (app: ArchProject): ArchRule =>
  app
    .rule(
      '@Transaction methods are declared in services',
      app.methods().withMetadata(TRANSACTION_METADATA_KEY),
      (method) =>
        method.component.kind === 'service'
          ? null
          : {
              message:
                `${method.component.name}.${method.name} is a @Transaction method on a ${method.component.kind}; ` +
                `move it into a @Service and call that service from ${method.component.name}`,
            },
    )
    .because('the transaction boundary of a business operation belongs to the service layer')
    .allowEmpty();

/**
 * Requires repositories to be injected only into services.
 *
 * Controllers, middlewares, websockets and other non-service components reach data through a
 * service, where the rules about that data live. Repositories and `@Database` classes register as
 * services, so a repository composing another one passes.
 *
 * Detected from `@Inject` and `@Strategy` dependencies whose target extends `BaseRepository`.
 * Plain source imports are not counted: importing a repository class only to annotate a type does
 * not inject it.
 *
 * @param app - Loaded architecture project
 * @returns Rule reporting each non-service component that injects a repository
 *
 * @example
 * ```typescript
 * import { loadArchProject } from '@asenajs/asena/arch';
 * import { repositoriesOnlyInjectedIntoServices } from '@asenajs/asena-drizzle/arch';
 *
 * const app = await loadArchProject();
 * app.verify([repositoriesOnlyInjectedIntoServices(app)]);
 * ```
 */
export const repositoriesOnlyInjectedIntoServices = (app: ArchProject): ArchRule =>
  app
    .rule('repositories are injected only into services', app.components().except(app.services()), (component) =>
      component.dependencies
        .filter((dep) => dep.kind === 'inject' || dep.kind === 'strategy')
        .flatMap((dep) =>
          dep.targets
            .filter((target) => target !== component && target.tags.has('repository'))
            .map((target): ArchFinding => ({
              message:
                `${component.name} injects repository ${target.name}${dep.field ? ` (field ${dep.field})` : ''}; ` +
                `inject a @Service that uses ${target.name} instead`,
              line: dep.line ?? component.line,
            })),
        ),
    )
    .because('data access goes through a service, so the rules about that data stay in one place')
    .allowEmpty();

/**
 * Forbids controllers, websockets and middlewares from importing `drizzle-orm`.
 *
 * Queries belong in repositories. A web component that imports `drizzle-orm` (or a subpath such as
 * `drizzle-orm/pg-core`) builds queries itself instead of calling a service. Type-only imports are
 * allowed, because they cannot build a query. The check reads the file a component is declared in,
 * so a repository declared in the same file as a controller makes that controller fail too.
 *
 * Detected from the runtime imports (static, dynamic and `require`) of each component's source
 * file. Components without a source file, such as ones passed through `include`, are skipped.
 *
 * @param app - Loaded architecture project
 * @returns Rule reporting each runtime `drizzle-orm` import in a controller, websocket or middleware file
 *
 * @example
 * ```typescript
 * import { loadArchProject } from '@asenajs/asena/arch';
 * import { noDrizzleOrmInWebComponents } from '@asenajs/asena-drizzle/arch';
 *
 * const app = await loadArchProject();
 * app.verify([noDrizzleOrmInWebComponents(app)]);
 * ```
 */
export const noDrizzleOrmInWebComponents = (app: ArchProject): ArchRule => {
  let filesByPath: Map<string, ArchFile> | undefined;

  const fileOf = (component: ArchComponent): ArchFile | undefined => {
    if (component.file === null) return undefined;

    filesByPath ??= new Map(
      app
        .files()
        .toArray()
        .map((file) => [file.path, file]),
    );

    return filesByPath.get(component.file);
  };

  return app
    .rule(
      'controllers, websockets and middlewares do not import drizzle-orm',
      app.controllers().or(app.websockets()).or(app.middlewares()),
      (component) =>
        (fileOf(component)?.imports ?? [])
          .filter((imp) => imp.package === 'drizzle-orm' && !imp.typeOnly)
          .map((imp): ArchFinding => ({
            message:
              `${component.name} imports '${imp.specifier}'; ` +
              `move the query into a @Repository and call it through a @Service`,
            line: imp.line,
          })),
    )
    .because('queries belong in repositories, not in the web layer')
    .allowEmpty();
};

/**
 * Architecture rules for applications using `@asenajs/asena-drizzle`, for
 * `@asenajs/asena/arch` (requires `@asenajs/asena` >= 0.13.2).
 *
 * @example
 * ```typescript
 * import { loadArchProject, presets } from '@asenajs/asena/arch';
 * import { drizzleRules } from '@asenajs/asena-drizzle/arch';
 *
 * const app = await loadArchProject();
 * app.verify([...presets.recommended(app), ...drizzleRules.recommended(app)]);
 * ```
 */
export const drizzleRules = {
  /**
   * Every drizzle rule: {@link transactionsOnlyInServices},
   * {@link repositoriesOnlyInjectedIntoServices} and {@link noDrizzleOrmInWebComponents}.
   *
   * @param app - Loaded architecture project
   * @returns The recommended drizzle rules
   */
  recommended: (app: ArchProject): ArchRule[] => [
    transactionsOnlyInServices(app),
    repositoriesOnlyInjectedIntoServices(app),
    noDrizzleOrmInWebComponents(app),
  ],
};
