// フィールドの型を表す、実行時の値の定義。
// `__type` は実行時には存在しないプロパティで、その値が表す TS の型を、TS の型の上だけで持たせるための印。

export type ScalarName = "ID" | "String" | "Boolean" | "Int" | "Float";

export interface ScalarDef<Name extends ScalarName, T> {
  readonly kind: "scalar";
  readonly name: Name;
  readonly __type?: T;
}

// [Post] のような配列。要素の型を表す値を1つだけ持つ。
export type ListDef = readonly NonNullDef[] | readonly NullableDef<NonNullDef>[];

// type("User", ...) が返す、オブジェクト型を表す値。
// Fields は親の結果から返すフィールド、Resolved は resolver で取得するフィールド。
export interface ObjectDef<Name extends string, Fields extends FieldsDef, Resolved> {
  readonly kind: "object";
  readonly name: Name;
  readonly fields: Fields;
  readonly resolved: Resolved;
}

// null を許容しない型を表す値。例: ID、String、[Post]、[nullable(Post)]、User
export type NonNullDef = ScalarDef<ScalarName, unknown> | ListDef | ObjectDef<string, any, any>;

// null を許容する型を表す値。nullable(...) が返す。例: nullable(String)、nullable(User)、nullable([Post])
export interface NullableDef<Of extends NonNullDef> {
  readonly kind: "nullable";
  readonly of: Of;
}

// フィールドの戻り値の型として書ける値すべて。NonNullDef か NullableDef のどちらか。
// 例: ID、String、[Post]、User(以上は NonNullDef)、nullable(String)、nullable(User)、nullable([Post])(以上は NullableDef)
export type OutputDef = NonNullDef | NullableDef<NonNullDef>;

// type の第2引数の形。例: { id: ID, name: String }
export type FieldsDef = { readonly [name: string]: OutputDef };

// field の引数の定義の形。決定事項 #7 により scalar と nullable(scalar) だけ。例: { id: ID }
export type ArgsDef = {
  readonly [name: string]: ScalarDef<ScalarName, unknown> | NullableDef<ScalarDef<ScalarName, unknown>>;
};

function scalar<Name extends ScalarName, T>(name: Name): ScalarDef<Name, T> {
  return { kind: "scalar", name };
}

export const ID = scalar<"ID", string>("ID");
export const String = scalar<"String", string>("String");
export const Boolean = scalar<"Boolean", boolean>("Boolean");
export const Int = scalar<"Int", number>("Int");
export const Float = scalar<"Float", number>("Float");

// nullable(nullable(String)) のような二重の指定は型エラーにする。
export function nullable<Of extends NonNullDef>(of: Of): NullableDef<Of> {
  return { kind: "nullable", of };
}

// 型を表す値から、TS の型を取り出す。例: Infer<typeof ID> は string。
// オブジェクト型からは、第2引数のフィールドだけを持つ型を取り出す。これは親の resolver が返すべきデータの型になる。
export type Infer<D> =
  D extends NullableDef<infer Of> ? Infer<Of> | null :
  D extends ScalarDef<ScalarName, infer T> ? T :
  D extends ObjectDef<string, infer Fields, any> ? { [K in keyof Fields]: Infer<Fields[K]> } :
  D extends readonly (infer E)[] ? Infer<E>[] :
  never;

// 引数の定義から、resolver が受け取る args の型を作る。nullable の引数は省略可能にする(決定事項 #7)。
// 例: InferArgs<{ id: typeof ID; nickname: NullableDef<typeof String> }> は { id: string } & { nickname?: string | null }
export type InferArgs<A> =
  { [K in keyof A as A[K] extends NullableDef<any> ? never : K]: Infer<A[K]> } &
  { [K in keyof A as A[K] extends NullableDef<any> ? K : never]?: Infer<A[K]> };
