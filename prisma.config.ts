import { defineConfig } from "prisma/config";

/**
 * Configuração do Prisma (só o modo hosted usa banco). A URL só é exigida
 * pelos comandos de migração; o `prisma generate` do postinstall roda sem ela.
 */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
