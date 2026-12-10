import { ActivityLogEntry } from '../../../domain/models/activity-log';
import type { ActivityLogPersistenceEntity } from './activity-log-persistence.entity';

export function toDomain(doc: ActivityLogPersistenceEntity): ActivityLogEntry {
  const { _id, data, ...state } = doc;
  return ActivityLogEntry.reconstitute({
    ...state,
    id: _id,
    ...(state.kind === 'undefined' && Object.hasOwn(doc, 'data')
      ? { data }
      : {}),
  });
}

export function toPersistence(
  entry: ActivityLogEntry,
): ActivityLogPersistenceEntity {
  const { id, ...state } = entry.snapshot();
  return { _id: id, ...state };
}
