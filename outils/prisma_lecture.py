"""Minimal reader of a Prisma schema: models, scalar fields, defaults, varchar sizes, FK targets."""
import re

SCALAIRES = {"String", "Int", "Boolean", "DateTime", "Decimal", "Json", "BigInt"}
AUDIT = {"createdAt", "createdBy", "updatedAt", "updatedBy", "deletedAt", "deletedBy", "isDeleted", "isUpdated"}


def lire(chemin):
    texte = open(chemin, encoding="utf-8").read()
    enums = {m.group(1): re.findall(r"^\s+(\w+)", m.group(2), re.M) for m in re.finditer(r"^enum (\w+) \{(.*?)^\}", texte, re.M | re.S)}
    modeles = {}
    for m in re.finditer(r"^model (\w+) \{(.*?)^\}", texte, re.M | re.S):
        champs, fk = [], {}
        for ligne in m.group(2).splitlines():
            ligne = ligne.strip()
            if not ligne or ligne.startswith("//") or ligne.startswith("@@"):
                continue
            parts = ligne.split(None, 2)
            if len(parts) < 2:
                continue
            nom, typ = parts[0], parts[1]
            attrs = parts[2] if len(parts) > 2 else ""
            base = typ.rstrip("?").rstrip("[]")
            rel = re.search(r"fields:\s*\[(\w+)\]", attrs)
            if rel:
                fk[rel.group(1)] = base
                continue
            if base not in SCALAIRES and base not in enums:
                continue
            taille = re.search(r"@db\.VarChar\((\d+)\)", attrs)
            champs.append({
                "nom": nom,
                "type": base,
                "optionnel": typ.endswith("?"),
                "liste": typ.endswith("[]"),
                "defaut": "@default(" in attrs,
                "id": "@id" in attrs,
                "taille": int(taille.group(1)) if taille else None,
                "texte": "@db.Text" in attrs or (base == "String" and "@db." not in attrs),
                "enum": enums.get(base),
            })
        modeles[m.group(1)] = {"champs": champs, "fk": fk}
    return modeles


def editables(modele, omettre=()):
    return [c for c in modele["champs"] if not c["id"] and c["nom"] not in AUDIT and c["nom"] not in omettre]


def delegue(nom_modele):
    return nom_modele[0].lower() + nom_modele[1:]


def pascal(chemin):
    return "".join(p.capitalize() for p in chemin.split("-"))
