// Node does not search a directory given to `node --test`; it runs it as a module,
// which lands here. Loads every test file, so new files need no list.
import { readdirSync } from 'node:fs';

for (const file of readdirSync(import.meta.dirname).sort()) {
  if (file.endsWith('.test.mjs')) await import(`./${file}`);
}
