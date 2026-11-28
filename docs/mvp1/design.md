# MVP1 仕様・設計

2026-10-25 にユーザーと合意した MVP1 の仕様・設計。パッケージ名は `7ql`(表示名 7QL、読み方は「ナナキューエル」)。関数名は仮称。

## 名前

7QL — Types come to you.

「7」には2つの意味を込める。1つは、TS 7.1 の Content Mapper を前提に作る TypeScript 7 の 7。もう1つは、幸運の 7 がやってくること。「やってくる」は、サーバーの定義や `.graphql` から、型がフロントにやってくる体験を表す。アイコンは、GraphQL のロゴの六角形に1辺を足した七角形にする。GraphQL のロゴは GraphQL Foundation の商標なので、色と線の描き方は GraphQL のロゴに似せない。

2026-11-15 に、`yatteql`(YatteQL)から改名した。「yatte」は日本語を知らない人に読み取りにくいため。

## 大方針

最終的には、このライブラリを GraphQL のフレームワークにする。目標は、GraphQL の開発体験をよいものにすることである。MVP1 はその最初の段階として、体験の中心を確かめる。

## 目的

バックエンドの API 定義を変更すると、フロントの型エラー・補完と、サーバーの実行用スキーマがすぐに追従する体験を確かめる。全機能を作り込むことは目的にしない。

## 設計の中心

コード駆動の GraphQL(Pothos など)では、resolver を書き込むほどスキーマの全体像が読み取れなくなる。MVP1 では、API 定義の入れ子の形がクライアントのクエリの入れ子の形と一致する書き方で、この問題を避ける。

フィールドの型は、ライブラリが提供する実行時の値(`ID`、`String` など)で書く。実行時の値から graphql-js のスキーマを組み立てるので、TS の静的解析とスキーマ生成用の watch は使わない。

フロントは、2つの経路で同じ形の `Api` 型を参照できるようにする。

- **同じリポジトリの中**: `import type { Api } from "../server/api"` でサーバーの定義を直接参照する。MVP1 で実装する。
- **リポジトリの外**: サーバーが出力した `schema.graphql` を Content Mapper で仮想 TS に変換し、`Api` 型として参照する。MVP1 の後に実装する。

そのため、クライアントが使う `Api` 型は、resolver の型を含まず、フィールドの型と引数の型だけで表す。`schema.graphql` からも同じ形の型を作れるようにするためである。

## 合意した決定事項

