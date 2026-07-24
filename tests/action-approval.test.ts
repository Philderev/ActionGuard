import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";
import { classifyRisk } from "@/lib/riskRules";

// --- lib/auth: fixed fake signed-in user for every route under test ---
vi.mock("@/lib/auth", async () => {
  const actual = await vi.importActual<typeof import("@/lib/auth")>("@/lib/auth");
  return {
    ...actual,
    requireUser: vi.fn().mockResolvedValue({ id: "user-1", email: "test@example.com" }),
    getCurrentUser: vi.fn(),
  };
});

// --- lib/googleSheets: mock the Google-calling functions, keep the pure helpers real ---
vi.mock("@/lib/googleSheets", async () => {
  const actual = await vi.importActual<typeof import("@/lib/googleSheets")>(
    "@/lib/googleSheets",
  );
  return {
    ...actual,
    getAuthorizedSheetsClient: vi.fn().mockResolvedValue({}),
    readSheetRange: vi.fn(),
    writeSheetRange: vi.fn(),
  };
});

// --- lib/supabaseServer: return an in-memory fake client ---
vi.mock("@/lib/supabaseServer", () => ({
  createSupabaseServerClient: vi.fn(),
  createSupabaseServiceRoleClient: vi.fn(),
}));

import { readSheetRange, writeSheetRange } from "@/lib/googleSheets";
import { createSupabaseServerClient } from "@/lib/supabaseServer";

// --- Minimal in-memory fake Supabase client, supporting only the
// from().select/insert/update/upsert/delete().eq().single()/maybeSingle()
// chains exercised by the routes under test. ---
type Row = Record<string, unknown>;

class FakeQueryBuilder {
  private filters: Array<[string, unknown]> = [];
  private pendingInsert?: Row | Row[];
  private pendingUpdate?: Row;
  private pendingUpsert?: { row: Row; onConflict?: string };
  private isDelete = false;

  constructor(
    private table: string,
    private db: Map<string, Row[]>,
  ) {}

  select() {
    return this;
  }
  order() {
    return this;
  }
  eq(column: string, value: unknown) {
    this.filters.push([column, value]);
    return this;
  }
  insert(row: Row | Row[]) {
    this.pendingInsert = row;
    return this;
  }
  update(patch: Row) {
    this.pendingUpdate = patch;
    return this;
  }
  upsert(row: Row, opts?: { onConflict?: string }) {
    this.pendingUpsert = { row, onConflict: opts?.onConflict };
    return this;
  }
  delete() {
    this.isDelete = true;
    return this;
  }

  private rows() {
    if (!this.db.has(this.table)) this.db.set(this.table, []);
    return this.db.get(this.table)!;
  }

  private matches(row: Row) {
    return this.filters.every(([col, val]) => row[col] === val);
  }

  private execute(): { data: unknown; error: null } {
    const rows = this.rows();

    if (this.pendingInsert) {
      const toInsert = Array.isArray(this.pendingInsert) ? this.pendingInsert : [this.pendingInsert];
      const inserted = toInsert.map((r) => ({ id: r.id ?? crypto.randomUUID(), ...r }));
      rows.push(...inserted);
      return { data: inserted, error: null };
    }

    if (this.pendingUpdate) {
      const updated: Row[] = [];
      for (const row of rows) {
        if (this.matches(row)) {
          Object.assign(row, this.pendingUpdate);
          updated.push(row);
        }
      }
      return { data: updated, error: null };
    }

    if (this.pendingUpsert) {
      const { row, onConflict } = this.pendingUpsert;
      const conflictCols = onConflict ? onConflict.split(",") : ["id"];
      const existing = rows.find((r) => conflictCols.every((c) => r[c] === row[c]));
      if (existing) {
        Object.assign(existing, row);
        return { data: [existing], error: null };
      }
      const inserted = { id: row.id ?? crypto.randomUUID(), ...row };
      rows.push(inserted);
      return { data: [inserted], error: null };
    }

    if (this.isDelete) {
      this.db.set(this.table, rows.filter((r) => !this.matches(r)));
      return { data: null, error: null };
    }

    return { data: rows.filter((r) => this.matches(r)), error: null };
  }

  async maybeSingle() {
    const { data, error } = this.execute();
    const arr = Array.isArray(data) ? data : data ? [data] : [];
    return { data: arr[0] ?? null, error };
  }

  async single() {
    const { data, error } = this.execute();
    const arr = Array.isArray(data) ? data : data ? [data] : [];
    if (arr.length === 0) return { data: null, error: { message: "No rows found" } };
    return { data: arr[0], error };
  }

