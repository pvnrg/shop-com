import { z } from "zod";

// Plain YYYY-MM-DD strings straight from <input type="date"> — parsed into
// actual Date ranges in the action itself, since that's also where "end of
// day" for `to` gets applied.
export const reportRangeSchema = z
  .object({
    from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid start date"),
    to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid end date"),
  })
  .refine((data) => data.from <= data.to, { message: "Start date must be on or before the end date", path: ["to"] });

export type ReportRangeInput = z.infer<typeof reportRangeSchema>;
