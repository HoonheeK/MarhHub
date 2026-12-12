import React from "react";
import type { TagShapeKey } from "../core/emailPreferences";

export const TagShapeGlyph: React.FC<{
  shape: TagShapeKey;
  className?: string;
}> = ({ shape, className = "w-2.5 h-2.5 shrink-0" }) => {
  switch (shape) {
    case "square":
      return (
        <svg viewBox="0 0 12 12" fill="currentColor" className={className} aria-hidden="true">
          <rect x="2" y="2" width="8" height="8" rx="1.5" />
        </svg>
      );
    case "triangle":
      return (
        <svg viewBox="0 0 12 12" fill="currentColor" className={className} aria-hidden="true">
          <polygon points="6,1.5 11,10.5 1,10.5" />
        </svg>
      );
    case "diamond":
      return (
        <svg viewBox="0 0 12 12" fill="currentColor" className={className} aria-hidden="true">
          <polygon points="6,1 11,6 6,11 1,6" />
        </svg>
      );
    case "star":
      return (
        <svg viewBox="0 0 12 12" fill="currentColor" className={className} aria-hidden="true">
          <polygon points="6,1 7.55,4.15 11,4.65 8.5,7.08 9.09,10.5 6,8.88 2.91,10.5 3.5,7.08 1,4.65 4.45,4.15" />
        </svg>
      );
    case "flag":
      return (
        <svg viewBox="0 0 12 12" fill="currentColor" className={className} aria-hidden="true">
          <path d="M2.5 1.5h1.2v9H2.5v-9zm1.2.5h6.3l-1.4 2.5 1.4 2.5H3.7V2z" />
        </svg>
      );
    case "circle":
    default:
      return (
        <svg viewBox="0 0 12 12" fill="currentColor" className={className} aria-hidden="true">
          <circle cx="6" cy="6" r="4.2" />
        </svg>
      );
  }
};
