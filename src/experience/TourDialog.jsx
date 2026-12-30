import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Compass, X } from "lucide-react";
import { trapDialogFocus } from "../dialogFocus";
export default function TourDialog({
  active,
  step,
  count,
  t,
  onClose,
  onNext,
  onBack,
  saving,
  error,
}) {
  const dialog = useRef(null),
    next = useRef(null),
    panel = useRef(null),
    [box, setBox] = useState(null);
  const [panelSize, setPanelSize] = useState({ width: 400, height: 320 });
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const previous = document.activeElement;
    dialog.current?.showModal();
    next.current?.focus();
    return () => {
      dialog.current?.close();
      if (previous?.isConnected && previous !== document.body)
        previous.focus?.();
      else
        document
          .querySelector(
            '[aria-label="Classroom tour"],[aria-label="Help and application tour"]',
          )
          ?.focus();
    };
  }, []);
  useEffect(() => {
    if (!panel.current) return;
    const measure = () => {
      const r = panel.current.getBoundingClientRect();
      setPanelSize({ width: r.width, height: r.height });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(panel.current);
    measure();
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (active.phase !== "walk") {
      setBox(null);
      return;
    }
    let target;
    const update = () => {
      target = [
        ...document.querySelectorAll(`[data-tour="${step.target}"]`),
      ].find((el) => el.getBoundingClientRect().width > 0);
      if (!target) {
        setBox(null);
        return;
      }
      const r = target.getBoundingClientRect();
      setBox({
        left: Math.max(4, r.left - 5),
        top: Math.max(4, r.top - 5),
        width: Math.min(r.width + 10, innerWidth - 8),
        height: Math.min(r.height + 10, innerHeight - 8),
      });
    };
    const targetNode = [
      ...document.querySelectorAll(`[data-tour="${step.target}"]`),
    ].find((el) => el.getBoundingClientRect().width > 0);
    targetNode?.scrollIntoView({ block: "nearest", behavior: "instant" });
    update();
    const timer = setInterval(update, 400);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    next.current?.focus({ preventScroll: true });
    return () => {
      clearInterval(timer);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [active.step, active.phase, step.target]);
  const welcome = active.phase === "welcome";
  const panelTop = box
    ? box.top + box.height + panelSize.height + 32 < innerHeight
      ? box.top + box.height + 16
      : Math.max(
          12,
          Math.min(
            innerHeight - panelSize.height - 16,
            box.top - panelSize.height - 16,
          ),
        )
    : null;
  return (
    <dialog
      ref={dialog}
      className={`tour-dialog ${welcome ? "tour-welcome" : ""}`}
      aria-labelledby="tour-title"
      aria-describedby="tour-description"
      aria-modal="true"
      onKeyDown={trapDialogFocus}
      onCancel={(e) => {
        e.preventDefault();
        close.current();
      }}
    >
      {!welcome && box && (
        <div className="tour-spotlight" style={box} aria-hidden="true" />
      )}
      <section
        ref={panel}
        className="tour-popover"
        style={
          panelTop !== null
            ? {
                top: panelTop,
                left: Math.max(
                  16,
                  Math.min(
                    Math.max(16, box.left),
                    innerWidth - panelSize.width - 16,
                  ),
                ),
                bottom: "auto",
              }
            : undefined
        }
      >
        <button
          className="icon-button tour-close"
          onClick={onClose}
          aria-label="Close tour"
        >
          <X size={20} />
        </button>
        <span className="tour-compass">
          <Compass size={23} />
        </span>
        <span className="eyebrow">
          {welcome ? "ANTRAAI" : `${active.step + 1} / ${count}`}
        </span>
        <h2 id="tour-title">{welcome ? t("tourWelcome") : step.title}</h2>
        <p id="tour-description">{welcome ? t("tourHint") : step.text}</p>
        {error && (
          <p role="alert" className="error">
            {error} You can skip and retry saving later.
          </p>
        )}
        <div className="tour-actions">
          <button className="text-button" onClick={onClose}>
            {t("skip")}
          </button>
          {!welcome && active.step > 0 && (
            <button
              className="icon-button"
              onClick={onBack}
              aria-label="Previous tour step"
              disabled={saving}
            >
              <ArrowLeft size={20} />
            </button>
          )}
          <button
            ref={next}
            className="primary"
            disabled={saving}
            onClick={onNext}
          >
            {saving
              ? t("saving")
              : welcome
                ? t("tourStart")
                : active.step === count - 1
                  ? t("finish")
                  : t("next")}
            <ArrowRight size={17} />
          </button>
        </div>
      </section>
    </dialog>
  );
}
