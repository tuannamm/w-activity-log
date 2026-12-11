export type ActivityKind = 'defined' | 'undefined';

export interface ActivityActor {
  type: 'user' | 'system';
  id: string;
  label: string | null;
  username?: string | null;
}

export interface ActivityTarget {
  type: string;
  id: string;
  label: string;
}

export interface ActivityScope {
  projectId: string;
  label: string;
}

export interface ActivityLogState {
  id: string;
  kind: ActivityKind;
  type: string;
  action: string;
  version: number;
  source: string;
  occurredAt: Date;
  receivedAt: Date;
  correlationId: string;
  causationId?: string;
  actor: ActivityActor;
  target?: ActivityTarget;
  scope?: ActivityScope;
  detail?: {
    key: string;
    params: Record<string, string | number | boolean | null>;
  };
  data?: unknown;
}

function copyValue(value: unknown): unknown {
  if (value instanceof Date) return new Date(value);
  if (Array.isArray(value)) return value.map(copyValue);
  if (
    value !== null &&
    typeof value === 'object' &&
    Object.getPrototypeOf(value) === Object.prototype
  ) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, copyValue(item)]),
    );
  }
  return value;
}

function copyState(state: ActivityLogState): ActivityLogState {
  return copyValue(state) as ActivityLogState;
}

/** An activity entry is immutable after creation. */
export class ActivityLogEntry {
  private constructor(private readonly state: ActivityLogState) {}

  static create(state: ActivityLogState): ActivityLogEntry {
    return new ActivityLogEntry(copyState(state));
  }

  static reconstitute(state: ActivityLogState): ActivityLogEntry {
    return new ActivityLogEntry(copyState(state));
  }

  snapshot(): Readonly<ActivityLogState> {
    return copyState(this.state);
  }
}

export interface ActivityLogView {
  id: string;
  kind: ActivityKind;
  type: string;
  action: string;
  version: number;
  source: string;
  occurredAt: string;
  receivedAt: string;
  correlationId: string;
  causationId?: string;
  actor: ActivityActor;
  target?: ActivityTarget;
  scope?: ActivityScope;
  detail?: {
    key: string;
    params: Record<string, string | number | boolean | null>;
  };
  data?: unknown;
}

export interface ActivityDailyCount {
  readonly day: string;
  readonly count: number;
}

export interface ActivityDailyCountResult {
  readonly items: ActivityDailyCount[];
  readonly asOf: string;
}

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isDateOnlyFilter(value: string): boolean {
  return DATE_ONLY_RE.test(value);
}

export function parseActivityDateBoundary(
  value: string,
  endOfDay: boolean,
): Date | null {
  const isDateOnly = DATE_ONLY_RE.test(value);
  const iso = isDateOnly
    ? `${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`
    : value;
  const parsed = new Date(iso);
  if (
    Number.isNaN(parsed.getTime()) ||
    (isDateOnly && parsed.toISOString().slice(0, 10) !== value)
  ) {
    return null;
  }
  return parsed;
}

export function isValidTimeZone(value: string): boolean {
  if (
    typeof value !== 'string' ||
    value.trim() !== value ||
    value.length === 0 ||
    value.length > 100
  ) {
    return false;
  }
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export function toActivityLogView(entry: ActivityLogEntry): ActivityLogView {
  const state = entry.snapshot();
  return {
    ...state,
    occurredAt: new Date(state.occurredAt).toISOString(),
    receivedAt: new Date(state.receivedAt).toISOString(),
  };
}