| # | 項目 | 決定 | 理由 |
| --- | --- | --- | --- |
| 1 | `field` の引数の順番 | `field(引数, resolver, 戻り値の型)`。引数がなければ `field(resolver, 戻り値の型)` | 上から「何で取得するか → 何を返すか」の順に読めるため |
| 2 | context の型の宣言 | `init<Ctx>()` で `defineApi`・`field`・`type` を受け取る | `field` は単独で呼ばれるので、`field` 自体が context の型を知る必要があるため。tRPC の `initTRPC.context<Ctx>().create()` と同じ考え方 |
| 3 | クライアントの選択 DSL | 引数を `$args` キーで書き、フィールドを同じオブジェクトに並べる | GraphQL のクエリと同じ順で読めるため。GraphQL のフィールド名に `$` は使えないので衝突しないため |
| 4 | 循環参照 | MVP1 では対応しない。型の参照は変数で行う | TS の型推論が循環して TS7022 エラーになる可能性が高く、MVP1 の目的と関係しないため |
| 5 | mutation | サンプルに `renameUser` を1つ含める | query と mutation の区別を確かめるため。仕組みは query と共通なので作業量が小さいため |
| 6 | `.graphql` の出力 | `createHandler` の `emitSchema` オプションで、起動時に `schema.graphql` を書き出す | リポジトリの外から型を参照する経路の出どころになるため。スキーマの全体像を一覧できるため。graphql-js の `printSchema` で書けるので作業量が小さいため |
| 7 | 引数に使える型 | scalar と `nullable(scalar)` だけ。`nullable` の引数は TS では省略可能(`nickname?: string \| null`)になる | GraphQL では null を許容する引数は省略できる仕様のため。input object 型は出力用の `type` と別の定義が必要で、作業量が増えるため |
| 8 | GraphQL のエラー | レスポンスに `errors` があれば、`client.query` と `client.mutate` は例外を投げる。通信エラーも例外を投げる | 呼び出し側のコードが最も短いため。部分的な成功のときに取得できた `data` を受け取れない欠点は許容する |
| 9 | `createHandler` の実装 | 内部で `graphql-http` を使い、Web 標準の `(req: Request) => Promise<Response>` の関数にする | GraphQL over HTTP の仕様に沿った公式実装で依存が小さいため。Hono・Bun・Deno・Node.js のどれからでも使えるため |
| 10 | scalar の名前 | `String` と `Boolean` をそのまま使う。衝突したファイルでは `globalThis.String` か `import { String as GqlString }` で回避する | GraphQL の型名と一致して読みやすいため。標準の `String(123)` や `filter(Boolean)` との衝突は TS の型エラーで検出できるため |
| 11 | 引数の送り方 | 引数の値をクエリ文字列に直接書き込む。GraphQL の変数(`$id: ID!`)は使わない | `import type` の `Api` 型は実行時に消えるので、クライアントは変数の宣言に必要な型名(`ID!` など)を知ることができないため。直接書き込めば型名は不要で、サーバーの graphql-js が値を引数の型に変換する。サーバー側のクエリのキャッシュと persisted queries が使えない、ログに値が残る、大きな値でクエリが肥大化する、という欠点は許容する |
| 12 | `type` の引数 | 親の結果から返すフィールド(第2引数)と、resolver で取得するフィールド(第3引数)を分ける | 1つのオブジェクトに書くと、入れ子の resolver の `parent` の型が `unknown` になるため。TS はオブジェクト全体の型を一度に推論するので、`parent` の型(全体の一部から作る)と resolver の型(全体の一部)が堂々巡りになる。別の引数にすると、TS は第2引数を先に推論し終えてから第3引数の resolver を型検査する。TS 7.0.2 と 7.1.0-beta の試作で、1つのオブジェクトでは `unknown`、別の引数では正しい型になることを確認した |
| 13 | フロントに渡す `Api` 型 | `ClientApi<typeof api>` で resolver と `Ctx` を取り除き、引数の型と戻り値の型だけを渡す | フロントが使わない情報を渡さないため。将来 `schema.graphql` から Content Mapper で作る型と同じ形にし、クライアントのライブラリを共通にするため。フロントの型検査がサーバーの `api.ts`・`gql.ts`・`db.ts` まで読む点は残るが、tRPC と Hono RPC と同じ状態なので許容する |
| 14 | TypeScript のバージョン | `typescript@7.1.0-beta`(2026-10-25 時点の npm の beta タグ) | TS 7.1 の新機能を先行して使い、MVP1 の後の Content Mapper による型参照へそのまま進むため。beta の不具合や仕様変更の影響を受ける可能性は許容する。告知記事では、beta の約1か月後に RC が出る予定 |
| 15 | 引数付き scalar の選択 | `$args` だけを持つオブジェクトで選択する(`greeting: { $args: { name: "Taro" } }`)。引数のない scalar は `true` のまま | `true` では引数を渡せないため。オブジェクト型のフィールドは1つ以上のフィールドを選択する必要があるので、`$args` だけのオブジェクトは実行時に型情報がなくても scalar と判断できるため |
| 16 | パッケージの構成 | npm の workspaces で、公開するライブラリ `packages/7ql` と、動作確認用の `examples/basic` を分ける。入口を `7ql/server` と `7ql/client` に分ける。`graphql` は peerDependencies にする | npm で公開するため。公開パッケージにサンプルが混ざらないようにするため。ブラウザのバンドルに graphql-js と graphql-http が入らないようにするため。graphql-js が2つ入ると「別のモジュールの `GraphQLSchema` は使えない」エラーになるため |
| 17 | 引数がすべて省略可能なフィールドの選択 | 引数がすべて `nullable` のフィールドでは、`$args` 自体を省略できる。例: `greeting(name: String)` は `greeting: true` で選択できる。必須の引数が1つでもあるフィールドで `$args` を省略すると型エラーになる | 決定事項 #7 で `nullable` の引数を省略可能にしたので、引数がすべて省略可能なら `$args: {}` と空のオブジェクトを書かせる理由がないため。2026-11-15 に合意した |

## サーバーの定義

### context と関数の準備

```ts
// server/gql.ts
import { init } from "7ql/server";
import type { Db } from "./db";

export type Ctx = { db: Db };
export const { defineApi, field, type } = init<Ctx>();
```

### API 定義

```ts
// server/api.ts
import { ID, String, Int, nullable, type ClientApi } from "7ql/server";
import { defineApi, field, type } from "./gql";

const User = type("User", {
  id: ID,
  name: String,
  age: Int,
  nickname: nullable(String),
}, {
  posts: field((user, args, ctx) => ctx.db.postsOf(user.id), [type("Post", {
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

export type Api = ClientApi<typeof api>;
```

