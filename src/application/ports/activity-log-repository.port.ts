import type { Page, PageRequest } from '@lib-infrastructure/pagination';
import type {
  ActivityKind,
  ActivityLogEntry,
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
  /** Inserts an entry once per identity; returns false for a duplicate. */
  insertIfAbsent(record: ActivityLogEntry): Promise<boolean>;
  list(filter: ActivityListFilter): Promise<Page<ActivityLogEntry>>;
}
