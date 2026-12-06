import { Module } from '@nestjs/common';
import { GatewayRpcModule } from '@lib-infrastructure/gateway-rpc/worker';
import { ActivityEventsController } from '../events/activity-events.controller';
import { ActivityRpcController } from './activity-rpc.controller';

@Module({
  imports: [GatewayRpcModule.forRoot()],
  controllers: [ActivityRpcController, ActivityEventsController],
})
export class ActivityPresentationModule {}
