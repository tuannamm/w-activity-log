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
  data?: unknown;
}

export function toActivityLogView(entry: ActivityLogEntry): ActivityLogView {
  const state = entry.snapshot();
  return {
    ...state,
    occurredAt: new Date(state.occurredAt).toISOString(),
    receivedAt: new Date(state.receivedAt).toISOString(),
  };
}
