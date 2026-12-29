"use client";

import { ReactNode } from "react";
import { animated, useReducedMotion, useSpring } from "@react-spring/web";

interface SpringRevealProps {
  children: ReactNode;
  className?: string;
  delay?: number;
}

export default function SpringReveal({
  children,
  className,
  delay = 0,
}: SpringRevealProps) {
  const reducedMotion = useReducedMotion();
  const style = useSpring({
    from: { opacity: 0, transform: "translateY(16px) scale(0.985)" },
    to: { opacity: 1, transform: "translateY(0px) scale(1)" },
    config: { tension: 280, friction: 22, mass: 0.9 },
    delay,
    immediate: Boolean(reducedMotion),
  });

  return (
    <animated.div style={style} className={className}>
      {children}
    </animated.div>
  );
}
