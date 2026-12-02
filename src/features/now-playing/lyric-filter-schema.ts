import { z } from "zod";

export const lyricFilterSchema = z.object({
  keywords: z.string(),
  regex: z.string(),
  filterOfficial: z.boolean(),
  filterTtml: z.boolean(),
});
