// React の画面の開発サーバーの設定。
// /graphql へのリクエストを、7ql のサーバー(localhost:3000)に転送する。
// 画面とサーバーを同じオリジン(localhost:5173)に見せるので、CORS の preflight が起きない。
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  root: new URL("./src/web", import.meta.url).pathname,
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { "/graphql": "http://localhost:3000" },
  },
});
