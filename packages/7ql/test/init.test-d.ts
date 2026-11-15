// 段階2の型テスト: resolver の引数の型が正しく決まることと、誤った定義が型エラーになることを確かめる。
import { ID, String, Int, nullable } from "../src/server/index.ts";
import { init } from "../src/server/init.ts";

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type Expect<T extends true> = T;

type UserRow = { id: string; name: string; age: number; nickname: string | null };
type Db = {
  findUser(id: string): (UserRow & { passwordHash: string }) | null;
  postsOf(userId: string): Promise<{ id: string; title: string }[]>;
  rename(id: string, name: string): UserRow;
};
const { field, type, defineApi } = init<{ db: Db }>();

const User = type("User", { id: ID, name: String, age: Int, nickname: nullable(String) }, {
  posts: field((user, args, ctx) => {
    // 入れ子の resolver の user は、type の第2引数から作った型になる。
    type _Parent = Expect<Equal<typeof user, UserRow>>;
    type _Ctx = Expect<Equal<typeof ctx, { db: Db }>>;
    return ctx.db.postsOf(user.id);
  }, [type("Post", { id: ID, title: String })]),
});

defineApi({
  query: {
    // ルートの resolver は (args, ctx) を受け取る。定義にない passwordHash を返しても公開されないので型エラーにしない。
    user: field({ id: ID }, (args, ctx) => {
      type _Args = Expect<Equal<typeof args.id, string>>;
      return ctx.db.findUser(args.id);
    }, nullable(User)),
  },
  mutation: {
    renameUser: field({ id: ID, name: String }, (args, ctx) => ctx.db.rename(args.id, args.name), User),
  },
});

defineApi({
  query: {
    // @ts-expect-error 親の resolver が name・age・nickname を返さないので型エラーになる。
    broken: field(() => ({ id: "1" }), User),
  },
});

type("Broken", { id: ID }, {
  // @ts-expect-error parent に存在しないプロパティを読むと型エラーになる。
  label: field((parent) => parent.title, String),
});

// nullable の引数は省略できる。
defineApi({
  query: {
    greeting: field({ name: nullable(String) }, (args) => {
      type _Args = Expect<Equal<typeof args.name, string | null | undefined>>;
      return `hello ${args.name ?? "guest"}`;
    }, String),
  },
});
