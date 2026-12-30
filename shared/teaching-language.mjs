// The curriculum medium and the language used to explain a subject are distinct.
export function defaultTeachingLanguage(subject) {
  if (subject === "Hindi") return "Hindi";
  if (subject === "Marathi") return "Marathi";
  return "English";
}

export function teachingLanguageInstructions(language) {
  const style = {
    Hindi:
      "Use natural conversational Hindi in Devanagari for narration and explanations.",
    Marathi:
      "Use natural conversational Marathi in Devanagari for narration and explanations.",
    Hinglish:
      "Use conversational Hindi naturally mixed with English subject terms for narration and explanations.",
    English:
      "Use natural conversational English for narration and explanations.",
  }[language];
  return `The selected explanation language is ${language}. ${style} English-medium describes the curriculum, not the spoken teaching language. Retain necessary subject terms, names and formulas, explaining their meaning in the selected language.`;
}
