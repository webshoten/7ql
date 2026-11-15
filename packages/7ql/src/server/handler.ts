// createHandler: HTTP のリクエストを受け取り、api.schema でクエリを実行し、HTTP のレスポンスを返す関数を作る。
import type { GraphQLSchema } from "graphql";
import { createHandler as createGraphQLHttpHandler } from "graphql-http/lib/use/fetch";
import type { FieldDef } from "./init.ts";
import { writeSchema } from "./schema.ts";

// defineApi が返した api の型から、init<Ctx>() で宣言した Ctx を取り出す。
// api.query の各フィールドは FieldDef<Parent, A, R, Ctx> の型を持つので、その4つ目の型を infer で取り出す。
// 例: init<{ db: Db }>() で作った api なら、CtxOf<typeof api> は { db: Db }
export type CtxOf<Api> = Api extends { query: { readonly [name: string]: FieldDef<any, any, any, infer Ctx> } } ? Ctx : never;

export interface CreateHandlerOptions<Ctx> {
  // HTTP のリクエストごとに呼ばれ、戻り値がそのリクエストのすべての resolver の ctx になる。
  // 戻り値の型が init<Ctx>() の Ctx と一致しなければ型エラーになる。例: db を入れ忘れると型エラー。
  context: (req: Request) => Ctx | Promise<Ctx>;
  // 指定すると、createHandler の呼び出し時(サーバーの起動時)に、このパスへ schema.graphql を書き出す。
  emitSchema?: string;
}

export function createHandler<Api extends { schema: GraphQLSchema }>(
  api: Api,
  options: CreateHandlerOptions<CtxOf<Api>>,
): (req: Request) => Promise<Response> {
  if (options.emitSchema) writeSchema(api.schema, options.emitSchema);

  // HTTP のリクエストからクエリを取り出し、api.schema で実行し、結果をレスポンスにする処理は graphql-http に任せる(決定事項 #9)。
  // graphql-http は、context 関数に自分の Request の包み(req)を渡す。req.raw が Web 標準の Request なので、それを利用者の context 関数に渡す。
  // as never は、利用者の Ctx の型を graphql-http の context の型(OperationContext)に合わせるため。Ctx の型の検査は、上の options の型で済んでいる。
  return createGraphQLHttpHandler({
    schema: api.schema,
    context: (req) => options.context(req.raw) as never,
  });
}
