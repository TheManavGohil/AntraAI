// Requests to change the explanation's form still refer to the active concept.
export function teachingIntent(message, history = []) {
  const retry =
    /^\s*(try\s+again|again|repeat(?:\s+that)?|फिर से|पुन्हा)\s*[.!?]*$/iu.test(
      message,
    );
  const previousQuestion = retry
    ? [...history].reverse().find((t) => t.role === "user")?.content || ""
    : "";
  const text = `${previousQuestion} ${message}`;
  const visuals =
    /\b(images?|diagrams?|visuals?|visually|pictures?|illustrations?|sketch(?:es)?|draw(?:ing)?)\b|चित्र|आकृती|आकृति|रेखाचित्र/iu.test(
      text,
    );
  const examples =
    /\b(examples?|real[ -]?world|everyday|daily[ -]life|analogy|analogies)\b|उदाहरण|मिसाल/iu.test(
      text,
    );
  const simplify =
    /\b(simpl(?:e|er|ify)|understand\s+better|confus\w*|definitions?|theoretical|again|that|it)\b|समझ|समज/iu.test(
      text,
    );
  return {
    visuals,
    examples,
    followup: retry || visuals || examples || simplify,
  };
}

export function latestTeachingFocus(turns) {
  for (const turn of [...turns].reverse()) {
    const board =
      typeof turn.board === "string" ? JSON.parse(turn.board) : turn.board;
    if (
      turn.role !== "assistant" ||
      !board ||
      board.supported === false ||
      !board.citations?.length
    )
      continue;
    return {
      title: board.title,
      summary: board.summary,
      pageNumbers: [...new Set(board.citations.map((c) => c.page))],
    };
  }
  return null;
}
