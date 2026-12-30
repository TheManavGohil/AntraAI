import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  lazy,
  Suspense,
} from "react";
import { useLocation } from "react-router-dom";

import { translate } from "./i18n";
const TourDialog = lazy(() => import("./TourDialog"));
const Context = createContext({ open: () => {} });
export const useTour = () => useContext(Context);
const done = (tour) => ["skipped", "completed"].includes(tour?.status);
export default function TourProvider({ state, children }) {
  const { experience, saveTour, pending, retryPending } = state;
  const { pathname } = useLocation();
  const [active, setActive] = useState(null),
    [saving, setSaving] = useState(false),
    [saveError, setSaveError] = useState("");
  const dismissed = useRef(new Set()),
    lastPath = useRef(pathname);
  const writes = useRef(Promise.resolve());
  const t = (key) => translate(experience.locale, key);
  function open(kind = "home", replay = true) {
    window.dispatchEvent(new Event("antra:tour-open"));
    setSaveError("");
    setActive({
      kind,
      replay,
      phase: "welcome",
      step: replay ? 0 : experience.tours[kind].step,
    });
  }
  useEffect(() => {
    if (lastPath.current !== pathname) {
      setActive(null);
      lastPath.current = pathname;
    }
    const kind = pathname.startsWith("/live-class/")
      ? "classroom"
      : pathname === "/"
        ? experience.legacy
          ? "upgrade"
          : "home"
        : null;
    if (
      !kind ||
      done(experience.tours[kind]) ||
      dismissed.current.has(kind) ||
      active
    )
      return;
    const timer = setTimeout(() => open(kind, false), 350);
    return () => clearTimeout(timer);
  }, [pathname, experience.tours, !!active]);
  function persist(kind, change) {
    writes.current = writes.current
      .catch(() => {})
      .then(async () => {
        try {
          await saveTour(kind, change);
          setSaveError("");
          return true;
        } catch (e) {
          setSaveError(e.message);
          return false;
        }
      });
    return writes.current;
  }
  async function finish(status = "skipped") {
    if (!active) return;
    const tour = active;
    dismissed.current.add(tour.kind);
    setActive(null);
    await persist(tour.kind, { status, step: tour.step, restart: tour.replay });
  }
  async function move(step) {
    if (saving) return;
    setSaving(true);
    const ok = await persist(active.kind, {
      status: "in_progress",
      step,
      restart: active.replay,
    });
    if (ok) setActive((a) => a && { ...a, phase: "walk", step, replay: false });
    setSaving(false);
  }
  const definitions = {
    home: [
      { title: t("subjects"), text: t("tourSubjects"), target: "subjects" },
      { title: t("continue"), text: t("tourContinue"), target: "continue" },
      {
        title: `${t("practice")} & ${t("notebook")}`,
        text: t("tourNotes"),
        target: "practice",
      },
      { title: t("progress"), text: t("tourProgress"), target: "progress" },
    ],
    classroom: [
      {
        title: "Your chapter, one topic at a time",
        text: "The topic menu shows where you are. Choose any prepared topic when you want to revisit an idea.",
        target: "chapter",
      },
      {
        title: "Learn at your own pace",
        text: "Begin when you are ready. Pause, replay a scene, or use Previous and Next. Your position is saved.",
        target: "playback",
      },
      {
        title: t("explainIn"),
        text: "Choose English, Hindi, Hinglish or Marathi. A language change prepares this topic in the chosen language; your earlier class stays saved.",
        target: "language",
      },
      {
        title: t("ask"),
        text: "Type a question or use the microphone. Your lesson pauses for the answer. Resume lesson returns to where you stopped.",
        target: "doubt",
      },
    ],
    upgrade: [
      {
        title: "A clearer place to learn",
        text: "Your classes and notes are still here. Subjects brings textbooks and lessons together. Notebook keeps your saved work, and Progress keeps your learning history. Replay the full guide from Help & tour.",
        target: "subjects",
      },
    ],
  };
  return (
    <Context.Provider value={{ open, active: !!active }}>
      {children}
      {pending && !active && (
        <div className="experience-save-notice" role="status">
          Your guide preference hasn’t synced yet.{" "}
          <button onClick={() => retryPending().catch(() => {})}>
            Retry save
          </button>
        </div>
      )}
      {active && (
        <Suspense fallback={null}>
          <TourDialog
            active={active}
            step={definitions[active.kind][active.step]}
            count={definitions[active.kind].length}
            t={t}
            onClose={() => finish("skipped")}
            onNext={() =>
              active.phase === "welcome"
                ? move(active.step)
                : active.step === definitions[active.kind].length - 1
                  ? finish("completed")
                  : move(active.step + 1)
            }
            onBack={() => move(active.step - 1)}
            saving={saving}
            error={saveError}
          />
        </Suspense>
      )}
    </Context.Provider>
  );
}
