import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { localCalendarBridgePlugin } from './vite-plugins/localCalendar.ts';

export default defineConfig({
  base: './',
  plugins: [react(), tailwindcss(), localCalendarBridgePlugin()],
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}', 'vite-plugins/**/*.test.ts', 'worker/**/*.test.ts'],
    css: false,
  },
});
