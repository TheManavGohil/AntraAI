export const emptyVisual = {
  kind: "none",
  title: "",
  description: "",
  items: [],
  points: [],
  assetId: null,
  illustration: "none",
};
export function chapterDraft(topic, kind = "flow") {
  return {
    title: topic.title,
    summary: "Understand the concept with reasoning and worked examples.",
    coveredObjectives: topic.objectives,
    scenes: [
      "introduce",
      "explain",
      "explain",
      "example",
      "recap",
      "practice",
    ].map((purpose, i) => ({
      title: [
        "Start with the idea",
        "Understand the relationship",
        "Work through the reasoning",
        "A complete example",
        "Bring it together",
        "Check understanding",
      ][i],
      purpose,
      narration:
        "We can understand this concept by working through its parts. Follow the board as each step develops the idea and connects it to the previous step.",
      template: "catalog",
      bullets: [
        "Connect the idea to the example.",
        "Explain each step before continuing.",
      ],
      focus: "all",
      sourcePages: topic.pages,
      visualSpec: {
        ...emptyVisual,
        kind,
        title: "Follow the reasoning",
        description: "A schematic of the supported steps.",
        items: [
          "Observe the situation",
          "Explain the relationship",
          "Apply the idea",
        ],
      },
      interaction: null,
    })),
  };
}
