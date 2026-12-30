// Literature lessons discuss meaning in original words, rather than recording
// extended source passages. Names, titles and short academic terms remain usable.
export function assertOriginalNarration(draft, source) {
  if (!/^(Hindi|Marathi|English)$/.test(source.subject)) return;
  if (
    !/poem|poet|song|hymn|कविता|कवी|कवि|गीत|काव्य|पद्य/i.test(
      `${source.chapter || ""} ${source.text}`,
    )
  )
    return;
  const words = (s) =>
    s
      .normalize("NFKC")
      .toLowerCase()
      .match(/[\p{L}\p{M}\p{N}]+/gu) || [];
  const original = words(source.text).join(" ");
  for (const scene of draft.scenes || []) {
    const parts = [
      scene.narration,
      ...(scene.bullets || []),
      ...(scene.visualSpec?.items || []),
    ];
    for (const part of parts) {
      const tokens = words(part);
      for (let i = 0; i + 8 <= tokens.length; i++) {
        if (original.includes(tokens.slice(i, i + 8).join(" ")))
          throw new Error(
            "Literary explanations must paraphrase extended source wording; explain meaning without reciting verses.",
          );
      }
    }
  }
}
