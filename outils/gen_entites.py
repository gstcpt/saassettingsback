"""Generates the console CRUD modules (back) and the entity registry (front).

Run from SaaS/back:  python outils/gen_entites.py
Writes src/catalogue/<chemin>/{<chemin>.dto.ts,<chemin>.ts}, src/catalogue/catalogue.module.ts
and ../front/lib/entites.ts. Reads prisma/subscription.prisma and outils/entites_spec.py only.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from entites_spec import E, ENFANTS  # noqa: E402
from gen_back import dto  # noqa: E402
from gen_back_ctrl import controleur, module  # noqa: E402
from gen_front import entite, registre  # noqa: E402
from prisma_lecture import lire  # noqa: E402

RACINE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def ecrire(chemin, texte):
    os.makedirs(os.path.dirname(chemin), exist_ok=True)
    with open(chemin, "w", encoding="utf-8", newline="\n") as f:
        f.write(texte)


def main():
    modeles = lire(os.path.join(RACINE, "prisma", "subscription.prisma"))
    libelle_de = {nom: lib for nom, _m, _g, _t, _s, lib, _r, _o in E}
    front = []
    for nom, mod, groupe, titre, sing, lib, recherche, opts in E:
        m = modeles[mod]
        dossier = os.path.join(RACINE, "src", "catalogue", nom)
        ecrire(os.path.join(dossier, f"{nom}.dto.ts"), dto(nom, m, opts))
        ecrire(os.path.join(dossier, f"{nom}.ts"), controleur(nom, mod, m, groupe, titre, recherche, opts))
        front.append(entite(nom, m, titre, sing, lib, opts, libelle_de, ENFANTS.get(nom, ())))
    ecrire(os.path.join(RACINE, "src", "catalogue", "catalogue.module.ts"), module([e[0] for e in E]))
    ecrire(os.path.join(RACINE, "..", "front", "lib", "entites.ts"), registre(front))
    print(f"{len(E)} entités générées.")


if __name__ == "__main__":
    main()
