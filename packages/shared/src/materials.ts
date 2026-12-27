import { z } from "zod";

export const MaterialSchema = z
  .object({
    kind: z.enum(["code", "presentation", "docs"]),
    url: z.union([z.url({ protocol: /^https$/ }), z.literal("")]),
    revision: z
      .string()
      .regex(/^[0-9a-f]{40}$/)
      .nullable(),
    locator: z.string().max(300),
    feature: z.enum([
      "sdk_call",
      "contract_call",
      "test_assertion",
      "setup",
      "run_command",
      "architecture",
      "limitations",
      "problem",
      "demo",
      "results",
      "",
    ]),
    status: z.enum(["verified", "missing", "unrelated", "unavailable", "no_match", "no_captions"]),
  })
  .refine((row) =>
    row.status === "verified" ? !!(row.url && row.feature && row.locator) : !row.feature,
  );

export type Material = z.infer<typeof MaterialSchema>;
