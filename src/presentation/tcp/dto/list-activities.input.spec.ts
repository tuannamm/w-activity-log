import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ListActivitiesInput } from './list-activities.input';

function validate(raw: Record<string, unknown>) {
  const instance = plainToInstance(ListActivitiesInput, raw);
  return {
    instance,
    errors: validateSync(instance, {
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  };
}

describe('ListActivitiesInput DTO', () => {
  it('accepts empty query with defaults (occurredAt desc, limit 20)', () => {
    const { instance, errors } = validate({});
    expect(errors).toHaveLength(0);
    expect(instance.sort).toBe('occurredAt');
    expect(instance.order).toBe('desc');
    expect(instance.limit).toBe(20);
  });

  it('accepts all documented filters and keyset cursor params', () => {
    const { instance, errors } = validate({
      projectId: 'p-1',
      actorId: 'u-1',
      targetType: 'task',
      targetId: 't-1',
      type: 'task',
      action: 'completed',
      kind: 'defined',
      from: '2026-12-01T00:00:00.000Z',
      to: '2026-12-06T23:59:59.999Z',
      limit: '50',
      sort: 'occurredAt',
      order: 'desc',
    });
    expect(errors).toHaveLength(0);
    expect(instance.limit).toBe(50);
    expect(instance.kind).toBe('defined');
  });

  it('rejects ascending order, unknown sort, invalid kind, invalid dates, and cursor+anchor together', () => {
    expect(validate({ order: 'asc' }).errors.length).toBeGreaterThan(0);
    expect(validate({ sort: 'createdAt' }).errors.length).toBeGreaterThan(0);
    expect(validate({ kind: 'other' }).errors.length).toBeGreaterThan(0);
    expect(validate({ from: 'not-a-date' }).errors.length).toBeGreaterThan(0);
    expect(validate({ to: '2026-02-31' }).errors.length).toBeGreaterThan(0);
    expect(validate({ limit: 101 }).errors.length).toBeGreaterThan(0);
    expect(validate({ targetId: 't-1' }).errors.length).toBeGreaterThan(0);
    expect(validate({ targetType: 'task' }).errors).toHaveLength(0);
    expect(
      validate({
        cursor: 'abc123',
        anchor: '11111111-1111-4111-8111-111111111111',
      }).errors.length,
    ).toBeGreaterThan(0);
  });
});
