// HTTP サーバー。createHandler が返す Web 標準の関数を、Hono のルートから呼ぶ。
// 起動: npm run dev:server(tsx watch で、ファイルを保存するたびに再起動する)
import { join } from "node:path";
import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { createHandler } from "7ql/server";
import { api } from "./api.ts";
import { db } from "./db.ts";

const handler = createHandler(api, {
  context: () => ({ db }),
  // 起動のたびに examples/basic/schema.graphql を書き出す。
  emitSchema: join(import.meta.dirname, "../../schema.graphql"),
});

const app = new Hono();
app.post("/graphql", (c) => handler(c.req.raw));

const port = 3000;
serve({ fetch: app.fetch, port });
console.log(`7ql example server: http://localhost:${port}/graphql`);
