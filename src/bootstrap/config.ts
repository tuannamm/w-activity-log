export interface ActivityLogConfig {
  readonly activityCollection: string;
  readonly usersCollection: string;
  readonly usersIdField: string;
  readonly rabbitmqQueue: string;
  readonly rabbitmqExchange: string;
}

function readNonEmpty(
  env: Record<string, string | undefined>,
  key: string,
  fallback: string,
): string {
  const raw = env[key];
  if (raw === undefined) return fallback;
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error(`${key} must be a non-empty string`);
  }
  return trimmed;
}

export function resolveActivityLogConfig(
  env: Record<string, string | undefined> = process.env,
): ActivityLogConfig {
  return {
    activityCollection: readNonEmpty(
      env,
      'ACTIVITY_COLLECTION',
      'activity_logs',
    ),
    usersCollection: readNonEmpty(env, 'USERS_COLLECTION', 'users'),
    usersIdField: readNonEmpty(env, 'USERS_ID_FIELD', 'keycloakUserId'),
    rabbitmqQueue: readNonEmpty(env, 'RABBITMQ_QUEUE', 'w-activity-log'),
    rabbitmqExchange: readNonEmpty(env, 'RABBITMQ_EXCHANGE', 'pm.events'),
  };
}
