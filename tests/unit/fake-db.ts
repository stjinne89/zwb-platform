// Minimale Supabase-nabootsing in het geheugen, voor tests die meer dan één
// query per tabel doen. Kent alleen wat de geteste code gebruikt: select, eq,
// neq, gt, gte, lt, lte, in, is, like, not(col, "is" | "like", …), or (alleen
// `col.is.null`, `col.eq.x`, met `not.` ervoor), order,
// limit, range, maybeSingle, single, insert, upsert (onConflict; met `.select()`
// erachter de geschreven rijen terug, een nieuwe rij krijgt een id), update en
// delete. Een kolom mag een JSON-pad zijn (`raw->map->>summary_polyline`); `->>`
// geeft net als in Postgres tekst terug.

type Row = Record<string, unknown>;
type Filter = (row: Row) => boolean;

function compare(a: unknown, b: unknown): number {
  const na = typeof a === "number" ? a : Number.NaN;
  const nb = typeof b === "number" ? b : Number.NaN;
  if (Number.isFinite(na) && Number.isFinite(nb)) return na - nb;
  return String(a ?? "").localeCompare(String(b ?? ""));
}

/** Waarde van een kolom of JSON-pad, zoals PostgREST hem filtert. */
function field(row: Row, column: string): unknown {
  if (!column.includes("->")) return row[column];
  const parts = column.split(/->>?/);
  let value: unknown = row[parts[0]];
  for (const key of parts.slice(1)) {
    if (value == null || typeof value !== "object") return null;
    value = (value as Row)[key];
  }
  if (value == null) return null;
  if (!/->>[^>]*$/.test(column)) return value;
  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

/** Eén voorwaarde uit een PostgREST-`or`: `kolom.is.null`, `kolom.not.eq.3`. */
function orCondition(part: string): Filter {
  const [column, ...rest] = part.split(".");
  const negate = rest[0] === "not";
  const [operator, raw] = negate ? rest.slice(1) : rest;
  const value = raw === "null" ? null : raw === "true" ? true : raw === "false" ? false : raw;
  if (operator !== "is" && operator !== "eq") throw new Error(`fakeDb: or-operator ${operator}`);
  return (row) => {
    const actual = field(row, column) ?? null;
    const hit = operator === "is" ? actual === value : String(actual) === String(value);
    return negate ? !hit : hit;
  };
}

function likePattern(pattern: string): RegExp {
  const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${escaped.replace(/%/g, ".*").replace(/_/g, ".")}$`);
}

export function fakeDb(
  tables: Record<string, Row[]>,
  /** Zoals PostgREST: hooguit zoveel rijen per select (Supabase: 1000). */
  opts: { maxRows?: number } = {},
) {
  const calls: Array<{ table: string; op: string; filters: string[] }> = [];
  let inserted = 0;

  function from(table: string) {
    tables[table] ??= [];
    const filters: Filter[] = [];
    const described: string[] = [];
    let op: "select" | "update" | "delete" | "upsert" | "insert" = "select";
    let payload: Row | Row[] | null = null;
    let conflict: string[] = ["id"];
    let orderBy: { column: string; ascending: boolean; nullsFirst: boolean } | null = null;
    let limitTo: number | null = null;
    let rangeFrom: number | null = null;
    let single: "maybe" | "one" | null = null;
    let countMode = false;
    let returning = false;

    const add = (label: string, filter: Filter) => {
      described.push(label);
      filters.push(filter);
      return builder;
    };

    const run = () => {
      calls.push({ table, op, filters: described });
      const rows = tables[table];
      const matches = rows.filter((row) => filters.every((f) => f(row)));
      if (op === "delete") {
        tables[table] = rows.filter((row) => !matches.includes(row));
        return { data: null, error: null, count: matches.length };
      }
      if (op === "update") {
        for (const row of matches) Object.assign(row, payload);
        return { data: null, error: null, count: matches.length };
      }
      if (op === "upsert" || op === "insert") {
        const written: Row[] = [];
        for (const item of ([] as Row[]).concat(payload ?? [])) {
          const existing =
            op === "upsert"
              ? rows.find((row) => conflict.every((key) => row[key] === item[key]))
              : undefined;
          if (existing) {
            Object.assign(existing, item);
            written.push(existing);
          } else {
            // Met `.select()` erachter krijgt een nieuwe rij een id, zoals de
            // database die geeft.
            const row = returning && item.id == null ? { id: `${table}-${++inserted}`, ...item } : { ...item };
            rows.push(row);
            written.push(row);
          }
        }
        // Zonder `.select()` erachter geeft Supabase geen rijen terug.
        if (!returning) return { data: null, error: null };
        const copies = written.map((row) => ({ ...row }));
        return { data: single ? (copies[0] ?? null) : copies, error: null };
      }
      let data = [...matches];
      if (orderBy) {
        const { column, ascending, nullsFirst } = orderBy;
        data.sort((a, b) => {
          const va = field(a, column);
          const vb = field(b, column);
          if (va == null || vb == null) {
            if (va == null && vb == null) return 0;
            return (va == null) === nullsFirst ? -1 : 1;
          }
          return ascending ? compare(va, vb) : compare(vb, va);
        });
      }
      if (rangeFrom != null) data = data.slice(rangeFrom, rangeFrom + (limitTo ?? data.length));
      else if (limitTo != null) data = data.slice(0, limitTo);
      if (opts.maxRows != null) data = data.slice(0, opts.maxRows);
      if (single) {
        if (single === "one" && data.length !== 1) {
          return { data: null, error: { message: "not single" } };
        }
        return { data: data[0] ?? null, error: null };
      }
      return { data: data.map((row) => ({ ...row })), error: null, count: countMode ? data.length : undefined };
    };

    const builder = {
      select: (_columns?: string, opts?: { count?: string }) => {
        countMode = Boolean(opts?.count);
        if (op === "insert" || op === "upsert") returning = true;
        return builder;
      },
      eq: (column: string, value: unknown) =>
        add(`eq ${column}`, (row) => field(row, column) === value),
      neq: (column: string, value: unknown) =>
        add(`neq ${column}`, (row) => field(row, column) !== value),
      gt: (column: string, value: unknown) =>
        add(`gt ${column}`, (row) => compare(field(row, column), value) > 0),
      gte: (column: string, value: unknown) =>
        add(`gte ${column}`, (row) => compare(field(row, column), value) >= 0),
      lt: (column: string, value: unknown) =>
        add(`lt ${column}`, (row) => compare(field(row, column), value) < 0),
      lte: (column: string, value: unknown) =>
        add(`lte ${column}`, (row) => compare(field(row, column), value) <= 0),
      in: (column: string, values: unknown[]) =>
        add(`in ${column}`, (row) => values.includes(field(row, column))),
      is: (column: string, value: unknown) =>
        add(`is ${column}`, (row) => (field(row, column) ?? null) === value),
      like: (column: string, pattern: string) =>
        add(`like ${column}`, (row) => likePattern(pattern).test(String(field(row, column) ?? ""))),
      not: (column: string, operator: string, value: unknown) =>
        operator === "like"
          ? add(`not like ${column}`, (row) => !likePattern(String(value)).test(String(field(row, column) ?? "")))
          : add(`not ${column}`, (row) => (field(row, column) ?? null) !== value),
      or: (expression: string) => {
        const conditions = expression.split(",").map(orCondition);
        return add(`or ${expression}`, (row) => conditions.some((condition) => condition(row)));
      },
      order: (column: string, opts?: { ascending?: boolean; nullsFirst?: boolean }) => {
        orderBy = {
          column,
          ascending: opts?.ascending ?? true,
          nullsFirst: opts?.nullsFirst ?? false,
        };
        return builder;
      },
      limit: (n: number) => {
        limitTo = n;
        return builder;
      },
      range: (from: number, to: number) => {
        rangeFrom = from;
        limitTo = to - from + 1;
        return builder;
      },
      maybeSingle: () => {
        single = "maybe";
        return builder;
      },
      single: () => {
        single = "one";
        return builder;
      },
      update: (values: Row) => {
        op = "update";
        payload = values;
        return builder;
      },
      delete: (opts?: { count?: string }) => {
        op = "delete";
        countMode = Boolean(opts?.count);
        return builder;
      },
      insert: (values: Row | Row[]) => {
        op = "insert";
        payload = values;
        return builder;
      },
      upsert: (values: Row | Row[], opts?: { onConflict?: string }) => {
        op = "upsert";
        payload = values;
        conflict = (opts?.onConflict ?? "id").split(",").map((key) => key.trim());
        return builder;
      },
      then: (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => {
        try {
          return Promise.resolve(run()).then(resolve, reject);
        } catch (err) {
          return reject ? reject(err) : Promise.reject(err);
        }
      },
    };
    return builder;
  }

  return { from, tables, calls };
}
