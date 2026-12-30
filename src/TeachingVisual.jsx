import React, { useId, useState } from "react";

function Label({ x, y, text }) {
  const words = text.split(/\s+/);
  const lines = [];
  for (const word of words) {
    if (!lines.length || (lines.at(-1) + " " + word).length > 23)
      lines.push(word);
    else lines[lines.length - 1] += " " + word;
  }
  return (
    <text x={x} y={y} textAnchor="middle" fontSize="13" fill="currentColor">
      {lines.map((line, i) => (
        <tspan key={i} x={x} dy={i ? 15 : 0}>
          {line}
        </tspan>
      ))}
    </text>
  );
}

export function TeachingVisual({ visual }) {
  const id = useId().replace(/:/g, "");
  if (!visual) return null;
  return (
    <figure className="teaching-visual">
      <h3>{visual.title}</h3>
      <svg
        viewBox="0 0 640 420"
        role="img"
        aria-labelledby={`${id}-title ${id}-desc`}
      >
        <title id={`${id}-title`}>{visual.title}</title>
        <desc id={`${id}-desc`}>{visual.description}</desc>
        <defs>
          <marker
            id={id}
            viewBox="0 0 10 10"
            refX="9"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto-start-reverse"
          >
            <path d="M0 0 L10 5 L0 10 Z" fill="#a52b68" />
          </marker>
        </defs>
        {visual.arrows.map((a, i) => (
          <g key={i}>
            <line
              x1={a.x1 * 6.4}
              y1={a.y1 * 4.2}
              x2={a.x2 * 6.4}
              y2={a.y2 * 4.2}
              stroke="#a52b68"
              strokeWidth="2.5"
              markerEnd={`url(#${id})`}
            />
            <Label
              x={(a.x1 + a.x2) * 3.2}
              y={(a.y1 + a.y2) * 2.1 - 12}
              text={a.label}
            />
          </g>
        ))}
        {visual.objects.map((o, i) => {
          const x = o.x * 6.4,
            y = o.y * 4.2,
            w = o.width * 6.4,
            h = o.height * 4.2;
          return (
            <g key={i}>
              <g stroke="#4476ae" strokeWidth="3" fill="#e6f1ff">
                {o.kind === "box" && (
                  <rect
                    x={x - w / 2}
                    y={y - h / 2}
                    width={w}
                    height={h}
                    rx="9"
                  />
                )}
                {o.kind === "circle" && (
                  <ellipse cx={x} cy={y} rx={w / 2} ry={h / 2} />
                )}
                {o.kind === "person" && (
                  <>
                    <circle cx={x} cy={y - h / 3} r={h / 6} />
                    <path
                      d={`M${x} ${y - h / 6} v${h / 2} m0 ${-h / 3} l${-w / 3} ${h / 4} m${w / 3} ${-h / 4} l${w / 3} ${h / 4} M${x} ${y + h / 3} l${-w / 4} ${h / 6} M${x} ${y + h / 3} l${w / 4} ${h / 6}`}
                      fill="none"
                    />
                  </>
                )}
                {o.kind === "plane-mirror" && (
                  <path
                    d={`M${x} ${y - h / 2} V${y + h / 2}`}
                    strokeWidth="7"
                  />
                )}
                {(o.kind === "concave-mirror" ||
                  o.kind === "convex-mirror") && (
                  <path
                    d={`M${x} ${y - h / 2} Q${x + (o.kind === "concave-mirror" ? w / 2 : -w / 2)} ${y} ${x} ${y + h / 2}`}
                    fill="none"
                    strokeWidth="6"
                  />
                )}
              </g>
              <Label x={x} y={y + h / 2 + 20} text={o.label} />
            </g>
          );
        })}
      </svg>
      <figcaption>
        {visual.description}
        <small>Simplified teaching diagram · Not to scale</small>
      </figcaption>
    </figure>
  );
}

function TextbookImage({ item, onOpen }) {
  const [failed, setFailed] = useState(false);
  const label = `${item.printedPage != null ? `Page ${item.printedPage} · ` : ""}PDF ${item.page}`;
  return (
    <figure className="textbook-image">
      {!failed && (
        <button
          type="button"
          className="textbook-image-button"
          aria-label={`Open textbook ${label}`}
          onClick={() => onOpen(item.page)}
        >
          <img
            src={item.imageUrl}
            loading="lazy"
            alt={`Textbook ${label}`}
            onError={() => setFailed(true)}
          />
        </button>
      )}
      <figcaption>
        <span>{label}</span>
        <button
          type="button"
          className="chip"
          onClick={() => onOpen(item.page)}
        >
          {failed ? "Image unavailable · Open PDF page" : "Open PDF page"}
        </button>
      </figcaption>
    </figure>
  );
}

export function TextbookImages({ items, onOpen }) {
  if (!items?.length) return null;
  return (
    <section className="textbook-images" aria-label="Textbook images">
      <h3>From your textbook</h3>
      <p>
        Reference pages for this explanation. Open a page to zoom into its
        diagrams.
      </p>
      <div>
        {items.map((item) => (
          <TextbookImage key={item.imageUrl} item={item} onOpen={onOpen} />
        ))}
      </div>
    </section>
  );
}
