import type { Connection } from 'mongoose';
import type {
  UserActorInfo,
  UserDirectoryReaderPort,
} from '../../../application/ports/user-directory-reader.port';

function readOptionalString(value: unknown): string | null {
  return typeof value === 'string' && value.trim().length > 0 ? value : null;
}

export class MongoUserDirectoryReader implements UserDirectoryReaderPort {
  constructor(
    private readonly connection: Connection,
    private readonly usersCollection: string,
    private readonly usersIdField: string,
  ) {}

  async findById(userId: string): Promise<UserActorInfo | null> {
    const db = this.connection.db;
    if (!db) {
      throw new Error('Database connection is not ready');
    }
    const doc = await db.collection(this.usersCollection).findOne(
      { [this.usersIdField]: userId },
      { projection: { displayName: 1, username: 1 } },
    );
    if (!doc) return null;
    return {
      displayName: readOptionalString(doc.displayName),
      username: readOptionalString(doc.username),
    };
  }
}
