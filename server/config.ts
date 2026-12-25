import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** `STUDY_DATA_DIR` moves the saved data, which is how tests stay out of `data/`. */
export const dataDir = (root = ROOT) => resolve(process.env.STUDY_DATA_DIR || join(root, 'data'));

export const localHosts = (port: number) => [`127.0.0.1:${port}`, `localhost:${port}`];
