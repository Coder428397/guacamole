const { mkdirSync, writeFileSync } = require('node:fs');
const { randomBytes } = require('node:crypto');

// Only the deployed function receives this per-build key, never the static assets.
mkdirSync('config/private', { recursive: true });
writeFileSync('config/private/demo.key', randomBytes(32), { mode: 0o600 });
