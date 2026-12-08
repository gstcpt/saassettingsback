import { ApiPropertyOptional } from "@nestjs/swagger";
import { IsInt, IsNumber, IsOptional, Min } from "class-validator";
import type { CourseLue } from "./courses";

export interface DemandeLue {
  id: number;
  status: string | null;
  snapshot: unknown;
  prixTotal: number | null;
  buyerCompanyTitle: string;
  buyerEmail: string;
}

export class Approbation {
  @ApiPropertyOptional({ description: "Total TND HT, demande sur devis seulement" })
  @IsOptional() @IsNumber({ maxDecimalPlaces: 3 }) @Min(0.001)
  prixTotal?: number;

  @ApiPropertyOptional({ description: "Société Structure existante à rattacher (D-37)" })
  @IsOptional() @IsInt() @Min(1)
  existingCompanyId?: number;

  @ApiPropertyOptional({ description: "Développement : force l’échec à l’étape n (ignoré en production)" })
  @IsOptional() @IsInt() @Min(1)
  echecEtapeForcee?: number;
}

export class Relance {
  @ApiPropertyOptional({ description: "Développement : force l’échec à l’étape n (ignoré en production)" })
  @IsOptional() @IsInt() @Min(1)
  echecEtapeForcee?: number;
}

const INTERROMPUE_MS = 10 * 60 * 1000;

/** A run "EnCours" without heartbeat for 10 minutes is taken as interrupted (server stopped mid-run). */
export const interrompue = (c: CourseLue) => !c.updatedAt || Date.now() - new Date(c.updatedAt).getTime() > INTERROMPUE_MS;

/** Run as shown to the ROOT. motDePasse is set once, on the call that generated it. */
export function dto(c: CourseLue, d: DemandeLue, motDePasse: string | null, nouvelle: boolean) {
  const r7 = c.etapes.find((e) => e.numero === 7 && e.statut === "Fait")?.resultat as { email?: string; cree_par_saga?: boolean } | undefined;
  return {
    provisioningId: c.id, requestId: c.subscriptionRequestId, statut: c.statut, etapeCourante: c.etapeCourante,
    companyId: c.companyId, subscriptionId: c.subscriptionId, debut: c.debut, fin: c.fin, statutDemande: d.status,
    etapes: c.etapes.map((e) => ({ numero: e.numero, nom: e.nom, statut: e.statut, tentatives: e.tentatives, erreur: e.erreur, debut: e.debut, fin: e.fin })),
    superAdminEmail: r7 ? r7.email ?? d.buyerEmail : null,
    superAdminExistant: r7 ? r7.cree_par_saga !== true : false,
    motDePasse, nouvelleCourse: nouvelle, derniereActivite: c.updatedAt,
    interrompue: c.statut === "EnCours" && interrompue(c),
  };
}
