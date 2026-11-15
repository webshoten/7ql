// ClientApi<typeof api>: サーバーの api の型から、フロントに渡す Api 型を作る(決定事項 #13)。
// resolver と Ctx を取り除き、各フィールドを { args: 引数の型; type: 戻り値の型 } の形にする。
// この形は client/types.ts の ApiShape と同じで、schema.graphql からも作れる形にしている。
import type { InferArgs, NullableDef, ObjectDef, ScalarDef, ScalarName } from "./types.ts";

// 交差型(A & B)を1つのオブジェクトの型にまとめる。エディタで型を表示したときに読みやすくするため。
// 例: { id: string } & { nickname?: string | null } → { id: string; nickname?: string | null }
type Simplify<T> = { [K in keyof T]: T[K] } & {};

// 戻り値の型を表す 7ql の値から、Api 型の type の部分を作る。
//   nullable(X) → X の結果 | null
//   ID・String  → string(Int・Float は number、Boolean は boolean)
//   [X]         → X の結果の配列
//   type(...)   → フィールドの一覧。親の結果から返すフィールドも、resolver で取得するフィールドも、同じ { args; type } の形にする
type ClientType<D> =
  D extends NullableDef<infer Of> ? ClientType<Of> | null :
  D extends ScalarDef<ScalarName, infer T> ? T :
  D extends readonly (infer E)[] ? ClientType<E>[] :
  D extends ObjectDef<string, infer Fields, infer Resolved>
    ? Simplify<
        { [K in keyof Fields]: { args: {}; type: ClientType<Fields[K]> } } &
        { [K in keyof Resolved]: ClientField<Resolved[K]> }
      >
    : never;

// field(...) の値の型から、{ args; type } を作る。resolve(resolver)は取り除く。
type ClientField<F> = F extends { args: infer A; type: infer R } ? { args: Simplify<InferArgs<A>>; type: ClientType<R> } : never;

// フロントに渡す Api 型。例: export type Api = ClientApi<typeof api>;
export type ClientApi<Api extends { query: object; mutation: object }> = {
  query: { [K in keyof Api["query"]]: ClientField<Api["query"][K]> };
  mutation: { [K in keyof Api["mutation"]]: ClientField<Api["mutation"][K]> };
};
