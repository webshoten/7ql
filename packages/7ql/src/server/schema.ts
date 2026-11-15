// 7ql の定義(type・field・defineApi の値)を、graphql-js の GraphQLSchema に変換する。
import { writeFileSync } from "node:fs";
import {
  GraphQLBoolean,
  GraphQLFloat,
  GraphQLID,
  GraphQLInt,
  GraphQLList,
  GraphQLNonNull,
  GraphQLObjectType,
  GraphQLSchema,
  GraphQLString,
  printSchema,
  type GraphQLFieldConfig,
  type GraphQLFieldConfigArgumentMap,
  type GraphQLInputType,
  type GraphQLNullableOutputType,
  type GraphQLOutputType,
  type GraphQLScalarType,
} from "graphql";
import type { ArgsDef, ListDef, NonNullDef, ObjectDef, OutputDef, ScalarName } from "./types.ts";

// 実行時に扱う field の値の形。型の情報(Parent など)は実行時には不要なので、ここでは持たない。
type RuntimeField = {
  readonly args: ArgsDef;
  readonly resolve: (...params: any[]) => unknown;
  readonly type: OutputDef;
};
type RuntimeFields = { readonly [name: string]: RuntimeField };

const scalars: Record<ScalarName, GraphQLScalarType> = {
  ID: GraphQLID,
  String: GraphQLString,
  Boolean: GraphQLBoolean,
  Int: GraphQLInt,
  Float: GraphQLFloat,
};

