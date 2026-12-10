import { Controller, UseFilters } from '@nestjs/common';
import { QueryBus } from '@nestjs/cqrs';
import { MessagePattern, Payload } from '@nestjs/microservices';
import type { GatewayActor } from '@lib-infrastructure/gateway-rpc';
import { CurrentActor } from '@lib-infrastructure/gateway-rpc/worker';
import type { Page } from '@lib-infrastructure/pagination';
import { CountActivitiesByDayQuery } from '../../application/queries/count-activities-by-day.query';
import { ListActivitiesQuery } from '../../application/queries/list-activities.query';
import type {
  ActivityDailyCountResult,
  ActivityLogView,
} from '../../domain/models/activity-log';
import { CountActivitiesByDayInput } from './dto/count-activities-by-day.input';
import { ListActivitiesInput } from './dto/list-activities.input';
import { ActivityLogErrorFilter } from './filters/activity-log-error.filter';

@Controller()
@UseFilters(ActivityLogErrorFilter)
export class ActivityRpcController {
  constructor(private readonly queryBus: QueryBus) {}

  @MessagePattern('activity.list')
  list(
    @Payload() input: ListActivitiesInput,
    @CurrentActor({ optional: true }) actor?: GatewayActor,
  ): Promise<Page<ActivityLogView>> {
    return this.queryBus.execute(new ListActivitiesQuery(input, actor));
  }

  /**
   * Internal daily activity count for system callers only (no gateway route).
   */
  @MessagePattern('activity.countByDay')
  countByDay(
    @Payload() input: CountActivitiesByDayInput,
    @CurrentActor() actor: GatewayActor,
  ): Promise<ActivityDailyCountResult> {
    return this.queryBus.execute(new CountActivitiesByDayQuery(actor, input));
  }
}
