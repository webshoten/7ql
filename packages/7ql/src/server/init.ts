// init<Ctx>() と、そこから受け取る field・type・defineApi。
import type { GraphQLSchema } from "graphql";
import { buildSchema } from "./schema.ts";
import type { ArgsDef, FieldsDef, Infer, InferArgs, ObjectDef, OutputDef } from "./types.ts";

// ルート(query と mutation の直下)を表す印。実行時の値はなく、型の上だけで使う。
declare const rootMarker: unique symbol;
export type Root = typeof rootMarker;

// resolver の関数の型。Parent が Root ならルートの (args, ctx)、それ以外なら入れ子の (parent, args, ctx) になる。
// 戻り値は Infer<R> か、その Promise。
export type Resolver<Parent, Args, R, Ctx> = [Parent] extends [Root]
  ? (args: Args, ctx: Ctx) => Infer<R> | Promise<Infer<R>>
  : (parent: Parent, args: Args, ctx: Ctx) => Infer<R> | Promise<Infer<R>>;

// field(...) が返す値。
export interface FieldDef<Parent, A, R, Ctx> {
  readonly kind: "field";
  readonly args: A;
  readonly resolve: Resolver<Parent, InferArgs<A>, R, Ctx>;
  readonly type: R;
}

// type の第3引数と defineApi の query・mutation に置ける形。
type ResolvedFields<Parent, Ctx> = { readonly [name: string]: FieldDef<Parent, any, any, Ctx> };

export function init<Ctx>() {
  // 引数なし: field(resolver, 戻り値の型)。引数あり: field(引数, resolver, 戻り値の型)。
  // Parent は呼び出した場所(type の第3引数か defineApi か)から決まる。NoInfer は、resolver の引数から Parent を推論させないための指定。
  function field<Parent, R extends OutputDef>(
    resolve: Resolver<NoInfer<Parent>, {}, R, Ctx>,
    type: R,
  ): FieldDef<Parent, {}, R, Ctx>;
  function field<Parent, A extends ArgsDef, R extends OutputDef>(
    args: A,
    resolve: Resolver<NoInfer<Parent>, InferArgs<A>, R, Ctx>,
    type: R,
  ): FieldDef<Parent, A, R, Ctx>;
  function field(...params: unknown[]): unknown {
    // TS のオーバーロードは処理を1つしか書けないので、ここで呼び方を見分ける。第1引数が関数なら引数なしの形。
    const [args, resolve, type] = typeof params[0] === "function"
      ? [{}, ...params] // 宣言1の呼び方: field(resolver, 戻り値の型)
      : params;         // 宣言2の呼び方: field(引数, resolver, 戻り値の型)
    return { kind: "field", args, resolve, type };
  }

  // type(型名, 親の結果から返すフィールド, resolver で取得するフィールド)。第3引数は省略できる。
  function type<
    Name extends string,
    Fields extends FieldsDef,
    Resolved extends ResolvedFields<Infer<ObjectDef<Name, Fields, {}>>, Ctx> = {},
  >(name: Name, fields: Fields, resolved?: Resolved): ObjectDef<Name, Fields, Resolved> {
    return { kind: "object", name, fields, resolved: resolved ?? ({} as Resolved) };
  }

  // query と mutation の定義から graphql-js の GraphQLSchema を組み立て、schema として返す。
  // query と mutation は、段階5の ClientApi が型を読み出すために残す。schema は、サーバーの createHandler がクエリの実行に使う。
  // query は必須。GraphQL の仕様で、スキーマには Query 型が必ず必要なため。
  function defineApi<
    Query extends ResolvedFields<Root, Ctx>,
    Mutation extends ResolvedFields<Root, Ctx> = {},
  >(api: { query: Query; mutation?: Mutation }): { query: Query; mutation: Mutation; schema: GraphQLSchema } {
    const mutation = api.mutation ?? ({} as Mutation);
    return { query: api.query, mutation, schema: buildSchema(api.query, mutation) };
  }

  return { field, type, defineApi };
}
