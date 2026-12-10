import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  ClientProxyFactory,
  Transport,
  type ClientProxy,
  type MicroserviceOptions,
} from '@nestjs/microservices';
import * as amqp from 'amqplib';
import type { Collection, Connection } from 'mongoose';
import { firstValueFrom } from 'rxjs';
import { getDatabaseConnectionToken } from '@lib-infrastructure/database';
import {
  acquireTestInfra,
  type TestInfraScope,
} from '@lib-infrastructure/jest-preset/test-infra';
import type { Page } from '@lib-infrastructure/pagination';
import {
  RabbitMQService,
  startRabbitMQ,
  type RmqEvent,
} from '@lib-infrastructure/rabbitmq';
import { AppModule } from '../src/app.module';
import { ACTIVITY_LOG_CONFIG } from '../src/bootstrap/tokens';
import {
  IngestActivityCommand,
  IngestActivityHandler,
} from '../src/application/commands/ingest-activity.command';
import type {
  ActivityDailyCountResult,
  ActivityLogView,
} from '../src/domain/models/activity-log';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as { port: number };
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

async function until<T>(
  fn: () =>
    Promise<T | false | null | undefined> | T | false | null | undefined,
  timeoutMs = 15_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const result = await fn();
    if (result) return result;
    await delay(30);
  }
  throw new Error('Condition not reached before deadline');
}

