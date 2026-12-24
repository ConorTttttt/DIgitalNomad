import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Lets the MCP server sign in as the user, so Firestore security rules still apply. */
export interface McpCredentials {
  uid: string;
  refreshToken: string;
}

/** Kept outside the project folder, because the Vite dev server can serve project files. */
export const dataDir = () =>
  path.resolve(process.env.NOMADHQ_DATA_DIR || path.join(os.homedir(), '.nomadhq'));
const credentialsFile = () => path.join(dataDir(), 'mcp-credentials.json');

export function writePrivateJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 });
  fs.renameSync(tmp, file);
}

export function readCredentials(): McpCredentials | null {
  try {
    return JSON.parse(fs.readFileSync(credentialsFile(), 'utf8')) as McpCredentials;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw err;
  }
}

export const saveCredentials = (credentials: McpCredentials) =>
  writePrivateJson(credentialsFile(), credentials);

/** Removes the sign-in and the undo history, which holds planner data. */
export function clearCredentials(): void {
  fs.rmSync(credentialsFile(), { force: true });
  fs.rmSync(path.join(dataDir(), 'history'), { recursive: true, force: true });
}
