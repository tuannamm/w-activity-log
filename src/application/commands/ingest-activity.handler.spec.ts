import type { RmqEvent } from '@lib-infrastructure/rabbitmq';
import type { ActivityLogRepositoryPort } from '../ports/activity-log-repository.port';
import type { UserDirectoryReaderPort } from '../ports/user-directory-reader.port';
import {
  IngestActivityCommand,
  IngestActivityHandler,
} from './ingest-activity.command';

describe('IngestActivityHandler', () => {
  const makeEvent = (overrides: Partial<RmqEvent> = {}): RmqEvent => ({
    id: '33333333-3333-4333-8333-333333333333',
    type: 'task',
    action: 'completed',
    version: 1,
    source: 'w-resource-management',
    occurredAt: '2026-12-06T12:00:00.000Z',
    correlationId: 'corr-3',
    actor: { type: 'user', id: 'kc-42' },
    activity: {
      target: { type: 'task', id: 't-42', label: 'Finish AL3' },
      scope: { projectId: 'p-1', label: 'Platform' },
    },
    data: { taskId: 't-42' },
    ...overrides,
  });

  it('enriches user actor from UserDirectoryReaderPort and persists record', async () => {
    const repo: jest.Mocked<ActivityLogRepositoryPort> = {
      insertIfAbsent: jest.fn().mockResolvedValue(true),
      list: jest.fn(),
      countByDay: jest.fn(),
    };
    const users: jest.Mocked<UserDirectoryReaderPort> = {
      findById: jest
        .fn()
        .mockResolvedValue({ displayName: 'Jane Doe', username: 'jane' }),
    };
    const handler = new IngestActivityHandler(repo, users);

    await handler.execute(new IngestActivityCommand(makeEvent()));

    expect(users.findById).toHaveBeenCalledWith('kc-42');
    expect(repo.insertIfAbsent).toHaveBeenCalledTimes(1);
    const saved = repo.insertIfAbsent.mock.calls[0][0];
    expect(saved.snapshot().actor).toEqual({
      type: 'user',
      id: 'kc-42',
      label: 'Jane Doe',
      username: 'jane',
    });
    expect(saved.snapshot().kind).toBe('defined');
  });

  it('sets label and username to null when user is missing in users collection', async () => {
    const repo: jest.Mocked<ActivityLogRepositoryPort> = {
      insertIfAbsent: jest.fn().mockResolvedValue(true),
      list: jest.fn(),
      countByDay: jest.fn(),
    };
    const users: jest.Mocked<UserDirectoryReaderPort> = {
      findById: jest.fn().mockResolvedValue(null),
    };
    const handler = new IngestActivityHandler(repo, users);

    await handler.execute(new IngestActivityCommand(makeEvent()));

    const saved = repo.insertIfAbsent.mock.calls[0][0];
    expect(saved.snapshot().actor).toEqual({
      type: 'user',
      id: 'kc-42',
      label: null,
      username: null,
    });
  });

  it('sets system actor label equal to id without querying users collection', async () => {
    const repo: jest.Mocked<ActivityLogRepositoryPort> = {
      insertIfAbsent: jest.fn().mockResolvedValue(true),
      list: jest.fn(),
      countByDay: jest.fn(),
    };
    const users: jest.Mocked<UserDirectoryReaderPort> = {
      findById: jest.fn(),
    };
    const handler = new IngestActivityHandler(repo, users);

    await handler.execute(
      new IngestActivityCommand(
        makeEvent({ actor: { type: 'system', id: 'w-scheduler' } }),
      ),
    );

    expect(users.findById).not.toHaveBeenCalled();
    const saved = repo.insertIfAbsent.mock.calls[0][0];
    expect(saved.snapshot().actor).toEqual({
      type: 'system',
      id: 'w-scheduler',
      label: 'w-scheduler',
    });
  });

  it('returns quietly on duplicate insert (insertIfAbsent returns false)', async () => {
    const repo: jest.Mocked<ActivityLogRepositoryPort> = {
      insertIfAbsent: jest.fn().mockResolvedValue(false),
      list: jest.fn(),
      countByDay: jest.fn(),
    };
    const users: jest.Mocked<UserDirectoryReaderPort> = {
      findById: jest.fn().mockResolvedValue(null),
    };
    const handler = new IngestActivityHandler(repo, users);

    await expect(
      handler.execute(new IngestActivityCommand(makeEvent())),
    ).resolves.toBeUndefined();
  });
});
