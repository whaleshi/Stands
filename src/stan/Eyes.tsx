import type { Expression } from "./model";
export default function EyePair({
  expression,
  side = false,
  only,
}: {
  expression: Expression;
  side?: boolean;
  only?: "left" | "right";
}) {
  function eye(x: number, right: boolean) {
    let h = 64,
      w = 27,
      angle = 13,
      dy = 0;
    if (expression === "兴奋") {
      h = 74;
      w = 30;
      dy = -5;
    }
    if (expression === "惊讶") {
      h = 72;
      w = 35;
      dy = -4;
    }
    if (expression === "得意") {
      h = 33;
      dy = 8;
      angle = right ? 16 : -9;
    }
    if (expression === "怀疑") {
      h = right ? 32 : 58;
      dy = right ? 13 : 0;
      angle = right ? 28 : 5;
    }
    if (expression === "难过") {
      h = 45;
      dy = 13;
      angle = right ? -14 : 23;
    }
    if (expression === "困倦") {
      h = 17;
      dy = 23;
      angle = 7;
    }
    if (expression === "无语") {
      h = 10;
      w = 32;
      dy = 27;
      angle = 0;
    }
    if (expression === "生气") {
      h = 40;
      dy = 12;
      angle = right ? 29 : -16;
    }
    if (expression === "眨眼" && right) {
      h = 9;
      dy = 28;
      w = 32;
      angle = -6;
    }
    if (expression === "思考") {
      h = right ? 42 : 56;
      angle = right ? -6 : 20;
      dy = -3;
    }
    if (expression === "开心")
      return (
        <path
          key={x}
          d={`M${x - 13} 456 Q${x} 420 ${x + 16} 451`}
          fill="none"
          stroke="currentColor"
          strokeWidth="13"
          strokeLinecap="round"
        />
      );
    return (
      <rect
        key={x}
        x={x - w / 2}
        y={412 + dy}
        width={w}
        height={h}
        rx={Math.min(w / 2, h / 2)}
        transform={`rotate(${angle} ${x} 444)`}
      />
    );
  }
  if (only) return eye(only === "left" ? 322 : 386, only === "right");
  return (
    <>
      {eye(side ? 249 : 322, false)}
      {!side && eye(386, true)}
    </>
  );
}
