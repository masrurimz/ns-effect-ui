import type { PgClient } from "@effect/sql-pg";
import type { EmptyRelations } from "drizzle-orm";
import type { PgDialect, PgTransactionConfig } from "drizzle-orm/pg-core";
import { PgAsyncTransaction } from "drizzle-orm/pg-core/async";
import type {
  PgRemoteQueryResultHKT,
  PgRemoteSession,
} from "drizzle-orm/pg-proxy";
import type { Effect } from "effect";

export type Run = <A, E>(effect: Effect.Effect<A, E>) => Promise<A>;

export type Transaction = PgAsyncTransaction<PgRemoteQueryResultHKT>;

export type CreateTx = (runEffect: Run, nestedIndex: number) => Transaction;

export type RunInTransaction = <T>(
  client: PgClient.PgClient,
  runEffect: Run,
  operation: (tx: Transaction) => Promise<T>,
  createTx: CreateTx,
  config?: PgTransactionConfig
) => Promise<T>;

export class AuthTransaction extends PgAsyncTransaction<PgRemoteQueryResultHKT> {
  private readonly client: PgClient.PgClient;
  private readonly runEffect: Run;
  private readonly runInTransaction: RunInTransaction;
  private readonly createTx: CreateTx;

  constructor(
    client: PgClient.PgClient,
    runEffect: Run,
    runInTransaction: RunInTransaction,
    createTx: CreateTx,
    dialect: PgDialect,
    session: PgRemoteSession<EmptyRelations>,
    relations: EmptyRelations,
    nestedIndex: number
  ) {
    super(dialect, session, relations, nestedIndex, false);
    this.client = client;
    this.runEffect = runEffect;
    this.runInTransaction = runInTransaction;
    this.createTx = createTx;
  }

  transaction<T>(
    operation: (tx: Transaction) => Promise<T>,
    config?: PgTransactionConfig
  ): Promise<T> {
    return this.runInTransaction(
      this.client,
      this.runEffect,
      operation,
      (nextRun) => this.createTx(nextRun, this.nestedIndex + 1),
      config
    );
  }
}
