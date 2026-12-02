import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { createAcademy } from '@agentgo-tw/app-sdk';
import express from 'express';
import { ObjectId } from 'mongodb';
import { requireAcademyMember } from './academy.ts';
import { dbRouter } from './dbRoutes.ts';
import { apiFetch, POINTS_REQUIRED_EVENT } from '../src/utils/apiFetch.ts';

type RecordFields = Record<string, unknown>;

// Exercise the published SDK and Express over HTTP with synthetic signing keys and an in-memory DB double.
test('platform self-check, verified member ownership, and complete self-deletion', async (t) => {
  const appUuid = '4use-test-fixture';
  const keyId = 'local-test';
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const sdk = createAcademy({
    appUuid,
    appToken: 'test-only',
    env: 'test',
    fetch: async () => Response.json({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: keyId }] }),
  });
  const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  function token(claims: Record<string, unknown>, key = privateKey) {
    const value = `${encode({ alg: 'ES256', kid: keyId })}.${encode({
      aud: appUuid,
      exp: Math.floor(Date.now() / 1000) + 60,
      env: 'test',
      ...claims,
    })}`;
    const signature = sign('sha256', Buffer.from(value), { key, dsaEncoding: 'ieee-p1363' });
    return `${value}.${signature.toString('base64url')}`;
  }

  const legacyProfileId = new ObjectId();
  const legacyWorkId = new ObjectId();
  const collections = {
    profiles: [{ _id: legacyProfileId, profileKey: 'test store::test member' }],
    works: [{ _id: legacyWorkId, title: 'unowned' }],
  };
  const matches = (doc: RecordFields, filter: RecordFields) => Object.entries(filter).every(([key, value]) =>
    value instanceof ObjectId ? doc[key] instanceof ObjectId && value.equals(doc[key]) : doc[key] === value,
  );
  const fakeClient = {
    db: () => ({
      collection(name: keyof typeof collections) {
        const docs: RecordFields[] = collections[name];
        return {
          find(filter: RecordFields) {
            const cursor = {
              sort: () => cursor,
              limit: () => cursor,
              toArray: async () => docs.filter((doc) => matches(doc, filter)),
            };
            return cursor;
          },
          findOne: async (filter: RecordFields) => docs.find((doc) => matches(doc, filter)),
          async findOneAndUpdate(filter: RecordFields, update: { $setOnInsert: RecordFields; $set: RecordFields }) {
            let doc = docs.find((entry) => matches(entry, filter));
            if (!doc) {
              doc = { _id: new ObjectId(), ...update.$setOnInsert };
              docs.push(doc);
            }
            return Object.assign(doc, update.$set);
          },
          async insertOne(doc: RecordFields) {
            const stored = { ...doc, _id: new ObjectId() };
            docs.push(stored);
            return { insertedId: stored._id };
          },
          async deleteOne(filter: RecordFields) {
            const index = docs.findIndex((doc) => matches(doc, filter));
            return { deletedCount: index < 0 ? 0 : docs.splice(index, 1).length };
          },
          async deleteMany(filter: RecordFields) {
            const before = docs.length;
            for (let i = docs.length - 1; i >= 0; i--) {
              if (matches(docs[i], filter)) docs.splice(i, 1);
            }
            return { deletedCount: before - docs.length };
          },
        };
      },
    }),
  };
  const oldUri = process.env.MONGODB_URI;
  const oldClient = globalThis.__mongoClient;
  const oldIndexes = globalThis.__mongoIndexesReady;
  process.env.MONGODB_URI = 'unused-test-fixture';
  globalThis.__mongoClient = fakeClient as unknown as typeof oldClient;
  globalThis.__mongoIndexesReady = Promise.resolve();
  t.after(() => {
    if (oldUri === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = oldUri;
    globalThis.__mongoClient = oldClient;
    globalThis.__mongoIndexesReady = oldIndexes;
  });

  const app = express();
  app.use(sdk.express());
  app.use('/api', requireAcademyMember, express.json());
  app.use('/api/db', dbRouter);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const origin = `http://127.0.0.1:${address.port}`;
  const memberA = { 'x-academy-identity': token({ sub: 'member-a' }) };
  const memberB = { 'x-academy-identity': token({ sub: 'member-b' }) };
  const api = (path: string, headers: Record<string, string> = {}, method = 'GET', body?: object) =>
    fetch(`${origin}/api/db${path}`, {
      method,
      headers: { ...headers, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });

  const check = await fetch(`${origin}/__academy/selfcheck?challenge=${token({ purpose: 'selfcheck' })}`);
  assert.equal(check.status, 200);
  assert.equal((await check.json()).config_ok, true);
  const unauthorized = await api('/profiles?userUuid=member-a');
  assert.equal(unauthorized.status, 401);
  assert.equal((await unauthorized.json()).code, 'LOGIN_REQUIRED');
  const unrelatedKey = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey;
  assert.equal((await api('/works', { 'x-academy-identity': token({ sub: 'member-a' }, unrelatedKey) })).status, 401);
  assert.equal((await api('/works', { 'x-academy-service': token({ typ: 'app_service', svc: 'fixture' }) })).status, 403);

  const profileInput = { branchName: 'Test Store', agentName: 'Test Member', userUuid: 'member-b' };
  const first = await (await api('/profiles', memberA, 'POST', profileInput)).json();
  const second = await (await api('/profiles', memberB, 'POST', profileInput)).json();
  assert.notEqual(first.profile.id, second.profile.id);
  assert.equal((await (await api('/profiles', memberA, 'POST', profileInput)).json()).profile.id, first.profile.id);
  const ownProfiles = await (await api('/profiles?userUuid=member-b', memberA)).json();
  assert.deepEqual(ownProfiles.profiles.map((item: { id: string }) => item.id), [first.profile.id]);
  assert.equal((await api(`/profiles/${second.profile.id}`, memberA, 'DELETE')).status, 404);

  const workInput = { moduleType: 'dual_report', title: 'Fixture work', userUuid: 'member-b' };
  const firstWork = await (await api('/works', memberA, 'POST', workInput)).json();
  const secondWork = await (await api('/works', memberB, 'POST', workInput)).json();
  const ownWorks = await (await api('/works?moduleType=dual_report&userUuid=member-b', memberA)).json();
  assert.deepEqual(ownWorks.works.map((item: { id: string }) => item.id), [firstWork.work.id]);
  assert.equal((await api(`/works/${firstWork.work.id}`, memberA)).status, 200);
  assert.equal((await api(`/works/${secondWork.work.id}`, memberA)).status, 404);
  assert.equal((await api(`/works/${secondWork.work.id}`, memberA, 'DELETE')).status, 404);
  assert.equal((await api(`/works/${legacyWorkId}`, memberA)).status, 404);

  const deletion = await (await api('/me?userUuid=member-b', memberA, 'DELETE', { userUuid: 'member-b' })).json();
  assert.deepEqual(deletion.deleted, { profiles: 1, works: 1 });
  assert.deepEqual((await (await api('/me', memberA, 'DELETE')).json()).deleted, { profiles: 0, works: 0 });
  assert.equal((await api(`/works/${firstWork.work.id}`, memberA)).status, 404);
  assert.equal((await api(`/works/${secondWork.work.id}`, memberB)).status, 200);
  assert.deepEqual((await (await api('/profiles', memberB)).json()).profiles.map((item: { id: string }) => item.id), [second.profile.id]);
  assert.ok(collections.profiles.some((doc) => doc._id.equals(legacyProfileId)));
  assert.ok(collections.works.some((doc) => doc._id.equals(legacyWorkId)));
});

