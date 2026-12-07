import { useId, type ReactNode } from "react";
import "./Tooltip.css";

export default function Tooltip({ children, content }: { children: ReactNode; content: ReactNode }) {
  const id = useId();
  return <span className="tooltip-trigger" tabIndex={0} aria-describedby={id}>{children}<span className="tooltip-content" role="tooltip" id={id}>{content}</span></span>;
}
