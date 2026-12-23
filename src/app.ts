import { decide, PUBLIC_ROUTES } from "./access.js";
import Fastify, { type FastifyInstance } from "fastify";
import type { AppConfig } from "./config.js";
import { EncoderEventBroker } from "./events.js";
import { MultiEncoderService, type MultiEncoderServiceOptions } from "./encoder-service.js";
import { registerEncoderRoutes } from "./encoder-routes.js";
import type { MonarchDevice } from "./encoder-device.js";

export interface BuildAppOptions {
  config: AppConfig;
  devices?: Map<number, MonarchDevice>;
  busyDelayMs?: number;
  pollMs?: number;
}

export interface BuildAppResult {
  app: FastifyInstance;
  encoderService: MultiEncoderService;
  eventBroker: EncoderEventBroker;
}

export function buildApp(options: BuildAppOptions): BuildAppResult {
  const app = Fastify({
    logger: {
      level: process.env["NODE_ENV"] === "test" ? "silent" : "info"
    }
  });

  // Access levels (docs/access-levels in piecosystem). `off` serves everything as before.
  const access = options.config.access ?? { mode: "off" as const, keys: [] };
  if (access.mode !== "off") {
    app.addHook("onRequest", async (request, reply) => {
      const pattern = request.routeOptions?.url ?? (request.url.split("?")[0] ?? "");
      if (PUBLIC_ROUTES.has(`${request.method} ${pattern}`)) return;
      const decision = decide(request.method, pattern, request.headers.authorization, access.keys);
      if (decision.allowed) return;
      if (access.mode === "log") {
        request.log.warn({ event: "access_would_refuse", route: `${request.method} ${pattern}`, required: decision.required, presented: decision.presented ?? null });
        return;
      }
      return reply.code(decision.status).send({ error: decision.status === 401 ? "Unauthorized" : "Forbidden" });
    });
  }

  const eventBroker = new EncoderEventBroker();

  const encoderService = new MultiEncoderService({
    config: options.config,
    eventBroker,
    devices: options.devices,
    busyDelayMs: options.busyDelayMs,
    pollMs: options.pollMs
  });

  registerEncoderRoutes(app, encoderService, eventBroker);

  return { app, encoderService, eventBroker };
}
