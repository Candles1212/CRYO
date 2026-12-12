import { MongoClient, type Db } from "mongodb";

const dbName = process.env.MONGODB_DB || "cryo";

declare global {
  // eslint-disable-next-line no-var
  var cryoMongoClientPromise: Promise<MongoClient> | undefined;
}

export async function getDatabase(): Promise<Db> {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not configured on the server.");

  if (!global.cryoMongoClientPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 8000,
    });
    global.cryoMongoClientPromise = client.connect();
  }

  return (await global.cryoMongoClientPromise).db(dbName);
}