describe('w-activity-log integration (real Mongo rs0 + RabbitMQ)', () => {
  const savedEnv = { ...process.env };
  const tag = `al3-${randomUUID().slice(0, 8)}`;
  const exchange = `pm.events.${tag}`;
  const queue = `w-activity-log.${tag}`;
  const dlx = `${queue}.dlx`;
  const dlq = `${queue}.dlq`;
  const activityCollection = `activity_logs_${tag}`;
  const usersCollection = `users_${tag}`;

  let infra: TestInfraScope | undefined;
  let amqpConn: amqp.ChannelModel | undefined;
  let amqpChannel: amqp.Channel | undefined;
  let app: INestApplication | undefined;
  let rpcClient: ClientProxy | undefined;
  let rabbit: RabbitMQService;
  let activities: Collection;
  let users: Collection;

  const listRpc = (payload: Record<string, unknown> = {}) =>
    firstValueFrom(
      rpcClient!.send<Page<ActivityLogView>>('activity.list', payload),
    );

  beforeAll(async () => {
    infra = await acquireTestInfra({
      project: 'w-activity-log',
      suite: 'integration',
      services: ['mongo', 'rabbitmq'],
    });
    const mongoUri = infra.mongo!.uri;
    const rabbitUri = infra.rabbitmq!.uri;

    amqpConn = await amqp.connect(rabbitUri);
    amqpConn.on('error', () => undefined);
    amqpChannel = await amqpConn.createChannel();
    amqpChannel.on('error', () => undefined);

    process.env.SERVICE_NAME = 'w-activity-log';
    process.env.MONGODB_URI = mongoUri;
    process.env.RABBITMQ_URI = rabbitUri;
    process.env.RABBITMQ_QUEUE = queue;
    process.env.RABBITMQ_EXCHANGE = exchange;
    process.env.RABBITMQ_DLX = dlx;
    process.env.RABBITMQ_DLQ = dlq;
    process.env.RABBITMQ_RETRY_DELAYS_MS = '200,400';
    delete process.env.ACTIVITY_COLLECTION;
    process.env.USERS_COLLECTION = usersCollection;
    process.env.USERS_ID_FIELD = 'keycloakUserId';
    process.env.ACTIVITY_SYSTEM_CALLERS =
      'system:w-dashboard,system:metrics-reader';
    process.env.SERVICE_DISCOVERY_DISABLED = 'true';
    process.env.HEALTH_PORT = String(await freePort());

    const envDir = mkdtempSync(join(tmpdir(), 'activity-env-'));
    writeFileSync(
      join(envDir, '.env'),
      `ACTIVITY_COLLECTION=${activityCollection}\n`,
    );
    const cwd = jest.spyOn(process, 'cwd').mockReturnValue(envDir);
    try {
      const module = await AppModule.forRoot();
      app = await NestFactory.create(module, {
        logger: false,
        abortOnError: false,
      });
    } finally {
      cwd.mockRestore();
      rmSync(envDir, { recursive: true, force: true });
    }
    const tcpMs = app.connectMicroservice<MicroserviceOptions>({
      transport: Transport.TCP,
      options: { host: '127.0.0.1', port: 0 },
    });

    await app.init();
    await startRabbitMQ(app);
    await app.startAllMicroservices();

    const tcpPort = (tcpMs.unwrap() as any).address().port;
    rpcClient = ClientProxyFactory.create({
      transport: Transport.TCP,
      options: { host: '127.0.0.1', port: tcpPort },
    });

    rabbit = app.get(RabbitMQService);
    const conn = app.get<Connection>(getDatabaseConnectionToken());
    activities = conn.db!.collection(activityCollection);
    users = conn.db!.collection(usersCollection);

    await users.insertOne({
      _id: 'u-doc-alice' as any,
      keycloakUserId: 'kc-alice',
      username: 'alice',
      displayName: 'Alice Nguyen',
    });
  }, 120_000);

  afterAll(async () => {
    for (const key of Object.keys(process.env)) {
      if (!(key in savedEnv)) {
        delete process.env[key];
      }
    }
    Object.assign(process.env, savedEnv);

    let closeTimeout: ReturnType<typeof setTimeout> | undefined;
    try {
      rpcClient?.close();
      await app?.close();
      await Promise.race([
        (async () => {
          await amqpChannel?.close().catch(() => undefined);
          await amqpConn?.close().catch(() => undefined);
        })(),
        new Promise<void>((resolve) => {
          closeTimeout = setTimeout(resolve, 2000);
        }),
      ]);
    } finally {
      clearTimeout(closeTimeout);
      await infra?.cleanup();
    }
  }, 30_000);

  beforeEach(async () => {
    await activities.deleteMany({});
  });

  it('reads and writes the collection configured only in .env', async () => {
    expect(app!.get(ACTIVITY_LOG_CONFIG).activityCollection).toBe(
      activityCollection,
    );
    const readId = randomUUID();
    await activities.insertOne({
      _id: readId as any,
      kind: 'undefined',
      type: 'check',
      action: 'existing',
      version: 1,
      source: 'test',
      occurredAt: new Date(),
      receivedAt: new Date(),
      correlationId: 'read',
      actor: { type: 'system', id: 'test', label: 'test' },
      data: { existing: true },
    });
    expect((await listRpc()).items.map((item) => item.id)).toContain(readId);

    const writeId = randomUUID();
    await app!.get(IngestActivityHandler).execute(
      new IngestActivityCommand({
        id: writeId,
        type: 'check',
        action: 'created',
        version: 1,
        source: 'test',
        occurredAt: new Date().toISOString(),
        correlationId: 'write',
        actor: { type: 'system', id: 'test' },
        data: { created: true },
      }),
    );
    expect(await activities.findOne({ _id: writeId as any })).toMatchObject({
      data: { created: true },
    });
    const fallback = app!
      .get<Connection>(getDatabaseConnectionToken())
      .db!.collection('activity_logs');
    expect(await fallback.findOne({ _id: writeId as any })).toBeNull();
  });

  it('creates all 6 plan indexes and does not auto-bind @AnyEvent queue', async () => {
    const indexes = await activities.indexes();
    const indexKeys = indexes.map((idx) => idx.key);
    expect(indexKeys).toEqual(
      expect.arrayContaining([
        { occurredAt: -1, _id: -1 },
        { 'scope.projectId': 1, occurredAt: -1, _id: -1 },
        { 'actor.id': 1, occurredAt: -1, _id: -1 },
        { 'target.type': 1, 'target.id': 1, occurredAt: -1, _id: -1 },
        { type: 1, action: 1, occurredAt: -1, _id: -1 },
        { kind: 1, occurredAt: -1, _id: -1 },
      ]),
    );

    await expect(
      rabbit.publishEvent(
        {
          id: randomUUID(),
          type: 'unbound',
          action: 'event',
          version: 1,
          source: 'w-test',
          occurredAt: '2026-12-06T10:00:00.000Z',
          correlationId: 'corr-unbound',
          actor: { type: 'system', id: 'w-test' },
          data: { ok: true },
        },
        { exchange },
      ),
    ).rejects.toThrow(/matching queue/);
  });

  it('enriches user actor from seeded users doc, sets missing user to null, and stores raw data only for undefined events', async () => {
    await amqpChannel!.bindQueue(queue, exchange, 'task.completed');
    await amqpChannel!.bindQueue(queue, exchange, 'system.ping');

    const definedFoundId = randomUUID();
    const definedMissingUserId = randomUUID();
    const undefinedSystemId = randomUUID();

    await rabbit.publishEvent(
      {
        id: definedFoundId,
        type: 'task',
        action: 'completed',
        version: 1,
        source: 'w-resource-management',
        occurredAt: '2026-12-06T10:00:00.000Z',
        correlationId: 'corr-found',
        actor: { type: 'user', id: 'kc-alice' },
        activity: {
          target: { type: 'task', id: 't-1', label: 'Ship AL5' },
          scope: { projectId: 'p-1', label: 'Core' },
        },
        data: { secretPayload: 'must-not-be-stored' },
      },
      { exchange },
    );
    await rabbit.publishEvent(
      {
        id: definedMissingUserId,
        type: 'task',
        action: 'completed',
        version: 1,
        source: 'w-resource-management',
        occurredAt: '2026-12-06T10:01:00.000Z',
        correlationId: 'corr-missing',
        actor: { type: 'user', id: 'kc-ghost' },
        activity: {
          target: { type: 'task', id: 't-2', label: 'Ghost task' },
        },
        data: { taskId: 't-2' },
      },
      { exchange },
    );
    await rabbit.publishEvent(
      {
        id: undefinedSystemId,
        type: 'system',
        action: 'ping',
        version: 1,
        source: 'w-scheduler',
        occurredAt: '2026-12-06T10:02:00.000Z',
        correlationId: 'corr-sys',
        actor: { type: 'system', id: 'w-scheduler' },
        data: { tick: 7 },
      },
      { exchange },
    );

    await until(async () => (await activities.countDocuments()) === 3);

    const foundDoc = await activities.findOne({ _id: definedFoundId as any });
    expect(foundDoc?.kind).toBe('defined');
    expect(foundDoc?.occurredAt).toBeInstanceOf(Date);
    expect(foundDoc?.actor).toEqual({
      type: 'user',
      id: 'kc-alice',
      label: 'Alice Nguyen',
      username: 'alice',
    });
    expect(foundDoc?.target).toEqual({
      type: 'task',
      id: 't-1',
      label: 'Ship AL5',
    });
    expect(foundDoc?.scope).toEqual({ projectId: 'p-1', label: 'Core' });
    expect(Object.hasOwn(foundDoc!, 'data')).toBe(false);

    const missingDoc = await activities.findOne({
      _id: definedMissingUserId as any,
    });
    expect(missingDoc?.actor).toEqual({
      type: 'user',
      id: 'kc-ghost',
      label: null,
      username: null,
    });
    expect(Object.hasOwn(missingDoc!, 'scope')).toBe(false);
    expect(Object.hasOwn(missingDoc!, 'data')).toBe(false);

    const sysDoc = await activities.findOne({ _id: undefinedSystemId as any });
    expect(sysDoc?.kind).toBe('undefined');
    expect(sysDoc?.actor).toEqual({
      type: 'system',
      id: 'w-scheduler',
      label: 'w-scheduler',
    });
    expect(sysDoc?.data).toEqual({ tick: 7 });
  });

  it('stores events with an invalid optional activity block delivered over RabbitMQ as kind=undefined with raw data (never DLQ)', async () => {
    await amqpChannel!.bindQueue(queue, exchange, 'task.malformed_activity');
    const badActivityId = randomUUID();
    await rabbit.publishEvent(
      {
        id: badActivityId,
        type: 'task',
        action: 'malformed_activity',
        version: 1,
        source: 'w-resource-management',
        occurredAt: '2026-12-06T10:05:00.000Z',
        correlationId: 'corr-bad-activity',
        actor: { type: 'user', id: 'kc-alice' },
        activity: {
          target: { type: 'task', id: 't-bad', label: '' },
        },
        data: { taskId: 't-bad', preservedRaw: true },
      },
      { exchange },
    );

    const stored = await until(async () =>
      activities.findOne({ _id: badActivityId as any }),
    );
    expect(stored.kind).toBe('undefined');
    expect(stored.data).toEqual({ taskId: 't-bad', preservedRaw: true });
    expect(Object.hasOwn(stored, 'target')).toBe(false);
    expect(Object.hasOwn(stored, 'scope')).toBe(false);
    expect(stored.actor).toEqual({
      type: 'user',
      id: 'kc-alice',
      label: 'Alice Nguyen',
      username: 'alice',
    });
    expect(await amqpChannel!.get(dlq, { noAck: true })).toBe(false);
  });

  it('deduplicates repeated event delivery to 1 row with 0 DLQ messages', async () => {
    await amqpChannel!.bindQueue(queue, exchange, 'task.completed');
    const dupId = randomUUID();
    const evt: RmqEvent = {
      id: dupId,
      type: 'task',
      action: 'completed',
      version: 1,
      source: 'w-resource-management',
      occurredAt: '2026-12-06T11:00:00.000Z',
      correlationId: 'corr-dup',
      actor: { type: 'user', id: 'kc-alice' },
      activity: {
        target: { type: 'task', id: 't-dup', label: 'Dup task' },
        scope: { projectId: 'p-dup', label: 'Dup project' },
      },
      data: { taskId: 't-dup' },
    };

    await rabbit.publishEvent(evt, { exchange });
    await until(async () => activities.findOne({ _id: dupId as any }));

    // Deliver the exact same event twice more
    await rabbit.publishEvent(evt, { exchange });
    await rabbit.publishEvent(evt, { exchange });
    await delay(200);

    expect(await activities.countDocuments({ _id: dupId as any })).toBe(1);
    expect(await amqpChannel!.get(dlq, { noAck: true })).toBe(false);
  });

  it('supports every filter (projectId, actorId, targetType+targetId, type, action, kind, from/to) and rejects targetId without targetType and from > to', async () => {
    await amqpChannel!.bindQueue(queue, exchange, 'task.completed');
    await amqpChannel!.bindQueue(queue, exchange, 'system.ping');

    const id1 = '11111111-1111-4111-8111-111111111101';
    const id2 = '11111111-1111-4111-8111-111111111102';
    const id3 = '11111111-1111-4111-8111-111111111103';

    const fixtures: RmqEvent[] = [
      {
        id: id1,
        type: 'task',
        action: 'completed',
        version: 1,
        source: 'w-resource-management',
        occurredAt: '2026-12-06T09:00:00.000Z',
        correlationId: 'c1',
        actor: { type: 'user', id: 'kc-alice' },
        activity: {
          target: { type: 'task', id: 't-alpha', label: 'Alpha' },
          scope: { projectId: 'proj-a', label: 'Proj A' },
        },
        data: {},
      },
      {
        id: id2,
        type: 'task',
        action: 'completed',
        version: 1,
        source: 'w-resource-management',
        occurredAt: '2026-12-06T10:00:00.000Z',
        correlationId: 'c2',
        actor: { type: 'user', id: 'kc-bob' },
        activity: {
          target: { type: 'task', id: 't-beta', label: 'Beta' },
          scope: { projectId: 'proj-b', label: 'Proj B' },
        },
        data: {},
      },
      {
        id: id3,
        type: 'system',
        action: 'ping',
        version: 1,
        source: 'w-scheduler',
        occurredAt: '2026-12-06T11:00:00.000Z',
        correlationId: 'c3',
        actor: { type: 'system', id: 'w-scheduler' },
        data: { ok: true },
      },
    ];
    for (const evt of fixtures) {
      await rabbit.publishEvent(evt, { exchange });
    }
    await until(async () => (await activities.countDocuments()) === 3);

    expect(
      (await listRpc({ projectId: 'proj-a' })).items.map((i) => i.id),
    ).toEqual([id1]);
    expect(
      (await listRpc({ actorId: 'kc-bob' })).items.map((i) => i.id),
    ).toEqual([id2]);
    expect(
      (await listRpc({ targetType: 'task', targetId: 't-beta' })).items.map(
        (i) => i.id,
      ),
    ).toEqual([id2]);
    expect(
      (await listRpc({ type: 'system', action: 'ping' })).items.map(
        (i) => i.id,
      ),
    ).toEqual([id3]);
    expect((await listRpc({ kind: 'defined' })).items.map((i) => i.id)).toEqual(
      [id2, id1],
    );
    expect(
      (await listRpc({ kind: 'undefined' })).items.map((i) => i.id),
    ).toEqual([id3]);
    expect(
      (
        await listRpc({
          from: '2026-12-06T09:30:00.000Z',
          to: '2026-12-06T10:30:00.000Z',
        })
      ).items.map((i) => i.id),
    ).toEqual([id2]);

    await expect(listRpc({ targetId: 't-beta' })).rejects.toMatchObject({
      statusCode: 400,
    });
    await expect(
      listRpc({
        from: '2026-12-06T12:00:00.000Z',
        to: '2026-12-06T08:00:00.000Z',
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('maintains stable keyset pagination (occurredAt desc, _id desc, no total) for out-of-order occurredAt and ties', async () => {
    await amqpChannel!.bindQueue(queue, exchange, 'task.completed');

    const idT4 = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc4';
    const idT3 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';
    const idT2b = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
    const idT2a = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
    const idT1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';

    // Publish intentionally out of chronological order (including identical occurredAt tie)
    const outOfOrder: Array<[string, string]> = [
      [idT3, '2026-12-06T10:03:00.000Z'],
      [idT1, '2026-12-06T10:01:00.000Z'],
      [idT2a, '2026-12-06T10:02:00.000Z'],
      [idT4, '2026-12-06T10:04:00.000Z'],
      [idT2b, '2026-12-06T10:02:00.000Z'],
    ];

    for (const [id, occurredAt] of outOfOrder) {
      await rabbit.publishEvent(
        {
          id,
          type: 'task',
          action: 'completed',
          version: 1,
          source: 'w-resource-management',
          occurredAt,
          correlationId: `corr-${id}`,
          actor: { type: 'user', id: 'kc-alice' },
          activity: {
            target: { type: 'task', id, label: `Task ${id.slice(-1)}` },
            scope: { projectId: 'proj-order', label: 'Order' },
          },
          data: {},
        },
        { exchange },
      );
    }
    await until(async () => (await activities.countDocuments()) === 5);

    const expected = [idT4, idT3, idT2b, idT2a, idT1];

    const p1 = await listRpc({ limit: 2 });
    expect(Object.hasOwn(p1.pageInfo, 'total')).toBe(false);
    expect(p1.items.map((i) => i.id)).toEqual(expected.slice(0, 2));
    expect(p1.pageInfo.hasNext).toBe(true);
    expect(p1.pageInfo.hasPrev).toBe(false);

    const p2 = await listRpc({ limit: 2, cursor: p1.pageInfo.nextCursor! });
    expect(p2.items.map((i) => i.id)).toEqual(expected.slice(2, 4));
    expect(p2.pageInfo.hasNext).toBe(true);
    expect(p2.pageInfo.hasPrev).toBe(true);

    const p3 = await listRpc({ limit: 2, cursor: p2.pageInfo.nextCursor! });
    expect(p3.items.map((i) => i.id)).toEqual(expected.slice(4, 5));
    expect(p3.pageInfo.hasNext).toBe(false);
    expect(p3.pageInfo.nextCursor).toBeNull();

    const backP2 = await listRpc({ limit: 2, cursor: p3.pageInfo.prevCursor! });
    expect(backP2.items.map((i) => i.id)).toEqual(expected.slice(2, 4));

    const anchored = await listRpc({ limit: 2, anchor: idT2b });
    expect(anchored.items.map((i) => i.id)).toEqual([idT2b, idT2a]);
    expect(anchored.pageInfo.hasPrev).toBe(true);
    expect(anchored.pageInfo.hasNext).toBe(true);

    await expect(listRpc({ order: 'asc' })).rejects.toMatchObject({
      statusCode: 400,
    });
    await expect(
      listRpc({
        projectId: 'other-project',
        cursor: p1.pageInfo.nextCursor!,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('activity.countByDay enforces ACTIVITY_SYSTEM_CALLERS, counts defined events only, buckets by timeZone, and returns sparse ascending days', async () => {
    await amqpChannel!.bindQueue(queue, exchange, 'task.completed');
    await amqpChannel!.bindQueue(queue, exchange, 'system.ping');

    const publishDefined = (id: string, occurredAt: string) =>
      rabbit.publishEvent(
        {
          id,
          type: 'task',
          action: 'completed',
          version: 1,
          source: 'w-resource-management',
          occurredAt,
          correlationId: `corr-${id}`,
          actor: { type: 'user', id: 'kc-alice' },
          activity: {
            target: { type: 'task', id: `t-${id}`, label: 'Task' },
            scope: { projectId: 'proj-count', label: 'Core' },
          },
          data: {},
        },
        { exchange },
      );

    await publishDefined(randomUUID(), '2026-12-06T18:30:00.000Z'); // UTC Dec 6, HCM Dec 7
    await publishDefined(randomUUID(), '2026-12-07T10:00:00.000Z'); // UTC Dec 7, HCM Dec 7
    await publishDefined(randomUUID(), '2026-12-07T18:30:00.000Z'); // UTC Dec 7, HCM Dec 8
    await rabbit.publishEvent(
      {
        id: randomUUID(),
        type: 'system',
        action: 'ping',
        version: 1,
        source: 'w-scheduler',
        occurredAt: '2026-12-07T12:00:00.000Z',
        correlationId: 'corr-undef',
        actor: { type: 'system', id: 'w-scheduler' },
        data: { ignore: true },
      },
      { exchange },
    );

    await until(async () => (await activities.countDocuments()) === 4);

    await expect(
      firstValueFrom(
        rpcClient!.send('activity.countByDay', {
          from: '2026-12-06',
          to: '2026-12-08',
        }),
      ),
    ).rejects.toMatchObject({ statusCode: 401, code: 'UNAUTHENTICATED' });

    for (const unauthorizedSub of ['kc-alice', 'system:unlisted']) {
      await expect(
        firstValueFrom(
          rpcClient!.send('activity.countByDay', {
            from: '2026-12-06',
            to: '2026-12-08',
            user: {
              sub: unauthorizedSub,
              iss: 'http://localhost:8081/realms/pm',
              permissions: ['activities:read-all'],
            },
          }),
        ),
      ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });
    }

    const countRpc = (payload: Record<string, unknown>) =>
      firstValueFrom(
        rpcClient!.send<ActivityDailyCountResult>('activity.countByDay', {
          ...payload,
          user: {
            sub: 'system:w-dashboard',
            iss: 'w-dashboard',
            permissions: [],
          },
        }),
      );

    const utcRes = await countRpc({
      from: '2026-12-06',
      to: '2026-12-09',
    });
    expect(utcRes.items).toEqual([
      { day: '2026-12-06', count: 1 },
      { day: '2026-12-07', count: 2 },
    ]);
    expect(Number.isNaN(Date.parse(utcRes.asOf))).toBe(false);

    const hcmRes = await countRpc({
      from: '2026-12-06',
      to: '2026-12-09',
      timeZone: 'Asia/Ho_Chi_Minh',
    });
    expect(hcmRes.items).toEqual([
      { day: '2026-12-07', count: 2 },
      { day: '2026-12-08', count: 1 },
    ]);

    const hcmSingleDay = await countRpc({
      from: '2026-12-07',
      to: '2026-12-07',
      timeZone: 'Asia/Ho_Chi_Minh',
    });
    expect(hcmSingleDay.items).toEqual([{ day: '2026-12-07', count: 2 }]);

    await expect(
      countRpc({ from: '2026-12-08', to: '2026-12-07' }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      countRpc({ from: '2025-01-01', to: '2026-01-02' }),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      countRpc({
        from: '2026-12-06',
        to: '2026-12-07',
        timeZone: 'Invalid/Zone',
      }),
    ).rejects.toMatchObject({ statusCode: 400 });
  });

  it('enforces read-all vs read-defined vs none permissions on activity.list while preserving internal calls', async () => {
    await amqpChannel!.bindQueue(queue, exchange, 'task.completed');
    await amqpChannel!.bindQueue(queue, exchange, 'system.ping');

    const definedNewerId = '22222222-2222-4222-8222-222222222202';
    const definedOlderId = '22222222-2222-4222-8222-222222222201';
    const undefinedId = '22222222-2222-4222-8222-222222222203';

    await rabbit.publishEvent(
      {
        id: definedOlderId,
        type: 'task',
        action: 'completed',
        version: 1,
        source: 'w-resource-management',
        occurredAt: '2026-12-06T08:00:00.000Z',
        correlationId: 'perm-1',
        actor: { type: 'user', id: 'kc-alice' },
        activity: {
          target: { type: 'task', id: 't-perm-1', label: 'Defined One' },
          scope: { projectId: 'proj-perm-a', label: 'Perm A' },
        },
        data: {},
      },
      { exchange },
    );
    await rabbit.publishEvent(
      {
        id: definedNewerId,
        type: 'task',
        action: 'completed',
        version: 1,
        source: 'w-resource-management',
        occurredAt: '2026-12-06T09:00:00.000Z',
        correlationId: 'perm-2',
        actor: { type: 'user', id: 'kc-alice' },
        activity: {
          target: { type: 'task', id: 't-perm-2', label: 'Defined Two' },
          scope: { projectId: 'proj-perm-b', label: 'Perm B' },
        },
        data: {},
      },
      { exchange },
    );
    await rabbit.publishEvent(
      {
        id: undefinedId,
        type: 'system',
        action: 'ping',
        version: 1,
        source: 'w-scheduler',
        occurredAt: '2026-12-06T10:00:00.000Z',
        correlationId: 'perm-3',
        actor: { type: 'system', id: 'w-scheduler' },
        data: { rawSecret: true },
      },
      { exchange },
    );

    await until(async () => (await activities.countDocuments()) === 3);

    const readAllUser = {
      sub: 'u-admin',
      iss: 'http://localhost:8081/realms/pm',
      permissions: ['activities:read-all'],
    };
    const readUser = {
      sub: 'u-senior',
      iss: 'http://localhost:8081/realms/pm',
      permissions: ['activities:read'],
    };

    const readAllDefault = await listRpc({ user: readAllUser });
    expect(readAllDefault.items.map((i) => i.id)).toEqual([
      undefinedId,
      definedNewerId,
      definedOlderId,
    ]);

    const readAllUndefined = await listRpc({
      user: readAllUser,
      kind: 'undefined',
    });
    expect(readAllUndefined.items.map((i) => i.id)).toEqual([undefinedId]);
    expect(readAllUndefined.items[0]?.data).toEqual({ rawSecret: true });

    const readPage1 = await listRpc({ user: readUser, limit: 1 });
    expect(readPage1.items.map((i) => i.id)).toEqual([definedNewerId]);
    expect(readPage1.items.every((i) => i.kind === 'defined')).toBe(true);
    expect(readPage1.pageInfo.hasNext).toBe(true);

    const readPage2 = await listRpc({
      user: readUser,
      limit: 1,
      cursor: readPage1.pageInfo.nextCursor!,
    });
    expect(readPage2.items.map((i) => i.id)).toEqual([definedOlderId]);
    expect(readPage2.items.every((i) => i.kind === 'defined')).toBe(true);
    expect(readPage2.pageInfo.hasNext).toBe(false);

    const readExplicitDefined = await listRpc({
      user: readUser,
      kind: 'defined',
    });
    expect(readExplicitDefined.items.map((i) => i.id)).toEqual([
      definedNewerId,
      definedOlderId,
    ]);
    expect(
      readExplicitDefined.items.every((i) => !Object.hasOwn(i, 'data')),
    ).toBe(true);

    await expect(
      listRpc({ user: readUser, kind: 'undefined' }),
    ).rejects.toMatchObject({ statusCode: 403, code: 'FORBIDDEN' });

    const readAllCursorPage = await listRpc({ user: readAllUser, limit: 1 });
    await expect(
      listRpc({
        user: readUser,
        limit: 1,
        cursor: readAllCursorPage.pageInfo.nextCursor!,
      }),
    ).rejects.toMatchObject({ statusCode: 400 });

    for (const noPermUser of [
      { sub: 'u-none', iss: 'http://localhost:8081/realms/pm', permissions: [] },
      {
        sub: 'u-other',
        iss: 'http://localhost:8081/realms/pm',
        permissions: ['users:read'],
      },
      { sub: 'u-omitted', iss: 'http://localhost:8081/realms/pm' },
    ]) {
      await expect(listRpc({ user: noPermUser })).rejects.toMatchObject({
        statusCode: 403,
        code: 'FORBIDDEN',
      });
    }

    await expect(listRpc({ user: {} })).rejects.toMatchObject({
      statusCode: 401,
      code: 'UNAUTHENTICATED',
    });

    const internalScoped = await listRpc({
      projectId: 'proj-perm-a',
      kind: 'defined',
    });
    expect(internalScoped.items.map((i) => i.id)).toEqual([definedOlderId]);
  });
});
