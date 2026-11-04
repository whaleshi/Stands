import { resolveIpfsUri } from "../../lib/ipfs";
import { useState, useEffect, useId } from "react";
import { motion, useReducedMotion } from "motion/react";
import { useI18n } from "../../hooks/useI18n";
type Shape = "minus" | "menu" | "close" | "plus" | "check" | "arrow" | "play" | "pause" | "spark";
const shapes: Record<Shape, number[][]> = {
  minus: [[5, 12, 19, 12, 1], [12, 12, 12, 12, 0], [12, 12, 12, 12, 0]],
  spark: [[8, 7, 16, 17, 1], [6, 12, 18, 12, 1], [8, 17, 16, 7, 1]],
  menu: [
    [4, 6, 20, 6, 1],
    [4, 12, 20, 12, 1],
    [4, 18, 20, 18, 1],
  ],
  close: [
    [6, 6, 18, 18, 1],
    [6, 18, 18, 6, 1],
    [12, 12, 12, 12, 0],
  ],
  plus: [
    [5, 12, 19, 12, 1],
    [12, 5, 12, 19, 1],
    [12, 12, 12, 12, 0],
  ],
  check: [
    [5, 12, 10, 17, 1],
    [10, 17, 20, 6, 1],
    [12, 12, 12, 12, 0],
  ],
  arrow: [
    [4, 12, 20, 12, 1],
    [14, 6, 20, 12, 1],
    [20, 12, 14, 18, 1],
  ],
  play: [
    [7, 4, 20, 12, 1],
    [20, 12, 7, 20, 1],
    [7, 20, 7, 4, 1],
  ],
  pause: [
    [8, 5, 8, 19, 1],
    [16, 5, 16, 19, 1],
    [12, 12, 12, 12, 0],
  ],
};
export function MorphIcon({
  shape,
  size = 20,
  strokeWidth,
  drawIn = false,
}: {
  shape: Shape;
  size?: number;
  strokeWidth?: number;
  drawIn?: boolean;
}) {
  const reduced = useReducedMotion();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth ?? "var(--icon-stroke-width)"}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {shapes[shape].map(([x1, y1, x2, y2, opacity], i) => (
        <motion.line
          key={i}
          animate={{ x1, y1, x2, y2, opacity }}
          initial={drawIn && !reduced ? { x1: 12, y1: 12, x2: 12, y2: 12, opacity: 0 } : false}
          transition={
            reduced
              ? { duration: 0 }
              : { type: "spring", stiffness: 420, damping: 32 }
          }
        />
      ))}
    </svg>
  );
}
export function StandsLogoIcon({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="var(--icon-stroke-width)"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 8.1c0-1 .6-1.7 1.6-2.2l7.9-3.6a2.6 2.6 0 0 1 2.3.1l2.9 1.5c.9.5 1.3 1.2 1.3 2.1v2.6c0 1.3-1.4 2-2.6 1.5l-4.1-1.8c-.9-.4-1.2-.9-1.2-1.8V6l-2.3 1.3c-1.2.7-1.2 1.7.1 2.3l8.4 3.3c1.1.5 1.7 1.3 1.7 2.3v1c0 1-.6 1.7-1.6 2.2l-7.5 3.2a2.5 2.5 0 0 1-2.2-.1l-3.4-1.8c-.9-.5-1.3-1.1-1.3-2v-2.6c0-1.3 1.4-2 2.6-1.5l4.1 1.8c.9.4 1.2.9 1.2 1.8v.6l2.1-1.2c1.1-.7 1.1-1.8-.1-2.3l-8.2-3.4C4.6 10.4 4 9.6 4 8.6Z" />
    </svg>
  );
}

