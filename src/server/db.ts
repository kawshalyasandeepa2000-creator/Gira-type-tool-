import { getCloudflareContext } from "@opennextjs/cloudflare";
import { PrismaD1 } from "@prisma/adapter-d1";
import { PrismaClient } from "@prisma/client";
import type { D1Database } from "@cloudflare/workers-types";

export function d1(): D1Database {
  const env = getCloudflareContext().env as unknown as { DB: D1Database };
  if (!env.DB) throw new Error("Missing Cloudflare DB binding");
  return env.DB;
}
// Reuse the adapter and query engine only within a Worker invocation.
const clients = new WeakMap<object, PrismaClient>();
function requestClient() {
  const { ctx } = getCloudflareContext();
  let client = clients.get(ctx);
  if (!client) {
    client = new PrismaClient({ adapter: new PrismaD1(d1() as ConstructorParameters<typeof PrismaD1>[0]) });
    clients.set(ctx, client);
  }
  return client;
}
export const prisma = new Proxy({} as PrismaClient, {
  get(_target, property) {
    const instance = requestClient();
    const value = Reflect.get(instance, property, instance);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
