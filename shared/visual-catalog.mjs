// The model selects a representation; the application owns rendering and layout.
export const visualKinds = [
  "none",
  "equations",
  "flow",
  "comparison",
  "timeline",
  "vocabulary",
  "story",
  "geometry",
  "plot",
  "illustration",
  "portrait",
  "textbook",
];
export const visualCatalog = [
  {
    subjects: ["Hindi", "Marathi", "English"],
    context: "writer introduction",
    kinds: ["portrait", "none"],
    guidance:
      "An approved identified portrait, otherwise a name card; biography only from this textbook.",
  },
  {
    subjects: ["Hindi", "Marathi", "English"],
    context: "poem, prose, drama",
    kinds: ["illustration", "story", "vocabulary", "comparison", "none"],
    guidance:
      "Meaning, imagery, characters and vocabulary; do not force scientific diagrams. Explain in original words, not extended recitation.",
  },
  {
    subjects: ["Hindi", "Marathi", "English"],
    context: "grammar and writing",
    kinds: ["vocabulary", "comparison", "flow", "none"],
    guidance:
      "Annotated original examples, sentence transformations and writing structure. Preserve the source language/script.",
  },
  {
    subjects: ["Mathematics"],
    context: "algebra, arithmetic",
    kinds: ["equations", "plot", "comparison", "flow"],
    guidance:
      "Reveal worked solution steps and their reasons; explain conditions, symbols and units.",
  },
  {
    subjects: ["Mathematics"],
    context: "geometry",
    kinds: ["geometry", "equations", "plot"],
    guidance:
      "Use constrained geometry for a genuine construction, or a reviewed textbook figure. No invented measurements.",
  },
  {
    subjects: ["Science"],
    context: "structures, processes, physical relationships",
    kinds: [
      "flow",
      "geometry",
      "plot",
      "equations",
      "comparison",
      "textbook",
      "illustration",
    ],
    guidance:
      "Use precise supported diagrams or reviewed figures. Classification/process flows are useful; generic triangles do not represent apparatus or biological structures.",
  },
  {
    subjects: ["History", "Political Science", "Geography", "Social Science"],
    context: "events, institutions, places",
    kinds: ["timeline", "flow", "comparison", "plot", "textbook", "portrait"],
    guidance:
      "Supported dates, relationships, maps and data. Geographic maps require reviewed assets; never invent boundaries.",
  },
  {
    subjects: ["Water Security", "Defence Studies", "Self Development"],
    context: "systems, roles, scenarios, art",
    kinds: ["flow", "story", "comparison", "illustration", "textbook", "none"],
    guidance:
      "Show the relevant process, role, artwork or reflective scenario; no personality assessment.",
  },
];
export const visualPolicy = JSON.stringify(visualCatalog);
export function visualObjectIds(visual) {
  return [
    ...(visual?.items || []).map((_, i) => `visual-item-${i}`),
    ...(visual?.points || []).map((_, i) => `visual-point-${i}`),
  ];
}

export function validateGeometry(visual) {
  if (visual.kind !== "geometry") return;
  const points = visual.points;
  if (
    points.length < 2 ||
    new Set(points.map((p) => p.label)).size !== points.length
  )
    throw new Error("Geometry needs distinct labeled points.");
  for (const [i, p] of points.entries()) {
    if (
      points.slice(i + 1).some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 0.01)
    )
      throw new Error("Geometry points overlap.");
  }
  if (points.length >= 3 && visual.items.includes("triangle")) {
    const [a, b, c] = points;
    if (Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) < 0.01)
      throw new Error("Triangle vertices must not be collinear.");
  }
}
