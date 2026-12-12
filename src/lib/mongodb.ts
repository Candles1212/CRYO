import { MongoClient, type Db } from "mongodb";

const uri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB || "cryo";

if (!uri) {
  throw new Error("MONGODB_URI is not configured on the server.");
}

declare global {
  // Reuse a connection across hot reloads and serverless invocations where possible.
  // eslint-disable-next-line no-var
  var cryoMongoClientPromise: Promise<MongoClient> | undefined;
}

const client = new MongoClient(uri, {
  maxPoolSize: 10,
  serverSelectionTimeoutMS: 8000,
});

const clientPromise = global.cryoMongoClientPromise ?? client.connect();

if (process.env.NODE_ENV !== "production") {
  global.cryoMongoClientPromise = clientPromise;
}

export async function getDatabase(): Promise<Db> {
  return (await clientPromise).db(dbName);
}
