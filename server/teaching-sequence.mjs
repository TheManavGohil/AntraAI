import { z } from "zod";
import { VisualSpec } from "./visual-schema.mjs";
import { visualObjectIds } from "../shared/visual-catalog.mjs";

export const Scene = z.object({
  title: z.string().min(1).max(90),
  narration: z.string().min(1).max(650),
  template: z.enum([
    "notes",
    "cartesian",
    "cycle",
    "visual",
    "mirror-signs",
    "plane-reflection",
    "mirror-comparison",
    "everyday-mirror",
    "catalog",
  ]),
  bullets: z.array(z.string().min(1).max(150)).max(3),
  focus: z.enum(["all", "axis", "object", "signs", "rays"]),
  interaction: z
    .object({
      question: z.string().min(1).max(240),
      choices: z.array(z.string().min(1).max(120)).min(2).max(4),
      answer: z.number().int().min(0).max(3),
      hint: z.string().max(240),
      explanation: z.string().min(1).max(400),
    })
    .nullable(),
});

export const sceneInstructions = `Return 1–4 scenes answering the current doubt, or [] for an unsupported answer. Each scene has clear narration, up to 3 concise board bullets, focus=all and a relevant template. Match the student's explanation language and preserve natural subject terminology/script. Include necessary intermediate reasoning and an original example when useful. Interaction is nullable: a direct doubt does NOT require a quiz. The speech field joins scene narration. Available legacy templates: notes, cartesian (only with board.diagram coordinates), cycle (only with matching labels), visual (only with board.visual), mirror-signs, plane-reflection, mirror-comparison, everyday-mirror. Use mirror templates ONLY for source-supported mirror concepts. Otherwise select notes and supply teachingVisual for catalog rendering. Do not describe unseen textbook figures. All narration, visual labels, hints and answers must be source-supported.`;

export function compileSequence(answer, source) {
  const { board } = answer;
  if (!answer.scenes?.length || board.supported === false) {
    delete answer.scenes;
    return answer;
  }
  let planned = answer.scenes;
  if (planned.length === 1 && planned[0].interaction) {
    const first = planned[0];
    planned = [
      { ...first, interaction: null },
      {
        ...first,
        title: "Your turn",
        narration: first.interaction.question,
        bullets: [],
        interaction: first.interaction,
      },
    ];
  }
  const scenes = planned.map((raw, i) => {
    const scene = {
      ...Scene.parse(raw),
      ...(raw.visualSpec
        ? {
            visualSpec: {
              ...VisualSpec.parse(raw.visualSpec),
              ...(raw.visualSpec.asset ? { asset: raw.visualSpec.asset } : {}),
            },
          }
        : {}),
    };
    if (
      scene.interaction &&
      scene.interaction.answer >= scene.interaction.choices.length
    )
      throw new Error("Invalid scene answer.");
    if (scene.template === "cartesian" && board.diagram?.kind !== "cartesian")
      scene.template = "notes";
    if (scene.template === "cycle" && board.diagram?.kind !== "cycle")
      scene.template = "notes";
    if (source) {
      const text = source.text.replace(/\s+/g, " ").toLowerCase();
      const supported = {
        "mirror-signs": /sign convention/.test(text),
        "plane-reflection": /angle of (incidence|reflection)/.test(text),
        "mirror-comparison": /concave/.test(text) && /convex/.test(text),
        "everyday-mirror": /plane mirror/.test(text),
      };
      if (supported[scene.template] === false) scene.template = "notes";
    }
    if (scene.template === "visual" && !board.visual) scene.template = "notes";
    if (scene.template === "catalog" && !scene.visualSpec)
      scene.template = "notes";
    return {
      ...scene,
      id: `scene-${i + 1}`,
      objectIds:
        {
          "mirror-signs": ["axis", "mirror", "pole", "object", "signs"],
          "plane-reflection": ["axis", "mirror", "rays"],
          cartesian: ["axis"],
        }[scene.template] ||
        (scene.template === "catalog" ? visualObjectIds(scene.visualSpec) : []),
    };
  });
  board.sequence = { version: 1, concept: board.title, scenes };
  answer.speech = scenes.map((s) => s.narration).join(" ");
  delete answer.scenes;
  return answer;
}

// Grading data stays in SQLite, including the old check copied into the snapshot.
export function publicBoard(board) {
  if (!board?.sequence) return board;
  const result = structuredClone(board);
  if (result.check) {
    delete result.check.answer;
    delete result.check.explanation;
  }
  for (const scene of result.sequence.scenes)
    if (scene.interaction) {
      delete scene.interaction.answer;
      delete scene.interaction.hint;
      delete scene.interaction.explanation;
    }
  return result;
}
