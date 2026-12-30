import { readFileSync } from "node:fs";
import { z } from "zod";

const manifest = JSON.parse(
  readFileSync(
    new URL("../curriculum/maharashtra-9.json", import.meta.url),
    "utf8",
  ),
);
export const curriculum = Object.freeze({
  board: manifest.board,
  medium: manifest.medium,
  grade: manifest.grade,
  supportedGrades: [5, 6, 7, 8, 9, 10],
  activeGrades: [9],
  languages: ["English", "Hindi", "Hinglish", "Marathi"],
});
export const languageSchema = z.enum(curriculum.languages);
export const bookDefinitions = manifest.books.map((book) => ({
  ...book,
  board: manifest.board,
  medium: manifest.medium,
  grade: manifest.grade,
  catalogYear: manifest.catalogYear,
  textLanguage: book.textLanguage || "English",
  sourceUrl: `https://ebooks.ebalbharati.in/pdfs/${book.officialId}.pdf`,
  collectionFile: `maharashtra/class-09/english/${book.file}`,
}));
export const studyContextSchema = {
  bookId: z.string().min(1),
  chapterIndex: z.number().int().min(0),
};
export const publicSource = ({ text, passages, evidence, ...source }) => source;
