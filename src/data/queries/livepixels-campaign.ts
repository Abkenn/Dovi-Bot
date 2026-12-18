import { isDeepStrictEqual } from 'node:util';
import type { Prisma } from '../../generated/prisma/client';
import { prisma } from '../../lib/prisma';

const view = { revision: true, schemaVersion: true, payload: true };

export const readCampaign = (importSeedHash: string) =>
  prisma.livePixelsCampaign.findUnique({
    where: { importSeedHash },
    select: view,
  });

export const saveCampaign = async (input: {
  importSeedHash: string;
  writeTokenHash: string;
  revision: number;
  schemaVersion: number;
  payload: Prisma.InputJsonObject;
}) => {
  const { importSeedHash, writeTokenHash, revision, schemaVersion, payload } =
    input;
  const table = prisma.livePixelsCampaign;
  const result =
    revision === 0
      ? await table.createMany({
          data: [{ importSeedHash, writeTokenHash, schemaVersion, payload }],
          skipDuplicates: true,
        })
      : await table.updateMany({
          where: { importSeedHash, writeTokenHash, revision },
          data: { schemaVersion, payload, revision: { increment: 1 } },
        });
  if (result.count) return revision + 1;

  // A response can be lost. Only acknowledge the exact same committed write.
  const current = await table.findUnique({
    where: { importSeedHash },
    select: { ...view, writeTokenHash: true },
  });
  if (!current) return null;
  if (
    current.writeTokenHash === writeTokenHash &&
    current.revision === revision + 1 &&
    current.schemaVersion === schemaVersion &&
    isDeepStrictEqual(current.payload, payload)
  )
    return current.revision;
  return 0;
};
