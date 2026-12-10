import {
  IsISO8601,
  IsString,
  registerDecorator,
} from 'class-validator';
import { OptionalField } from '@lib-infrastructure/gateway-rpc/worker';
import { isValidTimeZone } from '../../../domain/models/activity-log';

function IsIanaTimeZone(): PropertyDecorator {
  return (target, propertyKey) =>
    registerDecorator({
      name: 'isIanaTimeZone',
      target: target.constructor,
      propertyName: String(propertyKey),
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && isValidTimeZone(value),
        defaultMessage: () =>
          `${String(propertyKey)} must be a valid IANA time zone`,
      },
    });
}

export class CountActivitiesByDayInput {
  @IsString()
  @IsISO8601({ strict: true })
  from!: string;

  @IsString()
  @IsISO8601({ strict: true })
  to!: string;

  @OptionalField()
  @IsString()
  @IsIanaTimeZone()
  timeZone?: string;
}
