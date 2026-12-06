import { Schema } from 'mongoose';

export function createActivityLogSchema(collection: string): Schema {
  return new Schema(
    {
      _id: { type: String, required: true },
      kind: { type: String, enum: ['defined', 'undefined'], required: true },
      type: { type: String, required: true },
      action: { type: String, required: true },
      version: { type: Number, required: true },
      source: { type: String, required: true },
      occurredAt: { type: Date, required: true },
      receivedAt: { type: Date, required: true },
      correlationId: { type: String, required: true },
      causationId: { type: String, required: false },
      actor: {
        type: Schema.Types.Mixed,
        required: true,
      },
      target: {
        type: Schema.Types.Mixed,
        required: false,
      },
      scope: {
        type: Schema.Types.Mixed,
        required: false,
      },
      data: {
        type: Schema.Types.Mixed,
        required: false,
      },
    },
    {
      collection,
      versionKey: false,
      autoIndex: false,
    },
  );
}
