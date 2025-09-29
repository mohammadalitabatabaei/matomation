import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      "/api": {
        target: "http://localhost:3000",
        changeOrigin: true,
        secure: false,
        // مهم: چون بک‌اند با /api/v1 بالا آمده، بازنویسی لازم نیست
        rewrite: p => p
      }
    }
  }
});
