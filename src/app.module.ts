import { Module, type DynamicModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { CqrsModule } from '@nestjs/cqrs';
import { HealthModule, ServiceDiscoveryModule } from '@lib-infrastructure/core';
import {
  DatabaseModule,
  createDatabaseIndicator,
  getDatabaseConnectionToken,
  type DatabaseConnection,
} from '@lib-infrastructure/database';
import { RabbitMQModule, RabbitMQService } from '@lib-infrastructure/rabbitmq';
import { IngestActivityHandler } from './application/commands/ingest-activity.command';
import { CountActivitiesByDayHandler } from './application/queries/count-activities-by-day.query';
import { ListActivitiesHandler } from './application/queries/list-activities.query';
import {
  resolveActivityLogConfig,
  type ActivityLogConfig,
} from './bootstrap/config';
import {
  ACTIVITY_LOG_CONFIG,
  ACTIVITY_LOG_REPOSITORY,
  USER_DIRECTORY_READER,
} from './bootstrap/tokens';
import { ActivityLogStorage } from './infrastructure/persistence/mongoose/activity-log-persistence.entity';
import { MongoActivityLogRepository } from './infrastructure/persistence/mongoose/activity-log.repository';
import { MongoUserDirectoryReader } from './infrastructure/persistence/mongoose/user-directory.reader';
import { ActivityPresentationModule } from './presentation/tcp/activity-presentation.module';

const rabbitMQ = RabbitMQModule.forRootAsync({
  imports: [ConfigModule],
  inject: [ConfigService],
  useFactory: () => {
    const cfg = resolveActivityLogConfig(process.env);
    return {
      queue: cfg.rabbitmqQueue,
      exchange: cfg.rabbitmqExchange,
    };
  },
});

@Module({})
export class AppModule {
  static async forRoot(): Promise<DynamicModule> {
    const configModule = await ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
    });
    const config = resolveActivityLogConfig(process.env);
    return {
      module: AppModule,
      imports: [
        CqrsModule.forRoot(),
        configModule,
        DatabaseModule,
        DatabaseModule.forFeature([
          {
            repository: ActivityLogStorage,
            collection: config.activityCollection,
          },
        ]),
        rabbitMQ,
        ServiceDiscoveryModule.forRoot(),
        ActivityPresentationModule,
        HealthModule.forRootAsync({
          imports: [DatabaseModule, rabbitMQ],
          inject: [getDatabaseConnectionToken(), RabbitMQService],
          useFactory: (
            connection: DatabaseConnection,
            rabbit: RabbitMQService,
          ) => ({
            indicators: [
              createDatabaseIndicator(connection),
              {
                name: 'rabbitmq',
                probes: ['ready'],
                check: async () => ({ status: rabbit.isReady ? 'up' : 'down' }),
              },
            ],
          }),
        }),
      ],
      providers: [
        {
          provide: ACTIVITY_LOG_CONFIG,
          useValue: config,
        },
        {
          provide: ACTIVITY_LOG_REPOSITORY,
          inject: [ActivityLogStorage],
          useFactory: async (storage: ActivityLogStorage) => {
            await storage.onModuleInit();
            await storage.ensureIndexes();
            return new MongoActivityLogRepository(storage);
          },
        },
        {
          provide: USER_DIRECTORY_READER,
          inject: [getDatabaseConnectionToken(), ACTIVITY_LOG_CONFIG],
          useFactory: (
            connection: DatabaseConnection,
            config: ActivityLogConfig,
          ) =>
            new MongoUserDirectoryReader(
              connection,
              config.usersCollection,
              config.usersIdField,
            ),
        },
        IngestActivityHandler,
        ListActivitiesHandler,
        CountActivitiesByDayHandler,
      ],
    };
  }
}
