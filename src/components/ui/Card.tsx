// src/components/ui/Card.tsx
import * as React from "react";

export const Card = React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
  ({ className = "", ...props }, ref) => (
    <div
      ref={ref}
      className={`rounded-lg border border-border bg-card text-card-foreground shadow-sm transition-all duration-200 ${className}`}
      {...props}
    />
  ),
);
Card.displayName = "Card";
