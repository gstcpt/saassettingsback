import { BadRequestException, Injectable } from "@nestjs/common";
import { SubscriptionPrisma } from "../../prisma/prisma.services";
import { CatalogueDroits } from "./catalogue-droits";
import { CompositionDto, CreerDemandeDto } from "./composition.dto";
import { resoudre } from "./resolveur";
import { calculer, DUREES } from "./tarif";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Builds the frozen request snapshot (v1) server-side, from the live catalogue; nothing priced is read from the client. */
@Injectable()
export class CompositionService {
  constructor(private readonly db: SubscriptionPrisma) {}

  async snapshot(d: CompositionDto) {
    const cat = await CatalogueDroits.charger(this.db);
    const res = resoudre(cat, d);
    const duree = d.duree?.trim().toLowerCase() || res.package?.duree || "1a";
    if (!DUREES.includes(duree)) throw new BadRequestException(`Durée inconnue : « ${d.duree} ». Valeurs : ${DUREES.join(", ")}.`);
    if (res.package && res.package.slug.trim().toLowerCase() === "demo" && duree !== res.package.duree.trim().toLowerCase())
      throw new BadRequestException("Le package Démo garde sa durée de 6 mois.");
    const settings = await this.parametres(d.settings);
    return {
      v: 1,
      forme: res.forme,
      ...(res.package ? { package_id: res.package.id } : {}),
      ...(res.forme === "package" ? { modules_exclus: res.modulesExclus } : {}),
      ...(res.forme === "selection"
        ? { modules: (d.modules ?? []).map((m) => ({ module_id: m.moduleId, functions: [...new Set(m.functions ?? [])] })) } : {}),
      duree,
      ...(settings ? { settings } : {}),
      societe: { raison_sociale: d.buyerCompanyTitle?.trim() ?? "", admin_email: d.buyerEmail?.trim() ?? "", admin_telephone: d.buyerPhone?.trim() ?? "" },
      resolu: { functions: res.fonctions, modules: res.modulesRacines, slugs: res.slugs },
      prix: calculer(cat, res, duree),
      catalogue_lu_le: new Date().toISOString(),
    };
  }

  /** What the request form offers: active packages with their modules, and the modules (with their linked functions). */
  async catalogue() {
    const vivant = { OR: [{ isDeleted: false }, { isDeleted: null }] };
    const [packages, modules, liens, fonctions] = await Promise.all([
      this.db.package.findMany({ where: { ...vivant, statut: "Active" }, orderBy: { id: "asc" },
        select: { id: true, titre: true, slug: true, duree: true, prixAnnuel: true, modules: { where: { ...vivant, exclu: false }, select: { moduleId: true } } } }),
      this.db.module.findMany({ where: vivant, orderBy: [{ parentId: "asc" }, { title: "asc" }], select: { id: true, title: true, slug: true, parentId: true, estVendable: true } }),
      this.db.moduleFonction.findMany({ where: vivant, select: { moduleId: true, functionId: true } }),
      this.db.fonction.findMany({ where: { ...vivant, code: { not: null } }, orderBy: { title: "asc" }, select: { id: true, title: true, parentId: true, prixAnnuel: true } }),
    ]);
    const parModule = new Map<number, number[]>();
    for (const l of liens) parModule.set(l.moduleId, [...(parModule.get(l.moduleId) ?? []), l.functionId]);
    return {
      packages: packages.map((p) => ({ ...p, prixAnnuel: Number(p.prixAnnuel), modules: p.modules.map((m) => m.moduleId) })),
      modules: modules.map((m) => ({ ...m, fonctions: parModule.get(m.id) ?? [] })),
      fonctions: fonctions.map((f) => ({ ...f, prixAnnuel: Number(f.prixAnnuel) })),
    };
  }

  /** Master key live, value live, not obsolete and belonging to that key. */
  private async parametres(s?: Record<string, number>): Promise<Record<string, number> | null> {
    const paires = Object.entries(s ?? {}).map(([k, v]) => [Number(k), Number(v)] as const);
    if (!paires.length) return null;
    const vivant = { OR: [{ isDeleted: false }, { isDeleted: null }] };
    const cles = new Set((await this.db.settingsKey.findMany({ where: { ...vivant, id: { in: paires.map(([k]) => k) } }, select: { id: true } })).map((k) => k.id));
    const valeurs = await this.db.settingsKeysValue.findMany({ where: { ...vivant, obsolete: false, id: { in: paires.map(([, v]) => v) } },
      select: { id: true, settingsKeyId: true } });
    for (const [k, v] of paires) {
      if (!cles.has(k)) throw new BadRequestException(`Paramètre ${k} introuvable.`);
      if (!valeurs.some((x) => x.id === v && x.settingsKeyId === k)) throw new BadRequestException(`La valeur ${v} n'appartient pas au paramètre ${k} (ou est obsolète).`);
    }
    return Object.fromEntries(paires.map(([k, v]) => [String(k), v]));
  }

  /** Creates a Pending request with its frozen snapshot (old pack left empty). */
  async creer(d: CreerDemandeDto, par: string) {
    const snap = await this.snapshot(d);
    const t = new Date();
    return this.db.subscriptionRequest.create({
      data: {
        buyerCompanyTitle: d.buyerCompanyTitle.trim(), buyerEmail: d.buyerEmail.trim(), buyerPhone: d.buyerPhone.trim(),
        status: "Pending", requestAt: t, snapshot: snap as object, duree: snap.duree, prixTotal: snap.prix.total,
        createdAt: t, createdBy: UUID.test(par) ? par : null,
      },
      select: { id: true, status: true, prixTotal: true, duree: true },
    });
  }
}
