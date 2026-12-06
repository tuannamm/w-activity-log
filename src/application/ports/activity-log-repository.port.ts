import type { Page, PageRequest } from '@lib-infrastructure/pagination';
import type {
  ActivityKind,
  ActivityLogEntry,
  ActivityLogRecord,
} from '../../domain/models/activity-log';

export interface ActivityListFilter extends PageRequest {
  projectId?: string;
  actorId?: string;
  targetType?: string;
  targetId?: string;
  type?: string;
  action?: string;
  kind?: ActivityKind;
  from?: string;
  to?: string;
}

export interface ActivityLogRepositoryPort {
  /** Inserts record if _id is absent; returns true if inserted, false if duplicate. */
  insertIfAbsent(record: ActivityLogRecord): Promise<boolean>;
  list(filter: ActivityListFilter): Promise<Page<ActivityLogEntry>>;
}
