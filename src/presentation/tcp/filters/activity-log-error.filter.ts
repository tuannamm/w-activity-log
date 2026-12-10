import { DatabaseError } from '@lib-infrastructure/database';
import type { GatewayRpcError } from '@lib-infrastructure/gateway-rpc';
import {
  createGatewayErrorFilter,
  statusFromTable,
} from '@lib-infrastructure/gateway-rpc/worker';
import {
  ApplicationError,
  type ApplicationErrorCode,
} from '../../../application/errors/application-error';

const STATUS: Record<ApplicationErrorCode, number> = {
  VALIDATION_ERROR: 400,
  FORBIDDEN: 403,
  DEPENDENCY_UNAVAILABLE: 503,
};

const statusOf = statusFromTable(STATUS);

export function mapActivityLogError(
  error: unknown,
): GatewayRpcError | undefined {
  if (error instanceof DatabaseError) {
    return { statusCode: 503, code: error.code, message: error.message };
  }
  if (error instanceof ApplicationError) {
    return {
      statusCode: statusOf(error.code),
      code: error.code,
      message: error.message,
      ...(error.details ? { details: error.details } : {}),
    };
  }
  return undefined;
}

export const ActivityLogErrorFilter = createGatewayErrorFilter({
  service: 'activity log service',
  map: mapActivityLogError,
});
