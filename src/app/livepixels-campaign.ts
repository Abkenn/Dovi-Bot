import { createHash } from 'node:crypto';
import { readCampaign, saveCampaign } from '@data/queries/livepixels-campaign';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { z } from 'zod';

const path = '/game/campaign';
const hash = (key: string) => createHash('sha256').update(key).digest('hex');
const matches = (key: string, size: number, alphabet: string) =>
  key.length === size && [...key].every((ch) => alphabet.includes(ch));

// Bound nested JSON before giving it to the ORM. Payload semantics belong to the game.
const validJSON = (v: unknown, depth = 0): boolean => {
  if (depth > 32) return false;
  if (typeof v === 'number') return Math.abs(v) <= Number.MAX_SAFE_INTEGER;
  if (!v || typeof v !== 'object') return true;
  return Object.values(v).every((child) => validJSON(child, depth + 1));
};
const envelope = z.strictObject({
  schemaVersion: z.int32().positive(),
  revision: z.int32().nonnegative().lt(2147483647),
  payload: z.custom<Record<string, z.core.util.JSONType>>(
    (v) => !!v && typeof v === 'object' && !Array.isArray(v) && validJSON(v),
  ),
});

// Process-wide limits, independent of forwarded client addresses.
let pending = 0;
let remaining = 240;
let creates = 12;
let reset = Date.now() + 60_000;

export const campaigns = new Hono<{
  Variables: { importSeedHash: string; writeTokenHash: string };
}>()
  .use(
    path,
    cors({
      origin: '*',
      allowMethods: ['GET', 'PUT', 'OPTIONS'],
      allowHeaders: ['Authorization', 'Content-Type', 'X-Unity-Version'],
    }),
    async (c, next) => {
      c.header('Cache-Control', 'no-store');
      const url = new URL(c.req.url);
      if (
        url.search ||
        (url.protocol !== 'https:' &&
          c.req.header('x-forwarded-proto') !== 'https')
      )
        return c.body(null, 400);
      if (c.req.method !== 'GET' && c.req.method !== 'PUT')
        return c.body(null, 405);
      if (Date.now() >= reset) {
        reset = Date.now() + 60_000;
        remaining = 240;
        creates = 12;
      }
      if (!remaining || pending >= 4) return c.body(null, 429);
      remaining--;
      const auth = c.req.header('authorization') ?? '';
      const [seed = '', token, extra] = auth.slice(7).split('.');
      if (
        !auth.startsWith('Bearer ') ||
        !matches(seed, 28, '0123456789ABCDEFGHJKMNPQRSTVWXYZ') ||
        extra !== undefined ||
        (c.req.method === 'PUT'
          ? !matches(token ?? '', 64, '0123456789abcdef')
          : token !== undefined)
      )
        return c.body(null, 401);
      c.set('importSeedHash', hash(seed));
      if (token) c.set('writeTokenHash', hash(token));
      pending++;
      try {
        await next();
      } finally {
        pending--;
      }
    },
  )
  .get(path, async (c) => {
    const stored = await readCampaign(c.var.importSeedHash);
    if (!stored) return c.body(null, 404);
    return c.json(stored);
  })
  .put(
    path,
    bodyLimit({ maxSize: 131072, onError: (c) => c.body(null, 413) }),
    async (c) => {
      if (
        c.req.header('content-type')?.split(';')[0]?.toLowerCase() !==
        'application/json'
      )
        return c.body(null, 415);
      const parsed = envelope.safeParse(await c.req.json().catch(() => null));
      if (!parsed.success) return c.body(null, 400);
      const data = parsed.data;
      if (data.revision === 0) {
        if (!creates) return c.body(null, 429);
        creates--;
      }
      const revision = await saveCampaign({
        ...data,
        importSeedHash: c.var.importSeedHash,
        writeTokenHash: c.var.writeTokenHash,
      });
      if (revision === null) return c.body(null, 404);
      if (!revision) return c.body(null, 409);
      return c.json({ revision, schemaVersion: data.schemaVersion });
    },
  )
  .onError((_, c) => c.body(null, 503));
