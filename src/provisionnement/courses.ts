import { Injectable } from "@nestjs/common";
import { SubscriptionPrisma } from "../prisma/prisma.services";
import { maintenant } from "./contexte";

export const PREFIXE_SOCIETE_EXISTANTE = "societe-existante:";

export interface EtapeLue {
  id: number;
  numero: number;
  nom: string;
  statut: string;
  tentatives: number;
  cleIdempotence: string | null;
  debut: Date | null;
  fin: Date | null;
  erreur: string | null;
  resultat: unknown;
}

export interface CourseLue {
  id: number;
  subscriptionRequestId: number;
  subscriptionId: number | null;
  companyId: number | null;
  statut: string;
  etapeCourante: number | null;
  debut: Date;
  fin: Date | null;
  updatedAt: Date | null;
  etapes: EtapeLue[];
}

const avecEtapes = { etapes: { orderBy: { numero: "asc" as const } } };

/** Provisioning runs (provisionings + provisionings_etapes). */
@Injectable()
export class Courses {
  constructor(private readonly db: SubscriptionPrisma) {}

  derniere(demandeId: number): Promise<CourseLue | null> {
    return this.db.provisioning.findFirst({
      where: { subscriptionRequestId: demandeId },
      orderBy: { id: "desc" },
      include: avecEtapes,
    }) as Promise<CourseLue | null>;
  }

  recharger(id: number): Promise<CourseLue> {
    return this.db.provisioning.findUniqueOrThrow({ where: { id }, include: avecEtapes }) as Promise<CourseLue>;
  }

  /** New run with its 8 steps; request → Provisioning. A concurrent creation returns the existing run. */
  async creer(demandeId: number, companyIdExistante: number | null, plan: { numero: number; nom: string }[]) {
    const t = maintenant();
    try {
      const course = await this.db.$transaction(async (tx) => {
        const c = await tx.provisioning.create({
          data: {
            subscriptionRequestId: demandeId,
            companyId: companyIdExistante,
            statut: "EnCours",
            etapeCourante: plan[0].numero,
            debut: t,
            createdAt: t,
            updatedAt: t,
            etapes: {
              create: plan.map((e) => ({
                numero: e.numero,
                nom: e.nom,
                statut: "AFaire",
                tentatives: 0,
                createdAt: t,
                cleIdempotence:
                  e.numero === 1 && companyIdExistante != null
                    ? `${PREFIXE_SOCIETE_EXISTANTE}${companyIdExistante}`
                    : `demande:${demandeId}:etape:${e.numero}`,
              })),
            },
          },
        });
        await tx.subscriptionRequest.update({ where: { id: demandeId }, data: { status: "Provisioning", updatedAt: t } });
        return c;
      });
      return { course: await this.recharger(course.id), creee: true };
    } catch (e) {
      const code = (e as { code?: string; meta?: { code?: string } })?.code;
      if (code !== "P2002" && !String(e).includes("23505")) throw e;
      const existante = await this.derniere(demandeId);
      if (!existante) throw e;
      return { course: existante, creee: false };
    }
  }

  /** Writes the run and its steps as held in memory. */
  async sauver(c: CourseLue) {
    const t = maintenant();
    await this.db.$transaction([
      this.db.provisioning.update({
        where: { id: c.id },
        data: {
          subscriptionId: c.subscriptionId,
          companyId: c.companyId,
          statut: c.statut,
          etapeCourante: c.etapeCourante,
          fin: c.fin,
          updatedAt: c.updatedAt ?? t,
        },
      }),
      ...c.etapes.map((e) =>
        this.db.provisioningEtape.update({
          where: { id: e.id },
          data: {
            statut: e.statut,
            tentatives: e.tentatives,
            debut: e.debut,
            fin: e.fin,
            erreur: e.erreur,
            resultat: (e.resultat ?? undefined) as never,
            updatedAt: t,
          },
        }),
      ),
    ]);
  }
}
