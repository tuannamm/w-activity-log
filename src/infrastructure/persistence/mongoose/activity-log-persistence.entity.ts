import { Entity, Field, MongoDBRepository } from '@lib-infrastructure/database';
import { Schema } from 'mongoose';
import type {
  ActivityActor,
  ActivityKind,
  ActivityScope,
  ActivityTarget,
} from '../../../domain/models/activity-log';

@Entity({
  versionKey: false,
  autoIndex: false,
  bufferCommands: true,
})
export class ActivityLogPersistenceEntity {
  @Field({ type: String, required: true }) _id!: string;
  @Field({ type: String, enum: ['defined', 'undefined'], required: true })
  kind!: ActivityKind;
  @Field({ type: String, required: true }) type!: string;
  @Field({ type: String, required: true }) action!: string;
  @Field({ type: Number, required: true }) version!: number;
  @Field({ type: String, required: true }) source!: string;
  @Field({ type: Date, required: true }) occurredAt!: Date;
  @Field({ type: Date, required: true }) receivedAt!: Date;
  @Field({ type: String, required: true }) correlationId!: string;
  @Field({ type: String }) causationId?: string;
  @Field({ type: Schema.Types.Mixed, required: true }) actor!: ActivityActor;
  @Field({ type: Schema.Types.Mixed }) target?: ActivityTarget;
  @Field({ type: Schema.Types.Mixed }) scope?: ActivityScope;
  @Field({ type: Schema.Types.Mixed }) detail?: {
    key: string;
    params: Record<string, string | number | boolean | null>;
  };
  @Field({ type: Schema.Types.Mixed }) data?: unknown;
}

export class ActivityLogStorage extends MongoDBRepository<ActivityLogPersistenceEntity> {
  readonly entity = ActivityLogPersistenceEntity;
  getModel() {
    return this.model;
  }
}
