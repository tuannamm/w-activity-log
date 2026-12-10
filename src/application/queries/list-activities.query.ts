import { Inject } from '@nestjs/common';
import { QueryHandler, type IQueryHandler } from '@nestjs/cqrs';
import type { Page } from '@lib-infrastructure/pagination';
import { ACTIVITY_LOG_REPOSITORY } from '../../bootstrap/tokens';
import {
  toActivityLogView,
  type ActivityLogView,
} from '../../domain/models/activity-log';
import type {
  ActivityListFilter,
  ActivityLogRepositoryPort,
} from '../ports/activity-log-repository.port';

export class ListActivitiesQuery {
  constructor(readonly filter: ActivityListFilter) {}
}

@QueryHandler(ListActivitiesQuery)
export class ListActivitiesHandler implements IQueryHandler<
  ListActivitiesQuery,
  Page<ActivityLogView>
> {
  constructor(
    @Inject(ACTIVITY_LOG_REPOSITORY)
    private readonly repository: ActivityLogRepositoryPort,
  ) {}

  async execute(query: ListActivitiesQuery): Promise<Page<ActivityLogView>> {
    const page = await this.repository.list(query.filter);
    return { ...page, items: page.items.map(toActivityLogView) };
  }
}
