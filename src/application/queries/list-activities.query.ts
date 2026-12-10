import { Inject } from '@nestjs/common';
import { QueryHandler, type IQueryHandler } from '@nestjs/cqrs';
import type { GatewayActor } from '@lib-infrastructure/gateway-rpc';
import type { Page } from '@lib-infrastructure/pagination';
import type { ActivityLogConfig } from '../../bootstrap/config';
import {
  ACTIVITY_LOG_CONFIG,
  ACTIVITY_LOG_REPOSITORY,
} from '../../bootstrap/tokens';
import {
  toActivityLogView,
  type ActivityLogView,
} from '../../domain/models/activity-log';
import { ApplicationError } from '../errors/application-error';
import type {
  ActivityListFilter,
  ActivityLogRepositoryPort,
} from '../ports/activity-log-repository.port';

export class ListActivitiesQuery {
  constructor(
    readonly filter: ActivityListFilter,
    readonly actor?: GatewayActor,
  ) {}
}

@QueryHandler(ListActivitiesQuery)
export class ListActivitiesHandler implements IQueryHandler<
  ListActivitiesQuery,
  Page<ActivityLogView>
> {
  constructor(
    @Inject(ACTIVITY_LOG_REPOSITORY)
    private readonly repository: ActivityLogRepositoryPort,
    @Inject(ACTIVITY_LOG_CONFIG)
    private readonly config: Pick<
      ActivityLogConfig,
      'readAllPermission' | 'readDefinedPermission'
    >,
  ) {}

  async execute(query: ListActivitiesQuery): Promise<Page<ActivityLogView>> {
    const filter = this.resolveFilter(query);
    const page = await this.repository.list(filter);
    return { ...page, items: page.items.map(toActivityLogView) };
  }

  private resolveFilter(query: ListActivitiesQuery): ActivityListFilter {
    // Internal service-to-service RPC calls (e.g., project-scoped proxy) omit gateway user context.
    if (!query.actor) {
      return query.filter;
    }
    if (query.actor.permissions.has(this.config.readAllPermission)) {
      return query.filter;
    }
    if (query.actor.permissions.has(this.config.readDefinedPermission)) {
      if (
        query.filter.kind !== undefined &&
        query.filter.kind !== 'defined'
      ) {
        throw new ApplicationError(
          'FORBIDDEN',
          'You do not have permission to view raw activity events',
        );
      }
      return { ...query.filter, kind: 'defined' };
    }
    throw new ApplicationError(
      'FORBIDDEN',
      'You do not have permission to view activities',
    );
  }
}
