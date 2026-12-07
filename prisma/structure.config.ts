// Prisma 7 config for the structure database. Generation needs no live database, so a placeholder URL is used when the
// variable is absent (docker build). Never run `prisma migrate` here: the schema belongs to AxiaERP (.NET) and to the
// numbered SQL files of erp-back/SQL; this console only reads it (and writes its own console_* tables).
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "structure.prisma",
  datasource: { url: process.env.STRUCTURE_DATABASE_URL ?? "postgresql://placeholder:placeholder@localhost:5432/placeholder" },
});
