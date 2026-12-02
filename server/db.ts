import { Db, MongoClient } from 'mongodb';

const DB_NAME = 'e8346c_use4u';

declare global {
  // eslint-disable-next-line no-var
  var __mongoClient: MongoClient | undefined;
  // eslint-disable-next-line no-var
  var __mongoIndexesReady: Promise<void> | undefined;
}

export class DatabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DatabaseConfigError';
  }
}

function getMongoClient(): MongoClient {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    throw new DatabaseConfigError('尚未設定 MONGODB_URI 環境變數');
  }

  if (!globalThis.__mongoClient) {
    // Keep default connectTimeoutMS / serverSelectionTimeoutMS (30s) for cross-region Japan TLS cold start
    globalThis.__mongoClient = new MongoClient(uri, {
      maxPoolSize: 10,
    });
  }
  return globalThis.__mongoClient;
}

async function ensureIndexes(db: Db): Promise<void> {
  if (!globalThis.__mongoIndexesReady) {
    globalThis.__mongoIndexesReady = (async () => {
      await db.collection('profiles').createIndex({ profileKey: 1 }, { unique: true });
      await db.collection('profiles').createIndex({ updatedAt: -1 });
      await db.collection('works').createIndex({ createdAt: -1 });
      await db.collection('works').createIndex({ moduleType: 1, createdAt: -1 });
    })().catch((err) => {
      // Reset cached promise on failure so subsequent requests can retry cleanly
      globalThis.__mongoIndexesReady = undefined;
      throw err;
    });
  }
  await globalThis.__mongoIndexesReady;
}

export async function getDb(): Promise<Db> {
  const client = getMongoClient();
  const db = client.db(DB_NAME);
  await ensureIndexes(db);
  return db;
}

/**
 * Attempt idempotent index warmup at server startup without exposing credentials or crashing
 * if MONGODB_URI has not yet been attached in Secrets.
 */
export async function warmupDatabase(): Promise<void> {
  if (!process.env.MONGODB_URI?.trim()) {
    return;
  }
  try {
    await getDb();
    console.log('MongoDB connection pool and indexes ready.');
  } catch {
    console.error('MongoDB startup warmup deferred; will retry on request.');
  }
}
