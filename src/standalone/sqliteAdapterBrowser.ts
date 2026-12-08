import initSqlJs from 'sql.js';
import { getStoredDbBytes, hydrateVirtualFs } from './vfsStore';

export type SqlValue = number | string | Uint8Array | null;
export type BindParams = Record<string, unknown> | Array<unknown> | undefined;

export interface QueryExecResult {
  columns: string[];
  values: unknown[][];
}

export interface CompatibleStatement {
  run(params?: BindParams): void;
  free(): void;
}

export interface CompatibleDatabase {
  readonly engine: 'node-sqlite-wal' | 'sql.js';
  readonly isWalMode: boolean;
  exec(sql: string, params?: BindParams): QueryExecResult[];
  run(sql: string, params?: BindParams): void;
  prepare(sql: string): CompatibleStatement;
  export(): Uint8Array;
  checkpoint?(): void;
  close(): void;
}

interface RawSqlJsStatement {
  bind(params?: unknown): boolean;
  step(): boolean;
  get(): unknown[];
  getColumnNames(): string[];
  reset(): void;
  free(): void;
}

interface RawSqlJsDatabase {
  exec(sql: string, params?: unknown): Array<{ columns: string[]; values: unknown[][] }>;
  run(sql: string, params?: unknown): void;
  prepare(sql: string): RawSqlJsStatement;
  export(): Uint8Array;
  close(): void;
}

function normalizeParam(value: unknown): SqlValue {
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (typeof value === 'number' || typeof value === 'string') return value;
  if (value instanceof Uint8Array) return value;
  return String(value);
}

function normalizeParams(params: BindParams): SqlValue[] | Record<string, SqlValue> | undefined {
  if (!params) return undefined;
  if (Array.isArray(params)) {
    return params.map((v) => normalizeParam(v));
  }
  const out: Record<string, SqlValue> = {};
  for (const [k, v] of Object.entries(params)) {
    out[k] = normalizeParam(v);
  }
  return out;
}

class BrowserSqlJsAdapter implements CompatibleDatabase {
  readonly engine = 'sql.js' as const;
  readonly isWalMode = false;

  constructor(private readonly db: RawSqlJsDatabase) {}

  exec(sql: string, params?: BindParams): QueryExecResult[] {
    if (params !== undefined) {
      const stmt = this.db.prepare(sql);
      try {
        stmt.bind(normalizeParams(params));
        const columns = stmt.getColumnNames();
        const values: unknown[][] = [];
        while (stmt.step()) {
          values.push(stmt.get());
        }
        if (columns.length === 0 && values.length === 0) return [];
        return [{ columns, values }];
      } finally {
        stmt.free();
      }
    }
    const res = this.db.exec(sql);
    return res.map((r) => ({ columns: r.columns, values: r.values }));
  }

  run(sql: string, params?: BindParams): void {
    if (params !== undefined) {
      this.db.run(sql, normalizeParams(params));
    } else {
      this.db.run(sql);
    }
  }

  prepare(sql: string): CompatibleStatement {
    const stmt = this.db.prepare(sql);
    return {
      run: (params?: BindParams) => {
        stmt.reset();
        if (params !== undefined) {
          stmt.bind(normalizeParams(params));
        }
        while (stmt.step()) {
          // drain
        }
      },
      free: () => stmt.free(),
    };
  }

  export(): Uint8Array {
    return this.db.export();
  }

  close(): void {
    this.db.close();
  }
}

type SqlJsFactory = (config: { locateFile: () => string }) => Promise<{
  Database: new (data?: Uint8Array) => RawSqlJsDatabase;
}>;

let sqlJsPromise: Promise<{ Database: new (data?: Uint8Array) => RawSqlJsDatabase }> | null = null;

function getSqlJs() {
  if (!sqlJsPromise) {
    const factory = initSqlJs as unknown as SqlJsFactory;
    sqlJsPromise = factory({
      locateFile: () => './sql-wasm.wasm',
    });
  }
  return sqlJsPromise;
}

export async function openSqliteDatabase(_dbPath: string): Promise<CompatibleDatabase> {
  await hydrateVirtualFs();
  const SQL = await getSqlJs();
  const existing = getStoredDbBytes();
  const db = existing && existing.byteLength > 0 ? new SQL.Database(existing) : new SQL.Database();
  return new BrowserSqlJsAdapter(db);
}

export async function openSqliteFromBuffer(buffer: Uint8Array): Promise<CompatibleDatabase> {
  const SQL = await getSqlJs();
  const db = new SQL.Database(buffer);
  return new BrowserSqlJsAdapter(db);
}