`ClientApi` はライブラリが提供する型で、`typeof api` から resolver と `Ctx` を取り除き、引数の型と戻り値の型だけを残す。`schema.graphql` から作る型と同じ形にするためである。

`User` は `query.user` と `mutation.renameUser` の2か所で使うので変数に取り出している。1か所でしか使わない型は、`Post` のように `field` の中に入れ子で書く。

### HTTP サーバー

```ts
// server/main.ts
const handler = createHandler(api, {
  context: (req) => ({ db }),
  emitSchema: "./schema.graphql",
});
```

context の値は HTTP リクエストごとに作る。`emitSchema` を指定すると、サーバーの起動時に graphql-js の `printSchema` で SDL を書き出す。`tsx watch` で再起動するたびに書き出すので、定義の変更に追従する。`emitSchema` を省略した場合は書き出さない。

### 定義の規則

- `type(型名, 親の結果から返すフィールド, resolver で取得するフィールド)`。resolver で取得するフィールドがなければ第3引数を省略する。
- ルートの resolver は `(args, ctx)`、入れ子の resolver は `(parent, args, ctx)` を受け取る。`parent` の型は `type` の第2引数から作る。例: `User` の `posts` の resolver の `user` は `{ id: string; name: string; age: number; nickname: string | null }` になる。
- 同じ階層の resolver(例: `posts` と `followerCount`)は、同じ `parent` を受け取り、互いの結果を参照できない。
- resolver のないフィールド(`id: ID` など)は、親の resolver が返したオブジェクトの同名のプロパティを返す(graphql-js の default resolver)。
- 親の resolver は、resolver のないフィールドをすべて持つオブジェクトを返さなければ型エラーになる。例: `findUser` は `{ id, name, age, nickname }` を返す必要があり、`posts` は返さなくてよい。
- 定義に書いていない元データのプロパティ(例: `passwordHash`)は公開されない。
- `type` の第1引数は GraphQL の型名。実行時の値には変数名が残らないため明示する。
- 同じ型を複数の場所で使う場合は、`type(...)` を変数に取り出して参照する。同じ型名を2回定義すると、`defineApi` が実行時エラーを出す。

### 型の対応

原則は非 null。`nullable()` で null を許容する。配列の要素の null と、配列自体の null は別々に扱う。

| 定義 | GraphQL | TS の型 |
| --- | --- | --- |
| `ID` | `ID!` | `string` |
| `String` | `String!` | `string` |
| `Boolean` | `Boolean!` | `boolean` |
| `Int` | `Int!` | `number` |
| `Float` | `Float!` | `number` |
| `nullable(String)` | `String` | `string \| null` |
| `[Post]` | `[Post!]!` | `Post[]` |
| `[nullable(Post)]` | `[Post]!` | `(Post \| null)[]` |
| `nullable([Post])` | `[Post!]` | `Post[] \| null` |

Int の整数性と 32bit 範囲、Float と ID の値の検証は、graphql-js の組み込み scalar に任せる。

## クライアント

```ts
// client/user.ts
import { createClient } from "7ql/client";
import type { Api } from "../server/api";

const client = createClient<Api>("/graphql");

const data = await client.query({
  user: {
    $args: { id: "1" },
    id: true,
    name: true,
    posts: { title: true },
  },
});
// data の型: { user: { id: string; name: string; posts: { title: string }[] } | null }

const renamed = await client.mutate({
  renameUser: { $args: { id: "1", name: "Hanako" }, id: true, name: true },
});
```

- 引数のない scalar のフィールドは `true` で選択する。オブジェクトのフィールドは入れ子のオブジェクトで選択する。
- 引数付きの scalar のフィールドは、`$args` だけを持つオブジェクトで選択する。例: `greeting: { $args: { name: "Taro" } }` → `greeting(name: "Taro")`。`$args` 以外のキーを書くと型エラーになる。実行時のクライアントは、`$args` 以外のキーがないオブジェクトを scalar として扱い、`{ }` を付けずにクエリを組み立てる。
- 引数は `$args` に書く。ライブラリは引数の値を GraphQL の変数にせず、クエリ文字列に直接書き込む。例: `query { user(id: "1") { id name posts { title } } }`。文字列の値は `JSON.stringify` で GraphQL の文字列リテラルとして書き込む。
- 結果の型には、選択したフィールドだけが現れる。
- `client.query` に mutation の名前を書くと型エラーになる。逆も同じ。
- クライアントは `Api` を `import type` でのみ参照し、サーバーの実行コードをブラウザに取り込まない。

## MVP1 の範囲外

