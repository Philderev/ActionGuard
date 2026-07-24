import type { CellValue } from "@/lib/googleSheets";

interface ActionDiffTableProps {
  range: string;
  originalValues: CellValue[][];
  proposedValues: CellValue[][];
}

function cellAt(values: CellValue[][], r: number, c: number): string {
  const value = values[r]?.[c];
  return value === undefined || value === null ? "" : String(value);
}

export function ActionDiffTable({ range, originalValues, proposedValues }: ActionDiffTableProps) {
  const rowCount = Math.max(originalValues.length, proposedValues.length);
  const colCount = Math.max(
    originalValues.reduce((max, row) => Math.max(max, row.length), 0),
    proposedValues.reduce((max, row) => Math.max(max, row.length), 0),
  );
  const rows = Array.from({ length: rowCount }, (_, r) => r);
  const cols = Array.from({ length: colCount }, (_, c) => c);

  return (
    <div className="overflow-x-auto">
      <p className="mb-2 text-sm text-gray-500 dark:text-gray-400">
        Range: <span className="font-mono">{range}</span>
      </p>
      <table className="min-w-full border-collapse text-sm">
        <thead>
          <tr>
            <th className="border-b border-gray-200 px-3 py-2 text-left font-medium text-gray-500 dark:border-gray-700 dark:text-gray-400">
              Cell
            </th>
            <th className="border-b border-gray-200 px-3 py-2 text-left font-medium text-gray-500 dark:border-gray-700 dark:text-gray-400">
              Original
            </th>
            <th className="border-b border-gray-200 px-3 py-2 text-left font-medium text-gray-500 dark:border-gray-700 dark:text-gray-400">
              Proposed
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) =>
            cols.map((c) => {
              const original = cellAt(originalValues, r, c);
              const proposed = cellAt(proposedValues, r, c);
              const changed = original !== proposed;
              return (
                <tr key={`${r}-${c}`} className={changed ? "bg-amber-50 dark:bg-amber-950/30" : ""}>
                  <td className="border-b border-gray-100 px-3 py-1.5 font-mono text-gray-400 dark:border-gray-800">
                    R{r + 1}C{c + 1}
                  </td>
                  <td className="border-b border-gray-100 px-3 py-1.5 dark:border-gray-800">
                    {original || <span className="text-gray-400">(blank)</span>}
                  </td>
                  <td
                    className={`border-b border-gray-100 px-3 py-1.5 dark:border-gray-800 ${
                      changed ? "font-semibold text-amber-900 dark:text-amber-200" : ""
                    }`}
                  >
                    {proposed || <span className="text-gray-400">(blank)</span>}
                  </td>
                </tr>
              );
            }),
          )}
        </tbody>
      </table>
    </div>
  );
}
