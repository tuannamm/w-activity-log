export interface UserActorInfo {
  displayName: string | null;
  username: string | null;
}

export interface UserDirectoryReaderPort {
  findById(userId: string): Promise<UserActorInfo | null>;
}
