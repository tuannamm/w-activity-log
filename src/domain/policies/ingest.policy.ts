import { isValidActivityBlock } from '@lib-infrastructure/core';
import type { RmqEvent } from '@lib-infrastructure/rabbitmq';
import { ActivityLogEntry, type ActivityActor } from '../models/activity-log';

export function buildActivityLogRecord(
  event: RmqEvent,
  actor: ActivityActor,
  receivedAt: Date = new Date(),
): ActivityLogEntry {
  const hasValidActivity =
    event.activity !== undefined && isValidActivityBlock(event.activity);

  const base = {
    id: event.id,
    type: event.type,
    action: event.action,
    version: typeof event.version === 'number' ? event.version : 1,
    source: event.source,
    occurredAt: new Date(event.occurredAt),
    receivedAt,
    correlationId: event.correlationId,
    ...(event.causationId !== undefined
      ? { causationId: event.causationId }
      : {}),
    actor,
  };

  if (hasValidActivity) {
    const activity = event.activity!;
    return ActivityLogEntry.create({
      ...base,
      kind: 'defined',
      target: {
        type: activity.target.type,
        id: activity.target.id,
        label: activity.target.label,
      },
      ...(activity.detail !== undefined ? { detail: activity.detail } : {}),
      ...(activity.scope !== undefined
        ? {
            scope: {
              projectId: activity.scope.projectId,
              label: activity.scope.label,
            },
          }
        : {}),
    });
  }

  return ActivityLogEntry.create({
    ...base,
    kind: 'undefined',
    data: event.data,
  });
}
