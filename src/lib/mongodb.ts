import { MongoClient, type Db } from "mongodb";

const dbName = process.env.MONGODB_DB || "cryo";

declare global {
  // eslint-disable-next-line no-var
  var cryoMongoClientPromise: Promise<MongoClient> | undefined;
}

export async function getDatabase(): Promise<Db> {
  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) throw new Error("MONGODB_URI is not configured on the server.");

  if (!global.cryoMongoClientPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: 8,
      minPoolSize: 0,
      maxConnecting: 2,
      maxIdleTimeMS: 60_000,
      waitQueueTimeoutMS: 8_000,
      serverSelectionTimeoutMS: 10_000,
      connectTimeoutMS: 10_000,
      socketTimeoutMS: 45_000,
      retryWrites: true,
    });

    // Cache the connection promise across warm serverless invocations. If the
    // initial connection fails, clear it so a later request can retry cleanly.
    global.cryoMongoClientPromise = client.connect().catch((error: unknown) => {
      global.cryoMongoClientPromise = undefined;
      throw error;
    });
  }

  const client = await global.cryoMongoClientPromise;
  return client.db(dbName);
}