export function buildSchema(query: RuntimeFields, mutation: RuntimeFields): GraphQLSchema {
  // 変換済みのオブジェクト型を覚えておく。同じ値の type(...) は、同じ GraphQLObjectType を使い回す。
  // キー: type(...) が返した値。例: { kind: "object", name: "User", fields: { id: ID, name: String }, resolved: { posts: ... } }
  // 値: そのキーを変換した graphql-js のオブジェクト。例: new GraphQLObjectType({ name: "User", fields: ... })
  const objectTypes = new Map<ObjectDef<string, any, any>, GraphQLObjectType>();
  // 型名から、その型名で定義された値を引く。別々の値が同じ型名を持っていたら、エラーにする。
  const objectDefsByName = new Map<string, ObjectDef<string, any, any>>();

  // フィールドの戻り値の型を表す 7ql の値を、graphql-js の出力用の型に変換する。例: ID → ID!、nullable(String) → String
  // def に入る実行時の値の例:
  //   ID               → { kind: "scalar", name: "ID" }
  //   nullable(String) → { kind: "nullable", of: { kind: "scalar", name: "String" } }
  //   [Post]           → [{ kind: "object", name: "Post", fields: {...}, resolved: {} }]
  //   User             → { kind: "object", name: "User", fields: {...}, resolved: {...} }
  //   nullable(User)   → { kind: "nullable", of: { kind: "object", name: "User", ... } }
  // 7ql は何も付けなければ非 null、graphql-js は GraphQLNonNull で包むと非 null。
  // そのため、nullable() が付いていなければ GraphQLNonNull で包み、付いていれば nullable() を外すだけにする。
  function toOutputType(def: OutputDef): GraphQLOutputType {
    if (!isList(def) && def.kind === "nullable") return toNullableOutputType(def.of);
    return new GraphQLNonNull(toNullableOutputType(def));
  }

  // null を許容する graphql-js の型を作る。null を許容しない型にするのは呼び出し側(toOutputType)の役割。
  function toNullableOutputType(def: NonNullDef): GraphQLNullableOutputType {
    if (isList(def)) {
      // [Post] は要素の型を1つだけ持つ。例: [Post] → [Post!]、[nullable(Post)] → [Post]
      if (def.length !== 1) throw new Error(`配列の型は要素の型を1つだけ書いてください。要素の数: ${def.length}`);
      return new GraphQLList(toOutputType(def[0]!));
    }
    if (def.kind === "scalar") return scalars[def.name];
    return toObjectType(def);
  }

  // type(...) の値を、graphql-js の GraphQLObjectType に変換する。例: type("User", { id: ID }) → type User { id: ID! }
  function toObjectType(def: ObjectDef<string, any, any>): GraphQLObjectType {
    const converted = objectTypes.get(def);
    if (converted) return converted;

    const sameName = objectDefsByName.get(def.name);
    if (sameName && sameName !== def) {
      throw new Error(
        `型名 "${def.name}" が2回定義されています。同じ型を複数の場所で使う場合は、type(...) を変数に取り出して参照してください。`,
      );
    }
    objectDefsByName.set(def.name, def);

    const objectType = new GraphQLObjectType({
      name: def.name,
      // この型のフィールドの一覧を作る。type の第2引数と第3引数の各フィールドを、graphql-js のフィールドの定義に変換して1つのオブジェクトにまとめる。
      // 例: User なら次のオブジェクトを返す。
      //   {
      //     id:    { type: new GraphQLNonNull(GraphQLID) },
      //     name:  { type: new GraphQLNonNull(GraphQLString) },
      //     posts: { type: new GraphQLNonNull(new GraphQLList(new GraphQLNonNull(PostType))), args: {}, resolve: posts の resolver },
      //   }
      // fields を関数にすると、graphql-js はスキーマを組み立てる最後にこの関数を呼ぶ。
      // User の中で Post を変換するときに、まだ変換中の型があっても問題にならないようにするため。
      fields: () => {
        const fields: Record<string, GraphQLFieldConfig<unknown, unknown>> = {};
        // この for 文は、type 関数の第2引数に書いたフィールド(例: id, name)を fields に入れる。
        // resolver は入れない。graphql-js が、親の resolver の結果から同じ名前のプロパティを取り出すため。
        for (const [name, fieldType] of Object.entries(def.fields as Record<string, OutputDef>)) {
          fields[name] = { type: toOutputType(fieldType) };
        }
        // この for 文は、type 関数の第3引数に書いたフィールド(例: posts)を fields に入れる。
        // resolver はラップせずに入れる。入れ子の resolver は、graphql-js と同じ (parent, args, ctx) の順番で受け取るため。
        for (const [name, field] of Object.entries(def.resolved as RuntimeFields)) {
          fields[name] = { type: toOutputType(field.type), args: toArgs(field.args), resolve: field.resolve };
        }
        return fields;
      },
    });
    objectTypes.set(def, objectType);
    return objectType;
  }

  // defineApi の query・mutation の定義を、graphql-js のルートの型(Query・Mutation)に変換する。
  function toRootType(name: "Query" | "Mutation", rootFields: RuntimeFields): GraphQLObjectType {
    const fields: Record<string, GraphQLFieldConfig<unknown, unknown>> = {};
    for (const [fieldName, field] of Object.entries(rootFields)) {
      const resolve = field.resolve;
      fields[fieldName] = {
        type: toOutputType(field.type),
        args: toArgs(field.args),
        // graphql-js は resolver を必ず (parent, args, ctx, info) の順番で呼ぶ。この順番は graphql-js の仕様で変えられない。
        // ルートの resolver の parent は undefined で使い道がないので、7ql のルートの resolver は (args, ctx) を受け取る。
        // そのため、parent を捨てて順番を合わせる関数でラップしてから graphql-js に渡す。
        resolve: (_parent, args, ctx) => resolve(args, ctx),
      };
    }
    return new GraphQLObjectType({ name, fields });
  }

  return new GraphQLSchema({
    query: toRootType("Query", query),
    // mutation が1つもなければ、Mutation 型を作らない。GraphQL の仕様で、フィールドが0個の型は作れないため。
    mutation: Object.keys(mutation).length > 0 ? toRootType("Mutation", mutation) : undefined,
  });
}

// 引数の定義を graphql-js の引数の定義に変換する。決定事項 #7 により、引数は scalar と nullable(scalar) だけ。
function toArgs(args: ArgsDef): GraphQLFieldConfigArgumentMap {
  const result: GraphQLFieldConfigArgumentMap = {};
  for (const [name, def] of Object.entries(args)) {
    const type: GraphQLInputType = def.kind === "nullable" ? scalars[def.of.name] : new GraphQLNonNull(scalars[def.name]);
    result[name] = { type };
  }
  return result;
}

// def が配列([Post] の形)かどうかを調べる。
function isList(def: OutputDef): def is ListDef {
  return Array.isArray(def);
}

// schema を SDL の文字列にして、path のファイルに書き込む。createHandler の emitSchema から、サーバーの起動時に1回だけ呼ぶ。
// 同期の writeFileSync を使う。書き込みに失敗したとき、サーバーがリクエストを受け付け始める前に、createHandler の呼び出しの中でエラーにするため。
export function writeSchema(schema: GraphQLSchema, path: string): void {
  writeFileSync(path, printSchema(schema) + "\n");
}
