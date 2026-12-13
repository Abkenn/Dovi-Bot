import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client';
import { supabaseCa } from '../../lib/supabase-ca';

const connect = () => {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  const url = new URL(process.env.DATABASE_URL);
  url.pathname = '/iron_vigil_playtest';
  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString: url.href,
      ssl: { ca: supabaseCa, rejectUnauthorized: true },
      max: 1,
      connectionTimeoutMillis: 6000,
      idleTimeoutMillis: 30_000,
      statement_timeout: 5000,
    }),
  });
};

let store: PrismaClient | undefined;

export const saveBattle = (row: {
  attempt: string;
  player: string;
  revision: number;
  battle: string;
  details: string;
  combos: string;
}) => {
  store ??= connect();
  // A late snapshot cannot overwrite the final death or victory.
  return store.$executeRaw`
    INSERT INTO public.battle_attempts AS b
      (attempt_id, player_id, battle, details, combos, revision)
    VALUES (${row.attempt}::uuid, ${row.player}::uuid, ${row.battle},
            ${row.details}, ${row.combos}, ${row.revision}::int)
    ON CONFLICT (attempt_id) DO UPDATE SET
      battle = excluded.battle, details = excluded.details,
      combos = excluded.combos, revision = excluded.revision
    WHERE b.player_id = excluded.player_id AND b.revision < excluded.revision
  `;
};
