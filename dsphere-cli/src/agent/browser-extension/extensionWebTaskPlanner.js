/**
 * Re-export for MV3 resolution: `src/*.js` imports `../extensionWebTaskPlanner.js` relative to the
 * extension package root so **both** unpacked loads (`browser-extension/`) and `dist/` builds work.
 * `scripts/build.js` copies the real file into `dist/extensionWebTaskPlanner.js`.
 */
export { executeExtensionPlanStepRpc } from '../extensionWebTaskPlanner.js';
