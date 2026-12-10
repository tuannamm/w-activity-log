import { ActivityLogEntry } from './activity-log';

it('isolates an immutable activity entry from input and snapshots', () => {
  const data = { nested: { value: 1 } };
  const entry = ActivityLogEntry.create({
    id: 'e',
    kind: 'undefined',
    type: 'item',
    action: 'changed',
    version: 1,
    source: 's',
    occurredAt: new Date(0),
    receivedAt: new Date(1),
    correlationId: 'c',
    actor: { type: 'system', id: 's', label: 's' },
    data,
  });
  data.nested.value = 2;
  const snapshot = entry.snapshot();
  (snapshot.data as typeof data).nested.value = 3;
  expect(entry.snapshot().data).toEqual({ nested: { value: 1 } });
});
