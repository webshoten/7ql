// 段階5の型テスト: ClientApi が作る Api 型の形と、Selection・Result の型検査を確かめる。tsc の型検査だけで確かめる。
import { ID, String, Int, nullable, init, type ClientApi } from "../src/server/index.ts";
import type { ApiShape, Exact, ObjectSelection, Result } from "../src/client/index.ts";

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type Expect<T extends true> = T;

type Db = {
  findUser(id: string): { id: string; name: string; age: number; nickname: string | null } | null;
  postsOf(id: string): { id: string; title: string }[];
};
const { defineApi, field, type } = init<{ db: Db }>();
const Post = type("Post", { id: ID, title: String });
const User = type("User", { id: ID, name: String, age: Int, nickname: nullable(String) }, {
  posts: field((user, _args, ctx) => ctx.db.postsOf(user.id), [Post]),
});
const api = defineApi({
  query: {
    user: field({ id: ID }, (args, ctx) => ctx.db.findUser(args.id), nullable(User)),
    greeting: field({ name: nullable(String) }, (args) => `hello ${args.name ?? "guest"}`, String),
    hello: field({ name: String }, (args) => `hello ${args.name}`, String),
  },
  mutation: {
    renameUser: field({ id: ID, name: String }, () => ({ id: "1", name: "x", age: 1, nickname: null }), User),
  },
});
type Api = ClientApi<typeof api>;

// ---------- 型1: ClientApi の形 ----------

type PostShape = { id: { args: {}; type: string }; title: { args: {}; type: string } };
type UserShape = {
  id: { args: {}; type: string };
  name: { args: {}; type: string };
  age: { args: {}; type: number };
  nickname: { args: {}; type: string | null };
  posts: { args: {}; type: PostShape[] };
};
type _User = Expect<Equal<Api["query"]["user"], { args: { id: string }; type: UserShape | null }>>;
type _Greeting = Expect<Equal<Api["query"]["greeting"], { args: { name?: string | null }; type: string }>>;
type _Rename = Expect<Equal<Api["mutation"]["renameUser"], { args: { id: string; name: string }; type: UserShape }>>;
// ClientApi の結果は、フロントのライブラリが期待する ApiShape の形に当てはまる。
type _Shape = Expect<Api extends ApiShape ? true : false>;

// ---------- 型2: Selection と Result ----------

// client.query と同じ型の宣言(段階6の createClient で使う形)。この関数は実行しない。
declare function query<S extends ObjectSelection<Api["query"]>>(
  selection: S & Exact<S, ObjectSelection<Api["query"]>>,
): Promise<Result<Api["query"], S>>;

async function _checks() {
  const data = await query({ user: { $args: { id: "1" }, name: true, nickname: true, posts: { title: true } } });
  type _Result = Expect<Equal<typeof data, { user: { name: string; nickname: string | null; posts: { title: string }[] } | null }>>;

  // @ts-expect-error 選択していない id を結果から読むと型エラーになる。
  data.user?.id;

  // 引数ありの scalar は $args だけを持つオブジェクトで選択する(決定事項 #15)。
  await query({ hello: { $args: { name: "Taro" } } });
  // 引数がすべて nullable なら $args を省略できる(決定事項 #17)。
  await query({ greeting: true });
  await query({ greeting: { $args: { name: "Taro" } } });

  // @ts-expect-error User に存在しない email を選択すると型エラーになる。
  await query({ user: { $args: { id: "1" }, email: true } });
  // @ts-expect-error 必須の引数 id の $args がないと型エラーになる。
  await query({ user: { name: true } });
  // @ts-expect-error id に number を渡すと型エラーになる。
  await query({ user: { $args: { id: 1 }, name: true } });
  // @ts-expect-error 引数ありの scalar に $args 以外のキーを書くと型エラーになる。
  await query({ hello: { $args: { name: "Taro" }, foo: true } });
  // @ts-expect-error 必須の引数がある scalar を true で選択すると型エラーになる。
  await query({ hello: true });
  // @ts-expect-error オブジェクトの選択に $args しか書かないと型エラーになる。
  await query({ user: { $args: { id: "1" } } });
  // @ts-expect-error 入れ子の Post に存在しない nope を選択すると型エラーになる。
  await query({ user: { $args: { id: "1" }, posts: { nope: true } } });
  // @ts-expect-error query に mutation の renameUser を書くと型エラーになる。
  await query({ renameUser: { $args: { id: "1", name: "x" }, id: true } });
}
