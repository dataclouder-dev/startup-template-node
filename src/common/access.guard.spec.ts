import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { RolType } from '@dataclouder/nest-auth';
import { EntityMongoController } from '@dataclouder/nest-mongo';
import { AccessGuard } from './access.guard';

class Catalog extends EntityMongoController<any> {
  random() {}
}
class Plain {
  handle() {}
}

const user = { roles: {} };
const admin = { roles: { [RolType.Admin]: null } };

function run(method: string, url: string, token?: object, controller: any = Plain, handler = 'handle', body?: object) {
  const request: any = { method, routeOptions: { url }, body };
  const authGuard: any = {
    canActivate: async () => {
      if (!token) throw new UnauthorizedException();
      request.decodedToken = token;
      return true;
    },
  };
  const context: any = {
    getType: () => 'http',
    getClass: () => controller,
    getHandler: () => ({ name: handler }),
    switchToHttp: () => ({ getRequest: () => request }),
  };
  return new AccessGuard(authGuard).canActivate(context);
}
const operation = (action: string | undefined, token: object) =>
  run('POST', '/api/lesson/operation', token, Catalog, 'executeOperation', { action });

describe('AccessGuard', () => {
  it('opens only the listed routes, matched by method and path', async () => {
    await expect(run('POST', '/api/auth/otp/request')).resolves.toBe(true);
    await expect(run('GET', '/api/auth/otp/request')).rejects.toThrow(UnauthorizedException);
    await expect(run('GET', '/a-route-added-tomorrow')).rejects.toThrow(UnauthorizedException);
  });

  it.each(['/storage/upload', '/api/agent-cards-generate', '/api/agent-cards-generate/ideas'])('reserves %s for admins', async url => {
    await expect(run('POST', url)).rejects.toThrow(UnauthorizedException);
    await expect(run('POST', url, user)).rejects.toThrow(ForbiddenException);
    await expect(run('POST', url, admin)).resolves.toBe(true);
  });

  it('lets users read the catalog and only admins write it', async () => {
    for (const action of ['find', 'findOne', 'aggregate']) await expect(operation(action, user)).resolves.toBe(true);
    for (const action of ['create', 'updateMany', 'deleteOne', 'clone', undefined]) {
      await expect(operation(action, user)).rejects.toThrow(ForbiddenException);
      await expect(operation(action, admin)).resolves.toBe(true);
    }
    await expect(run('PUT', '/api/lesson/:id', user, Catalog, 'partialUpdate')).rejects.toThrow(ForbiddenException);
    await expect(run('GET', '/api/lesson/random', user, Catalog, 'random')).resolves.toBe(true);
  });
});
