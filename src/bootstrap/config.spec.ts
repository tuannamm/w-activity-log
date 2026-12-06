import { resolveActivityLogConfig } from './config';

describe('resolveActivityLogConfig', () => {
  it('applies documented defaults when env vars are omitted', () => {
    expect(resolveActivityLogConfig({})).toEqual({
      activityCollection: 'activity_logs',
      usersCollection: 'users',
      usersIdField: 'keycloakUserId',
      rabbitmqQueue: 'w-activity-log',
      rabbitmqExchange: 'pm.events',
    });
  });

  it('honors custom env overrides', () => {
    expect(
      resolveActivityLogConfig({
        ACTIVITY_COLLECTION: 'app2_activity_logs',
        USERS_COLLECTION: 'app2_users',
        USERS_ID_FIELD: 'externalId',
        RABBITMQ_QUEUE: 'app2-activity-log',
        RABBITMQ_EXCHANGE: 'app2.events',
      }),
    ).toEqual({
      activityCollection: 'app2_activity_logs',
      usersCollection: 'app2_users',
      usersIdField: 'externalId',
      rabbitmqQueue: 'app2-activity-log',
      rabbitmqExchange: 'app2.events',
    });
  });

  it('rejects blank collection or field names', () => {
    expect(() =>
      resolveActivityLogConfig({ ACTIVITY_COLLECTION: '   ' }),
    ).toThrow(/ACTIVITY_COLLECTION/);
    expect(() => resolveActivityLogConfig({ USERS_COLLECTION: '' })).toThrow(
      /USERS_COLLECTION/,
    );
    expect(() => resolveActivityLogConfig({ USERS_ID_FIELD: ' ' })).toThrow(
      /USERS_ID_FIELD/,
    );
  });
});
