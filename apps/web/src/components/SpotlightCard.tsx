"use client";

import React from "react";

interface SpotlightCardProps extends React.HTMLAttributes<HTMLElement> {
  as?: "article" | "section" | "div";
  children: React.ReactNode;
}

export function SpotlightCard({
  as = "div",
  className = "",
  children,
  onPointerMove,
  ...rest
}: SpotlightCardProps) {
  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = `${Math.round(e.clientX - rect.left)}px`;
    const y = `${Math.round(e.clientY - rect.top)}px`;
    e.currentTarget.style.setProperty("--mx", x);
    e.currentTarget.style.setProperty("--my", y);
    onPointerMove?.(e);
  };

  const Tag = as;
  return (
    <Tag
      className={`card hud-card ${className}`.trim()}
      onPointerMove={handlePointerMove}
      {...rest}
    >
      {children}
    </Tag>
  );
}
