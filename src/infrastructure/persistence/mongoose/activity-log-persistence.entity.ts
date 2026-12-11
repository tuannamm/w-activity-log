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
  indexes: [
    {
      fields: { occurredAt: -1, _id: -1 },
      options: { name: 'activity_occurred_at_desc' },
    },
    {
      fields: { 'scope.projectId': 1, occurredAt: -1, _id: -1 },
      options: { name: 'activity_scope_project_occurred_at_desc' },
    },
    {
      fields: { 'actor.id': 1, occurredAt: -1, _id: -1 },
      options: { name: 'activity_actor_id_occurred_at_desc' },
    },
    {
      fields: { 'target.type': 1, 'target.id': 1, occurredAt: -1, _id: -1 },
      options: { name: 'activity_target_occurred_at_desc' },
    },
    {
      fields: { type: 1, action: 1, occurredAt: -1, _id: -1 },
      options: { name: 'activity_type_action_occurred_at_desc' },
    },
    {
      fields: { kind: 1, occurredAt: -1, _id: -1 },
      options: { name: 'activity_kind_occurred_at_desc' },
    },
  ],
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
