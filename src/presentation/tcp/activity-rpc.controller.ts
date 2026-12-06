import { Controller, UseFilters } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { MessagePattern, Payload } from '@nestjs/microservices';
import type { Page } from '@lib-infrastructure/pagination';
import { ListActivitiesQuery } from '../../application/queries/list-activities.query';
import type { ActivityLogEntry } from '../../domain/models/activity-log';
import { ListActivitiesInput } from './dto/list-activities.input';
import { ActivityLogErrorFilter } from './filters/activity-log-error.filter';

@Controller()
@UseFilters(ActivityLogErrorFilter)
export class ActivityRpcController {
  constructor(private readonly queryBus: QueryBus) {}

  @MessagePattern('activity.list')
  list(@Payload() input: ListActivitiesInput): Promise<Page<ActivityLogEntry>> {
    return this.queryBus.execute(new ListActivitiesQuery(input));
  }
}
