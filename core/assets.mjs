// The files the tool brings with it, the console and the templates: from this folder while developing, from inside the tool once built.
// A file is found by its exact name in a list, so no path, however it is written, reaches anything else.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import embedded from './embedded.mjs';

/** The files under a folder, by name with forward slashes. Links are not followed. */
export function folder(root) {
  const names = (dir = '') => readdirSync(join(root, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? names(`${dir}${e.name}/`) : e.isFile() ? [`${dir}${e.name}`] : [])).sort();
  return { names, read: (name) => (names().includes(name) ? readFileSync(join(root, name), 'utf8') : null) };
}
const memory = (files) => ({ names: () => Object.keys(files), read: (name) => (Object.hasOwn(files, name) ? files[name] : null) });

const HERE = dirname(fileURLToPath(import.meta.url));
const KIT = resolve(HERE, '..');
export const CONSOLE = embedded ? memory(embedded.console) : folder(join(KIT, 'console'));
export const TEMPLATE = embedded ? memory(embedded.template) : folder(join(KIT, 'template'));
/** What `serve --dev` shows the people who work on the tool. It is in the source only, never in the built file. */
export const DEV = embedded ? null : join(KIT, 'dev');
export const VERSION = embedded ? embedded.version : JSON.parse(readFileSync(join(KIT, 'package.json'), 'utf8')).version;
/** The one-file tool: this very file once built, or the last one built from this folder. */
export const TOOL = embedded ? fileURLToPath(import.meta.url) : join(KIT, 'dist', 'ldgr.mjs');
export const toolText = () => (existsSync(TOOL) ? readFileSync(TOOL, 'utf8') : null);
