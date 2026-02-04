import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import oinkPlugin from 'vite-plugin-oink';

export default defineConfig({
  plugins: [oinkPlugin(), react()],
});
