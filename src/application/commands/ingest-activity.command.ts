import { Inject } from '@nestjs/common';
import { CommandHandler, type ICommandHandler } from '@nestjs/cqrs';
import type { RmqEvent } from '@lib-infrastructure/rabbitmq';
import {
  ACTIVITY_LOG_REPOSITORY,
  USER_DIRECTORY_READER,
} from '../../bootstrap/tokens';
import type { ActivityActor } from '../../domain/models/activity-log';
import { buildActivityLogRecord } from '../../domain/policies/ingest.policy';
import type { ActivityLogRepositoryPort } from '../ports/activity-log-repository.port';
import type { UserDirectoryReaderPort } from '../ports/user-directory-reader.port';

export class IngestActivityCommand {
  constructor(readonly event: RmqEvent) {}
}

@CommandHandler(IngestActivityCommand)
export class IngestActivityHandler
  implements ICommandHandler<IngestActivityCommand, void>
{
  constructor(
    @Inject(ACTIVITY_LOG_REPOSITORY)
    private readonly repository: ActivityLogRepositoryPort,
    @Inject(USER_DIRECTORY_READER)
    private readonly userReader: UserDirectoryReaderPort,
  ) {}

  async execute(command: IngestActivityCommand): Promise<void> {
    const { event } = command;
    let actor: ActivityActor;
    if (event.actor.type === 'system') {
      actor = {
        type: 'system',
        id: event.actor.id,
        label: event.actor.id,
      };
    } else {
      const user = await this.userReader.findById(event.actor.id);
      actor = {
        type: 'user',
        id: event.actor.id,
        label: user?.displayName ?? null,
        username: user?.username ?? null,
      };
    }

    const record = buildActivityLogRecord(event, actor, new Date());
    await this.repository.insertIfAbsent(record);
  }
}