  then<T>(resolve: (value: { data: unknown; error: null }) => T, reject: (reason: unknown) => T) {
    return Promise.resolve(this.execute()).then(resolve, reject);
  }
}

function createFakeSupabaseClient(seed: Record<string, Row[]> = {}) {
  const db = new Map<string, Row[]>(Object.entries(seed));
  return {
    db,
    from(table: string) {
      return new FakeQueryBuilder(table, db);
    },
  };
}

function jsonRequest(url: string, body?: unknown) {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.mocked(readSheetRange).mockReset();
  vi.mocked(writeSheetRange).mockReset();
});

describe("classifyRisk", () => {
  it("is low for a small, unremarkable range", () => {
    expect(classifyRisk({ range: "Sheet1!A1:A2", values: [["x"], ["y"]] })).toBe("low");
  });

  it("is exactly at the 100-cell boundary: not high at 100 cells", () => {
    const values = Array.from({ length: 20 }, () => Array(5).fill("v")); // 20 rows x 5 cols = 100 cells
    expect(classifyRisk({ range: "Sheet1!A1:E20", values })).toBe("low");
  });

  it("is high just above the 100-cell boundary (101+ cells), even without rows > 25", () => {
    const values = Array.from({ length: 20 }, () => Array(6).fill("v")); // 20 rows x 6 cols = 120 cells
    expect(classifyRisk({ range: "Sheet1!A1:F20", values })).toBe("high");
  });

  it("is exactly at the 25-row boundary: not medium at 25 rows", () => {
    const values = Array.from({ length: 25 }, () => ["v"]);
    expect(classifyRisk({ range: "Sheet1!A1:A25", values })).toBe("low");
  });

  it("is medium just above the 25-row boundary (26+ rows)", () => {
    const values = Array.from({ length: 26 }, () => ["v"]);
    expect(classifyRisk({ range: "Sheet1!A1:A26", values })).toBe("medium");
  });

  it("is high when the range contains 'price', case-insensitively", () => {
    expect(classifyRisk({ range: "Products!PRICE1:PRICE2", values: [["10"]] })).toBe("high");
  });

  it("is medium when the range contains 'status'", () => {
    expect(classifyRisk({ range: "Customers!Status1:Status2", values: [["Inactive"]] })).toBe(
      "medium",
    );
  });

  it("row-count rule takes precedence over the 'price' keyword rule", () => {
    const values = Array.from({ length: 26 }, () => ["v"]); // >25 rows, small cell count
    expect(classifyRisk({ range: "PriceSheet!A1:A26", values })).toBe("medium");
  });

  it("cell-count rule takes precedence over the 'status' keyword rule", () => {
    const values = Array.from({ length: 10 }, () => Array(11).fill("v")); // 110 cells, 10 rows
    expect(classifyRisk({ range: "StatusSheet!A1:K10", values })).toBe("high");
  });
});

describe("POST /api/actions", () => {
  it("creates a pending action with a snapshot and returns an approval URL", async () => {
    const { POST } = await import("@/app/api/actions/route");
    const connectionId = "550e8400-e29b-41d4-a716-446655440000";
    const fakeClient = createFakeSupabaseClient({
      connections: [{ id: connectionId, user_id: "user-1", provider: "google_sheets" }],
    });
    vi.mocked(createSupabaseServerClient).mockResolvedValue(fakeClient as never);
    vi.mocked(readSheetRange).mockResolvedValue([["Active"], ["Active"]]);

    const request = new NextRequest("http://localhost:3000/api/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        connectionId,
        operation: "update_values",
        spreadsheetId: "sheet-1",
        range: "Customers!C2:C3",
        values: [["Inactive"], ["Inactive"]],
        reason: "No response after 90 days",
      }),
    });

    const response = await POST(request);
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.status).toBe("pending");
    expect(body.riskLevel).toBe("low");
    expect(body.approvalUrl).toBe(`http://localhost:3000/actions/${body.actionId}`);
  });

  it("rejects an invalid body with 400", async () => {
    const { POST } = await import("@/app/api/actions/route");
    const fakeClient = createFakeSupabaseClient();
    vi.mocked(createSupabaseServerClient).mockResolvedValue(fakeClient as never);

    const request = new NextRequest("http://localhost:3000/api/actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ operation: "update_values" }), // missing required fields
    });

    const response = await POST(request);
    expect(response.status).toBe(400);
  });
});

