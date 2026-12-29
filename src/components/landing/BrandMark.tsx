import type { CSSProperties } from "react";

export default function BrandMark({
  size = 24,
  className,
  style,
}: {
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span
      aria-hidden="true"
      className={className}
      style={{
        display: "inline-block",
        flexShrink: 0,
        width: size,
        height: size,
        backgroundColor: "currentColor",
        WebkitMask: "url(/butterfly.svg) center / contain no-repeat",
        mask: "url(/butterfly.svg) center / contain no-repeat",
        ...style,
      }}
    />
  );
}
