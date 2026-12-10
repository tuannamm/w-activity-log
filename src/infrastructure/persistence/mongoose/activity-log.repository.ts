import { paginate } from '@lib-infrastructure/database';
import { PaginationError, type Page } from '@lib-infrastructure/pagination';
import { ApplicationError } from '../../../application/errors/application-error';
import type {
  ActivityListFilter,
  ActivityLogRepositoryPort,
} from '../../../application/ports/activity-log-repository.port';
import { activityListSpec } from '../../../bootstrap/list-specs';
import type { ActivityLogEntry } from '../../../domain/models/activity-log';
import {
  ActivityLogStorage,
  type ActivityLogPersistenceEntity,
} from './activity-log-persistence.entity';
import { toDomain, toPersistence } from './activity-log.mapper';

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

export class MongoActivityLogRepository implements ActivityLogRepositoryPort {
  constructor(private readonly storage: ActivityLogStorage) {}

  private get model() {
    return this.storage.getModel();
  }

  async insertIfAbsent(record: ActivityLogEntry): Promise<boolean> {
    // The unique MongoDB identity enforces idempotent ingestion atomically.
    try {
      await this.model.collection.insertOne(toPersistence(record) as any);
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
      filter.from !== undefined
        ? parseBoundaryDate(filter.from, false)
        : undefined;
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

    return paginate<ActivityLogEntry, ActivityLogPersistenceEntity>(
      this.model,
      {
        spec: activityListSpec,
        request: {
          sort: filter.sort,
          order: filter.order,
          limit: filter.limit,
          cursor: filter.cursor,
          anchor: filter.anchor,
        },
        filter: mongoFilter,
        map: toDomain,
      },
    );
  }
}
