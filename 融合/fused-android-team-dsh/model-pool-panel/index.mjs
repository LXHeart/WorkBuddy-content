// This package is intentionally installed as a local link beside ../bundle.
// Resolve the Host entry through that stable sibling path, not a bare package
// dependency, because Node resolves a linked plugin from its real source path.
export { apply, inject } from '../bundle/panel.mjs';
export const name = 'fused-android-model-pool-panel';
