import { z } from "zod";

const articles = {
  ef: /^https:\/\/blog\.ethereum\.org\/(?:en\/)?\d{4}\/\d{2}\/\d{2}\/[a-z0-9_-]+$/i,
  base: /^https:\/\/www\.base\.org\/blog\/[a-z0-9_-]+$/i,
};

export const TrendNewsSchema = z
  .object({
    publisher: z.enum(["ef", "base"]),
    url: z.url(),
    title: z.string().trim().min(1).max(240),
    summary: z.string().trim().min(1).max(480),
    publishedOn: z.iso.date(),
  })
  .refine(({ publisher, url }) => articles[publisher].test(url));
export type TrendNews = z.infer<typeof TrendNewsSchema>;
