import type { PipelineStage } from 'mongoose';
import { paginate } from '@lib-infrastructure/database';
import { PaginationError, type Page } from '@lib-infrastructure/pagination';
import { ApplicationError } from '../../../application/errors/application-error';
import type {
  ActivityCountByDayFilter,
  ActivityListFilter,
  ActivityLogRepositoryPort,
} from '../../../application/ports/activity-log-repository.port';
import { activityListSpec } from '../../../bootstrap/list-specs';
import {
  isDateOnlyFilter,
  parseActivityDateBoundary,
  type ActivityDailyCount,
  type ActivityLogEntry,
} from '../../../domain/models/activity-log';
import {
  ActivityLogStorage,
  type ActivityLogPersistenceEntity,
} from './activity-log-persistence.entity';
import { toDomain, toPersistence } from './activity-log.mapper';

const TIMEZONE_BOUNDARY_PAD_MS = 15 * 3_600_000;
const MAX_RANGE_MS = 366 * 86_400_000;

function isDuplicateKeyError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { code?: unknown; codeName?: unknown };
  return candidate.code === 11000 || candidate.codeName === 'DuplicateKey';
}

function parseBoundaryDate(value: string, endOfDay: boolean): Date {
  const parsed = parseActivityDateBoundary(value, endOfDay);
  if (!parsed) {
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

  async countByDay(
    filter: ActivityCountByDayFilter,
  ): Promise<ActivityDailyCount[]> {
    const fromIsDateOnly = isDateOnlyFilter(filter.from);
    const toIsDateOnly = isDateOnlyFilter(filter.to);
    const fromDate = parseBoundaryDate(filter.from, false);
    const toDate = parseBoundaryDate(filter.to, true);
    if (fromDate.getTime() > toDate.getTime()) {
      throw new ApplicationError(
        'VALIDATION_ERROR',
        'from must not be after to',
      );
    }
    if (toDate.getTime() - fromDate.getTime() > MAX_RANGE_MS) {
      throw new ApplicationError(
        'VALIDATION_ERROR',
        'Date range must not exceed 366 days',
      );
    }

    const matchFrom = fromIsDateOnly
      ? new Date(fromDate.getTime() - TIMEZONE_BOUNDARY_PAD_MS)
      : fromDate;
    const matchTo = toIsDateOnly
      ? new Date(toDate.getTime() + TIMEZONE_BOUNDARY_PAD_MS)
      : toDate;

    const pipeline: PipelineStage[] = [
      {
        $match: {
          kind: 'defined',
          occurredAt: { $gte: matchFrom, $lte: matchTo },
        },
      },
      {
        $project: {
          day: {
            $dateToString: {
              format: '%Y-%m-%d',
              date: '$occurredAt',
              timezone: filter.timeZone,
            },
          },
        },
      },
      ...(fromIsDateOnly || toIsDateOnly
        ? [
            {
              $match: {
                day: {
                  ...(fromIsDateOnly ? { $gte: filter.from } : {}),
                  ...(toIsDateOnly ? { $lte: filter.to } : {}),
                },
              },
            },
          ]
        : []),
      { $group: { _id: '$day', count: { $sum: 1 } } },
      { $sort: { _id: 1 } },
      { $project: { _id: 0, day: '$_id', count: 1 } },
    ];

    const rows = await this.model
      .aggregate<{ day: string; count: number }>(pipeline)
      .exec();
    return rows.map((row) => ({
      day: String(row.day),
      count: Number(row.count),
    }));
  }
}
