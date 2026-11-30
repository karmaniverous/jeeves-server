/**
 * Downloads the pinned PDF-enabled PlantUML jar to vendor/plantuml.jar (#328).
 * Run automatically via postinstall, or manually: node scripts/download-plantuml.js
 *
 * The jar is gitignored and server-side only (never touches the client build).
 * To upgrade PlantUML: bump PLANTUML_VERSION in plantumlJar.js and run npm install.
 */

import console from 'node:console';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { jarMarker, jarUrl, needsDownload } from './plantumlJar.js';

const PLANTUML_URL = jarUrl();
const PLANTUML_VERSION = jarMarker();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const vendorDir = path.resolve(__dirname, '..', 'vendor');
const jarPath = path.join(vendorDir, 'plantuml.jar');
const versionFile = path.join(vendorDir, '.plantuml-version');

// Skip if this jar (version and variant) is already downloaded; a stock
// jar recorded under the bare version is replaced.
const installed = fs.existsSync(versionFile)
  ? fs.readFileSync(versionFile, 'utf8')
  : undefined;
if (!needsDownload(fs.existsSync(jarPath), installed)) {
  console.log(
    `PlantUML ${PLANTUML_VERSION} already present, skipping download.`,
  );
  process.exit(0);
}

fs.mkdirSync(vendorDir, { recursive: true });

console.log(`Downloading PlantUML ${PLANTUML_VERSION}...`);

function download(url, dest) {
  return new Promise((resolve, reject) => {
    const follow = (url) => {
      https
        .get(url, (res) => {
          if (
            res.statusCode >= 300 &&
            res.statusCode < 400 &&
            res.headers.location
          ) {
            follow(res.headers.location);
            return;
          }
          if (res.statusCode !== 200) {
            reject(
              new Error(`HTTP ${String(res.statusCode)} downloading PlantUML`),
            );
            return;
          }
          const file = fs.createWriteStream(dest);
          res.pipe(file);
          file.on('finish', () => {
            file.close();
            resolve();
          });
          file.on('error', reject);
        })
        .on('error', reject);
    };
    follow(url);
  });
}

try {
  await download(PLANTUML_URL, jarPath);
  fs.writeFileSync(versionFile, PLANTUML_VERSION);
  const stats = fs.statSync(jarPath);
  console.log(
    `PlantUML ${PLANTUML_VERSION} downloaded (${(stats.size / 1024 / 1024).toFixed(1)} MB)`,
  );
} catch (err) {
  console.warn(`Warning: Failed to download PlantUML: ${err.message}`);
  console.warn(
    'PlantUML local rendering will fall back to server-based rendering.',
  );
  // Don't fail the install — PlantUML is optional
  process.exit(0);
}
