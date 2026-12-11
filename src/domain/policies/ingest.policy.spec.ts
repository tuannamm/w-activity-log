import type { RmqEvent } from '@lib-infrastructure/rabbitmq';
import { buildActivityLogRecord } from './ingest.policy';

describe('buildActivityLogRecord', () => {
  const receivedAt = new Date('2026-12-06T12:00:05.000Z');
  const baseEvent = (overrides: Partial<RmqEvent> = {}): RmqEvent => ({
    id: '11111111-1111-4111-8111-111111111111',
    type: 'task',
    action: 'completed',
    version: 1,
    source: 'w-resource-management',
    occurredAt: '2026-12-06T12:00:00.000Z',
    correlationId: 'corr-1',
    causationId: '22222222-2222-4222-8222-222222222222',
    actor: { type: 'user', id: 'kc-user-1' },
    data: {
      taskId: 't-1',
      taskTitle: 'Ship AL3',
      projectId: 'p-1',
      projectName: 'Core',
    },
    ...overrides,
  });

  it('builds a defined record without raw data when activity block is valid', () => {
    const event = baseEvent({
      activity: {
        target: { type: 'task', id: 't-1', label: 'Ship AL3' },
        scope: { projectId: 'p-1', label: 'Core' },
        detail: {
          key: 'task.completed',
          params: { name: 'Ship AL3', minutes: 60 },
        },
      },
    });
    const record = buildActivityLogRecord(
      event,
      {
        type: 'user',
        id: 'kc-user-1',
        label: 'Alice Nguyen',
        username: 'alice',
      },
      receivedAt,
    );

    expect(record.snapshot()).toEqual({
      id: event.id,
      kind: 'defined',
      type: 'task',
      action: 'completed',
      version: 1,
      source: 'w-resource-management',
      occurredAt: new Date('2026-12-06T12:00:00.000Z'),
      receivedAt,
      correlationId: 'corr-1',
      causationId: '22222222-2222-4222-8222-222222222222',
      actor: {
        type: 'user',
        id: 'kc-user-1',
        label: 'Alice Nguyen',
        username: 'alice',
      },
      target: { type: 'task', id: 't-1', label: 'Ship AL3' },
      scope: { projectId: 'p-1', label: 'Core' },
      detail: {
        key: 'task.completed',
        params: { name: 'Ship AL3', minutes: 60 },
      },
    });
    expect(Object.hasOwn(record.snapshot(), 'data')).toBe(false);
  });

  it('omits scope on defined record when activity.scope is absent', () => {
    const event = baseEvent({
      activity: {
        target: { type: 'task', id: 't-1', label: 'Global task' },
      },
    });
    const record = buildActivityLogRecord(
      event,
      { type: 'system', id: 'w-jobs', label: 'w-jobs' },
      receivedAt,
    );

    expect(record.snapshot().kind).toBe('defined');
    expect(record.snapshot().target).toEqual({
      type: 'task',
      id: 't-1',
      label: 'Global task',
    });
    expect(Object.hasOwn(record.snapshot(), 'scope')).toBe(false);
    expect(Object.hasOwn(record.snapshot(), 'data')).toBe(false);
  });

  it('builds an undefined record with raw data when activity block is omitted', () => {
    const event = baseEvent({ causationId: undefined });
    const record = buildActivityLogRecord(
      event,
      { type: 'user', id: 'kc-user-1', label: null, username: null },
      receivedAt,
    );

    expect(record.snapshot().kind).toBe('undefined');
    expect(record.snapshot().data).toEqual(event.data);
    expect(Object.hasOwn(record.snapshot(), 'target')).toBe(false);
    expect(Object.hasOwn(record.snapshot(), 'scope')).toBe(false);
    expect(Object.hasOwn(record.snapshot(), 'causationId')).toBe(false);
  });

  it('falls back to kind=undefined with raw data when activity block is invalid (never loses event)', () => {
    const invalidBlocks: unknown[] = [
      null,
      {},
      { target: { type: 'task', id: '', label: 'Empty id' } },
      { target: { type: 'task', id: 't-1', label: 'x'.repeat(201) } },
      {
        target: { type: 'task', id: 't-1', label: 'Valid' },
        scope: { projectId: '', label: 'Bad scope' },
      },
    ];

    for (const badActivity of invalidBlocks) {
      const event = baseEvent({ activity: badActivity as any });
      const record = buildActivityLogRecord(
        event,
        { type: 'system', id: 'w-test', label: 'w-test' },
        receivedAt,
      );
      expect(record.snapshot().kind).toBe('undefined');
      expect(record.snapshot().data).toEqual(event.data);
      expect(Object.hasOwn(record.snapshot(), 'target')).toBe(false);
      expect(Object.hasOwn(record.snapshot(), 'scope')).toBe(false);
    }
  });
});
