import 'reflect-metadata';
import {
  findGatewayRpcIssues,
  parseGatewayInput,
} from '@lib-infrastructure/gateway-rpc/worker';
import { ActivityRpcController } from '../activity-rpc.controller';
import { CountActivitiesByDayInput } from './count-activities-by-day.input';

describe('CountActivitiesByDayInput DTO', () => {
  it('passes gateway RPC controller validation with zero issues', () => {
    expect(findGatewayRpcIssues([ActivityRpcController])).toEqual([]);
  });

  it('accepts date-only and timestamp ISO-8601 bounds with optional IANA timeZone', () => {
    const dateOnly = parseGatewayInput(CountActivitiesByDayInput, {
      from: '2026-11-01',
      to: '2026-12-01',
    });
    expect(dateOnly.from).toBe('2026-11-01');
    expect(dateOnly.to).toBe('2026-12-01');
    expect(dateOnly.timeZone).toBeUndefined();

    const full = parseGatewayInput(CountActivitiesByDayInput, {
      from: '2026-11-01T00:00:00.000Z',
      to: '2026-12-01T23:59:59.999Z',
      timeZone: 'Asia/Ho_Chi_Minh',
    });
    expect(full.timeZone).toBe('Asia/Ho_Chi_Minh');
  });

  it('rejects missing bounds, invalid dates, invalid timeZone, and unknown fields', () => {
    expect(() =>
      parseGatewayInput(CountActivitiesByDayInput, { to: '2026-12-01' }),
    ).toThrow();
    expect(() =>
      parseGatewayInput(CountActivitiesByDayInput, { from: '2026-12-01' }),
    ).toThrow();
    expect(() =>
      parseGatewayInput(CountActivitiesByDayInput, {
        from: '2026-02-31',
        to: '2026-03-01',
      }),
    ).toThrow();
    expect(() =>
      parseGatewayInput(CountActivitiesByDayInput, {
        from: '2026-12-01',
        to: '2026-12-02',
        timeZone: 'Not/AZone',
      }),
    ).toThrow();
    expect(() =>
      parseGatewayInput(CountActivitiesByDayInput, {
        from: '2026-12-01',
        to: '2026-12-02',
        extra: true,
      }),
    ).toThrow();
  });
});
