import { ForbiddenException, SetMetadata } from '@nestjs/common';

/** Top-level fields a user may change on their own document. Plan, roles and permissions (`claims`) are server-side only. */
export const SELF_WRITABLE_FIELDS: ReadonlySet<string> = new Set(['personalData', 'settings', 'urlPicture', 'assets']);

/** Marks an entity route that limits itself to the caller's own document, so `AccessGuard` lets users write. */
export const OWN_DOCUMENT = 'access:own-document';
export const OwnDocument = () => SetMetadata(OWN_DOCUMENT, true);

function hasOperator(value: unknown): boolean {
  if (!value || typeof value !== 'object' || value instanceof Date) return false;
  return Object.entries(value).some(([key, child]) => key.startsWith('$') || hasOperator(child));
}

/** Refuses an operation aimed at anyone else, instead of silently redirecting it to the caller. */
export function assertOwnOperation(action: string, query: any, ownIds: string[]): void {
  if (action !== 'findOne' && action !== 'partialUpdate') {
    throw new ForbiddenException('Sobre tu usuario sólo puedes leer o actualizar tus datos.');
  }
  const { _id, id, ...others } = query ?? {};
  const targets = [_id, id].filter(value => value !== undefined && value !== null);
  if (Object.keys(others).length || targets.some(value => !ownIds.includes(String(value)))) {
    throw new ForbiddenException('Sólo puedes leer o modificar tu propio usuario.');
  }
}

/** The payload without its id. Dotted keys (`settings.audioSpeed`) count as their first segment. */
export function ownUpdate(payload: any): Record<string, any> {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new ForbiddenException('La actualización debe ser un objeto.');
  }
  const { _id, id, ...fields } = payload;
  const refused = Object.keys(fields).filter(
    key => !SELF_WRITABLE_FIELDS.has(key.split('.')[0]) || key.includes('$') || hasOperator(fields[key])
  );
  if (refused.length) throw new ForbiddenException(`No puedes modificar estos campos de tu usuario: ${refused.join(', ')}.`);
  return fields;
}
