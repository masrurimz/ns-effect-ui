import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dbCredentials: {
    url:
      process.env.DATABASE_URL ??
      "postgres://postgres:postgres@127.0.0.1:5432/app",
  },
  dialect: "postgresql",
  out: "./migrations",
  schema: "./src/schema.ts",
});
