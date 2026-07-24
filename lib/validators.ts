import { z } from "zod";

const cellValueSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);

// `range` is intentionally a loose non-empty string rather than a strict A1
// regex: valid A1 notation includes quoted sheet names with spaces, single
// cells, and full-column ranges. Google's API is the source of truth for
// range validity; we surface its error if the range is malformed.
export const createActionSchema = z.object({
  connectionId: z.string().uuid(),
  operation: z.literal("update_values"),
  spreadsheetId: z.string().min(1),
  range: z.string().min(1),
  values: z.array(z.array(cellValueSchema)).min(1),
  reason: z.string().max(2000).optional(),
});
export type CreateActionInput = z.infer<typeof createActionSchema>;

export const rollbackActionSchema = z.object({
  confirm: z.boolean(),
});
export type RollbackActionInput = z.infer<typeof rollbackActionSchema>;

export const rejectActionSchema = z
  .object({
    reason: z.string().max(2000).optional(),
  })
  .optional();
export type RejectActionInput = z.infer<typeof rejectActionSchema>;
