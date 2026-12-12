// One module graph gives every scenario the same browser lifecycle while Vitest still reports
// each behavioral guarantee independently.
import "./app-shell.acceptance.mjs";
import "./card-image.acceptance.mjs";
import "./page-structure.acceptance.mjs";
import "./suggestion-list.acceptance.mjs";
