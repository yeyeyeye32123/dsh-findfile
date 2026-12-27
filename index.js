/**
 * Host half: one Session projection that folds files mentioned in the
 * conversation into folder locations for the Client header panel.
 */
import {
  PROJECTION_KEY,
  STATE_VERSION,
  applySessionEvent,
  buildView,
  createInitialState,
  stateSchema,
  viewSchema,
} from './projection.js';

export const inject = ['sessionProjections'];

// `wire.view` is compared by reference on every committed event; an immutable
// state maps to one stable view object so internal state churn that does not
// change the client payload publishes nothing.
const viewCache = new WeakMap();

function cachedView(state) {
  const hit = viewCache.get(state);
  if (hit !== undefined) return hit;
  const view = buildView(state);
  viewCache.set(state, view);
  return view;
}

export const fileFoldersProjection = {
  key: PROJECTION_KEY,
  stateVersion: STATE_VERSION,
  stateSchema,
  init: header => createInitialState(header),
  apply: (state, event) => applySessionEvent(state, event),
  wire: {
    viewSchema,
    view: state => cachedView(state),
    summary: false,
  },
};

export function apply(ctx) {
  Promise.resolve(ctx.sessionProjections.register(fileFoldersProjection)).catch((error) => {
    console.error('[file-folders] could not register the session projection:', error);
  });
}
