import "server-only";
import { MongoClient, type Db, type Collection } from "mongodb";
import type { LeadDoc } from "./types";

const uri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB || "digitalsynk";

// Reuse one client across hot reloads (dev) and requests (prod).
const g = globalThis as unknown as { _mongo?: Promise<MongoClient> };

function client(): Promise<MongoClient> {
  if (!uri) throw new Error("MONGODB_URI is not set in .env.local");
  if (!g._mongo) {
    g._mongo = new MongoClient(uri, { serverSelectionTimeoutMS: 15000 }).connect().catch((e) => {
      g._mongo = undefined;
      throw e;
    });
  }
  return g._mongo;
}

export async function db(): Promise<Db> {
  return (await client()).db(dbName);
}

export async function leadsCol(): Promise<Collection<LeadDoc>> {
  return (await db()).collection<LeadDoc>("leads");
}
