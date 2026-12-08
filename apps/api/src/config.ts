import { Config } from "effect";

export const config = Config.all({
  authSecret: Config.String("BETTER_AUTH_SECRET"),
  databaseUrl: Config.String("DATABASE_URL"),
  port: Config.Port("PORT").pipe(Config.withDefault(3000)),
});

export type AppConfig = Config.Success<typeof config>;
