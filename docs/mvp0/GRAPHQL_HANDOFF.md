# TypeScript GraphQL ライブラリ 開発引き継ぎ

TypeScriptのコードで書いたAPI定義を基に、標準GraphQLの実行用スキーマとフロント向けの型を提供するライブラリを試作する。これはローカルリポジトリに置いてCodex CLIに読ませるための開発資料である。現時点では設計相談のみで、実装・動作検証はまだない。以下の関数名・パッケージ名はすべて仮称。

## ユーザーの方針

- GraphQLを利用しつつ、Hono RPCやtRPCのようにバックエンドの契約をフロントエンドでも共有したい。
- gql.tadaに近い便利さを持ち、よりよいインターフェースを探りたい。
- コード駆動のGraphQL(Pothosなど)では、resolverを書き込むほどスキーマの全体像が読み取れなくなる。この欠点をコードの書き方で解決したい。
- そのため、API定義の入れ子の形が、クライアントが送るクエリの入れ子の形と一致する書き方にする。
- ID・Int・Floatなどの対応はライブラリ側で決め打ちしてよい。
- バックエンドの公開定義の編集を、フロントの型・補完・エラーへ速やかに反映したい。
- 全機能を細かく作り込むより、MVPで体験を確かめ、分かりやすい部分から細かい対応へ広げる。
- 段階的に、コードの意味と設計を理解しながら進めたい。

## 設計の経緯

当初は、普通のTSの型(`type User = { id: ID; ... }`)をTS 7.1 APIで静的解析してスキーマを作る案だった。検討の結果、フィールドの型をライブラリが提供する実行時の値(`ID`、`String`)で書く案に変更した。理由は次の2つ。

- オブジェクトの値の位置に型を書ける形にすると、`UserRow`のような元データの型を別に書く冗長さがなくなる。
- 実行時の値からスキーマを作れるので、MVPでは静的解析とスキーマ生成用のwatchが不要になる。

この変更により、書き方はzodやPothosに近くなる。TS 7.1 API(Snapshot)とContent MappersはMVPでは使わない。Content Mappersは、将来フロントのクエリを`.graphql`ファイルで書く記法を追加する場合に再検討する。

## 想定する公開定義

```ts
import { defineApi, type, field, nullable, ID, String, Int } from "my-graphql";

export const api = defineApi({
  query: {
    user: field({ id: ID }, (args, ctx) => ctx.db.findUser(args.id), type("User", {
      id: ID,
      name: String,
      age: Int,
      nickname: nullable(String),
      posts: field((user, args, ctx) => ctx.db.postsOf(user.id), [type("Post", {
        id: ID,
        title: String,
      })]),
    })),
  },
});

export type Api = typeof api;
```

同じ型を複数の場所で使う場合は、変数に取り出して参照する。

```ts
const User = type("User", { id: ID, name: String });

export const api = defineApi({
  query: {
    user: field({ id: ID }, (args, ctx) => ctx.db.findUser(args.id), nullable(User)),
  },
  mutation: {
    renameUser: field({ id: ID, name: String }, (args, ctx) => ctx.db.rename(args.id, args.name), User),
  },
});
```

この定義は、`findUser`の結果から`id`・`name`・`age`・`nickname`を返し、`posts`は`postsOf`で取得して`id`・`title`を返す、と上から順に読める。

### 定義の規則

- `field(引数の定義, resolver, 戻り値の型)`。引数がなければ`field(resolver, 戻り値の型)`。
- ルートのresolverは`(args, ctx)`、入れ子のresolverは`(parent, args, ctx)`を受け取る。contextは最初から引数に含める。
- resolverのないフィールド(`id: ID`など)は、親のresolverが返したオブジェクトのプロパティをそのまま返す(graphql-jsのdefault resolver)。
- 親のresolverは、resolverのないフィールドをすべて持つオブジェクトを返さなければ型エラーになる。例: `findUser`は`{ id, name, age, nickname }`を返す必要があり、`posts`は返さなくてよい。
- 定義に書いていない元データのプロパティ(例: `passwordHash`)は公開されない。
- `type`の第1引数はGraphQLの型名。実行時の値には変数名が残らないため明示する。
- 最初は入れ子で書く。同じ型を複数の場所で使う場合は、`type(...)`を変数に取り出して参照する。同じ型名を別々に定義すると衝突するため。
- 型が循環する場合(`User.posts`→`Post.author`→`User`)は、`() => User`のように関数で参照する。

### 型の対応

原則は非null、`nullable()`でnull許容、配列要素のnullと配列自体のnullを別々に扱う。

| 定義 | GraphQL |
| --- | --- |
| ID | ID! |
| String | String! |
| Boolean | Boolean! |
| Int | Int! |
| Float | Float! |
| nullable(String) | String |
| [Post] | [Post!]! |
| [nullable(Post)] | [Post]! |
| nullable([Post]) | [Post!] |

## フロントのイメージ

