import React, { useEffect, useState, useId } from "react";
import { LoaderCircle, X, ChevronDown } from "lucide-react";
import SubjectGlyph from "./brand/SubjectGlyph";
import { trapDialogFocus } from "./dialogFocus";
export function Spinner({ text = "Loading your learning space…" }) {
  return (
    <div className="loading" role="status">
      <LoaderCircle className="spin" />
      {text}
    </div>
  );
}
export function ErrorBox({ error }) {
  return error ? (
    <div className="error" role="alert">
      {error}
    </div>
  ) : null;
}
export function Empty({ title, description, children }) {
  return (
    <div className="empty">
      <SubjectGlyph subject="English" large />
      <h2>{title}</h2>
      <p>{description}</p>
      {children}
    </div>
  );
}
export function Modal({ title, onClose, children }) {
  const titleId = useId();
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.activeElement;
    const nodes = Array.from(document.querySelectorAll("dialog"));
    const dialog = nodes.at(-1);
    dialog?.showModal();
    return () => {
      document.removeEventListener("keydown", onKey);
      dialog?.close();
      previous?.focus?.();
    };
  }, []);
  return (
    <dialog
      className="modal"
      aria-labelledby={titleId}
      aria-modal="true"
      onKeyDown={trapDialogFocus}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="modal-head">
        <h2 id={titleId}>{title}</h2>
        <button
          className="icon-button"
          aria-label="Close dialog"
          onClick={onClose}
        >
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Select({ label, value, onChange, children }) {
  return (
    <label className="field">
      {label}
      <span className="select-wrap">
        <select aria-label={label} value={value} onChange={onChange}>
          {children}
        </select>
        <ChevronDown size={16} />
      </span>
    </label>
  );
}
export function Section({ title, subtitle, action, children }) {
  return (
    <section className="section">
      <div className="section-head">
        <div>
          <h2>{title}</h2>
          {subtitle && <p>{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
export function useLoad(load, deps = []) {
  const [data, setData] = useState(null),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setData(null);
    setError("");
    load()
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, deps);
  return { data, setData, error };
}
export function Avatar({ tutor, size = "" }) {
  return (
    <span className={"avatar " + size} style={{ background: tutor?.color }}>
      <SubjectGlyph subject={tutor?.subject} large={size === "large"} />
    </span>
  );
}
