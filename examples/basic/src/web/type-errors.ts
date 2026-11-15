// design.md の「完了条件」の型エラー5種類を、型検査で確かめるファイル。実行しない。
// 各行の @ts-expect-error は、次の行が型エラーになることを確かめる。型エラーにならなければ、tsc がこのファイルでエラーを出す。
import { createClient } from "7ql/client";
import type { Api } from "../server/api.ts";
import { defineApi, field, type } from "../server/gql.ts";
import { ID, String } from "7ql/server";

const client = createClient<Api>("http://localhost:3000/graphql");

export async function typeErrors() {
  // @ts-expect-error 不正な引数を $args に書いた場合(id は string なのに number)
  await client.query({ user: { $args: { id: 1 }, name: true } });

  // @ts-expect-error 存在しないフィールドを選択した場合(User に email はない)
  await client.query({ user: { $args: { id: "1" }, email: true } });

  const data = await client.query({ user: { $args: { id: "1" }, name: true } });
  // @ts-expect-error 選択していないフィールドを結果から参照した場合(age は選択していない)
  data.user?.age;

  // @ts-expect-error client.query に mutation を書いた場合
  await client.query({ renameUser: { $args: { id: "1", name: "x" }, name: true } });
}

// 親の resolver が必要なプロパティを返さない場合(Item は id と title を持つのに、id しか返していない)
const Item = type("Item", { id: ID, title: String });
defineApi({
  query: {
    // @ts-expect-error title を返していないので型エラーになる。
    item: field(() => ({ id: "1" }), Item),
  },
});
