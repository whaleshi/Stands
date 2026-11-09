import { memo, useId } from "react";
import type {
  Action,
  Expression,
  Pose,
  Theme,
  View,
  HandGesture,
} from "./model";
import { motion, mix, isHandAction, HAND_PERIOD } from "./model";
export { default as EyePair } from "./Eyes";
import OrbitParts from "./OrbitParts";
import { raisedArmPath } from "./raised-geometry";
import { handDetails } from "./hand-masters";
import { turnGeometry, viewAngle } from "./turn";
const BODY =
  "M174 518 C184 438 269 329 347 320 C442 304 514 401 539 518 C553 579 551 650 518 699 C485 747 440 755 356 754 C275 759 224 747 192 708 C159 670 158 588 174 518 Z";
const ARM =
  // Extend the rounded shoulder beneath the body so rotation never exposes a cut edge.
  "M226 558 C163 530 123 455 123 389 Q165 408 206 391 C206 415 216 436 226 446 C246 465 261 497 252 526 Q244 550 226 558 Z";
const HAND =
  "M123 389 C102 377 79 353 64 327 C54 309 56 293 68 286 C84 277 96 285 117 308 L92 276 C80 258 86 242 100 235 C116 228 131 238 141 257 L155 282 L139 241 C131 222 142 208 158 208 C180 206 190 224 196 248 L202 285 L220 267 C236 251 253 253 263 267 C274 282 264 296 251 310 C219 341 202 359 206 391 L206 394 Q165 411 123 392 L123 389 Z";
const SHORT =
  "M522 506 C542 524 567 566 577 599 C588 637 568 657 546 654 C526 652 514 629 510 599 Z";
const SIDE_BODY =
  "M205 533 C211 447 242 361 302 328 C356 298 411 327 449 382 C489 438 514 524 513 588 C515 685 471 745 389 752 C296 764 225 739 208 667 C199 624 201 578 205 533 Z";
const SIDE_HAND =
  "M251 404 C248 373 242 350 236 332 C226 319 224 298 229 284 C232 276 238 274 244 278 C239 259 243 239 252 232 C257 227 263 229 268 235 C264 219 272 206 287 204 C312 201 323 224 326 252 C333 291 329 327 322 354 L308 395 Z";
const SIDE_SHORT =
  "M338 541 C335 568 320 590 319 618 C316 648 336 667 359 666 C394 665 415 634 413 602 C413 574 404 550 403 541 C391 555 355 555 338 541 Z";