test('browser follows only the corresponding login and subscription responses and offers a points link', async (t) => {
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalCustomEvent = Object.getOwnPropertyDescriptor(globalThis, 'CustomEvent');
  const redirects: string[] = [];
  const notices: { type: string; detail: unknown }[] = [];
  Object.defineProperty(globalThis, 'window', { configurable: true, value: {
    location: { href: 'https://app.example.test/', origin: 'https://app.example.test', assign: (url: string) => redirects.push(url) },
    dispatchEvent: (event: { type: string; detail: unknown }) => notices.push(event),
  } });
  Object.defineProperty(globalThis, 'CustomEvent', { configurable: true, value: class {
    readonly detail: unknown;
    constructor(readonly type: string, options: { detail: unknown }) {
      this.detail = options.detail;
    }
  } });
  t.after(() => {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (originalCustomEvent) Object.defineProperty(globalThis, 'CustomEvent', originalCustomEvent);
    else Reflect.deleteProperty(globalThis, 'CustomEvent');
  });

  let response = Response.json({}, { status: 500 });
  t.mock.method(globalThis, 'fetch', async () => response);
  response = Response.json({ code: 'LOGIN_REQUIRED', login_url: 'https://agentgo.tw/login' }, { status: 401 });
  assert.equal((await apiFetch('/api/me')).status, 401);
  response = Response.json({ code: 'SUBSCRIPTION_REQUIRED', subscribe_url: 'https://agentgo.tw/my/subscriptions' }, { status: 403 });
  assert.equal((await apiFetch('/api/me')).status, 403);
  response = Response.json({ code: 'APP_UNAVAILABLE', subscribe_url: 'https://agentgo.tw/my/subscriptions' }, { status: 403 });
  assert.deepEqual(await (await apiFetch('/api/me')).json(), { code: 'APP_UNAVAILABLE', subscribe_url: 'https://agentgo.tw/my/subscriptions' });
  assert.deepEqual(redirects, ['https://agentgo.tw/login', 'https://agentgo.tw/my/subscriptions']);
  response = Response.json({ code: 'INSUFFICIENT_POINTS', upgrade_url: 'https://agentgo.tw/pricing' }, { status: 402 });
  await assert.rejects(apiFetch('/api/me'), { message: '點數不足' });
  assert.equal(notices[0].type, POINTS_REQUIRED_EVENT);
  assert.deepEqual(notices[0].detail, { upgradeUrl: 'https://agentgo.tw/pricing' });
});