export function Artwork({
  kind,
  color,
  className = "",
  image,
}: {
  kind: string;
  color: string;
  className?: string;
  image?: string;
}) {
  const { t } = useI18n();
  const fallbackId = useId();
  const [failedImage, setFailedImage] = useState<string | undefined>(), [loadedImage, setLoadedImage] = useState<string | undefined>();
  const loaded = !!image && loadedImage === image;
  const fallback = <g className="token-image-fallback"><rect width="120" height="120" rx="30" fill="var(--raised)"/><mask id={fallbackId} x="0" y="0" width="120" height="120" maskUnits="userSpaceOnUse" style={{ maskType: "luminance" }}><image href="/assets/logo.png" width="120" height="120"/></mask><rect width="120" height="120" fill="var(--muted)" opacity=".35" mask={`url(#${fallbackId})`}/></g>;
  if ((kind === "brand" && !image) || (!!image && failedImage === image))
    return (
      <svg
        className={className}
        viewBox="0 0 120 120"
        role="img"
        aria-label={t("Stands 默认代币图像", "Stands default token image")}
        style={{ borderRadius: "25%", overflow: "hidden" }}
      >
        {fallback}
      </svg>
    );
  if (image)
    return (
      <svg
        className={className}
        viewBox="0 0 120 120"
        role="img"
        aria-label={loaded ? t("代币图像", "Token image") : t("Stands 默认代币图像", "Stands default token image")}
        style={{ borderRadius: "25%", overflow: "hidden" }}
      >
        <g opacity={loaded ? 0 : 1}>{fallback}</g>
        <image
          href={resolveIpfsUri(image)}
          width="120"
          height="120"
          preserveAspectRatio="xMidYMid slice"
          opacity={loaded ? 1 : 0}
          onLoad={() => setLoadedImage(image)}
          onError={() => setFailedImage(image)}
        />
      </svg>
    );
  return (
    <svg
      className={className}
      viewBox="0 0 120 120"
      fill="none"
      role="img"
      aria-label={t("代币插画", "Token artwork")}
    >
      <rect width="120" height="120" rx="30" fill={color} />
      {kind === "orbit" ? (
        <>
          <circle cx="60" cy="60" r="24" fill="#f9f6ee" />
          <ellipse
            cx="60"
            cy="60"
            rx="45"
            ry="14"
            transform="rotate(-35 60 60)"
            stroke="#203954"
            strokeWidth="7"
          />
          <circle cx="95" cy="30" r="7" fill="#203954" />
          <circle cx="36" cy="29" r="3" fill="white" />
        </>
      ) : kind === "sun" ? (
        <>
          <path
            d="M60 15v12M60 93v12M15 60h12M93 60h12M28 28l9 9M83 83l9 9M28 92l9-9M83 37l9-9"
            stroke="#7c3c22"
            strokeWidth="6"
            strokeLinecap="round"
          />
          <circle cx="60" cy="60" r="25" fill="#fff4df" />
          <path
            d="M49 63q11 12 22 0"
            stroke="#7c3c22"
            strokeWidth="4"
            strokeLinecap="round"
          />
        </>
      ) : kind === "mountain" ? (
        <>
          <circle cx="86" cy="31" r="12" fill="#f8f5dc" />
          <path d="M7 96L47 31l29 45 13-24 28 44" fill="#315443" />
          <path d="M34 53l13-22 14 22-14-7z" fill="#f9f6ef" />
          <path
            d="M8 98h104"
            stroke="#f9f6ef"
            strokeWidth="5"
            strokeLinecap="round"
          />
        </>
      ) : kind === "flower" ? (
        <>
          <g fill="#974b75">
            <ellipse cx="60" cy="41" rx="15" ry="24" />
            <ellipse cx="60" cy="79" rx="15" ry="24" />
            <ellipse cx="41" cy="60" rx="24" ry="15" />
            <ellipse cx="79" cy="60" rx="24" ry="15" />
          </g>
          <circle cx="60" cy="60" r="14" fill="#f8e7a2" />
        </>
      ) : kind === "moon" ? (
        <>
          <path d="M76 21a39 39 0 1 0 23 60A35 35 0 0 1 76 21" fill="#484a7d" />
          <path d="m86 35 3 8 9 3-9 3-3 8-3-8-8-3 8-3z" fill="#fff7dd" />
          <circle cx="31" cy="29" r="3" fill="#fff7dd" />
        </>
      ) : (
        <>
          <circle cx="60" cy="60" r="36" fill="#fff8df" />
          <path
            d="M40 65q20 29 40 0"
            stroke="#786023"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <ellipse cx="46" cy="49" rx="3" ry="5" fill="#786023" />
          <ellipse cx="74" cy="49" rx="3" ry="5" fill="#786023" />
        </>
      )}
    </svg>
  );
}
