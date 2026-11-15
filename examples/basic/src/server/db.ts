// メモリ上の仮のデータベース。サンプルの動作確認用で、サーバーを再起動するとデータは元に戻る。
type UserRow = { id: string; name: string; age: number; nickname: string | null; passwordHash: string };
type PostRow = { id: string; userId: string; title: string };

const users: UserRow[] = [
  { id: "1", name: "Taro", age: 20, nickname: null, passwordHash: "xxx" },
  { id: "2", name: "Hanako", age: 25, nickname: "hana", passwordHash: "yyy" },
];
const posts: PostRow[] = [
  { id: "p1", userId: "1", title: "Hello" },
  { id: "p2", userId: "1", title: "GraphQL" },
];

export const db = {
  // passwordHash も返すが、api.ts の User に書いていないので、クライアントには公開されない。
  findUser: (id: string) => users.find((u) => u.id === id) ?? null,
  postsOf: async (userId: string) => posts.filter((p) => p.userId === userId),
  rename: (id: string, name: string) => {
    const user = users.find((u) => u.id === id);
    if (!user) throw new Error(`user ${id} not found`);
    user.name = name;
    return user;
  },
};

export type Db = typeof db;
