/**
 * Remembers the page the rider came from inside the app, so "Back" can go
 * back through the browser history (instant, reuses the page already loaded)
 * instead of loading the page again from the server.
 */
let current: string | null = null;
let previous: string | null = null;

export function recordPath(path: string) {
  if (path === current) return;
  previous = current;
  current = path;
}

export function previousPath() {
  return previous;
}

let popped = false;

/** Called on the browser's popstate (any back or forward step). */
export function markPopped() {
  popped = true;
}

/** True once after a back or forward step. */
export function takePopped() {
  const was = popped;
  popped = false;
  return was;
}
