// Parse arithmetic only; never execute the expression as JavaScript.
export function evaluateDimension(expression: string): number | null {
  const source = expression.replace(/\s+/g, "").replace(/,/g, ".");
  if (!source || source.length > 200) return null;
  let position = 0;
  function factor(): number {
    const sign = source[position];
    if (sign === "+" || sign === "-") {
      position++;
      return (sign === "-" ? -1 : 1) * factor();
    }
    if (source[position] === "(") {
      position++;
      const value = sum();
      if (source[position++] !== ")") throw new Error("Unclosed parenthesis");
      return value;
    }
    const number = /^(?:\d+(?:\.\d*)?|\.\d+)/.exec(source.slice(position));
    if (!number) throw new Error("Expected number");
    position += number[0].length;
    return Number(number[0]);
  }
  function product(): number {
    let value = factor();
    while (source[position] === "*" || source[position] === "/") {
      const operator = source[position++];
      const right = factor();
      if (operator === "/" && right === 0) throw new Error("Division by zero");
      value = operator === "*" ? value * right : value / right;
    }
    return value;
  }
  function sum(): number {
    let value = product();
    while (source[position] === "+" || source[position] === "-") {
      const operator = source[position++];
      const right = product();
      value = operator === "+" ? value + right : value - right;
    }
    return value;
  }
  try {
    const value = sum();
    return position === source.length && Number.isFinite(value) && value > 0 ? value : null;
  } catch { return null; }
}
