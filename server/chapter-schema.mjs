import { z } from "zod";
import { Scene } from "./teaching-sequence.mjs";
import { validateGeometry } from "../shared/visual-catalog.mjs";
import { validateNumericSteps } from "../shared/numeric-steps.mjs";

import { VisualSpec } from "./visual-schema.mjs";
export { VisualSpec } from "./visual-schema.mjs";
export const ChapterScene = Scene.extend({
  narration: z.string().min(40).max(1300),
  purpose: z.enum(["introduce", "explain", "example", "practice", "recap"]),
  template: z.literal("catalog"),
  visualSpec: VisualSpec,
  sourcePages: z.array(z.number().int().positive()).min(1).max(4),
  interaction: z.null(),
});
export const TopicDraft = z.object({
  title: z.string().min(2).max(120),
  summary: z.string().min(20).max(500),
  coveredObjectives: z.array(z.string().min(3).max(250)).min(1).max(12),
  scenes: z.array(ChapterScene).min(5).max(14),
});
export const Outline = z.object({
  title: z.string().min(2).max(160),
  introduction: z.string().min(20).max(800),
  topics: z
    .array(
      z.object({
        title: z.string().min(2).max(120),
        objectives: z.array(z.string().min(3).max(250)).min(1).max(8),
        pages: z.array(z.number().int().positive()).min(1).max(4),
        contentType: z.enum([
          "concept",
          "worked-examples",
          "literature",
          "grammar",
          "practice",
          "recap",
        ]),
      }),
    )
    .min(1)
    .max(60),
});
export function validateOutline(raw, inventory) {
  const draft = Outline.parse(raw);
  const pages = new Set(inventory.passages.map((p) => p.page));
  const used = new Set();
  let previous = -1;
  for (const t of draft.topics) {
    if (
      new Set(t.pages).size !== t.pages.length ||
      t.pages.some((p) => !pages.has(p))
    )
      throw new Error("Chapter outline references an unavailable page.");
    const start = Math.min(...t.pages);
    if (start < previous)
      throw new Error("Chapter topics must follow textbook order.");
    previous = start;
    t.pages.forEach((p) => used.add(p));
  }
  const missing = [...pages].filter((p) => !used.has(p));
  if (missing.length)
    throw new Error(`Chapter outline omitted PDF pages ${missing.join(", ")}.`);
  return draft;
}
export function validateTopic(raw, topic, assets = []) {
  const draft = TopicDraft.parse(raw);
  validateNumericSteps(draft.scenes);
  if (topic.objectives.some((o) => !draft.coveredObjectives.includes(o)))
    throw new Error("A subtopic objective has no teaching coverage.");
  if (
    draft.scenes.filter((s) => s.purpose === "explain").length < 2 ||
    !draft.scenes.some((s) => s.purpose === "example") ||
    !draft.scenes.some((s) => s.purpose === "recap")
  )
    throw new Error(
      "A subtopic needs developed explanations, an example/interpretation and a recap.",
    );
  if (draft.scenes.filter((s) => !s.interaction).length < 4)
    throw new Error("Teach before asking questions.");
  const used = new Set();
  draft.scenes.forEach((s) => {
    if (s.sourcePages.some((p) => !topic.pages.includes(p)))
      throw new Error("Scene evidence is outside its subtopic.");
    s.sourcePages.forEach((p) => used.add(p));
    if (s.interaction && s.interaction.answer >= s.interaction.choices.length)
      throw new Error("Invalid practice answer.");
    const v = s.visualSpec;
    if (v.kind === "geometry") validateGeometry(v);
    if (["portrait", "textbook"].includes(v.kind)) {
      const asset = assets.find(
        (a) => a.id === v.assetId && a.reviewed && a.kind === v.kind,
      );
      if (!asset) {
        v.kind = "none";
        v.assetId = null;
      }
    } else v.assetId = null;
  });
  if (topic.pages.some((p) => !used.has(p)))
    throw new Error("A subtopic page has no scene coverage.");
  return draft;
}
