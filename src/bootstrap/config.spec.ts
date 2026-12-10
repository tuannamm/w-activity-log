import { parseSystemCallers, resolveActivityLogConfig } from './config';

describe('resolveActivityLogConfig', () => {
  it('applies documented defaults when env vars are omitted', () => {
    expect(resolveActivityLogConfig({})).toEqual({
      activityCollection: 'activity_logs',
      usersCollection: 'users',
      usersIdField: 'keycloakUserId',
      rabbitmqQueue: 'w-activity-log',
      rabbitmqExchange: 'pm.events',
      readAllPermission: 'activities:read-all',
      readDefinedPermission: 'activities:read',
      systemCallers: new Set(),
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
        ACTIVITY_READ_ALL_PERMISSION: 'audit:read-all',
        ACTIVITY_READ_DEFINED_PERMISSION: 'audit:read',
        ACTIVITY_SYSTEM_CALLERS: ' system:w-dashboard , system:reader ',
      }),
    ).toEqual({
      activityCollection: 'app2_activity_logs',
      usersCollection: 'app2_users',
      usersIdField: 'externalId',
      rabbitmqQueue: 'app2-activity-log',
      rabbitmqExchange: 'app2.events',
      readAllPermission: 'audit:read-all',
      readDefinedPermission: 'audit:read',
      systemCallers: new Set(['system:w-dashboard', 'system:reader']),
    });
  });

  it('parses ACTIVITY_SYSTEM_CALLERS allowlist and rejects malformed entries', () => {
    expect(parseSystemCallers(undefined)).toEqual(new Set());
    expect(parseSystemCallers('   ')).toEqual(new Set());
    expect(parseSystemCallers(' a , b , a ')).toEqual(new Set(['a', 'b']));
    expect(() => parseSystemCallers('a,,b')).toThrow(/ACTIVITY_SYSTEM_CALLERS/);
    expect(() => parseSystemCallers('a b')).toThrow(/ACTIVITY_SYSTEM_CALLERS/);
    expect(() => parseSystemCallers('x'.repeat(201))).toThrow(
      /ACTIVITY_SYSTEM_CALLERS/,
    );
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
    expect(() =>
      resolveActivityLogConfig({ ACTIVITY_READ_ALL_PERMISSION: ' ' }),
    ).toThrow(/ACTIVITY_READ_ALL_PERMISSION/);
    expect(() =>
      resolveActivityLogConfig({ ACTIVITY_READ_DEFINED_PERMISSION: '' }),
    ).toThrow(/ACTIVITY_READ_DEFINED_PERMISSION/);
  });
});