- 循環参照(`User.posts` → `Post.author` → `User`)
- union、interface、enum、input object 型
- DataLoader によるバッチ処理(N+1 問題への対応)
- subscription、認証、キャッシュ、UI
- `.graphql` ファイルや GraphQL 文字列によるクエリ記法、Content Mappers
- TS 7.1 API(Snapshot)による静的解析

## MVP1 の後に検討すること

- 循環参照: 型名の文字列で参照する方式(`field(resolver, "User")`)を検証する。TS が `type` で宣言した型を名前で覚えて後から展開する仕組みを、`defineApi` の段階で型レベルに再現する方式である。使いにくければ、`const User: TypeRef<"User", UserShape> = ...` と型注釈を明示する方式を代替にする。
- `posts` のような入れ子の resolver の N+1 問題への対応。
- リポジトリの外からの型参照: `schema.graphql` を Content Mapper で `Api` 型の仮想 TS に変換し、`import type { Api } from "./a-schema.graphql"` で参照できるようにする。外部サーバーのスキーマの変更は、別のプロセスが定期的に取得してローカルの `.graphql` に書き出し、Content Mapper がそのファイルを監視対象として TS に伝える方式を検証する。型検査のたびにネットワークへ取得しに行く方式は採らない。
- middleware のデータを `ctx` に渡す方法: `handler` に渡せるのは Web 標準の `Request` だけなので、Hono の認証 middleware が `c.set("user", user)` で保存したデータを、`context` 関数から読めない。`handler` の省略可能な第2引数で任意のデータを受け取り、`context` 関数に渡す方式を検討する。例: `context: (req, extra: { user: User }) => ({ db, user: extra.user })` と `app.post("/graphql", (c) => handler(c.req.raw, { user: c.get("user") }))`。省略可能な引数なので、MVP1 の `handler(req)` の呼び方を壊さずに後から加えられる。2026-11-08 に、MVP1 の目的と関係しないため MVP1 には入れないと決めた。

## 完了条件

- 生成スキーマの Int・Float・ID、null 許容、配列の対応が上の表のとおりになる。
- 通常の GraphQL クライアントから HTTP 経由で `user` と `renameUser` を実行できる。
- 正しい引数・選択でコンパイルが通る。
- 次の場合に型エラーになる。any やキャストで隠さない。
  - 不正な引数を `$args` に書いた場合
  - 存在しないフィールドを選択した場合
  - 選択していないフィールドを結果から参照した場合
  - 親の resolver が必要なプロパティを返さない場合
  - `client.query` に mutation を書いた場合
- サーバーの定義で `name` の削除、`email` の追加、`user` の戻り値の null 許容の変更を行うと、クライアントの型エラーと補完が更新される。型検査による自動検証と、エディタでの手動確認を区別して記録する。
- 開発サーバーをファイル変更で自動再起動し(例: `tsx watch`)、手動の操作なしで実行スキーマも更新される。
- `emitSchema` を指定すると `schema.graphql` が書き出され、定義の変更後の再起動で内容が更新される。書き出した SDL が実行用スキーマと一致する。

## 完了の記録

MVP1 は 2026-11-28 に完了した。git のタグ `mvp1` が、完了した時点のコードを指す。

| 完了条件 | 確かめ方 | 結果 |
| --- | --- | --- |
| 生成スキーマの Int・Float・ID、null 許容、配列の対応 | 自動: packages/7ql/test/schema.test.ts | 通過 |
| 通常の GraphQL クライアントから HTTP で `user` と `renameUser` を実行できる | 手動: サンプルのサーバーに `curl` で GraphQL の変数付きのクエリを送った(2026-11-15) | 結果が返った |
| 正しい引数・選択でコンパイルが通る | 自動: `npm run typecheck` | 通過 |
| 型エラー5種類 | 自動: examples/basic/src/web/type-errors.ts の `@ts-expect-error` | 5種類とも型エラーになった |
| `name` の削除・`email` の追加・`user` の null 許容の変更で、クライアントの型が更新される(型検査) | 自動: api.ts を一時的に変更して `tsc` を実行した(2026-11-15) | 3つとも更新された |
| 同じ3つの変更で、エディタの型エラーと補完が更新される | 手動: ユーザーが VS Code で確かめた(2026-11-28) | 問題がなかった |
| ファイルの保存でサーバーが自動で再起動し、実行スキーマが更新される | 手動: `tsx watch` で起動し、api.ts を変更して保存した(2026-11-15) | 再起動し、追加したフィールドを実行できた |
| `schema.graphql` が書き出され、変更後の再起動で更新される | 手動: 同上 | 追加したフィールドが現れ、元に戻すと消えた |
| 書き出した SDL が実行用スキーマと一致する | 自動: packages/7ql/test/schema.test.ts と handler.test.ts | 通過 |
