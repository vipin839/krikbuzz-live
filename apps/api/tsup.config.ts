import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/server.ts', 'src/database/migrate-cli.ts'],
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  // bundle the workspace package (it ships TypeScript source); keep real npm deps external
  noExternal: ['@krikbuzz/shared'],
});
