import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { AuthGuard, hasRolClaim, RolType } from '@dataclouder/nest-auth';
import { EntityController, EntityMongoController } from '@dataclouder/nest-mongo';
import { OWN_DOCUMENT } from 'src/user/user-self-operation';

/** The only routes that answer without a session. Anything else, including new routes, needs one. */
export const PUBLIC_ROUTES: ReadonlySet<string> = new Set([
  'GET /',
  'GET /favicon.ico',
  'POST /api/auth/otp/request',
  'POST /api/auth/otp/verify',
  'POST /api/auth/google',
  'POST /api/auth/refresh',
  'POST /api/auth/logout',
  // Stripe signs the body; the controller verifies the signature.
  'POST /api/payments/stripe/webhook',
  // The landing page reports visits before anyone signs in.
  'POST /api/analytics/events',
  'POST /api/analytics/identify',
]);

/** Library controllers that spend AI credit or write files, and declare no guard of their own. */
export const ADMIN_PREFIXES: readonly string[] = ['/api/agent-cards-generate', '/storage'];

/** Relations a client may ask to expand in `operation`. Any other is refused with a 400. */
export const ENTITY_FIREWALL = { populatePaths: new Set(['live2d']) };

const READ_HANDLERS: ReadonlySet<string> = new Set(['findAll', 'findOne', 'query', 'findOneByQuery']);
const WRITE_HANDLERS: ReadonlySet<string> = new Set(['executeBatch', 'save', 'partialUpdate']);
const READ_ACTIONS: ReadonlySet<string> = new Set(['find', 'findOne', 'aggregate']);

/** True when a request reaches a generic entity route that changes documents. */
export function isEntityWrite(controller: { prototype: unknown }, handler: string, body: any): boolean {
  const isEntity = controller.prototype instanceof EntityController || controller.prototype instanceof EntityMongoController;
  if (!isEntity || READ_HANDLERS.has(handler)) return false;
  if (handler === 'executeOperation') return !READ_ACTIONS.has(body?.action);
  return WRITE_HANDLERS.has(handler);
}

/**
 * Global guard: private by default. Shared entities (cards, lessons, courses…) are a catalog, so any
 * signed-in user reads them and only an admin writes them through the generic entity routes.
 */
@Injectable()
export class AccessGuard implements CanActivate {
  constructor(private readonly authGuard: AuthGuard) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const request = context.switchToHttp().getRequest();
    const route: string = request.routeOptions?.url ?? '';
    // Fastify answers HEAD with the GET handler.
    const method = request.method === 'HEAD' ? 'GET' : request.method;
    if (PUBLIC_ROUTES.has(`${method} ${route}`)) return true;

    await this.authGuard.canActivate(context);

    const adminOnly =
      ADMIN_PREFIXES.some(prefix => route === prefix || route.startsWith(`${prefix}/`)) ||
      (!Reflect.getMetadata(OWN_DOCUMENT, context.getHandler()) && isEntityWrite(context.getClass(), context.getHandler().name, request.body));
    if (adminOnly && !hasRolClaim(request.decodedToken?.roles, RolType.Admin)) {
      throw new ForbiddenException('Sólo un administrador puede hacer esto.');
    }
    return true;
  }
}