type Props = {
  theme: Theme;
  view: View;
  expression: Expression;
  pose: Pose;
  look?: { x: number; y: number };
  animated?: Action;
  animatedHand?: HandGesture;
  className?: string;
  label?: string;
  transparent?: boolean;
  background?: boolean;
  rotation?: number;
};
const n = (x: number) => Math.round(x * 10000) / 10000;
function Animate({
  attribute,
  values,
  action,
}: {
  attribute: "translate" | "rotate" | "scale";
  values: (p: Pose) => string;
  action: Action;
}) {
  const d = isHandAction(action)
    ? HAND_PERIOD
    : action === "待机"
      ? 4.7
      : action === "困倦"
        ? 4
        : action === "庆祝"
          ? 3
          : action === "跳一下"
            ? 1.5
            : action === "点头"
              ? 1.5
              : action === "摇头"
                ? 1.7
                : action === "思考"
                  ? 4
                  : action === "得意"
                    ? 3
                    : 2.2;
  const poses = Array.from({ length: 61 }, (_, i) => {
    const t = (i / 60) * d;
    const pose = motion(action, t);
    return t > d - 0.22
      ? mix(pose, motion(action, t - d), (t - d + 0.22) / 0.22)
      : pose;
  });
  return (
    <animateTransform
      attributeName="transform"
      type={attribute}
      values={poses.map(values).join(";")}
      dur={`${d}s`}
      repeatCount="indefinite"
      calcMode="linear"
    />
  );
}
function Stan({
  theme,
  view,
  expression,
  pose: p,
  look = { x: 0, y: 0 },
  animated,
  animatedHand,
  className,
  label = "Stan 吉祥物",
  background = false,
  rotation,
}: Props) {
  const id = useId().replace(/:/g, "");
  const white = theme === "dark";
  const fill = `url(#body-${id})`;
  const hand = `url(#hand-${id})`;
  const ink = white ? "#000" : "#fff";
  const angle = rotation ?? viewAngle[view];
  const handAction =
    animatedHand && animatedHand !== "自然"
      ? animatedHand
      : animated && isHandAction(animated)
        ? animated
        : undefined;
  const turn = turnGeometry(angle);
  const armPivot = turn.pivot;
  // Reserve the full swept volume of jumping fingers, and center each silhouette.
  const frameX = turn.frameX;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`${frameX} 60 840 840`}
      width="740"
      height="740"
      className={className}
      role="img"
      aria-label={label}
      data-rotation={
        rotation !== undefined ? Math.round(rotation * 10) / 10 : undefined
      }
    >
      <defs>
        <radialGradient id={`body-${id}`} cx="33%" cy="22%" r="90%">
          <stop offset="0" stopColor={white ? "#fff" : "#353535"} />
          <stop offset=".66" stopColor={white ? "#fdfdfd" : "#222222"} />
          <stop offset="1" stopColor={white ? "#e2e2e2" : "#101010"} />
        </radialGradient>
        <linearGradient
          id={`hand-${id}`}
          gradientUnits="userSpaceOnUse"
          x1="90"
          y1="210"
          x2="470"
          y2="760"
        >
          <stop stopColor={white ? "#fff" : "#303030"} />
          <stop offset="1" stopColor={white ? "#ececec" : "#191919"} />
        </linearGradient>
        <clipPath id={`side-clip-${id}`}>
          <path d={turn.body} />
        </clipPath>
        <linearGradient id={`arm-blend-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#000" />
          <stop offset=".3" stopColor="#fff" />
        </linearGradient>
        <mask
          id={`arm-mask-${id}`}
          maskUnits="userSpaceOnUse"
          x="80"
          y="535"
          width="600"
          height="150"
        >
          <rect
            x="80"
            y="535"
            width="600"
            height="150"
            fill={`url(#arm-blend-${id})`}
          />
        </mask>
        <filter id={`soft-${id}`} x="-40%" y="-20%" width="180%" height="150%">
          <feDropShadow
            dx="0"
            dy="5"
            stdDeviation="5"
            floodColor="#000"
            floodOpacity={white ? ".12" : ".2"}
          />
        </filter>
      </defs>
      {background && (
        <rect
          x={frameX}
          y="60"
          width="840"
          height="840"
          fill={white ? "#000" : "#fff"}
        />
      )}
      <g data-layer="motion-translate" transform={`translate(0 ${n(p.y)})`}>
        {animated && (
          <Animate
            action={animated}
            attribute="translate"
            values={(p) => `0 ${n(p.y)}`}
          />
        )}
        <g transform="translate(335 752)">
          <g data-layer="motion-rotate" transform={`rotate(${n(p.angle)})`}>
            {animated && (
              <Animate
                action={animated}
                attribute="rotate"
                values={(p) => `${n(p.angle)}`}
              />
            )}
            <g
              data-layer="motion-scale"
              transform={`scale(${n(p.sx)} ${n(p.sy)})`}
            >
              {animated && (
                <Animate
                  action={animated}
                  attribute="scale"
                  values={(p) => `${n(p.sx)} ${n(p.sy)}`}
                />
              )}
              <g transform="translate(-335 -752)">
                <OrbitParts
                  turn={turn}
                  pose={p}
                  expression={expression}
                  look={look}
                  fill={fill}
                  hand={hand}
                  ink={ink}
                  id={id}
                  armAnimation={
                    animated ? (
                      <Animate
                        action={animated}
                        attribute="rotate"
                        values={(p) => `${n(p.arm)} ${armPivot}`}
                      />
                    ) : undefined
                  }
                  blinkAnimation={
                    animated ? (
                      <Animate
                        action={animated}
                        attribute="scale"
                        values={(p) => `1 ${n(p.open)}`}
                      />
                    ) : undefined
                  }
                  faceAnimation={
                    animated ? (
                      <Animate
                        action={animated}
                        attribute="translate"
                        values={(pose) =>
                          `${n(pose.eyeX * (1 - Math.abs(turn.sin) * 0.55))} ${n(pose.eyeY)}`
                        }
                      />
                    ) : undefined
                  }
                  handAnimation={
                    handAction ? (
                      <animate
                        attributeName="d"
                        values={Array.from({ length: 13 }, (_, i) =>
                          raisedArmPath(
                            angle,
                            motion(
                              handAction,
                              i === 12 ? 0 : (i / 12) * HAND_PERIOD,
                            ),
                          ),
                        ).join(";")}
                        dur={`${HAND_PERIOD}s`}
                        repeatCount="indefinite"
                        calcMode="linear"
                      />
                    ) : undefined
                  }
                  creaseAnimations={
                    handAction
                      ? Object.fromEntries(
                          handDetails.map((detail) => [
                            detail.channel,
                            <animate
                              key={detail.channel}
                              attributeName="opacity"
                              values={Array.from(
                                { length: 13 },
                                (_, i) =>
                                  motion(
                                    handAction,
                                    i === 12 ? 0 : (i / 12) * HAND_PERIOD,
                                  )[detail.channel] * detail.opacity,
                              ).join(";")}
                              dur={`${HAND_PERIOD}s`}
                              repeatCount="indefinite"
                            />,
                          ]),
                        )
                      : undefined
                  }
                />
              </g>
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
}

export default memo(Stan);
