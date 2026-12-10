import type { GatewayActor } from '@lib-infrastructure/gateway-rpc';
import type { ActivityLogRepositoryPort } from '../ports/activity-log-repository.port';
import {
  CountActivitiesByDayHandler,
  CountActivitiesByDayQuery,
} from './count-activities-by-day.query';

const actor = (userId: string): GatewayActor => ({
  userId,
  issuer: 'http://localhost:8081/realms/pm',
  permissions: new Set(['activities:read-all']),
});

describe('CountActivitiesByDayHandler', () => {
  let repo: jest.Mocked<ActivityLogRepositoryPort>;

  beforeEach(() => {
    repo = {
      insertIfAbsent: jest.fn(),
      list: jest.fn(),
      countByDay: jest.fn().mockResolvedValue([{ day: '2026-12-06', count: 3 }]),
    };
  });

  it('denies all callers by default and enforces ACTIVITY_SYSTEM_CALLERS', async () => {
    const denyAll = new CountActivitiesByDayHandler(repo, {
      systemCallers: new Set(),
    });
    await expect(
      denyAll.execute(
        new CountActivitiesByDayQuery(actor('system:w-dashboard'), {
          from: '2026-12-01',
          to: '2026-12-07',
        }),
      ),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' });

    const handler = new CountActivitiesByDayHandler(repo, {
      systemCallers: new Set(['system:w-dashboard']),
    });
    for (const unauthorized of ['u-admin', 'system:other']) {
      await expect(
        handler.execute(
          new CountActivitiesByDayQuery(actor(unauthorized), {
            from: '2026-12-01',
            to: '2026-12-07',
          }),
        ),
      ).rejects.toMatchObject({ code: 'FORBIDDEN' });
    }
    expect(repo.countByDay).not.toHaveBeenCalled();
  });

  it('defaults timeZone to UTC, forwards valid filter, and returns {items, asOf}', async () => {
    const handler = new CountActivitiesByDayHandler(repo, {
      systemCallers: new Set(['system:w-dashboard']),
    });

    const result = await handler.execute(
      new CountActivitiesByDayQuery(actor('system:w-dashboard'), {
        from: '2026-12-01',
        to: '2026-12-07',
      }),
    );

    expect(repo.countByDay).toHaveBeenCalledWith({
      from: '2026-12-01',
      to: '2026-12-07',
      timeZone: 'UTC',
    });
    expect(result.items).toEqual([{ day: '2026-12-06', count: 3 }]);
    expect(Number.isNaN(Date.parse(result.asOf))).toBe(false);
  });

  it('validates reversed ranges, >366-day spans, and invalid timeZones', async () => {
    const handler = new CountActivitiesByDayHandler(repo, {
      systemCallers: new Set(['system:w-dashboard']),
    });

    await expect(
      handler.execute(
        new CountActivitiesByDayQuery(actor('system:w-dashboard'), {
          from: '2026-12-08',
          to: '2026-12-01',
        }),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });

    await expect(
      handler.execute(
        new CountActivitiesByDayQuery(actor('system:w-dashboard'), {
          from: '2025-01-01',
          to: '2026-01-02',
        }),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });

    await expect(
      handler.execute(
        new CountActivitiesByDayQuery(actor('system:w-dashboard'), {
          from: '2026-12-01',
          to: '2026-12-07',
          timeZone: 'Not/AZone',
        }),
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});
