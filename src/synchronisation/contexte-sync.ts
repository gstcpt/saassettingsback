import type { Logger } from "@nestjs/common";
import type { IdentityPrisma, StructurePrisma, SubscriptionPrisma } from "../prisma/prisma.services";
import type { Contexte } from "../provisionnement/contexte";
import { Courses, PREFIXE_SOCIETE_EXISTANTE } from "../provisionnement/courses";
import type { FonctionResolue, Snapshot } from "../provisionnement/snapshot";
import type { CatalogueDroits } from "../workflow/composition/catalogue-droits";
import type { ActionSync } from "./actions";

/** The company's live subscription (no secret column is ever read). */
export interface Abonne {
  id: number;
  packageId: number | null;
  subscriptionRequestId: number;
}

/** One perimeter of the sync. `ctx.appliquer` false = diff only, nothing written (dry run). */
export interface PerimetreSync {
  nom: string;
  traiter(ctx: ContexteSync): Promise<ActionSync[]>;
}

/** What every perimeter needs for one company (port of ContexteSync). Company id on every read and write. */
export class ContexteSync {
  /** Entitled functions the droits perimeter computed (package target); null = the live entitlement rows. */
  fonctionsCibles: FonctionResolue[] | null = null;

  constructor(
    readonly abonnement: SubscriptionPrisma,
    readonly identite: IdentityPrisma,
    readonly structure: StructurePrisma,
    readonly journal: Logger,
    readonly companyId: number,
    readonly abonne: Abonne,
    readonly snapshot: Snapshot,
    readonly catalogue: CatalogueDroits,
    readonly appliquer: boolean,
  ) {}

  /** Entitled functions: the droits target when computed, else the subscription's live entitlement rows. */
  async fonctions(): Promise<FonctionResolue[]> {
    if (this.fonctionsCibles) return this.fonctionsCibles;
    const rows = await this.abonnement.subscriptionEntitlement.findMany({
      where: { subscriptionId: this.abonne.id, OR: [{ isDeleted: false }, { isDeleted: null }] },
      select: { functionId: true, moduleId: true, source: true },
    });
    return rows.map((e) => ({ function_id: e.functionId, module_id: e.moduleId, source: e.source }));
  }

  /** Entitled permission names (catalogue slugs, api_method <> 'ALL'): lower case → name as first seen. */
  async noms(): Promise<Map<string, string>> {
    const noms = new Map<string, string>();
    for (const f of await this.fonctions())
      for (const s of this.catalogue.slugsParFonction.get(f.function_id) ?? [])
        if (!noms.has(s.toLowerCase())) noms.set(s.toLowerCase(), s);
    return noms;
  }

  /**
   * Root modules held. A function belongs to every module it is linked to in modules_functions (user 2026-12-09);
   * the module recorded on the entitlement row counts too.
   */
  async racines(): Promise<Set<number>> {
    const res = new Set<number>();
    for (const f of await this.fonctions()) {
      res.add(this.catalogue.racine(f.module_id));
      for (const m of this.catalogue.fonctions.get(f.function_id)?.modules ?? []) res.add(this.catalogue.racine(m));
    }
    return res;
  }

  /**
   * A saga context over this company, to run a saga step as the sync's « apply » (steps 3 and 5 are idempotent and
   * company-scoped). Marked existing-company; the run row is fictitious and never saved.
   */
  pourEtape(fonctions: FonctionResolue[]): Contexte {
    const cid = this.companyId;
    return {
      abonnement: this.abonnement,
      identite: this.identite,
      structure: this.structure,
      courses: new Courses(this.abonnement),
      journal: this.journal,
      demande: { id: this.abonne.subscriptionRequestId, buyerCompanyTitle: "", buyerEmail: "", prixTotal: null },
      snapshot: { ...this.snapshot, forme: this.snapshot.forme ?? "package",
        resolu: { functions: [...fonctions], modules: this.snapshot.resolu?.modules ?? [] } },
      course: {
        id: 0, subscriptionRequestId: this.abonne.subscriptionRequestId, subscriptionId: this.abonne.id, companyId: cid,
        statut: "EnCours", etapeCourante: null, debut: new Date(), fin: null, updatedAt: null,
        etapes: [{ id: 0, numero: 1, nom: "Société", statut: "Fait", tentatives: 1, cleIdempotence: `${PREFIXE_SOCIETE_EXISTANTE}${cid}`,
          debut: null, fin: null, erreur: null, resultat: null }],
      },
    };
  }
}

/** Snapshot used when the request has none or an unreadable one (legacy subscription): package form, no choice. */
export const SNAPSHOT_VIDE: Snapshot = {
  v: 1, forme: "package", duree: "1a", settings: null, societe: {}, resolu: { functions: [], modules: [] }, prix: {},
};
