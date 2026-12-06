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

export interface ActivityLogRecord {
  _id: string;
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

export interface ActivityLogEntry {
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
