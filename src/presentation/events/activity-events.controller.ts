import { Controller } from '@nestjs/common';
import { CommandBus } from '@nestjs/cqrs';
import { Payload } from '@nestjs/microservices';
import { AnyEvent, type RmqEvent } from '@lib-infrastructure/rabbitmq';
import { IngestActivityCommand } from '../../application/commands/ingest-activity.command';

@Controller()
export class ActivityEventsController {
  constructor(private readonly commandBus: CommandBus) {}

  @AnyEvent()
  async handle(@Payload() envelope: RmqEvent): Promise<void> {
    await this.commandBus.execute(new IngestActivityCommand(envelope));
  }
}
