/**
 * Write the plugin's skill into dist/ for distribution: `dist/skills/jeeves-server/SKILL.md`, from server-core's `SERVER_PLUGIN_SKILL` (one source with the MCP guide and instructions).
 */
import { SERVER_PLUGIN_SKILL } from '@karmaniverous/jeeves-server-core';
import { mkdirSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dest = join(__dirname, '..', 'dist', 'skills', 'jeeves-server');

mkdirSync(dest, { recursive: true });
writeFileSync(join(dest, 'SKILL.md'), SERVER_PLUGIN_SKILL);
console.log('Skill written to dist/skills/jeeves-server/SKILL.md');
