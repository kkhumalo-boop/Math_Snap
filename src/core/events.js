/**
 * Lightweight pub/sub event bus to decouple engines, stage layers, and studios.
 * Modules emit canonical events instead of directly importing cross-module DOM renderers.
 */

export const EVENTS = Object.freeze({
  RENDER_ALL: 'render:all',
  RENDER_OVERLAYS: 'render:overlays',
  RENDER_INK: 'render:ink',
  RENDER_RULERS: 'render:rulers',
  RENDER_GRAPH_PREVIEW: 'render:graph-preview',
  STUDIO_SYNC: 'studio:sync',
  HISTORY_CHANGED: 'history:changed',
  VIEWPORT_CHANGED: 'viewport:changed',
  PAGE_CHANGED: 'page:changed',
  TOOL_CHANGED: 'tool:changed',
});

const listeners = new Map();

/**
 * Subscribe to an application event.
 * @param {string} event
 * @param {(payload?: any) => void} handler
 * @returns {() => void} Unsubscribe callback
 */
export function on(event, handler) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(handler);
  return () => off(event, handler);
}

/**
 * Subscribe to an application event for a single invocation.
 * @param {string} event
 * @param {(payload?: any) => void} handler
 * @returns {() => void} Unsubscribe callback
 */
export function once(event, handler) {
  const unsub = on(event, (payload) => {
    unsub();
    handler(payload);
  });
  return unsub;
}

/**
 * Unsubscribe a handler from an application event.
 * @param {string} event
 * @param {(payload?: any) => void} handler
 */
export function off(event, handler) {
  listeners.get(event)?.delete(handler);
}

/**
 * Emit an application event to all current listeners.
 * @param {string} event
 * @param {any} [payload]
 */
export function emit(event, payload) {
  const handlers = listeners.get(event);
  if (!handlers) return;
  for (const handler of [...handlers]) {
    handler(payload);
  }
}

export const bus = { on, once, off, emit, EVENTS };
