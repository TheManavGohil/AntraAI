import React, { useId } from "react";

// Original vector illustration. Scientific constructions use the other templates.
export default function EverydayMirror({ fraction = 1 }) {
  const id = useId().replace(/:/g, "");
  return (
    <figure className="everyday-mirror">
      <svg
        viewBox="0 0 640 400"
        role="img"
        aria-label="An everyday plane mirror illustration"
      >
        <defs>
          <linearGradient id={`${id}-glass`} x2="1" y2="1">
            <stop stopColor="#c9ebe7" />
            <stop offset=".55" stopColor="#f1fcfb" />
            <stop offset="1" stopColor="#a8d7df" />
          </linearGradient>
          <clipPath id={`${id}-frame`}>
            <rect x="363" y="42" width="198" height="268" rx="95" />
          </clipPath>
        </defs>
        <rect x="18" y="18" width="604" height="348" rx="45" fill="#f8f1e7" />
        <circle cx="130" cy="115" r="75" fill="#f0dfcd" opacity=".6" />
        <path
          d="M350 333H590"
          stroke="#ba9675"
          strokeWidth="14"
          strokeLinecap="round"
        />
        <rect x="350" y="30" width="225" height="294" rx="110" fill="#548c8b" />
        <rect
          x="363"
          y="42"
          width="198"
          height="268"
          rx="95"
          fill={`url(#${id}-glass)`}
        />
        <g clipPath={`url(#${id}-frame)`} opacity={Math.max(0.12, fraction)}>
          <path d="M414 310V245Q460 205 505 245V310" fill="#d2acbe" />
          <rect x="447" y="195" width="24" height="43" rx="10" fill="#cd926b" />
          <ellipse cx="460" cy="152" rx="39" ry="54" fill="#e5af87" />
          <path
            d="M422 158V124Q425 77 465 91Q509 91 499 153L485 143V119Q449 137 427 122Z"
            fill="#314b50"
          />
          <circle cx="444" cy="150" r="3" fill="#314b50" />
          <circle cx="476" cy="150" r="3" fill="#314b50" />
          <path
            d="M449 177Q460 186 471 177"
            stroke="#975e59"
            strokeWidth="3"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M377 90L540 250M384 70L548 230"
            stroke="#fff"
            opacity=".48"
            strokeWidth="14"
          />
        </g>
        <g opacity={Math.max(0.15, Math.min(1, fraction * 2))}>
          <path d="M77 347V252Q139 198 201 249L221 347" fill="#a66986" />
          <path
            d="M83 272L58 343M196 264L232 321"
            stroke="#bd839e"
            strokeWidth="28"
            strokeLinecap="round"
          />
          <rect x="128" y="185" width="30" height="49" rx="13" fill="#ca906a" />
          <path
            d="M107 127Q96 95 126 81Q180 65 185 118L187 169Q179 207 143 203Q103 196 102 157"
            fill="#e5af87"
          />
          <path
            d="M104 174Q80 137 95 103Q108 71 149 75Q185 77 187 119Q156 135 125 111Q119 135 123 174Z"
            fill="#314b50"
          />
          <path d="M174 146L192 155L178 161" fill="#e5af87" />
          <circle cx="173" cy="140" r="3" fill="#314b50" />
        </g>
        <path d="M301 331Q266 280 282 241Q312 266 301 331" fill="#83aaa0" />
        <path d="M304 333Q336 278 324 253Q294 270 304 333" fill="#a3bfa3" />
        <path d="M278 327H327L320 361H286Z" fill="#c48a68" />
      </svg>
      <figcaption>
        Everyday example · Original illustration, not to scale
      </figcaption>
    </figure>
  );
}
