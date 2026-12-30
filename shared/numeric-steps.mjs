// A bounded arithmetic parser for numeric worked steps. Never eval model text.
function value(expression) {
  const tokens = expression.match(/(?:\d+(?:\.\d*)?|\.\d+)|[()+\-*/^]/g) || [];
  if (tokens.length > 100) throw new Error("Numeric step is too complex.");
  let index = 0,
    depth = 0;
  function parse(min = 0) {
    if (++depth > 40) throw new Error("Numeric step is too complex.");
    let t = tokens[index++],
      n;
    if (t === "+" || t === "-") {
      n = parse(25);
      if (t === "-") n = -n;
    } else if (t === "(") {
      n = parse();
      if (tokens[index++] !== ")")
        throw new Error("Invalid numeric parentheses.");
    } else if (t && /^\d|^\.\d/.test(t)) n = Number(t);
    else throw new Error("Invalid numeric step.");
    while (index < tokens.length) {
      const op = tokens[index],
        prec = { "+": 10, "-": 10, "*": 20, "/": 20, "^": 30 }[op];
      if (prec === undefined || prec < min) break;
      index++;
      const right = parse(op === "^" ? prec : prec + 1);
      if (op === "/" && right === 0)
        throw new Error("Division by zero in a worked step.");
      if (op === "^" && Math.abs(right) > 12)
        throw new Error("Numeric exponent is too large.");
      n =
        op === "+"
          ? n + right
          : op === "-"
            ? n - right
            : op === "*"
              ? n * right
              : op === "/"
                ? n / right
                : n ** right;
      if (!Number.isFinite(n)) throw new Error("Numeric step is not finite.");
    }
    depth--;
    return n;
  }
  const result = parse();
  if (index !== tokens.length) throw new Error("Invalid numeric step.");
  return result;
}
export function validateNumericSteps(scenes) {
  for (const s of scenes) {
    for (const raw of [
      ...(s.bullets || []),
      ...(s.visualSpec?.kind === "equations" ? s.visualSpec.items : []),
    ]) {
      const text = raw
        .replaceAll("−", "-")
        .replaceAll("×", "*")
        .replaceAll("÷", "/")
        .replaceAll("²", "^2")
        .replaceAll("³", "^3");
      const parts = text.split("=").map((s) => s.trim());
      if (
        parts.length < 2 ||
        parts.some((p) => !p || !/^[\d\s.+\-*/^()]+$/.test(p))
      )
        continue;
      const numbers = parts.map(value);
      if (
        numbers.some(
          (n) =>
            Math.abs(n - numbers[0]) > 1e-8 * Math.max(1, Math.abs(numbers[0])),
        )
      )
        throw new Error(
          "A numeric worked step contains an incorrect equality. Recalculate every intermediate step.",
        );
    }
  }
}
