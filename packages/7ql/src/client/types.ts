// フロントが使う型。サーバーのコードを読まずに、Api 型(型1の形)だけから選択と結果の型を作る。
// Api 型は、同じリポジトリなら ClientApi<typeof api>(server/client-api.ts)が作り、
// リポジトリの外なら MVP1 の後で作る Content Mapper が schema.graphql から作る。どちらも同じ形にする(決定事項 #13)。

// Api 型の1つのフィールドの形。例: { args: { id: string }; type: User | null }
export type ApiField = { args: object; type: unknown };

// フィールドの一覧の形。オブジェクト型(例: User)と、query・mutation の直下がこの形になる。
export type ApiFields = { [name: string]: ApiField };

// Api 型の全体の形。例: { query: { user: {...} }; mutation: { renameUser: {...} } }
export type ApiShape = { query: ApiFields; mutation: ApiFields };

type Scalar = string | number | boolean;

// 戻り値の型から、配列と null を外した中身の型を取り出す。例: Post[] | null → Post、string | null → string
type Unwrap<T> = T extends readonly (infer E)[] ? Unwrap<E> : Exclude<T, null>;

// ---------- 型2-1: Selection(client.query に書ける選択の型) ----------

// $args の部分。引数がなければ $args を書かせない。引数がすべて省略可能なら $args を省略できる(決定事項 #17)。
// 例: {} → {}、{ name?: string | null } → { $args?: {...} }、{ id: string } → { $args: { id: string } }
type ArgsSelection<A> =
  [keyof A] extends [never] ? {} :
  {} extends A ? { $args?: A } :
  { $args: A };

// 1つのフィールドの選択の形。フィールドの種類ごとに4通りの書き方がある。
//   引数なしの scalar       → true                                  例: name: true
//   引数ありの scalar       → { $args: {...} }(決定事項 #15)       例: greeting: { $args: { name: "Taro" } }
//   引数なしのオブジェクト   → 入れ子の選択                          例: posts: { title: true }
//   引数ありのオブジェクト   → $args と入れ子の選択(決定事項 #3)    例: user: { $args: { id: "1" }, name: true }
export type FieldSelection<F extends ApiField> =
  [Unwrap<F["type"]>] extends [Scalar]
    ? [keyof F["args"]] extends [never] ? true
      : {} extends F["args"] ? true | { $args: F["args"] }
      : { $args: F["args"] }
    : Unwrap<F["type"]> extends infer O extends ApiFields
      ? ArgsSelection<F["args"]> & ObjectSelection<O>
      : never;

// オブジェクト型(または query・mutation の直下)の選択の形。各フィールドは選択してもしなくてもよい。
export type ObjectSelection<O extends ApiFields> = { [K in keyof O]?: FieldSelection<O[K]> };

// 書いた選択 S に、書いてはいけないキーがあれば、そのキーの型を never にして型エラーにする。
// TS は、型パラメータで受け取ったオブジェクトに余分なキーがあっても型エラーにしないので、この型で検査する。
//   S: フロントが書いた選択のうち、1つの階層の部分。例: { $args: { id: string }; name: true; email: true }
//   T: その階層に書ける形。例: { $args: { id: string } } & { id?: true; name?: true; nickname?: true; posts?: {...} }
// 上の行から順に判定し、最初に当てはまった行の型が結果になる。
export type Exact<S, T> =
  // 想定するケース: name: true のように、scalar を true で選択した場合。
  // true は中にキーがないので、チェックすることがない。そのまま通す。
  S extends true ? S :

  // 想定するケース: hello(name: String!): String のような引数ありの scalar に、$args 以外のキーを書いた場合。
  // 例: hello: { $args: { name: "Taro" }, foo: true } → foo がエラー
  // 引数ありの scalar は { $args: {...} } しか書けない(決定事項 #15)。T のキーが $args だけなら引数ありの scalar なので、
  // S の $args 以外のキーをすべて never にする。
  [Exclude<keyof T, "$args">] extends [never] ? { [K in keyof S]: K extends "$args" ? S[K] : never } :

  // 想定するケース: user のようなオブジェクト型のフィールドに、$args だけを書き、フィールドを1つも選んでいない場合。
  // 例: user: { $args: { id: "1" } } → user 全体がエラー
  // オブジェクト型のフィールドは1つ以上のフィールドを選ぶ必要がある(決定事項 #15 の前提)。
  // この書き方を許すと、クライアントが scalar と判断して { } のないクエリ user(id: "1") を送り、サーバーで GraphQL のエラーになる。
  [Exclude<keyof S, "$args">] extends [never] ? never :

  // 想定するケース: オブジェクトの選択(query の直下、user の中、posts の中)。
  // 例: user: { $args: { id: "1" }, email: true } → User に email がないので、email がエラー
  // S のキーを1つずつ見て、$args ならそのまま通し、T にあるキーならその中身を Exact でもう一度チェックし(入れ子の選択のチェック)、
  // T にないキー(存在しないフィールド)なら never にする。
  // Exclude<T[K], undefined | true> は、T[K] から、省略可能の ? で付いた undefined と、greeting のように true でも選択できるフィールドで付く true を取り除く。
  { [K in keyof S]: K extends "$args" ? S[K] : K extends keyof T ? Exact<S[K], Exclude<T[K], undefined | true>> : never };

// ---------- 型2-2: Result(選択から結果の型を作る型) ----------

// オブジェクトの結果。選択したフィールドだけが現れ、$args は現れない。
// 例: Result<User, { name: true; posts: { title: true } }> → { name: string; posts: { title: string }[] }
export type Result<O extends ApiFields, S> = { [K in Exclude<keyof S, "$args"> & keyof O]: FieldResult<O[K]["type"], S[K]> };

// 1つのフィールドの結果の型を作る。Result の中で、各キーの値の型を作るために使う。
//   T: そのフィールドの戻り値の型(Api 型の type の部分)。例: string、string | null、Post[]、User | null
//   S: フロントがそのフィールドに書いた選択。例: true、{ title: true }、{ $args: { id: string }; name: true }
// 上の行から順に判定し、最初に当てはまった行の型が結果になる。
// T が string | null のような union 型のときは、string と null を1つずつ通し、結果を | でつなぐ(分配条件型)。
type FieldResult<T, S> =
  // 想定するケース: 戻り値の null の部分。結果でも null のまま残す。
  // 例: T = string | null の null → null。T = User | null の null → null
  T extends null ? null :

  // 想定するケース: 戻り値が配列。要素の結果を FieldResult でもう一度作り、配列にする。
  // 例: T = Post[]、S = { title: true } → FieldResult<Post, { title: true }>[] → { title: string }[]
  T extends readonly (infer E)[] ? FieldResult<E, S>[] :

  // 想定するケース: 戻り値が scalar。型をそのまま結果にする。S は true なので使わない。
  // 例: T = string、S = true → string。T = string | null の string → string
  T extends Scalar ? T :

  // 想定するケース: 戻り値がオブジェクト型。中の階層の結果を Result で作る。
  // 例: T = Post、S = { title: true } → Result<Post, { title: true }> → { title: string }
  // 例: T = User、S = { $args: { id: string }; name: true } → Result<User, ...> → { name: string }
  T extends ApiFields ? Result<T, S> :

  // 上のどれにも当てはまらない型は、Api 型の形として正しくないので never にする。通常は通らない。
  never;
