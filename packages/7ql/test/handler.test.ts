// 段階4のテスト: createHandler が HTTP のリクエストを受け取り、クエリを実行してレスポンスを返すことを確かめる。
// 実行: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { printSchema } from "graphql";
import { ID, String, nullable, init, createHandler } from "../src/server/index.ts";

type UserRow = { id: string; name: string };
type Db = { findUser(id: string): UserRow | null };
const db: Db = { findUser: (id) => (id === "1" ? { id: "1", name: "Taro" } : null) };

const { defineApi, field, type } = init<{ db: Db; requestId: number }>();
const User = type("User", { id: ID, name: String });
const api = defineApi({
  query: {
    user: field({ id: ID }, (args, ctx) => ctx.db.findUser(args.id), nullable(User)),
    requestId: field((_args, ctx) => `${ctx.requestId}`, String),
  },
});

// HTTP の POST リクエストを作る。ブラウザの fetch が送るものと同じ形。
function post(query: string): Request {
  return new Request("http://localhost/graphql", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/graphql-response+json" },
    body: JSON.stringify({ query }),
  });
}

test("HTTP のリクエストでクエリを実行し、結果をレスポンスで返す", async () => {
  const handler = createHandler(api, { context: () => ({ db, requestId: 0 }) });
  const res = await handler(post(`query { user(id: "1") { name } }`));
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { data: { user: { name: "Taro" } } });
});

test("context 関数がリクエストごとに呼ばれ、戻り値が resolver の ctx になる", async () => {
  let count = 0;
  const handler = createHandler(api, { context: () => ({ db, requestId: ++count }) });
  assert.deepEqual(await (await handler(post(`query { requestId }`))).json(), { data: { requestId: "1" } });
  assert.deepEqual(await (await handler(post(`query { requestId }`))).json(), { data: { requestId: "2" } });
});

test("context 関数が Web 標準の Request を受け取る", async () => {
  let received: unknown;
  const handler = createHandler(api, { context: (req) => { received = req; return { db, requestId: 0 }; } });
  await handler(post(`query { requestId }`));
  assert.ok(received instanceof Request);
});

test("emitSchema を指定すると、createHandler の呼び出し時に schema.graphql を書き出す", () => {
  const path = join(mkdtempSync(join(tmpdir(), "7ql-")), "schema.graphql");
  createHandler(api, { context: () => ({ db, requestId: 0 }), emitSchema: path });
  assert.equal(readFileSync(path, "utf8"), printSchema(api.schema) + "\n");
});

test("emitSchema の書き込みに失敗すると、createHandler の呼び出しの中でエラーになる", () => {
  assert.throws(() => createHandler(api, { context: () => ({ db, requestId: 0 }), emitSchema: "/存在しないフォルダ/schema.graphql" }));
});

// 型の検査: context 関数の戻り値が Ctx と一致しなければ型エラーになる。この関数は実行しない。
function _typeChecks() {
  // @ts-expect-error requestId を入れ忘れているので型エラーになる。
  createHandler(api, { context: () => ({ db }) });
}
