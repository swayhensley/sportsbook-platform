import { FastifyPluginAsync } from "fastify";
import { z } from "zod";
import { EventStatus } from "@repo/db";
import { CatalogService } from "../services/catalog.service.js";

/**
 * Public catalog routes — canonical §3.4 paths, mounted at /api/v1:
 *   GET /sports                     list sports with active event counts
 *   GET /sports/:sportId/events     events for a sport (paginated, filterable)
 *   GET /events/:eventId            single event with markets + selections
 *   GET /events/:eventId/odds       current compiled odds for the event
 *
 * Public (no auth) per the spec. See docs/adr/0001-route-scheme.md.
 */
const eventsQuerySchema = z.object({
  status: z.nativeEnum(EventStatus).optional(),
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const catalogRoutes: FastifyPluginAsync = async (fastify) => {
  const catalog = new CatalogService();

  // GET /sports
  fastify.get("/sports", async (_req, reply) => {
    const sports = await catalog.listSports();
    return reply.send({ success: true, sports });
  });

  // GET /sports/:sportId/events
  fastify.get("/sports/:sportId/events", async (req, reply) => {
    const { sportId } = req.params as { sportId: string };
    const parsed = eventsQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      return reply.status(400).send({
        success: false,
        error: "Validation error",
        code: "VALIDATION_ERROR",
        details: parsed.error.format(),
      });
    }
    const result = await catalog.listEventsForSport({ sportId, ...parsed.data });
    return reply.send({ success: true, ...result });
  });

  // GET /events/:eventId
  fastify.get("/events/:eventId", async (req, reply) => {
    const { eventId } = req.params as { eventId: string };
    const event = await catalog.getEvent(eventId);
    if (!event) {
      return reply.status(404).send({ success: false, error: "Event not found", code: "NOT_FOUND" });
    }
    return reply.send({ success: true, event });
  });

  // GET /events/:eventId/odds
  fastify.get("/events/:eventId/odds", async (req, reply) => {
    const { eventId } = req.params as { eventId: string };
    try {
      const odds = await catalog.getEventOdds(eventId);
      return reply.send({ success: true, odds });
    } catch (err) {
      fastify.log.error(err);
      return reply.status(404).send({ success: false, error: "Event odds not available", code: "NOT_FOUND" });
    }
  });
};
