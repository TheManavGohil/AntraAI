import React, { useId } from "react";

export default function CatalogVisual({
  visual,
  fraction = 1,
  reducedMotion = false,
  onObject,
}) {
  const uid = useId().replaceAll(":", "");
  if (!visual || visual.kind === "none") return null;
  const p = reducedMotion ? 1 : fraction;
  const visible = (i) => p >= (i / Math.max(1, visual.items.length)) * 0.8;
  const items = visual.items || [];
  const selectable = (id, label) =>
    onObject
      ? {
          role: "button",
          tabIndex: 0,
          "aria-label": `Ask about ${label}`,
          onClick: () => onObject(id, label),
          onKeyDown: (e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              onObject(id, label);
            }
          },
        }
      : {};
  const caption = (
    <p className="catalog-visual-caption">{visual.description}</p>
  );
  if (["portrait", "textbook"].includes(visual.kind))
    return visual.asset ? (
      <figure className="catalog-image">
        {visual.asset.crop ? (
          <svg
            viewBox={visual.asset.crop.join(" ")}
            role="img"
            aria-label={visual.asset.altText || visual.title}
          >
            <image
              href={`/api/visual-assets/${encodeURIComponent(visual.asset.id)}`}
              width={visual.asset.pageWidth}
              height={visual.asset.pageHeight}
            />
          </svg>
        ) : (
          <img
            src={`/api/visual-assets/${encodeURIComponent(visual.asset.id)}`}
            alt={visual.asset.altText || visual.title}
          />
        )}
        <figcaption>
          {visual.title} · {visual.asset.attribution}
        </figcaption>
      </figure>
    ) : null;
  if (visual.kind === "illustration")
    return (
      <figure className="catalog-illustration">
        <svg
          viewBox="0 0 640 360"
          role="img"
          aria-label={visual.description || visual.title}
        >
          <defs>
            <linearGradient id={uid} x2="0" y2="1">
              <stop stopColor="#dcf3f6" />
              <stop offset="1" stopColor="#fcf8ec" />
            </linearGradient>
          </defs>
          <rect width="640" height="360" rx="26" fill={`url(#${uid})`} />
          <circle cx="515" cy="76" r="34" fill="#f6ce71" />
          <path d="M0 250Q130 145 270 252T640 230V360H0Z" fill="#b3d5bb" />
          <path d="M0 300Q170 225 330 293T640 285V360H0Z" fill="#72aa90" />
          {visual.illustration === "river" && (
            <path
              d="M360 231Q170 265 315 300T225 360H490Q550 325 401 298T437 231Z"
              fill="#7dc8da"
            />
          )}
          {["tree", "landscape"].includes(visual.illustration) && (
            <g>
              <path d="M175 308V166" stroke="#886a56" strokeWidth="19" />
              <path
                d="M175 230L133 184M175 204L212 161"
                stroke="#886a56"
                strokeWidth="9"
              />
              <circle cx="143" cy="146" r="47" fill="#438d77" />
              <circle cx="202" cy="136" r="48" fill="#5ea384" />
              <circle cx="173" cy="100" r="44" fill="#78b590" />
            </g>
          )}
          {["home", "classroom"].includes(visual.illustration) && (
            <g>
              <path d="M156 180L320 79L484 180" fill="#cf8d73" />
              <rect
                x="175"
                y="175"
                width="290"
                height="139"
                rx="6"
                fill="#fff3d8"
              />
              <rect x="290" y="225" width="62" height="89" fill="#729c98" />
              <rect
                x="208"
                y="204"
                width="54"
                height="54"
                rx="4"
                fill="#a6d3dc"
              />
              <rect
                x="379"
                y="204"
                width="54"
                height="54"
                rx="4"
                fill="#a6d3dc"
              />
            </g>
          )}
          <text x="615" y="338" textAnchor="end" fontSize="17" fill="#284f51">
            Illustration
          </text>
        </svg>
        <figcaption>
          <strong>{visual.title}</strong>
          {caption}
        </figcaption>
      </figure>
    );
  if (["geometry", "plot"].includes(visual.kind)) {
    const pts = visual.points || [];
    let x = (n) => 320 + n * 24,
      y = (n) => 195 - n * 14;
    if (visual.kind === "geometry" && pts.length) {
      let left = Math.min(...pts.map((p) => p.x)),
        right = Math.max(...pts.map((p) => p.x)),
        bottom = Math.min(...pts.map((p) => p.y)),
        top = Math.max(...pts.map((p) => p.y));
      if (items.includes("circle") && pts.length >= 2) {
        const r = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        left = pts[0].x - r;
        right = pts[0].x + r;
        bottom = pts[0].y - r;
        top = pts[0].y + r;
      }
      const scale = Math.min(
        500 / Math.max(2, right - left),
        260 / Math.max(2, top - bottom),
      );
      x = (n) => 320 + (n - (left + right) / 2) * scale;
      y = (n) => 195 - (n - (top + bottom) / 2) * scale;
    }
    const count = Math.max(1, Math.ceil(p * (pts.length + 1)));
    const shown = pts.slice(0, count);
    return (
      <figure className="catalog-geometry">
        <svg
          viewBox="0 0 640 400"
          role="img"
          aria-label={visual.title + ". " + visual.description}
        >
          {visual.kind === "plot" && (
            <g stroke="#a8c9c4" fill="#365e61">
              <path d="M55 195H590M320 40V350" fill="none" strokeWidth="2" />
              {[-10, -5, 5, 10].map((n) => (
                <g key={n}>
                  <text
                    x={x(n)}
                    y="217"
                    textAnchor="middle"
                    fontSize="17"
                    stroke="none"
                  >
                    {n}
                  </text>
                  <text
                    x="300"
                    y={y(n) + 5}
                    textAnchor="end"
                    fontSize="17"
                    stroke="none"
                  >
                    {n}
                  </text>
                </g>
              ))}
              <text x="601" y="199" stroke="none">
                x
              </text>
              <text x="327" y="32" stroke="none">
                y
              </text>
            </g>
          )}
          {visual.kind === "geometry" &&
          pts.length >= 2 &&
          items.includes("circle") ? (
            <circle
              cx={x(pts[0].x)}
              cy={y(pts[0].y)}
              r={Math.hypot(
                x(pts[1].x) - x(pts[0].x),
                y(pts[1].y) - y(pts[0].y),
              )}
              stroke="#418e8c"
              strokeWidth="4"
              fill="#e9f4ef"
            />
          ) : (
            (visual.kind === "geometry" || items.includes("connect")) && (
              <polyline
                points={
                  shown.map((a) => `${x(a.x)},${y(a.y)}`).join(" ") +
                  (items.includes("closed") && p > 0.8 && pts.length
                    ? ` ${x(pts[0].x)},${y(pts[0].y)}`
                    : "")
                }
                stroke="#418e8c"
                strokeWidth="4"
                fill="none"
              />
            )
          )}
          {shown.map((pt, i) => (
            <g key={i} {...selectable(`visual-point-${i}`, pt.label)}>
              <circle cx={x(pt.x)} cy={y(pt.y)} r="5" fill="#b34f79" />
              <text
                x={x(pt.x) + 9}
                y={y(pt.y) - 14}
                fill="#264d50"
                fontSize="23"
              >
                {pt.label}
              </text>
            </g>
          ))}
          {visual.kind === "geometry" && (
            <text x="600" y="380" textAnchor="end" fontSize="16" fill="#718981">
              Schematic · not to scale
            </text>
          )}
        </svg>
        <figcaption>{caption}</figcaption>
      </figure>
    );
  }
  return (
    <figure
      className={`catalog-visual catalog-${visual.kind}`}
      aria-label={visual.title}
    >
      <span className="catalog-kicker">
        {
          {
            equations: "WORKED STEPS",
            flow: "FOLLOW THE CONNECTION",
            comparison: "COMPARE",
            timeline: "IN SEQUENCE",
            vocabulary: "WORDS & MEANING",
            story: "FOLLOW THE IDEA",
          }[visual.kind]
        }
      </span>
      <h3>{visual.title}</h3>
      <ol>
        {items.map((text, i) => (
          <li
            key={i}
            style={{ opacity: visible(i) ? 1 : 0.12 }}
            {...selectable(`visual-item-${i}`, text)}
          >
            <span className="catalog-step">{i + 1}</span>
            <span>{text}</span>
          </li>
        ))}
      </ol>
      {caption}
    </figure>
  );
}
