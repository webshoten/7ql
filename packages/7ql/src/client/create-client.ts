// createClient: サーバーの URL を受け取り、query と mutate の2つの関数を持つクライアントを作る。
// query と mutate は、buildQuery で選択からクエリの文字列を作り、POST でサーバーに送り、結果の data を返す。
import { buildQuery } from "./build-query.ts";
import type { ApiShape, Exact, ObjectSelection, Result } from "./types.ts";

// query と mutate の型は、3つの部分でできている。
//   S extends ObjectSelection<...>  書ける形に当てはまらない選択を型エラーにする。例: user に $args がない
//   selection: S & Exact<...>       存在しないフィールドを型エラーにする。例: User にない email
//   Promise<Result<..., S>>         選択から結果の型を作る。例: { user: { name: string } | null }
export interface Client<Api extends ApiShape> {
  // query の選択を書き、結果を受け取る。Api["query"] だけを見るので、mutation のフィールドを書くと型エラーになる。
  query<S extends ObjectSelection<Api["query"]>>(
    selection: S & Exact<S, ObjectSelection<Api["query"]>>,
  ): Promise<Result<Api["query"], S>>;
  // mutation の選択を書き、結果を受け取る。Api["mutation"] だけを見るので、query のフィールドを書くと型エラーになる。
  mutate<S extends ObjectSelection<Api["mutation"]>>(
    selection: S & Exact<S, ObjectSelection<Api["mutation"]>>,
  ): Promise<Result<Api["mutation"], S>>;
}

// 例: const client = createClient<Api>("/graphql");
export function createClient<Api extends ApiShape>(url: string): Client<Api> {
  // query と mutate の共通の処理。operation で "query" か "mutation" かを切り替える。
  async function send(operation: "query" | "mutation", selection: object): Promise<any> {
    // ① buildQuery で、選択からクエリの文字列を作る。
    const query = buildQuery(operation, selection as { [key: string]: unknown });

    // ② クエリの文字列を POST でサーバーに送る。通信エラー(サーバーが起動していない)なら、fetch の例外がそのまま投げられる(決定事項 #8)。
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/graphql-response+json, application/json" },
      body: JSON.stringify({ query }),
    });

    // ③ レスポンスを読む。errors があれば、各 message を改行でつないだ例外を投げる(決定事項 #8)。
    // graphql-http は、クエリが不正な場合に、ステータス 400 と errors を返すので、ステータスより先に errors を見る。
    const body = (await res.json().catch(() => undefined)) as { data?: unknown; errors?: { message: string }[] } | undefined;
    if (body?.errors && body.errors.length > 0) {
      throw new Error(body.errors.map((e) => e.message).join("\n"));
    }
    if (!res.ok || body === undefined) {
      throw new Error(`GraphQL request failed: ${res.status}`);
    }
    return body.data;
  }

  return {
    query: (selection) => send("query", selection),
    mutate: (selection) => send("mutation", selection),
  };
}
