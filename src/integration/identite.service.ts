import { Injectable } from "@nestjs/common";
import { IdentityPrisma } from "../prisma/prisma.services";
import { Page, RequeteListe } from "../commun/requete-liste";

export interface UtilisateurErp {
  id: string;
  identifiant: string | null;
  email: string | null;
  nom: string;
  actif: boolean;
  verrouilleJusquA: Date | null;
  societeId: number | null;
  roles: string[];
}

/** Read-only view of Identitydb users and roles. Password hashes never leave this service. */
@Injectable()
export class IdentiteService {
  constructor(private readonly db: IdentityPrisma) {}

  async utilisateurs(r: RequeteListe, societeId?: number): Promise<Page<UtilisateurErp>> {
    const page = r.page ?? 1;
    const taille = r.taille ?? 50;
    const mode = "insensitive" as const;
    const where = {
      ...(societeId ? { idSociete: societeId } : {}),
      ...(r.q
        ? {
            OR: [
              { userName: { contains: r.q, mode } },
              { email: { contains: r.q, mode } },
              { firstName: { contains: r.q, mode } },
              { lastName: { contains: r.q, mode } },
            ],
          }
        : {}),
    };
    const [lignes, total] = await Promise.all([
      this.db.aspNetUser.findMany({
        where,
        orderBy: { userName: "asc" },
        skip: (page - 1) * taille,
        take: taille,
        select: {
          id: true,
          userName: true,
          email: true,
          firstName: true,
          lastName: true,
          isActive: true,
          lockoutEnd: true,
          idSociete: true,
          roles: { select: { role: { select: { name: true } } } },
        },
      }),
      this.db.aspNetUser.count({ where }),
    ]);
    const elements = lignes.map((u) => ({
      id: u.id,
      identifiant: u.userName,
      email: u.email,
      nom: [u.firstName, u.lastName].filter(Boolean).join(" ") || (u.userName ?? ""),
      actif: u.isActive,
      verrouilleJusquA: u.lockoutEnd,
      societeId: u.idSociete,
      roles: u.roles.map((x) => x.role.name ?? "").filter(Boolean),
    }));
    return { elements, total, page, taille };
  }

  async roles() {
    const rs = await this.db.aspNetRole.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, _count: { select: { users: true } } } });
    return rs.map((r) => ({ id: r.id, nom: r.name, utilisateurs: r._count.users }));
  }

  async compteParSociete(): Promise<Map<number, number>> {
    const g = await this.db.aspNetUser.groupBy({ by: ["idSociete"], _count: { _all: true } });
    return new Map(g.filter((x) => x.idSociete !== null).map((x) => [x.idSociete as number, x._count._all]));
  }
}
