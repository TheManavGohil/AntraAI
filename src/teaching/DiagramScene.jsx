import React, { useId } from "react";
import { reflectionGeometry } from "../../shared/teaching.mjs";
import { TeachingVisual } from "../TeachingVisual";
import EverydayMirror from "./EverydayMirror";
import CatalogVisual from "./CatalogVisual";

export function DiagramScene({
  scene,
  board,
  fraction = 1,
  reducedMotion = false,
  angle = 35,
  onObject,
}) {
  const marker = useId().replace(/:/g, "");
  const p = reducedMotion ? 1 : fraction;
  const visible = (step) => p >= step;
  const draw = (step = 0) => ({
    pathLength: 1,
    strokeDasharray: 1,
    strokeDashoffset: 1 - Math.max(0, Math.min(1, (p - step) / 0.2)),
  });
  const label = (x, y, text, key) =>
    visible(key || 0) && (
      <text x={x} y={y} textAnchor="middle" className="scene-svg-label">
        {text}
      </text>
    );
  const object = (id, name, children) => (
    <g
      key={id}
      role="button"
      tabIndex="0"
      aria-label={`Ask about ${name}`}
      onClick={() => onObject?.(id, name)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onObject?.(id, name);
        }
      }}
      className={`scene-object ${scene.focus === id ? "emphasized" : ""}`}
    >
      {children}
    </g>
  );
  if (scene.template === "catalog")
    return (
      <CatalogVisual
        visual={scene.visualSpec}
        fraction={fraction}
        reducedMotion={reducedMotion}
        onObject={onObject}
      />
    );
  if (scene.template === "visual")
    return (
      <div className="scene-custom-visual" style={{ "--reveal": p }}>
        <TeachingVisual visual={board.visual} />
      </div>
    );
  if (scene.template === "cycle")
    return (
      <ol className="scene-cycle" aria-label="Process steps">
        {(board.diagram?.labels || []).map((text, i, labels) => (
          <li
            key={i}
            style={{
              opacity: visible((i / Math.max(1, labels.length)) * 0.8)
                ? 1
                : 0.15,
            }}
          >
            <span>{i + 1}</span>
            {text}
          </li>
        ))}
      </ol>
    );
  if (scene.template === "everyday-mirror")
    return <EverydayMirror fraction={p} />;
  const line = (x1, y1, x2, y2, step = 0, extra = {}) => {
    const t = Math.max(0, Math.min(1, (p - step) / 0.2));
    return (
      <g>
        <path d={`M${x1} ${y1}L${x2} ${y2}`} {...draw(step)} {...extra} />
        {!reducedMotion && t > 0 && t < 1 && (
          <circle
            aria-hidden="true"
            cx={x1 + (x2 - x1) * t}
            cy={y1 + (y2 - y1) * t}
            r="5"
            fill="#bd4579"
            stroke="white"
            strokeWidth="2"
          />
        )}
      </g>
    );
  };
  const arrow = { markerEnd: `url(#${marker})` };
  return (
    <svg
      className="scene-diagram"
      viewBox="0 0 640 400"
      role="img"
      aria-label={scene.title + " teaching diagram"}
    >
      <defs>
        <marker
          id={marker}
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M0 0L10 5L0 10Z" fill="currentColor" stroke="none" />
        </marker>
        <linearGradient id={`${marker}-mirror`}>
          <stop stopColor="#b2dde9" />
          <stop offset="1" stopColor="#e3f3f9" />
        </linearGradient>
      </defs>
      {scene.template === "mirror-signs" && (
        <>
          {object(
            "axis",
            "the principal axis",
            <>
              {line(65, 215, 575, 215, 0, { ...arrow })}
              {line(355, 355, 355, 50, 0.12, { ...arrow })}
              {label(475, 190, "Principal axis", 0.17)}
            </>,
          )}
          {object(
            "mirror",
            "the mirror",
            <path
              d="M352 100 Q390 215 352 330"
              stroke="#6c96b4"
              strokeWidth="7"
              fill="none"
              {...draw(0.15)}
            />,
          )}
          {object(
            "pole",
            "the pole",
            <>
              {visible(0.25) && (
                <circle cx="355" cy="215" r="6" fill="#163f48" />
              )}
              {label(395, 253, "P (0, 0)", 0.25)}
            </>,
          )}
          {object(
            "object",
            "the object",
            <>
              {line(150, 215, 150, 120, 0.3, { ...arrow, stroke: "#bc487b" })}
              {label(145, 95, "Object", 0.38)}
            </>,
          )}
          {scene.focus !== "axis" &&
            object(
              "signs",
              "the distance signs",
              <>
                {label(212, 258, "− left", 0.46)}
                {label(500, 258, "+ right", 0.58)}
                {label(440, 68, "+ above", 0.68)}
                {label(455, 352, "− below", 0.78)}
              </>,
            )}
        </>
      )}
      {scene.template === "plane-reflection" &&
        (() => {
          const g = reflectionGeometry(angle);
          return (
            <>
              {object(
                "mirror",
                "the plane mirror",
                <rect
                  x="360"
                  y="52"
                  width="18"
                  height="308"
                  rx="7"
                  fill={`url(#${marker}-mirror)`}
                  stroke="#598ca4"
                />,
              )}
              {object(
                "axis",
                "the normal",
                <>
                  {line(55, 220, 355, 220, 0.1, {
                    strokeDasharray: "8 7",
                    stroke: "#8c9da6",
                  })}
                  {label(100, 255, "Normal", 0.15)}
                </>,
              )}
              {object(
                "rays",
                "the incident and reflected rays",
                <>
                  {line(g.incident.x, g.incident.y, 358, 220, 0.22, {
                    stroke: "#b5497c",
                    ...arrow,
                  })}
                  {line(360, 220, g.reflected.x, g.reflected.y, 0.48, {
                    stroke: "#178780",
                    ...arrow,
                  })}
                  {label(175, 45, "Incident ray", 0.27)}
                  {label(165, 370, "Reflected ray", 0.55)}
                  {label(455, 150, `i = ${g.angle}°`, 0.65)}
                  {label(455, 265, `r = ${g.angle}°`, 0.76)}
                </>,
              )}
            </>
          );
        })()}
      {scene.template === "mirror-comparison" && (
        <>
          {[
            { x: 120, name: "Plane", curve: "M120 95V290" },
            { x: 320, name: "Concave", curve: "M300 95Q390 192 300 290" },
            { x: 520, name: "Convex", curve: "M540 95Q450 192 540 290" },
          ].map((m, i) => (
            <g key={m.name} style={{ opacity: visible(i * 0.24) ? 1 : 0.08 }}>
              <rect
                x={m.x - 85}
                y="55"
                width="170"
                height="270"
                rx="32"
                fill="#eef7f6"
                stroke="none"
              />
              <path
                d={m.curve}
                stroke="#498994"
                strokeWidth="8"
                fill="none"
                {...draw(i * 0.24)}
              />
              {label(m.x, 365, m.name, i * 0.24)}
            </g>
          ))}
        </>
      )}
      {scene.template === "cartesian" && (
        <>
          {object(
            "axis",
            "the coordinate axes",
            <>
              {line(60, 200, 585, 200, 0, arrow)}
              {line(320, 365, 320, 30, 0.12, arrow)}
              {label(590, 180, "x", 0.15)}
              {label(343, 35, "y", 0.18)}
              {label(297, 230, "0", 0.2)}
            </>,
          )}
          {(board.diagram?.points || []).slice(0, 5).map((point, i) => {
            const x = 320 + point.x * 43,
              y = 200 - point.y * 30;
            return (
              visible(0.3 + i * 0.1) && (
                <g key={i}>
                  <circle cx={x} cy={y} r="7" fill="#b34678" stroke="none" />
                  {label(
                    x,
                    y - 17,
                    point.label + ` (${point.x}, ${point.y})`,
                    0,
                  )}
                </g>
              )
            );
          })}
        </>
      )}
      {scene.template === "cycle" &&
        (board.diagram?.labels || []).slice(0, 6).map((text, i, labels) => {
          const theta = (i * 2 * Math.PI) / labels.length - Math.PI / 2,
            x = 320 + 205 * Math.cos(theta),
            y = 200 + 128 * Math.sin(theta);
          const next = ((i + 1) * 2 * Math.PI) / labels.length - Math.PI / 2,
            nx = 320 + 205 * Math.cos(next),
            ny = 200 + 128 * Math.sin(next);
          return (
            <g key={i} opacity={visible((i / labels.length) * 0.8) ? 1 : 0.1}>
              <path
                d={`M${x} ${y}L${nx} ${ny}`}
                stroke="#a9c5ba"
                strokeWidth="2"
              />
              <rect
                x={x - 94}
                y={y - 29}
                width="188"
                height="58"
                rx="20"
                fill="#eff9f3"
                stroke="#6b9f90"
              />
              <text
                x={x}
                y={y + 7}
                textAnchor="middle"
                fill="#264f55"
                stroke="none"
                fontSize="18"
              >
                {text}
              </text>
            </g>
          );
        })}
    </svg>
  );
}
