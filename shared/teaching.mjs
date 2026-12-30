// Deterministic geometry: the normal is horizontal and the mirror is vertical.
export function reflectionGeometry(angle = 35) {
  const degrees = Math.max(10, Math.min(70, Number(angle) || 35));
  const radians = (degrees * Math.PI) / 180;
  const x = 360 - Math.cos(radians) * 225;
  const dy = Math.sin(radians) * 225;
  return {
    angle: degrees,
    incident: { x, y: 220 - dy },
    reflected: { x, y: 220 + dy },
    pole: { x: 360, y: 220 },
  };
}

export function paginateText(text, limit = 145) {
  const words = String(text || "")
      .split(/\s+/)
      .filter(Boolean),
    parts = [];
  let line = "";
  for (const word of words) {
    if (line && line.length + word.length + 1 > limit) {
      parts.push(line);
      line = "";
    }
    // Extremely long unbroken words still remain available in reading view.
    line += (line ? " " : "") + word;
  }
  if (line) parts.push(line);
  return parts;
}

export function sequenceFor(board, speech = "") {
  if (board?.sequence?.version === 1 && board.sequence.scenes?.length)
    return board.sequence;
  // Read old saved lessons without changing their stored content or losing text.
  const scenes = (board?.blocks || []).flatMap((b) =>
    paginateText(b.text).map((text) => ({
      title: board.title,
      narration: text,
      template: "notes",
      bullets: [text],
      focus: "all",
      interaction: null,
    })),
  );
  if (!scenes.length)
    scenes.push({
      title: board?.title || "Lesson",
      narration: speech,
      template: "notes",
      bullets: paginateText(speech).slice(0, 2),
      focus: "all",
      interaction: null,
    });
  if (
    board?.visual ||
    (board?.diagram?.kind !== "none" && board?.diagram?.kind)
  )
    scenes.unshift({
      title: board.title,
      narration: speech || board.summary,
      template: board.visual
        ? "visual"
        : board.diagram.kind === "cycle"
          ? "cycle"
          : "cartesian",
      bullets: [],
      focus: "all",
      interaction: null,
    });
  if (board?.check?.question)
    scenes.push({
      title: "Your turn",
      narration: board.check.question,
      template: "notes",
      bullets: [],
      focus: "all",
      interaction: {
        question: board.check.question,
        choices: board.check.choices,
      },
    });
  return {
    version: 0,
    concept: board?.title,
    scenes: scenes.map((s, i) => ({ ...s, id: `legacy-${i + 1}` })),
  };
}
