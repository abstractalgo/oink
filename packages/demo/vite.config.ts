import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import oinkPlugin from "vite-plugin-oink";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [tailwindcss(), oinkPlugin(), react()],
});
