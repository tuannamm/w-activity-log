import {
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsString,
  registerDecorator,
  type ValidationArguments,
} from 'class-validator';
import {
  CursorPageQuery,
  OptionalField,
} from '@lib-infrastructure/gateway-rpc/worker';
import { activityListSpec } from '../../../bootstrap/list-specs';
import type { ActivityKind } from '../../../domain/models/activity-log';

function RequiresField(requiredField: string): PropertyDecorator {
  return (target, property) =>
    registerDecorator({
      name: 'requiresField',
      target: target.constructor,
      propertyName: String(property),
      constraints: [requiredField],
      validator: {
        validate: (_value: unknown, args?: ValidationArguments) => {
          const obj = args?.object as Record<string, unknown> | undefined;
          if (!obj) return true;
          const dep = obj[requiredField];
          return typeof dep === 'string' && dep.trim().length > 0;
        },
        defaultMessage: () =>
          `${String(property)} requires ${requiredField} to be specified`,
      },
    });
}

export class ListActivitiesInput extends CursorPageQuery(activityListSpec) {
  @OptionalField()
  @IsIn(['desc'])
  declare order: 'desc';

  @OptionalField()
  @IsString()
  @IsNotEmpty()
  declare projectId?: string;

  @OptionalField()
  @IsString()
  @IsNotEmpty()
  declare actorId?: string;

  @OptionalField()
  @IsString()
  @IsNotEmpty()
  declare targetType?: string;

  @OptionalField()
  @IsString()
  @IsNotEmpty()
  @RequiresField('targetType')
  declare targetId?: string;

  @OptionalField()
  @IsString()
  @IsNotEmpty()
  declare type?: string;

  @OptionalField()
  @IsString()
  @IsNotEmpty()
  declare action?: string;

  @OptionalField()
  @IsIn(['defined', 'undefined'])
  declare kind?: ActivityKind;

  @OptionalField()
  @IsISO8601({ strict: true })
  declare from?: string;

  @OptionalField()
  @IsISO8601({ strict: true })
  declare to?: string;
}
