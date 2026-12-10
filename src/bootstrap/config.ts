const MAX_SYSTEM_CALLERS = 100;
const MAX_SYSTEM_CALLER_LENGTH = 200;

export interface ActivityLogConfig {
  readonly activityCollection: string;
  readonly usersCollection: string;
  readonly usersIdField: string;
  readonly rabbitmqQueue: string;
  readonly rabbitmqExchange: string;
  readonly readAllPermission: string;
  readonly readDefinedPermission: string;
  readonly systemCallers: ReadonlySet<string>;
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
    readAllPermission: readNonEmpty(
      env,
      'ACTIVITY_READ_ALL_PERMISSION',
      'activities:read-all',
    ),
    readDefinedPermission: readNonEmpty(
      env,
      'ACTIVITY_READ_DEFINED_PERMISSION',
      'activities:read',
    ),
    systemCallers: parseSystemCallers(env.ACTIVITY_SYSTEM_CALLERS),
  };
}

export function parseSystemCallers(
  raw: string | undefined,
): ReadonlySet<string> {
  if (raw === undefined || raw.trim() === '') return new Set();
  const entries = raw.split(',').map((item) => item.trim());
  if (entries.length > MAX_SYSTEM_CALLERS) {
    throw new Error(
      `ACTIVITY_SYSTEM_CALLERS cannot list more than ${MAX_SYSTEM_CALLERS} callers`,
    );
  }
  const callers = new Set<string>();
  for (const caller of entries) {
    if (
      !caller ||
      /\s/.test(caller) ||
      caller.length > MAX_SYSTEM_CALLER_LENGTH
    ) {
      throw new Error(
        'ACTIVITY_SYSTEM_CALLERS contains an invalid caller identity',
      );
    }
    callers.add(caller);
  }
  return callers;
}
