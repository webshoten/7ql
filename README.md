# 7QL — Types come to you.

7QL (pronounced "nana-Q-L") is a TypeScript GraphQL library for both the server and the client.
Define your API once on the server, and its types come to your frontend with no code generation.

> **Status:** experimental (MVP). The API may change. Not yet published to npm.

## Why

- **The definition looks like the query.** The nesting of your API definition matches the nesting of the client's selection, so you can read the schema from the code.
- **No code generation in the same repository.** The client imports the server's `Api` type with `import type`. Change the server, and the client's type errors and completions update.
- **A language-neutral contract.** The server can write `schema.graphql`, so clients outside the repository can use the API too.

## Install

```sh
npm install 7ql graphql
```

`graphql` (graphql-js) is a peer dependency.

## Server

```ts
// server/gql.ts
import { init } from "7ql/server";
import type { Db } from "./db";

export type Ctx = { db: Db };
export const { defineApi, field, type } = init<Ctx>();
```

```ts
// server/api.ts
import { ID, String, Int, nullable, type ClientApi } from "7ql/server";
import { defineApi, field, type } from "./gql";

const User = type("User", {
  // Fields returned from the parent resolver's result
  id: ID,
  name: String,
  age: Int,
  nickname: nullable(String),
}, {
  // Fields fetched by their own resolver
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

// The type for the frontend: resolvers and Ctx are removed.
export type Api = ClientApi<typeof api>;
```

```ts
// server/main.ts (with Hono)
import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { createHandler } from "7ql/server";
import { api } from "./api";
import { db } from "./db";

const handler = createHandler(api, {
  context: (req) => ({ db }),        // called per request; becomes `ctx` in resolvers
  emitSchema: "./schema.graphql",    // optional: writes the SDL on startup
});

const app = new Hono();
app.post("/graphql", (c) => handler(c.req.raw));
serve({ fetch: app.fetch, port: 3000 });
```

`createHandler` returns a Web-standard `(req: Request) => Promise<Response>` function, so it works with Hono, Bun, Deno, and Node.js.

## Client

```ts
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
// data: { user: { id: string; name: string; posts: { title: string }[] } | null }

const renamed = await client.mutate({
  renameUser: { $args: { id: "1", name: "Hanako" }, name: true },
});
```

- Select a scalar field with `true`, and an object field with a nested object.
- Write arguments in `$args`.
- Only the selected fields appear in the result type.
- These are type errors: unknown fields, wrong argument types, missing required arguments, reading unselected fields, and mutation fields in `client.query`.
- If the response has `errors`, `client.query` and `client.mutate` throw.

## Type mapping

| 7QL | GraphQL | TypeScript |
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

## Limitations (MVP)

- No circular references between types (e.g. `User.posts` → `Post.author` → `User`).
- No unions, interfaces, enums, or input object types.
- Arguments are scalars or `nullable(scalar)` only.
- Argument values are written inline into the query string (no GraphQL variables).

## License

MIT
