import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
// The app's version number comes from package.json (one place only) and is also written into the Android app by the build.
const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
export default defineConfig({ plugins: [react()], base: './', define: { __APP_VERSION__: JSON.stringify(pkg.version) } });
