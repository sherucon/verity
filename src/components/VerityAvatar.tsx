"use client";

import { animated, useReducedMotion, useSpring } from "@react-spring/web";

interface VerityAvatarProps {
  thinking: boolean;
  size?: number | string;
  className?: string;
}

export default function VerityAvatar({
  thinking,
  size = "1lh",
  className = "",
}: VerityAvatarProps) {
  const reducedMotion = useReducedMotion();
  const blobSpring = useSpring({
    opacity: thinking ? 1 : 0,
    transform: thinking
      ? "scale(1) rotate(0deg)"
      : "scale(0.55) rotate(22deg)",
    config: { tension: 280, friction: 20, mass: 0.9 },
    immediate: Boolean(reducedMotion),
  });
  const butterflySpring = useSpring({
    opacity: thinking ? 0 : 1,
    transform: thinking
      ? "scale(0.55) rotate(-22deg)"
      : "scale(1) rotate(0deg)",
    config: { tension: 280, friction: 20, mass: 0.9 },
    immediate: Boolean(reducedMotion),
  });

  return (
    <span
      aria-hidden="true"
      className={`relative inline-block shrink-0 ${className}`}
      style={{ width: size, height: size }}
    >
      <animated.span
        className="pointer-events-none absolute inset-0 block"
        style={blobSpring}
      >
        <span
          className={`verity-avatar-shape verity-avatar-blob block h-full w-full ${
            thinking && !reducedMotion ? "verity-blob-spin" : ""
          }`}
        />
      </animated.span>
      <animated.span
        className="verity-avatar-shape verity-avatar-butterfly pointer-events-none absolute inset-0 block"
        style={butterflySpring}
      />
    </span>
  );
}
