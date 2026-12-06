import { defineListSpec } from '@lib-infrastructure/pagination';

export const activityListSpec = defineListSpec({
  name: 'activities',
  sortable: {
    occurredAt: { field: 'occurredAt', type: 'date' },
  },
  defaultSort: { by: 'occurredAt', order: 'desc' },
  limit: { default: 20, max: 100 },
  filters: [
    'projectId',
    'actorId',
    'targetType',
    'targetId',
    'type',
    'action',
    'kind',
    'from',
    'to',
  ],
  indexedShapes: [
    [],
    ['projectId'],
    ['actorId'],
    ['targetType', 'targetId'],
    ['type', 'action'],
    ['kind'],
  ],
});
