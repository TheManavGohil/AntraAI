import { z } from "zod";
import { visualKinds } from "../shared/visual-catalog.mjs";
export const VisualSpec = z.object({
  kind: z.enum(visualKinds),
  title: z.string().max(100),
  description: z.string().max(350),
  items: z.array(z.string().max(180)).max(6),
  points: z
    .array(
      z.object({
        x: z.number().min(-10).max(10),
        y: z.number().min(-10).max(10),
        label: z.string().max(24),
      }),
    )
    .max(8),
  assetId: z.string().max(100).nullable(),
  illustration: z.enum([
    "landscape",
    "river",
    "classroom",
    "home",
    "tree",
    "none",
  ]),
});
