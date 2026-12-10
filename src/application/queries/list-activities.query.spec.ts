import type { GatewayActor } from '@lib-infrastructure/gateway-rpc';
import type { Page } from '@lib-infrastructure/pagination';
import type { ActivityLogEntry } from '../../domain/models/activity-log';
import type { ActivityLogRepositoryPort } from '../ports/activity-log-repository.port';
import {
  ListActivitiesHandler,
  ListActivitiesQuery,
} from './list-activities.query';

const emptyPage: Page<ActivityLogEntry> = {
  items: [],
  pageInfo: {
    limit: 20,
    hasNext: false,
    hasPrev: false,
    nextCursor: null,
    prevCursor: null,
  },
};

const actor = (...permissions: string[]): GatewayActor => ({
  userId: 'u-1',
  issuer: 'http://localhost:8081/realms/pm',
  permissions: new Set(permissions),
});

describe('ListActivitiesHandler', () => {
  let repo: jest.Mocked<ActivityLogRepositoryPort>;
  let handler: ListActivitiesHandler;

  beforeEach(() => {
    repo = {
      insertIfAbsent: jest.fn(),
      list: jest.fn().mockResolvedValue(emptyPage),
      countByDay: jest.fn(),
    };
    handler = new ListActivitiesHandler(repo, {
      readAllPermission: 'activities:read-all',
      readDefinedPermission: 'activities:read',
    });
  });

  it('allows read-all callers (alone or with read) to pass omitted, defined, and undefined kind unchanged', async () => {
    for (const permissions of [
      ['activities:read-all'],
      ['activities:read', 'activities:read-all'],
    ]) {
      await handler.execute(
        new ListActivitiesQuery({ projectId: 'p-1' }, actor(...permissions)),
      );
      expect(repo.list).toHaveBeenLastCalledWith({ projectId: 'p-1' });

      await handler.execute(
        new ListActivitiesQuery({ kind: 'defined' }, actor(...permissions)),
      );
      expect(repo.list).toHaveBeenLastCalledWith({ kind: 'defined' });

      await handler.execute(
        new ListActivitiesQuery({ kind: 'undefined' }, actor(...permissions)),
      );
      expect(repo.list).toHaveBeenLastCalledWith({ kind: 'undefined' });
    }
  });

  it('forces kind=defined for read-only callers and rejects undefined or non-defined kind with FORBIDDEN', async () => {
    await handler.execute(
      new ListActivitiesQuery(
        { projectId: 'p-1', limit: 10 },
        actor('activities:read'),
      ),
    );
    expect(repo.list).toHaveBeenLastCalledWith({
      projectId: 'p-1',
      limit: 10,
      kind: 'defined',
    });

    await handler.execute(
      new ListActivitiesQuery({ kind: 'defined' }, actor('activities:read')),
    );
    expect(repo.list).toHaveBeenLastCalledWith({ kind: 'defined' });

    repo.list.mockClear();
    for (const badKind of ['undefined', 'other']) {
      await expect(
        handler.execute(
          new ListActivitiesQuery(
            { kind: badKind as any },
            actor('activities:read'),
          ),
        ),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    }
    expect(repo.list).not.toHaveBeenCalled();
  });

  it('rejects actors with neither permission with FORBIDDEN without querying repository', async () => {
    for (const permissions of [[], ['users:read']]) {
      for (const filter of [
        {},
        { kind: 'defined' as const },
        { kind: 'undefined' as const },
      ]) {
        await expect(
          handler.execute(
            new ListActivitiesQuery(filter, actor(...permissions)),
          ),
        ).rejects.toMatchObject({ code: 'FORBIDDEN' });
      }
    }
    expect(repo.list).not.toHaveBeenCalled();
  });

  it('honors custom permission names from config and rejects default keys', async () => {
    const customHandler = new ListActivitiesHandler(repo, {
      readAllPermission: 'audit:all',
      readDefinedPermission: 'audit:read',
    });

    await expect(
      customHandler.execute(
        new ListActivitiesQuery({}, actor('activities:read-all')),
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(
      customHandler.execute(
        new ListActivitiesQuery({}, actor('activities:read')),
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    await customHandler.execute(new ListActivitiesQuery({}, actor('audit:read')));
    expect(repo.list).toHaveBeenLastCalledWith({ kind: 'defined' });

    await customHandler.execute(
      new ListActivitiesQuery({ kind: 'undefined' }, actor('audit:all')),
    );
    expect(repo.list).toHaveBeenLastCalledWith({ kind: 'undefined' });
  });

  it('keeps internal service calls without actor unchanged', async () => {
    await handler.execute(
      new ListActivitiesQuery({ projectId: 'p-1', kind: 'defined' }),
    );
    expect(repo.list).toHaveBeenLastCalledWith({
      projectId: 'p-1',
      kind: 'defined',
    });
  });
});
