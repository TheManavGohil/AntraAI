import React from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import "@fontsource/bricolage-grotesque/400.css";
import "@fontsource/bricolage-grotesque/700.css";
import "@fontsource/kalam/400.css";
import "@fontsource/dm-sans/latin-400.css";
import "@fontsource/noto-sans-devanagari/devanagari-400.css";
import "./styles.css";
import "./styles/recording.css";
import { brand } from "../shared/brand.mjs";
import { DiagramScene } from "./teaching/DiagramScene";
const root = createRoot(document.getElementById("root"));
window.renderLectureScene = ({
  board,
  scene,
  fraction,
  chapter,
  topicNumber,
  sceneNumber,
  sceneCount,
}) => {
  flushSync(() =>
    root.render(
      <main className="lecture-render">
        <header>
          <span>{brand.name} · Standard 9 · Maharashtra Board</span>
          <strong>{chapter}</strong>
          <span>
            Topic {topicNumber} · Scene {sceneNumber} of {sceneCount}
          </span>
        </header>
        <h1>{scene.title}</h1>
        <div
          className={`lecture-render-body ${scene.visualSpec?.kind === "none" ? "text-only" : ""}`}
        >
          {scene.visualSpec?.kind !== "none" && (
            <div className="lecture-render-visual">
              <DiagramScene board={board} scene={scene} fraction={fraction} />
            </div>
          )}
          <div className="lecture-render-notes">
            {scene.bullets.map((b, i) => (
              <p key={i} style={{ opacity: fraction >= i * 0.22 ? 1 : 0.1 }}>
                {b}
              </p>
            ))}
            {scene.interaction && (
              <div>
                <h2>{scene.interaction.question}</h2>
                {scene.interaction.choices.map((c, i) => (
                  <p key={i}>
                    {String.fromCharCode(65 + i)}. {c}
                  </p>
                ))}
                <small>
                  Pause to try this question. Ask your AI teacher to discuss
                  your answer.
                </small>
              </div>
            )}
          </div>
        </div>
        <footer>
          {scene.sourcePages?.map((p) => `PDF ${p}`).join(" · ")} ·{" "}
          {board.source?.title} · {board.source?.edition}
        </footer>
      </main>,
    ),
  );
};
