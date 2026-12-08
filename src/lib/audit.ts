import type { Prisma } from "@/generated/prisma/client";

type ClientTx = Prisma.TransactionClient;

// Trace une action dans le journal d'audit (à appeler dans la même transaction que l'écriture).
export function journaliser(
  tx: ClientTx,
  params: {
    etablissementId: string;
    utilisateurId?: string | null;
    action: string;
    entite: string;
    entiteId: string;
    avant?: Prisma.InputJsonValue;
    apres?: Prisma.InputJsonValue;
    motif?: string;
  },
) {
  return tx.journalAudit.create({ data: params });
}
