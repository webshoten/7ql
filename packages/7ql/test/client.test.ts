// 段階6のテスト: buildQuery の組み立てと、createClient が実際のサーバー(createHandler)と通信できることを確かめる。
// 実行: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { ID, String, Int, nullable, init, createHandler, type ClientApi } from "../src/server/index.ts";
import { createClient } from "../src/client/index.ts";
import { buildQuery } from "../src/client/build-query.ts";

// ---------- buildQuery ----------

test("buildQuery: 選択の4通りの書き方を、GraphQL のクエリの文字列にする", () => {
  assert.equal(buildQuery("query", { name: true }), "query { name }");
  assert.equal(buildQuery("query", { hello: { $args: { name: "Taro" } } }), 'query { hello(name: "Taro") }');
  assert.equal(buildQuery("query", { posts: { title: true } }), "query { posts { title } }");
  assert.equal(
    buildQuery("query", { user: { $args: { id: "1" }, name: true, posts: { title: true } } }),
    'query { user(id: "1") { name posts { title } } }',
  );
  assert.equal(buildQuery("mutation", { renameUser: { $args: { id: "1", name: "Hanako" }, id: true } }), 'mutation { renameUser(id: "1", name: "Hanako") { id } }');
});

test("buildQuery: 引数の値を JSON.stringify で書き込み、undefined の引数は書かない", () => {
  assert.equal(buildQuery("query", { f: { $args: { s: 'He said "hi"\n' } } }), 'query { f(s: "He said \\"hi\\"\\n") }');
  assert.equal(buildQuery("query", { f: { $args: { n: 20, b: true, z: null } } }), "query { f(n: 20, b: true, z: null) }");
  assert.equal(buildQuery("query", { f: { $args: { a: undefined, b: 1 } } }), "query { f(b: 1) }");
  assert.equal(buildQuery("query", { greeting: { $args: {} } }), "query { greeting }");
});

test("buildQuery: 実行時間が1回あたり10マイクロ秒未満(合意した目標)", () => {
  const selection = { user: { $args: { id: "1" }, name: true, posts: { title: true } } };
  for (let i = 0; i < 1_000; i++) buildQuery("query", selection); // 準備運転
  const count = 10_000;
  const start = performance.now();
  for (let i = 0; i < count; i++) buildQuery("query", selection);
  const microsecondsPerCall = ((performance.now() - start) * 1000) / count;
  console.log(`buildQuery: 1回あたり ${microsecondsPerCall.toFixed(3)} マイクロ秒`);
  assert.ok(microsecondsPerCall < 10, `${microsecondsPerCall} マイクロ秒`);
});

// ---------- createClient ----------

type UserRow = { id: string; name: string; age: number; nickname: string | null };
const users: UserRow[] = [{ id: "1", name: "Taro", age: 20, nickname: null }];
const db = {
  findUser: (id: string) => users.find((u) => u.id === id) ?? null,
  postsOf: (userId: string) => (userId === "1" ? [{ id: "p1", title: "Hello" }] : []),
  rename: (id: string, name: string) => {
    const user = users.find((u) => u.id === id)!;
    user.name = name;
    return user;
  },
};
const { defineApi, field, type } = init<{ db: typeof db }>();
const User = type("User", { id: ID, name: String, age: Int, nickname: nullable(String) }, {
  posts: field((user, _args, ctx) => ctx.db.postsOf(user.id), [type("Post", { id: ID, title: String })]),
});
const api = defineApi({
  query: {
    user: field({ id: ID }, (args, ctx) => ctx.db.findUser(args.id), nullable(User)),
    fail: field(() => { throw new Error("resolver failed"); }, String),
  },
  mutation: {
    renameUser: field({ id: ID, name: String }, (args, ctx) => ctx.db.rename(args.id, args.name), User),
  },
});
type Api = ClientApi<typeof api>;

// fetch を差し替え、HTTP の通信の代わりに createHandler の関数を直接呼ぶ。サーバーを起動せずに、実際のリクエストとレスポンスで確かめるため。
const handler = createHandler(api, { context: () => ({ db }) });
globalThis.fetch = async (input, init) => handler(new Request(input, init));

const client = createClient<Api>("http://localhost/graphql");

test("createClient: query を送り、選択したフィールドだけの data を受け取る", async () => {
  const data = await client.query({ user: { $args: { id: "1" }, name: true, posts: { title: true } } });
  assert.deepEqual(data, { user: { name: "Taro", posts: [{ title: "Hello" }] } });
});

test("createClient: mutate を送り、data を受け取る", async () => {
  const data = await client.mutate({ renameUser: { $args: { id: "1", name: "Hanako" }, name: true } });
  assert.deepEqual(data, { renameUser: { name: "Hanako" } });
});

test("createClient: レスポンスに errors があれば例外を投げる(決定事項 #8)", async () => {
  await assert.rejects(() => client.query({ fail: true }), /resolver failed/);
});

test("createClient: サーバーが 200 以外を返し、errors もなければ例外を投げる(決定事項 #8)", async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response("down", { status: 503 });
  try {
    await assert.rejects(() => client.query({ fail: true }), /GraphQL request failed: 503/);
  } finally {
    globalThis.fetch = original;
  }
});
