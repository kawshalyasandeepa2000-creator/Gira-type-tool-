import "dotenv/config";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "@prisma/client";
import { databaseUrl } from "./database-url";

const cache = globalThis as unknown as { prisma?: PrismaClient };
function client() {
  if (cache.prisma) return cache.prisma;
  const url = databaseUrl();
  if (!url) throw new Error("Missing MySQL runtime connection settings");
  cache.prisma = new PrismaClient({ adapter: new PrismaMariaDb(url) });
  return cache.prisma;
}

// Next imports route modules during builds, before hosting secrets are available.
export const prisma = new Proxy({} as PrismaClient, {
  get(_target, property) {
    const instance = client();
    const value = Reflect.get(instance, property, instance);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});
