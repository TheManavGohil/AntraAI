import React, { useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Play,
  Pause,
  RotateCcw,
  BookOpen,
  Check,
  Layers,
} from "lucide-react";
import { DiagramScene } from "./DiagramScene";
import { paginateText } from "../../shared/teaching.mjs";

export default function SceneBoard({
  board,
  player,
  onOpenSource,
  onAsk,
  completed = false,
  suspended = false,
}) {
  const { view, sequence } = player;
  const scene = sequence?.scenes[view.index];
  const [angle, setAngle] = useState(35),
    [feedback, setFeedback] = useState(null),
    [submitting, setSubmitting] = useState(false),
    [error, setError] = useState("");
  const [overview, setOverview] = useState(false),
    [reading, setReading] = useState(false),
    [small, setSmall] = useState(false),
    [tab, setTab] = useState("diagram"),
    [part, setPart] = useState(0),
    [overflow, setOverflow] = useState(false);
  const content = useRef(null),
    body = useRef(null);
  useEffect(() => {
    setFeedback(null);
    setError("");
    setPart(0);
    setTab(scene?.interaction ? "notes" : "diagram");
    setReading(false);
    setAngle(player.getParameters()?.angle || 35);
  }, [scene?.id, player.turnId]);
  useEffect(() => {
    if (!content.current) return;
    const update = () => {
      setSmall(
        content.current.clientHeight < 400 || content.current.clientWidth < 600,
      );
      setOverflow(body.current?.scrollHeight > body.current?.clientHeight + 3);
    };
    const observer = new ResizeObserver(update);
    observer.observe(content.current);
    if (body.current) observer.observe(body.current);
    update();
    document.fonts?.ready.then(update);
    return () => observer.disconnect();
  }, [scene, tab, part, feedback, reading]);
  if (!scene) return null;
  const hasDiagram =
    scene.template !== "notes" &&
    (scene.template !== "catalog" || scene.visualSpec?.kind !== "none");
  const q = scene.interaction;
  const saved = player.answers[`${player.turnId}:${scene.id}`];
  const result = feedback || saved;
  const blocks = scene.bullets.flatMap((t) =>
    paginateText(t, small ? 110 : 150),
  );
  const pages = [];
  for (let i = 0; i < blocks.length; i += 2) pages.push(blocks.slice(i, i + 2));
  const visibleBlocks = pages[part] || [];
  const reduced =
    player.preferences.reducedMotion ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const objectClick = (id, name) => {
    player.pause();
    onAsk(`Please explain ${name} in this diagram.`, id);
  };
  async function answer(choice) {
    setSubmitting(true);
    setError("");
    try {
      if (sequence.version === 1) setFeedback(await player.answer(choice));
      else
        setFeedback({
          correct: choice === board.check.answer,
          feedback: board.check.explanation,
          choice,
        });
    } catch (e) {
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  }
  return (
    <section
      inert={suspended ? true : undefined}
      className={`scene-player ${reading ? "reading-mode" : ""}`}
      aria-label="Teaching whiteboard"
    >
      <div className="scene-toolbar">
        <span className="scene-count">
          Scene {view.index + 1} of {sequence.scenes.length}
        </span>
        <span className="scene-mode">
          {view.review
            ? "Reviewing · Teaching paused"
            : view.mode === "question"
              ? "Your turn"
              : view.mode === "preparing"
                ? "Preparing narration…"
                : view.mode === "playing"
                  ? "Drawing with your teacher"
                  : view.mode === "complete"
                    ? "Explanation complete"
                    : "Paused · Read at your pace"}
        </span>
        <button
          className="icon-button"
          aria-label="Scene overview"
          onClick={() => {
            player.pause();
            setOverview(!overview);
          }}
        >
          <Layers size={18} />
        </button>
      </div>
      <h1>{board.title}</h1>
      {scene.title !== board.title && (
        <h2 className="scene-title">{scene.title}</h2>
      )}
      {overview && (
        <div
          className="scene-overview"
          role="navigation"
          aria-label="Lesson scenes"
        >
          {sequence.scenes.map((s, i) => (
            <button
              key={s.id}
              aria-current={view.index === i ? "step" : undefined}
              onClick={() => {
                player.review(i);
                setOverview(false);
              }}
            >
              {i + 1}. {s.title}
            </button>
          ))}
        </div>
      )}
      <div className="scene-content" ref={content}>
        {small && hasDiagram && (
          <div className="scene-view-tabs">
            <button
              aria-pressed={tab === "diagram"}
              onClick={() => {
                player.pause();
                setTab("diagram");
              }}
            >
              {scene.template === "catalog" ? "Visual" : "Diagram"}
            </button>
            <button
              aria-pressed={tab === "notes"}
              onClick={() => {
                player.pause();
                setTab("notes");
              }}
            >
              {q ? "Question & notes" : "Explanation"}
            </button>
          </div>
        )}
        <div
          className={`scene-body ${hasDiagram ? "has-diagram" : ""} ${small ? "compact" : ""}`}
          ref={body}
        >
          {hasDiagram && (!small || tab === "diagram" || reading) && (
            <div className="scene-visual-area">
              <DiagramScene
                scene={scene}
                board={board}
                fraction={view.fraction}
                angle={angle}
                reducedMotion={reduced}
                onObject={objectClick}
              />
              {scene.template === "plane-reflection" && (
                <label className="angle-control">
                  Angle of incidence: {angle}°
                  <input
                    aria-label="Angle of incidence"
                    type="range"
                    min="10"
                    max="70"
                    value={angle}
                    onChange={(e) => {
                      player.reveal();
                      setAngle(Number(e.target.value));
                      player.setParameters({ angle: Number(e.target.value) });
                    }}
                  />
                  <span>Change the angle; compare the reflected ray.</span>
                </label>
              )}
            </div>
          )}
          {(!small || !hasDiagram || tab === "notes" || reading) && (
            <div className="scene-explanation">
              {reading && (
                <p className="scene-full-explanation">{scene.narration}</p>
              )}
              {visibleBlocks.map((text, i) => (
                <p
                  className="scene-note"
                  key={text}
                  style={{
                    opacity: reduced || view.fraction > i * 0.2 ? 1 : 0.2,
                  }}
                >
                  {text}
                </p>
              ))}
              {pages.length > 1 && (
                <div className="detail-pages">
                  <button
                    disabled={!part}
                    onClick={() => {
                      player.pause();
                      setPart(part - 1);
                    }}
                  >
                    Previous detail
                  </button>
                  <span>
                    Detail {part + 1}/{pages.length}
                  </span>
                  <button
                    disabled={part >= pages.length - 1}
                    onClick={() => {
                      player.pause();
                      setPart(part + 1);
                    }}
                  >
                    Next detail
                  </button>
                </div>
              )}
              {q && (
                <div className="scene-question">
                  <span className="eyebrow">LET’S TRY IT</span>
                  <h3>{q.question}</h3>
                  <div>
                    {q.choices.map((choice, i) => (
                      <button
                        key={i}
                        disabled={submitting || completed || result?.correct}
                        className={`scene-choice ${result?.choice === i ? (result.correct ? "correct" : "incorrect") : ""}`}
                        onClick={() => answer(i)}
                      >
                        {result?.correct && result.choice === i && (
                          <Check size={16} />
                        )}{" "}
                        {choice}
                      </button>
                    ))}
                  </div>
                  {result && (
                    <p
                      className={`scene-feedback ${result.correct ? "correct" : ""}`}
                      role="status"
                    >
                      {result.correct ? "That’s right! " : ""}
                      {result.feedback}
                      {!result.correct && result.explanation && (
                        <span>{result.explanation}</span>
                      )}
                    </p>
                  )}
                  {error && <p role="alert">{error}</p>}
                  {!result?.correct && (
                    <button
                      className="text-button"
                      onClick={() => {
                        player.pause();
                        onAsk(
                          "Please explain this question with a different example.",
                        );
                      }}
                    >
                      Explain another way
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      <div className="scene-utilities">
        <div className="source-citations">
          {(board.citations || []).slice(0, 2).map((c) => (
            <button
              key={c.page}
              className="text-button"
              onClick={() => {
                player.pause();
                onOpenSource(c.page);
              }}
            >
              <BookOpen size={14} />
              {c.printedPage != null ? `Page ${c.printedPage} · ` : ""}PDF{" "}
              {c.page}
            </button>
          ))}
        </div>
        <button
          className="text-button"
          onClick={() => {
            player.pause();
            setReading(!reading);
          }}
        >
          {reading
            ? "Fit scene"
            : overflow
              ? "More detail · Reading view"
              : "Reading view"}
        </button>
      </div>
      <nav
        className="scene-navigation"
        aria-label="Whiteboard navigation"
        data-tour="playback"
      >
        <button
          className="scene-nav-button"
          aria-label="Previous scene"
          disabled={view.index === 0}
          onClick={() => player.review(view.index - 1)}
        >
          <ChevronLeft size={18} />
          <span>Previous</span>
        </button>
        <div>
          <button
            className="icon-button"
            aria-label="Replay step"
            onClick={() => player.replay()}
          >
            <RotateCcw size={18} />
          </button>
          <button
            className="scene-play"
            aria-label={
              view.mode === "playing" || view.mode === "preparing"
                ? "Pause teaching"
                : view.review
                  ? "Resume teaching"
                  : "Play teaching"
            }
            onClick={() =>
              view.mode === "playing" || view.mode === "preparing"
                ? player.pause()
                : player.resume()
            }
          >
            {view.mode === "playing" || view.mode === "preparing" ? (
              <Pause size={18} />
            ) : (
              <Play size={18} />
            )}
            <span>
              {view.review
                ? "Resume teaching"
                : view.mode === "playing"
                  ? "Pause"
                  : "Play"}
            </span>
          </button>
          <button
            className="text-button reveal-board"
            onClick={() => player.reveal()}
          >
            Show complete scene
          </button>
        </div>
        <button
          className="scene-nav-button"
          aria-label="Next scene"
          disabled={view.index >= sequence.scenes.length - 1}
          onClick={() => player.next()}
        >
          <span>Next</span>
          <ChevronRight size={18} />
        </button>
      </nav>
      {view.index === sequence.scenes.length - 1 &&
        !view.review &&
        board.nextTopics?.length > 0 && (
          <div className="scene-next-topics">
            {board.nextTopics.slice(0, 2).map((topic) => (
              <button
                className="chip"
                key={topic}
                disabled={completed}
                onClick={() => onAsk("Continue with: " + topic)}
              >
                {topic}
              </button>
            ))}
          </div>
        )}
    </section>
  );
}
