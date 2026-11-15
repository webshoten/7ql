// API の定義。入れ子の形が、クライアントのクエリの入れ子の形と一致する。
import { ID, String, Int, nullable, type ClientApi } from "7ql/server";
import { defineApi, field, type } from "./gql.ts";

const User = type("User", {
  id: ID,
  name: String,
  age: Int,
  nickname: nullable(String),
}, {
  posts: field((user, _args, ctx) => ctx.db.postsOf(user.id), [type("Post", {
    id: ID,
    title: String,
  })]),
});

export const api = defineApi({
  query: {
    user: field({ id: ID }, (args, ctx) => ctx.db.findUser(args.id), nullable(User)),
  },
  mutation: {
    renameUser: field({ id: ID, name: String }, (args, ctx) => ctx.db.rename(args.id, args.name), User),
  },
});

// フロントに渡す Api 型。resolver と Ctx を取り除き、引数の型と戻り値の型だけを残す(決定事項 #13)。
export type Api = ClientApi<typeof api>;
