// 段階3の実行時テスト: defineApi が組み立てた GraphQLSchema の SDL と、クエリの実行結果を確かめる。
// 実行: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { graphql, printSchema } from "graphql";
import { ID, String, Boolean, Int, Float, nullable, init } from "../src/server/index.ts";
import { writeSchema } from "../src/server/schema.ts";

type UserRow = { id: string; name: string; age: number; nickname: string | null };
const users: UserRow[] = [{ id: "1", name: "Taro", age: 20, nickname: null }];
const posts = [{ id: "p1", userId: "1", title: "Hello" }];
const db = {
  findUser: (id: string) => users.find((u) => u.id === id) ?? null,
  postsOf: async (userId: string) => posts.filter((p) => p.userId === userId),
  rename: (id: string, name: string) => {
    const user = users.find((u) => u.id === id);
    if (!user) throw new Error("user not found");
    user.name = name;
    return user;
  },
};
type Ctx = { db: typeof db };

const { defineApi, field, type } = init<Ctx>();

const User = type("User", { id: ID, name: String, age: Int, nickname: nullable(String) }, {
  posts: field((user, _args, ctx) => ctx.db.postsOf(user.id), [type("Post", { id: ID, title: String })]),
});

const api = defineApi({
  query: {
    user: field({ id: ID }, (args, ctx) => ctx.db.findUser(args.id), nullable(User)),
  },
  mutation: {
    renameUser: field({ id: ID, name: String }, (args, ctx) => ctx.db.rename(args.id, args.name), User),
  },
});

test("SDL が design.md の型の対応どおりになる", () => {
  assert.equal(printSchema(api.schema), `type Query {
  user(id: ID!): User
}

type User {
  id: ID!
  name: String!
  age: Int!
  nickname: String
  posts: [Post!]!
}

type Post {
  id: ID!
  title: String!
}

type Mutation {
  renameUser(id: ID!, name: String!): User!
}`);
});

test("型の対応の表の9パターンが SDL に変換される", () => {
  const Item = type("Item", { id: ID });
  const { schema } = defineApi({
    query: {
      all: field(() => ({ id: "1", s: "", b: true, i: 1, f: 1.5, n: null, l: [], ln: [], nl: null }), type("All", {
        id: ID,
        s: String,
        b: Boolean,
        i: Int,
        f: Float,
        n: nullable(String),
        l: [Item],
        ln: [nullable(Item)],
        nl: nullable([Item]),
      })),
    },
  });
  assert.match(printSchema(schema), /type All \{\n  id: ID!\n  s: String!\n  b: Boolean!\n  i: Int!\n  f: Float!\n  n: String\n  l: \[Item!\]!\n  ln: \[Item\]!\n  nl: \[Item!\]\n\}/);
});

test("ルートと入れ子の resolver が正しい値で呼ばれる", async () => {
  const result = await graphql({
    schema: api.schema,
    source: `query { user(id: "1") { name nickname posts { title } } }`,
    contextValue: { db },
  });
  assert.deepEqual(JSON.parse(JSON.stringify(result)), {
    data: { user: { name: "Taro", nickname: null, posts: [{ title: "Hello" }] } },
  });
});

test("mutation を実行できる", async () => {
  const result = await graphql({
    schema: api.schema,
    source: `mutation { renameUser(id: "1", name: "Hanako") { id name } }`,
    contextValue: { db },
  });
  assert.deepEqual(JSON.parse(JSON.stringify(result)), { data: { renameUser: { id: "1", name: "Hanako" } } });
});

test("別々の type(...) が同じ型名を持つと defineApi がエラーを出す", () => {
  assert.throws(
    () => defineApi({
      query: {
        a: field(() => ({ id: "1" }), type("Dup", { id: ID })),
        b: field(() => ({ id: "1" }), type("Dup", { id: ID })),
      },
    }),
    /型名 "Dup" が2回定義されています/,
  );
});

test("writeSchema が SDL をファイルに書き出す", async () => {
  const path = join(await mkdtemp(join(tmpdir(), "7ql-")), "schema.graphql");
  writeSchema(api.schema, path);
  assert.equal(await readFile(path, "utf8"), printSchema(api.schema) + "\n");
});
