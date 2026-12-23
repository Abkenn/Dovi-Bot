import { saveBattle } from '@data/queries/game-data';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { z } from 'zod';

const report = z.strictObject({
  attempt: z.uuidv4(),
  player: z.uuidv4(),
  revision: z.int32().positive(),
  battle: z.string().startsWith('start_tick,end_tick,'),
  details: z.string().startsWith('tick,event,phase,'),
  combos: z.union([
    z.literal(''),
    z.string().startsWith('session_utc,attempt,'),
  ]),
});

// Bound work on the shared bot process without collecting client addresses.
let pending = 0;
let remaining = 120;
let reset = Date.now() + 60_000;

const path = '/game/data';
const webReports = cors({
  origin: '*',
  allowMethods: ['POST', 'OPTIONS'],
  allowHeaders: ['Content-Type', 'X-Unity-Version'],
});

export const gameData = new Hono();
gameData.options(path, webReports);
gameData.post(
  path,
  webReports,
  async (c, next) => {
    if (Date.now() >= reset) {
      remaining = 120;
      reset = Date.now() + 60_000;
    }
    if (!remaining || pending >= 4) return c.body(null, 429);
    remaining--;
    pending++;
    try {
      await next();
    } finally {
      pending--;
    }
  },
  bodyLimit({ maxSize: 1_048_576, onError: (c) => c.body(null, 413) }),
  async (c) => {
    if (c.req.header('content-type')?.split(';')[0] !== 'application/json')
      return c.body(null, 415);
    const parsed = report.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.body(null, 400);
    try {
      await saveBattle(parsed.data);
      return c.body(null, 204);
    } catch {
      return c.body(null, 503);
    }
  },
);
