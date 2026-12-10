import { Inject } from '@nestjs/common';
import { QueryHandler, type IQueryHandler } from '@nestjs/cqrs';
import type { GatewayActor } from '@lib-infrastructure/gateway-rpc';
import type { ActivityLogConfig } from '../../bootstrap/config';
import {
  ACTIVITY_LOG_CONFIG,
  ACTIVITY_LOG_REPOSITORY,
} from '../../bootstrap/tokens';
import {
  isValidTimeZone,
  parseActivityDateBoundary,
  type ActivityDailyCountResult,
} from '../../domain/models/activity-log';
import { ApplicationError } from '../errors/application-error';
import type { ActivityLogRepositoryPort } from '../ports/activity-log-repository.port';

export const MAX_COUNT_BY_DAY_RANGE_DAYS = 366;

function parseWindowDate(value: string, endOfDay: boolean): Date {
  const parsed = parseActivityDateBoundary(value, endOfDay);
  if (!parsed) {
    throw new ApplicationError(
      'VALIDATION_ERROR',
      `Invalid date filter "${value}"`,
    );
  }
  return parsed;
}

export interface CountActivitiesByDayInputFilter {
  readonly from: string;
  readonly to: string;
  readonly timeZone?: string;
}

export class CountActivitiesByDayQuery {
  constructor(
    readonly actor: GatewayActor,
    readonly filter: CountActivitiesByDayInputFilter,
  ) {}
}

@QueryHandler(CountActivitiesByDayQuery)
export class CountActivitiesByDayHandler implements IQueryHandler<
  CountActivitiesByDayQuery,
  ActivityDailyCountResult
> {
  constructor(
    @Inject(ACTIVITY_LOG_REPOSITORY)
    private readonly repository: ActivityLogRepositoryPort,
    @Inject(ACTIVITY_LOG_CONFIG)
    private readonly config: Pick<ActivityLogConfig, 'systemCallers'>,
  ) {}

  async execute(
    query: CountActivitiesByDayQuery,
  ): Promise<ActivityDailyCountResult> {
    if (!this.config.systemCallers.has(query.actor.userId)) {
      throw new ApplicationError(
        'FORBIDDEN',
        'Caller is not allowed to query activity counts',
      );
    }

    const timeZone = query.filter.timeZone ?? 'UTC';
    if (!isValidTimeZone(timeZone)) {
      throw new ApplicationError(
        'VALIDATION_ERROR',
        `Invalid IANA timeZone "${timeZone}"`,
        { fields: ['timeZone'] },
      );
    }

    const fromDate = parseWindowDate(query.filter.from, false);
    const toDate = parseWindowDate(query.filter.to, true);
    if (fromDate.getTime() > toDate.getTime()) {
      throw new ApplicationError(
        'VALIDATION_ERROR',
        'from must not be after to',
        { fields: ['from', 'to'] },
      );
    }
    if (
      toDate.getTime() - fromDate.getTime() >
      MAX_COUNT_BY_DAY_RANGE_DAYS * 86_400_000
    ) {
      throw new ApplicationError(
        'VALIDATION_ERROR',
        `Date range must not exceed ${MAX_COUNT_BY_DAY_RANGE_DAYS} days`,
        { fields: ['from', 'to'] },
      );
    }

    const items = await this.repository.countByDay({
      from: query.filter.from,
      to: query.filter.to,
      timeZone,
    });
    return {
      items,
      asOf: new Date().toISOString(),
    };
  }
}
