import React from "react";
import {
  Sigma,
  Orbit,
  Globe2,
  Languages,
  BookOpen,
  ShieldCheck,
  Droplets,
  Sprout,
} from "lucide-react";
export function subjectTheme(subject = "") {
  if (subject === "Mathematics")
    return {
      icon: Sigma,
      color: "#1e3875",
      tint: "#e9edf8",
      label: "Mathematics",
    };
  if (subject === "Science")
    return { icon: Orbit, color: "#286451", tint: "#e7efe5", label: "Science" };
  if (["Social Science", "History", "Geography"].includes(subject))
    return {
      icon: Globe2,
      color: "#9b4b2b",
      tint: "#f6eadd",
      label: "Social Science",
    };
  if (subject === "Hindi")
    return { letter: "अ", color: "#9b493d", tint: "#f6e6e1", label: "Hindi" };
  if (subject === "Marathi")
    return { letter: "म", color: "#6e4a86", tint: "#eee7f4", label: "Marathi" };
  if (subject === "English")
    return {
      icon: Languages,
      color: "#55652d",
      tint: "#edf0db",
      label: "English",
    };
  if (subject.includes("Defence"))
    return { icon: ShieldCheck, color: "#526039", tint: "#e9ecdf" };
  if (subject.includes("Water"))
    return { icon: Droplets, color: "#386779", tint: "#e3eff2" };
  return { icon: Sprout, color: "#775c3e", tint: "#f0e9dc" };
}
export default function SubjectGlyph({ subject, large = false }) {
  const theme = subjectTheme(subject),
    Icon = theme.icon || BookOpen;
  return (
    <span
      aria-hidden="true"
      className={`subject-glyph ${large ? "large" : ""}`}
      style={{ "--subject-ink": theme.color, "--subject-tint": theme.tint }}
    >
      {theme.letter || <Icon strokeWidth={1.6} />}
    </span>
  );
}
