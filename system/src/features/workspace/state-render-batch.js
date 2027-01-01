
(function () {
  "use strict";
  if (!window.__taggerCoreReady) return;
  let restoreDepth = 0;
  let pendingRender = false;
  const previousRenderPrompt = renderPrompt;
  renderPrompt = function renderPromptQueuedRender() {
    if (restoreDepth) { pendingRender = true; return; }
    return previousRenderPrompt.apply(this, arguments);
  };
  const previousApplyState = applyState;
  applyState = function applyStateQueuedRender() {
    const previousSuppress = suppressAutoSave;
    suppressAutoSave = true;
    restoreDepth++;
    try {
      return previousApplyState.apply(this, arguments);
    } finally {
      restoreDepth--;
      try {
        if (!restoreDepth && pendingRender) {
          pendingRender = false;
          // Finish all registry restoration before capturing/rendering state.
          renderPrompt();
        }
      } finally { suppressAutoSave = previousSuppress; }
    }
  };
})();
