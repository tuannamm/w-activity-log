import type { TestIndexSpec } from '@lib-infrastructure/jest-preset/test-infra';

/**
 * Indexes this service's suites rely on (unique, query-plan). The service creates none at runtime;
 * production gets them from w-index-generator, so tests create them in their own setup.
 */
export const ACTIVITY_LOG_TEST_INDEXES: readonly TestIndexSpec[] = [
  {
    collection: 'activity_logs',
    keys: {
      occurredAt: -1,
      _id: -1
    },
    options: {
      name: 'activity_occurred_at_desc'
    }
  },
  {
    collection: 'activity_logs',
    keys: {
      'scope.projectId': 1,
      occurredAt: -1,
      _id: -1
    },
    options: {
      name: 'activity_scope_project_occurred_at_desc'
    }
  },
  {
    collection: 'activity_logs',
    keys: {
      'actor.id': 1,
      occurredAt: -1,
      _id: -1
    },
    options: {
      name: 'activity_actor_id_occurred_at_desc'
    }
  },
  {
    collection: 'activity_logs',
    keys: {
      'target.type': 1,
      'target.id': 1,
      occurredAt: -1,
      _id: -1
    },
    options: {
      name: 'activity_target_occurred_at_desc'
    }
  },
  {
    collection: 'activity_logs',
    keys: {
      type: 1,
      action: 1,
      occurredAt: -1,
      _id: -1
    },
    options: {
      name: 'activity_type_action_occurred_at_desc'
    }
  },
  {
    collection: 'activity_logs',
    keys: {
      kind: 1,
      occurredAt: -1,
      _id: -1
    },
    options: {
      name: 'activity_kind_occurred_at_desc'
    }
  }
];