```ts
import type { Api } from "../server/api";

const client = createClient<Api>("/graphql");

const data = await client.query({
  user: [{ id: "1" }, {
    id: true,
    name: true,
    posts: { title: true },
  }],
});
// data.user の型: { id: string; name: string; posts: { title: string }[] } | null
```

クエリ記法はTSのフィールド選択DSLを仮採用する。型レベルで文字列を解析しなくて済むため。選択したフィールドだけが結果型に現れることを確認する。型の共有は`import type`のみで行い、サーバーの実行コードをブラウザに取り込まない。

## 最初に確かめる技術上の論点

1. 定義の値から、出力型・resolverの親オブジェクト型・引数型を型レベルで導けるか。
2. 循環参照(`() => User`)で、TSの「自身の初期化子で参照されているため暗黙的にany」エラーが出ないか。出る場合の回避策を検証する。
3. 入れ子のresolverの`parent`引数に、親resolverの戻り値の型が正しく渡るか。
4. `defineApi`の時点で、同じ型名の重複定義を実行時エラーとして検出する。
5. Int・Float・IDの値の検証は、graphql-jsの組み込みscalarに任せる。
6. `posts`のような入れ子のresolverはN+1問題を起こす。最初はインメモリで動かし、DataLoaderによるバッチ処理は後回しにする。
7. 選択DSLの型推論が深くなると、エディタの補完が遅くなる可能性がある。

## 最初の開発範囲

まず利用予定のNode・パッケージマネージャー・TypeScriptの実バージョンを確認する。

1. `type`・`field`・`nullable`・scalar定数・`defineApi`を実装し、`query.user`と入れ子の`posts`だけの定義を書く。
2. 定義の値からgraphql-jsの`GraphQLSchema`を構築し、graphql-jsでqueryを実行する。エンジン自体は再実装しない。
3. 既存のGraphQL HTTPサーバー実装を使い、HTTP経由で実行できるようにする。
4. クライアントの選択DSLからクエリ文字列を組み立て、HTTP経由でuserのid/nameと`posts { title }`を取得する。入力型と選択結果型を検証する。
5. `name`の削除・`email`の追加・戻り値のnull許容変更を行い、クライアントの型への伝播を確認する。
6. 開発サーバーをファイル変更で自動再起動し(例: `tsx watch`)、手動の操作なしで実行スキーマも更新されることを確認する。

初回は巨大なモノレポ・UI・認証基盤・キャッシュ・subscription・union・interface・enum・DataLoaderには広げない。新規で空のリポジトリなら、最小限のpackage.jsonとsrc/examples/tests程度から始めてよい。既存リポジトリがある場合はその規約を優先する。

## 完了を判断する検証

- 生成スキーマのInt/Float/ID、null許容、配列の対応が正しい。
- 通常のGraphQLクライアントからHTTP経由で実行できる。
- 正しい引数・選択でコンパイルが通る。
- 不正な引数・存在しないフィールド・未選択フィールドの参照は型エラーになる。anyやキャストで隠さない。
- 親resolverが必要なプロパティを返さない場合、型エラーになる。
- バックエンドの定義変更で、クライアントの型エラー・補完が更新される。型検査による自動検証と、エディタでの手動確認を区別する。
- 開発サーバーの起動中に定義を変更すると、実行スキーマも更新される。
- 必要な型テスト・統合テストを行い、実行コマンド、結果、未対応範囲をREADMEに残す。

## 作業の進め方

短い実装方針を説明してから、最初の縦断実装と検証まで進める。構文などの重大な未決定事項は候補とトレードオフを示すが、通常の内部実装は妥当な仮定で進める。仮採用した公開APIは明示し、決定理由をdocs/decisions.mdに記録する。作業終了時はdocs/progress.mdに、動いたもの・実行した検証・未解決事項・次の一手を記録する。

初回にプロジェクト用AGENTS.mdを作る場合は、この資料の目的と読むべき設計・進捗ファイルだけを短く記す。既存AGENTS.mdは上書きせず、その指示に従う。

## 参考資料

- GraphQL仕様: https://spec.graphql.org/September2025/
- graphql-js: https://github.com/graphql/graphql-js
- TypeScript 7.1 beta: https://devblogs.microsoft.com/typescript/announcing-typescript-7-1-beta/
- Content Mappers設計: https://github.com/microsoft/typescript-go/pull/4712
- gql.tada: https://gql-tada.0no.co/
- Hono RPC: https://hono.dev/docs/guides/rpc
- Pothos: https://pothos-graphql.dev/

## Codex CLIに渡す最初の指示

このリポジトリのGRAPHQL_HANDOFF.mdを読み、既存ファイルと実行環境を確認してください。API定義の入れ子の形がクライアントのクエリの形と一致する書き方で、GraphQLスキーマと型安全なクライアントをつなぐライブラリを試作したいです。短い方針を説明したうえで、資料の「最初の開発範囲」に従って最小の縦断実装と検証まで進めてください。関数名は仮称です。変更がフロントの型と実行スキーマに伝わることを重視してください。作業結果と次の一手をdocs/progress.mdに残してください。
