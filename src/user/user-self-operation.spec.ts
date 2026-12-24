import { ForbiddenException } from '@nestjs/common';
import { assertOwnOperation, ownUpdate } from './user-self-operation';

describe('a user acting on their own document', () => {
  it('reads and updates only themselves', () => {
    expect(() => assertOwnOperation('partialUpdate', { _id: 'me' }, ['me'])).not.toThrow();
    expect(() => assertOwnOperation('findOne', undefined, ['me'])).not.toThrow();
    expect(() => assertOwnOperation('partialUpdate', { _id: 'other' }, ['me'])).toThrow(ForbiddenException);
    expect(() => assertOwnOperation('partialUpdate', { email: 'other@example.com' }, ['me'])).toThrow(ForbiddenException);
    for (const action of ['find', 'create', 'updateMany', 'deleteOne', 'aggregate']) {
      expect(() => assertOwnOperation(action, { _id: 'me' }, ['me'])).toThrow(ForbiddenException);
    }
  });

  it('never writes plan, roles or operators', () => {
    expect(ownUpdate({ _id: 'me', settings: { a: 1 }, 'personalData.firstname': 'Ana' })).toEqual({
      settings: { a: 1 },
      'personalData.firstname': 'Ana',
    });
    for (const payload of [
      { claims: {} },
      { 'claims.roles.admin': null },
      { email: 'x' },
      { $set: { claims: {} } },
      { settings: { $set: 1 } },
      null,
      [],
    ]) {
      expect(() => ownUpdate(payload)).toThrow(ForbiddenException);
    }
  });
});
