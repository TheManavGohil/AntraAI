import React from "react";
import { brand } from "../../shared/brand.mjs";
export default function Brand({ symbol = false, inverse = false }) {
  return (
    <img
      className={symbol ? "brand-symbol" : "brand-wordmark"}
      src={`/brand/${symbol ? "symbol" : inverse ? "logo-reversed" : "logo"}.svg`}
      alt={symbol ? "" : brand.name}
    />
  );
}
