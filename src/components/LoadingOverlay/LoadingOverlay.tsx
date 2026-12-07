import { tr } from "../../localization.ts";
import { lockPageScroll } from "../../tricks/scroll-lock.ts";
import { renderToStaticMarkup } from "react-dom/server";

type LoadingOverlayElement = HTMLDivElement & { releaseScrollLock: () => void };

const activeLoaders = new Map<HTMLElement, number>();

const nextPaint = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

function LoadingIndicator({ message }: { message: string }) {
  return <div className="loading-indicator"><span className="loading-spinner" aria-hidden="true" /><span>{message}</span></div>;
}

export function LoadingOverlay({ message, className = "", contained = false }: { message: string; className?: string; contained?: boolean }) {
  return <div className={`loading-overlay${contained ? " loading-overlay--contained" : ""}${className ? ` ${className}` : ""}`} role="status" aria-live="assertive">
    <LoadingIndicator message={message} />
  </div>;
}

const overlay = (message: string, host: HTMLElement) => {
  const contained = host !== document.body;
  const element = document.createElement("div") as LoadingOverlayElement;
  element.className = `loading-overlay loading-overlay--imperative${contained ? " loading-overlay--contained" : ""}`;
  element.setAttribute("role", "status");
  element.setAttribute("aria-live", "assertive");
  element.innerHTML = renderToStaticMarkup(<LoadingIndicator message={message} />);
  host.append(element);
  element.releaseScrollLock = contained ? () => {} : lockPageScroll();
  return element;
};

export async function withLoading<T>(task: () => T | Promise<T>, message = tr("processing"), host: HTMLElement = document.body): Promise<T> {
  const existing = Array.from(host.children).find((element): element is LoadingOverlayElement => element.classList.contains("loading-overlay--imperative"));
  const element = existing || overlay(message, host);
  activeLoaders.set(host, (activeLoaders.get(host) || 0) + 1);
  await nextPaint();
  try {
    return await task();
  } finally {
    const remaining = (activeLoaders.get(host) || 1) - 1;
    if (remaining) activeLoaders.set(host, remaining);
    else { activeLoaders.delete(host); element.releaseScrollLock(); element.remove(); }
  }
}

export function withWorkspaceLoading<T>(task: () => T | Promise<T>, message = tr("processing")) {
  const workspace = document.querySelector<HTMLElement>("main.workspace");
  return withLoading(task, message, workspace || document.body);
}

window.withLoading = withLoading;
