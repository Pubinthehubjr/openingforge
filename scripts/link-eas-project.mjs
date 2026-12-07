// Points app.json at the EAS project that `eas init` linked, so `eas update` can publish to it.
// Runs in CI only; the project id belongs to whoever owns the EXPO_TOKEN.
import { readFileSync, writeFileSync } from 'node:fs';

const path = new URL('../app.json', import.meta.url);
const app = JSON.parse(readFileSync(path, 'utf8'));
const projectId = app.expo?.extra?.eas?.projectId;
if (!projectId) {
  console.error('No EAS projectId in app.json. Did `eas init` run?');
  process.exit(1);
}
app.expo.updates = { ...(app.expo.updates ?? {}), url: `https://u.expo.dev/${projectId}` };
// Expo Go only opens updates whose runtime matches its SDK.
app.expo.runtimeVersion = 'exposdk:58.0.0';
writeFileSync(path, JSON.stringify(app, null, 2) + '\n');
console.log(`Linked EAS project ${projectId}`);
