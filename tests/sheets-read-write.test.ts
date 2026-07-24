import { describe, it, expect, vi } from "vitest";
import type { sheets_v4 } from "googleapis";
import {
  readSheetRange,
  writeSheetRange,
  normalizeValues,
  valuesEqual,
} from "@/lib/googleSheets";

function createFakeSheetsClient(overrides: {
  get?: (...args: unknown[]) => unknown;
  update?: (...args: unknown[]) => unknown;
}): sheets_v4.Sheets {
  return {
    spreadsheets: {
      values: {
        get: overrides.get ?? vi.fn(),
        update: overrides.update ?? vi.fn(),
      },
    },
  } as unknown as sheets_v4.Sheets;
}

describe("readSheetRange", () => {
  it("returns values from the API response", async () => {
    const get = vi.fn().mockResolvedValue({
      data: { values: [["a", "b"], ["c", "d"]] },
    });
    const client = createFakeSheetsClient({ get });

    const result = await readSheetRange(client, "sheet123", "A1:B2");

    expect(get).toHaveBeenCalledWith({ spreadsheetId: "sheet123", range: "A1:B2" });
    expect(result).toEqual([["a", "b"], ["c", "d"]]);
  });

  it("returns an empty array when the API returns no values", async () => {
    const get = vi.fn().mockResolvedValue({ data: {} });
    const client = createFakeSheetsClient({ get });

    const result = await readSheetRange(client, "sheet123", "A1:B2");

    expect(result).toEqual([]);
  });

  it("wraps and rethrows API errors with context (e.g. insufficient scope)", async () => {
    const get = vi.fn().mockRejectedValue(new Error("insufficient authentication scopes"));
    const client = createFakeSheetsClient({ get });

    await expect(readSheetRange(client, "sheet123", "A1:B2")).rejects.toThrow(
      /Failed to read range "A1:B2"/,
    );
  });
});

describe("writeSheetRange", () => {
  it("calls update with RAW input option and the given values", async () => {
    const update = vi.fn().mockResolvedValue({});
    const client = createFakeSheetsClient({ update });

    await writeSheetRange(client, "sheet123", "A1:B2", [["x", "y"]]);

    expect(update).toHaveBeenCalledWith({
      spreadsheetId: "sheet123",
      range: "A1:B2",
      valueInputOption: "RAW",
      requestBody: { values: [["x", "y"]] },
    });
  });

  it("wraps and rethrows API errors with context", async () => {
    const update = vi.fn().mockRejectedValue(new Error("permission denied"));
    const client = createFakeSheetsClient({ update });

    await expect(writeSheetRange(client, "sheet123", "A1:B2", [["x"]])).rejects.toThrow(
      /Failed to write range "A1:B2"/,
    );
  });
});

describe("normalizeValues", () => {
  it("pads missing rows and cells with empty strings", () => {
    const result = normalizeValues([["a"]], 2, 2);
    expect(result).toEqual([
      ["a", ""],
      ["", ""],
    ]);
  });
});

describe("valuesEqual", () => {
  it("treats a shorter array (Google's trailing-blank omission) as equal when padded", () => {
    const a = [["Inactive"], ["Inactive"]];
    const b = [["Inactive"], ["Inactive"], []];
    expect(valuesEqual(a, b)).toBe(true);
  });

  it("detects a real difference", () => {
    expect(valuesEqual([["Active"]], [["Inactive"]])).toBe(false);
  });

  it("treats null and empty string as equal", () => {
    expect(valuesEqual([[null]], [[""]])).toBe(true);
  });
});
