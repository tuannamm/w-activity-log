import type { Connection, Model } from 'mongoose';
import { paginate } from '@lib-infrastructure/database';
import { PaginationError, type Page } from '@lib-infrastructure/pagination';
import { ApplicationError } from '../../../application/errors/application-error';
import type {
  ActivityListFilter,
  ActivityLogRepositoryPort,
} from '../../../application/ports/activity-log-repository.port';
import { activityListSpec } from '../../../bootstrap/list-specs';
import type {
  ActivityLogEntry,
  ActivityLogRecord,
} from '../../../domain/models/activity-log';
import { createActivityLogSchema } from './activity-log.schema';

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

function isDuplicateKeyError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { code?: unknown; codeName?: unknown };
  return candidate.code === 11000 || candidate.codeName === 'DuplicateKey';
}

function parseBoundaryDate(value: string, endOfDay: boolean): Date {
  const iso = DATE_ONLY_RE.test(value)
    ? `${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`
    : value;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    throw new ApplicationError(
      'VALIDATION_ERROR',
      `Invalid date filter "${value}"`,
    );
  }
  return parsed;
}

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toActivityLogEntry(doc: ActivityLogRecord): ActivityLogEntry {
  return {
    id: doc._id,
    kind: doc.kind,
    type: doc.type,
    action: doc.action,
    version: doc.version,
    source: doc.source,
    occurredAt: toIso(doc.occurredAt),
    receivedAt: toIso(doc.receivedAt),
    correlationId: doc.correlationId,
    ...(doc.causationId !== undefined ? { causationId: doc.causationId } : {}),
    actor: doc.actor,
    ...(doc.target !== undefined ? { target: doc.target } : {}),
    ...(doc.scope !== undefined ? { scope: doc.scope } : {}),
    ...(doc.kind === 'undefined' && Object.hasOwn(doc, 'data')
      ? { data: doc.data }
      : {}),
  };
}

export class MongoActivityLogRepository implements ActivityLogRepositoryPort {
  private readonly model: Model<ActivityLogRecord>;

  constructor(
    connection: Connection,
    collectionName: string,
  ) {
    const modelName = `ActivityLog_${collectionName}`;
    this.model =
      (connection.models[modelName] as Model<ActivityLogRecord> | undefined) ??
      connection.model<ActivityLogRecord>(
        modelName,
        createActivityLogSchema(collectionName),
        collectionName,
      );
  }

  async ensureIndexes(): Promise<void> {
    const collection = this.model.collection;
    await Promise.all([
      collection.createIndex(
        { occurredAt: -1, _id: -1 },
        { name: 'activity_occurred_at_desc' },
      ),
      collection.createIndex(
        { 'scope.projectId': 1, occurredAt: -1, _id: -1 },
        { name: 'activity_scope_project_occurred_at_desc' },
      ),
      collection.createIndex(
        { 'actor.id': 1, occurredAt: -1, _id: -1 },
        { name: 'activity_actor_id_occurred_at_desc' },
      ),
      collection.createIndex(
        { 'target.type': 1, 'target.id': 1, occurredAt: -1, _id: -1 },
        { name: 'activity_target_occurred_at_desc' },
      ),
      collection.createIndex(
        { type: 1, action: 1, occurredAt: -1, _id: -1 },
        { name: 'activity_type_action_occurred_at_desc' },
      ),
      collection.createIndex(
        { kind: 1, occurredAt: -1, _id: -1 },
        { name: 'activity_kind_occurred_at_desc' },
      ),
    ]);
  }

  async insertIfAbsent(record: ActivityLogRecord): Promise<boolean> {
    try {
      await this.model.collection.insertOne(record as any);
      return true;
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        return false;
      }
      throw error;
    }
  }

  async list(filter: ActivityListFilter): Promise<Page<ActivityLogEntry>> {
    if (filter.order !== undefined && filter.order !== 'desc') {
      throw new PaginationError(
        'INVALID_SORT',
        'Only descending occurredAt order is supported',
      );
    }

    const mongoFilter: Record<string, unknown> = {};
    if (filter.projectId !== undefined) {
      mongoFilter['scope.projectId'] = filter.projectId;
    }
    if (filter.actorId !== undefined) {
      mongoFilter['actor.id'] = filter.actorId;
    }
    if (filter.targetId !== undefined && filter.targetType === undefined) {
      throw new ApplicationError(
        'VALIDATION_ERROR',
        'targetId requires targetType',
      );
    }
    if (filter.targetType !== undefined) {
      mongoFilter['target.type'] = filter.targetType;
    }
    if (filter.targetId !== undefined) {
      mongoFilter['target.id'] = filter.targetId;
    }
    if (filter.type !== undefined) {
      mongoFilter.type = filter.type;
    }
    if (filter.action !== undefined) {
      mongoFilter.action = filter.action;
    }
    if (filter.kind !== undefined) {
      mongoFilter.kind = filter.kind;
    }

    const fromDate =
      filter.from !== undefined ? parseBoundaryDate(filter.from, false) : undefined;
    const toDate =
      filter.to !== undefined ? parseBoundaryDate(filter.to, true) : undefined;
    if (fromDate && toDate && fromDate.getTime() > toDate.getTime()) {
      throw new ApplicationError(
        'VALIDATION_ERROR',
        'from must not be after to',
      );
    }
    if (fromDate || toDate) {
      mongoFilter.occurredAt = {
        ...(fromDate ? { $gte: fromDate } : {}),
        ...(toDate ? { $lte: toDate } : {}),
      };
    }

    return paginate<ActivityLogEntry, ActivityLogRecord>(this.model, {
      spec: activityListSpec,
      request: {
        sort: filter.sort,
        order: filter.order,
        limit: filter.limit,
        cursor: filter.cursor,
        anchor: filter.anchor,
      },
      filter: mongoFilter,
      map: toActivityLogEntry,
    });
  }
}
