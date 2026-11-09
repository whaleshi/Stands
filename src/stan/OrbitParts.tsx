import type { ReactNode } from "react";
import type { Expression, Pose } from "./model";
import type { TurnGeometry } from "./turn";
import EyePair from "./Eyes";
import { raisedArmPath } from "./raised-geometry";
import { handDetails } from "./hand-masters";
import { turnValue } from "./turn";
import { LOGO_PATH } from "./brand";
type Props = {
  turn: TurnGeometry;
  pose: Pose;
  expression: Expression;
  look: { x: number; y: number };
  fill: string;
  hand: string;
  ink: string;
  id: string;
  armAnimation?: ReactNode;
  blinkAnimation?: ReactNode;
  faceAnimation?: ReactNode;
  handAnimation?: ReactNode;
  creaseAnimations?: Partial<Record<"fist" | "thumb" | "peace", ReactNode>>;
};
export default function OrbitParts({
  turn: g,
  pose: p,
  expression,
  look,
  fill,
  hand,
  ink,
  id,
  armAnimation,
  blinkAnimation,
  faceAnimation,
  handAnimation,
  creaseAnimations,
}: Props) {
  const primary = g.signed >= 0 ? "left" : "right";
  const sourceX = { left: 322, right: 386 };
  const chestX = g.faceCenter + (349.695 - 354) * g.cos - 152 * g.sin;
  const chestScale =
    0.29 * Math.sqrt(g.cos * g.cos + 0.36 * 0.36 * g.sin * g.sin);
  return (
    <>
      <g data-layer="feet" fill={hand}>
        <path d={g.farFoot} />
        <path d={g.nearFoot} />
      </g>
      <g data-layer="raised-arm" transform={`rotate(${p.arm} ${g.pivot})`}>
        {armAnimation}
        <defs>
          <path id={`raised-shape-${id}`} data-layer="raised-silhouette" d={raisedArmPath(g.angle, p)}>
            {handAnimation}
          </path>
        </defs>
        <g data-layer="upper-arm" fill={hand}>
          <use href={`#raised-shape-${id}`} />
        </g>
        <clipPath id={`palm-clip-${id}`}>
          <use href={`#raised-shape-${id}`} />
        </clipPath>
        <g data-layer="palm-and-fingers" clipPath={`url(#palm-clip-${id})`}>
          <g
            data-layer="finger-creases"
            opacity={Math.max(0, g.cos)}
            transform={`translate(${turnValue([161, 278, 543, 426], g.angle)} ${turnValue([330, 310, 330, 310], g.angle)}) scale(${Math.max(0, g.cos)} 1) translate(-161 -330)`}
            fill="none"
            stroke="#000"
            strokeOpacity=".18"
            strokeWidth="3"
            strokeLinecap="round"
          >
            {handDetails.map((detail) => (
              <g
                key={detail.channel}
                data-fold={detail.channel}
                opacity={p[detail.channel] * detail.opacity}
              >
                {creaseAnimations?.[detail.channel]}
                <path d={detail.path} />
              </g>
            ))}
          </g>
        </g>
      </g>
      <path data-layer="lower-arm-behind" d={g.lower} fill={hand} />
      <path data-layer="body" d={g.body} fill={fill} />
      {g.nearArm > 0.001 && (
        <path
          data-layer="lower-arm"
          d={g.lower}
          fill={fill}
          opacity={g.nearArm}
          filter={`url(#soft-${id})`}
          mask={`url(#arm-mask-${id})`}
        />
      )}
      {g.face > 0.001 && (
        <g clipPath={`url(#side-clip-${id})`}>
          <g
            data-layer="face-look"
            transform={`translate(${(p.eyeX + look.x) * (1 - Math.abs(g.sin) * 0.55)} ${p.eyeY + look.y})`}
            color={ink}
            fill={ink}
          >
            {faceAnimation}
            <g transform="translate(0 444)">
              <g data-layer="blink" transform={`scale(1 ${p.open})`}>
                {blinkAnimation}
                <g transform="translate(0 -444)">
                  {(["left", "right"] as const).map((eye) => {
                    const width = g.face * (eye === primary ? 1 : g.secondEye);
                    if (width < 0.001) return null;
                    const x =
                      g.faceCenter + (sourceX[eye] - 354) * g.cos - 107 * g.sin;
                    return (
                      <g
                        key={eye}
                        transform={`translate(${x} 444) scale(${width} 1) translate(${-sourceX[eye]} -444)`}
                      >
                        <EyePair expression={expression} only={eye} />
                      </g>
                    );
                  })}
                </g>
              </g>
            </g>
          </g>
          <path
            data-layer="chest-s"
            d={LOGO_PATH}
            fill={ink}
            transform={`translate(${chestX} 536) scale(${chestScale * g.face} .29) translate(-95.5 0)`}
          />
        </g>
      )}
    </>
  );
}
