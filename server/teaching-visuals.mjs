import { z } from "zod";

const coordinate = z.number().min(8).max(92);
export const TeachingVisual = z.object({
  title: z.string().min(1).max(100),
  description: z.string().min(1).max(400),
  objects: z
    .array(
      z.object({
        kind: z.enum([
          "box",
          "circle",
          "person",
          "plane-mirror",
          "concave-mirror",
          "convex-mirror",
        ]),
        x: z.number().min(20).max(80),
        y: z.number().min(20).max(80),
        width: z.number().min(10).max(32),
        height: z.number().min(10).max(25),
        label: z.string().max(80),
      }),
    )
    .max(8),
  arrows: z
    .array(
      z.object({
        x1: coordinate,
        y1: coordinate,
        x2: coordinate,
        y2: coordinate,
        label: z.string().max(80),
      }),
    )
    .max(8),
});

export function textbookVisuals(source, citations) {
  return [...new Set(citations.map((c) => c.page))].slice(0, 2).map((page) => ({
    page,
    printedPage:
      source.passages.find((p) => p.page === page)?.printedPage ?? null,
    title: source.title,
    imageUrl: `/api/books/${encodeURIComponent(source.bookId)}/chapters/${source.chapterIndex}/pages/${page}/image?revision=${source.revision}`,
    documentUrl: `${source.documentUrl}#page=${page}`,
  }));
}
