import { Redis } from "ioredis";
import { config } from "./config.js";

export const redis = config.redisUrl
  ? new Redis(config.redisUrl, {
      // Fail commands immediately when not connected — never block the bet pipeline
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      lazyConnect: true,
    })
  : null;

/**
 * Connect and verify Redis BEFORE the HTTP server accepts traffic.
 *
 * `@fastify/rate-limit` and the money-endpoint limiters run on this client
 * with `enableOfflineQueue: false`. A request that races an unconnected client
 * therefore fails with "Stream isn't writeable" — the cold-start 500.
 */
export async function connectRedis(client: Redis): Promise<void> {
  client.on("error", (err: Error) => console.error("[redis] connection error:", err.message));
  // BullMQ workers may have already triggered a connect — handle gracefully
  if (client.status === "ready") {
    await client.ping();
    return;
  }
  if (client.status !== "connecting" && client.status !== "connect") {
    await client.connect();
  }
  // Wait for ready with timeout
  await new Promise<void>((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Redis connect timeout")), 10_000);
    if (client.status === "ready") { clearTimeout(timeout); resolve(); return; }
    client.once("ready", () => { clearTimeout(timeout); resolve(); });
    client.once("error", (err) => { clearTimeout(timeout); reject(err); });
  });
  await client.ping();
}