describe("POST /api/actions/[id]/approve", () => {
  function seedPendingAction() {
    return createFakeSupabaseClient({
      actions: [
        {
          id: "action-1",
          connection_id: "conn-1",
          spreadsheet_id: "sheet-1",
          sheet_range: "A1:A2",
          status: "pending",
        },
      ],
      snapshots: [
        {
          id: "snap-1",
          action_id: "action-1",
          original_values: [["Active"], ["Active"]],
          proposed_values: [["Inactive"], ["Inactive"]],
        },
      ],
    });
  }

  it("executes the write and marks the action executed when values have not drifted", async () => {
    const { POST } = await import("@/app/api/actions/[id]/approve/route");
    const fakeClient = seedPendingAction();
    vi.mocked(createSupabaseServerClient).mockResolvedValue(fakeClient as never);
    vi.mocked(readSheetRange).mockResolvedValue([["Active"], ["Active"]]); // matches original_values
    vi.mocked(writeSheetRange).mockResolvedValue(undefined);

    const response = await POST(new Request("http://localhost/x"), {
      params: Promise.resolve({ id: "action-1" }),
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.status).toBe("executed");
    expect(writeSheetRange).toHaveBeenCalledWith(
      expect.anything(),
      "sheet-1",
      "A1:A2",
      [["Inactive"], ["Inactive"]],
    );
    expect(fakeClient.db.get("actions")?.[0].status).toBe("executed");
  });

  it("returns 409 review_required and does not write when the sheet has drifted", async () => {
    const { POST } = await import("@/app/api/actions/[id]/approve/route");
    const fakeClient = seedPendingAction();
    vi.mocked(createSupabaseServerClient).mockResolvedValue(fakeClient as never);
    vi.mocked(readSheetRange).mockResolvedValue([["Changed"], ["Active"]]); // drifted from original_values

    const response = await POST(new Request("http://localhost/x"), {
      params: Promise.resolve({ id: "action-1" }),
    });
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.status).toBe("review_required");
    expect(writeSheetRange).not.toHaveBeenCalled();
    expect(fakeClient.db.get("actions")?.[0].status).toBe("pending");
  });
});

describe("POST /api/actions/[id]/reject", () => {
  it("marks a pending action rejected", async () => {
    const { POST } = await import("@/app/api/actions/[id]/reject/route");
    const fakeClient = createFakeSupabaseClient({
      actions: [{ id: "action-1", status: "pending" }],
    });
    vi.mocked(createSupabaseServerClient).mockResolvedValue(fakeClient as never);

    const response = await POST(jsonRequest("http://localhost/x", { reason: "not needed" }), {
      params: Promise.resolve({ id: "action-1" }),
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.status).toBe("rejected");
    expect(fakeClient.db.get("actions")?.[0].status).toBe("rejected");
  });
});

describe("POST /api/actions/[id]/rollback", () => {
  function seedExecutedAction() {
    return createFakeSupabaseClient({
      actions: [
        {
          id: "action-1",
          connection_id: "conn-1",
          spreadsheet_id: "sheet-1",
          sheet_range: "A1:A2",
          status: "executed",
        },
      ],
      snapshots: [
        {
          id: "snap-1",
          action_id: "action-1",
          original_values: [["Active"], ["Active"]],
          proposed_values: [["Inactive"], ["Inactive"]],
        },
      ],
    });
  }

  it("with confirm:false, always returns 409 confirmation_required and does not write", async () => {
    const { POST } = await import("@/app/api/actions/[id]/rollback/route");
    const fakeClient = seedExecutedAction();
    vi.mocked(createSupabaseServerClient).mockResolvedValue(fakeClient as never);
    vi.mocked(readSheetRange).mockResolvedValue([["Inactive"], ["Inactive"]]); // matches proposed, no drift

    const response = await POST(jsonRequest("http://localhost/x", { confirm: false }), {
      params: Promise.resolve({ id: "action-1" }),
    });
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.status).toBe("confirmation_required");
    expect(body.driftDetected).toBe(false);
    expect(writeSheetRange).not.toHaveBeenCalled();
  });

  it("with confirm:true, writes the original values back and marks rolled_back", async () => {
    const { POST } = await import("@/app/api/actions/[id]/rollback/route");
    const fakeClient = seedExecutedAction();
    vi.mocked(createSupabaseServerClient).mockResolvedValue(fakeClient as never);
    vi.mocked(readSheetRange).mockResolvedValue([["Inactive"], ["Inactive"]]);
    vi.mocked(writeSheetRange).mockResolvedValue(undefined);

    const response = await POST(jsonRequest("http://localhost/x", { confirm: true }), {
      params: Promise.resolve({ id: "action-1" }),
    });
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.status).toBe("rolled_back");
    expect(writeSheetRange).toHaveBeenCalledWith(
      expect.anything(),
      "sheet-1",
      "A1:A2",
      [["Active"], ["Active"]],
    );
    expect(fakeClient.db.get("actions")?.[0].status).toBe("rolled_back");
  });
});
