// ユーザーの名前と投稿の一覧を表示し、名前を変更するボタンを持つ画面。
// サーバーの Api 型を import type だけで受け取る。サーバーの実行コード(resolver・db)はブラウザに取り込まない。
import { useEffect, useState } from "react";
import { createClient } from "7ql/client";
import type { Api } from "../server/api.ts";

// ブラウザからは相対パスで書ける。Vite の proxy が localhost:3000 のサーバーに転送する。
const client = createClient<Api>("/graphql");

// 画面で取得する選択。user の型は、この選択から自動で決まる。
async function fetchUser() {
  const data = await client.query({
    user: {
      $args: { id: "1" },
      id: true,
      name: true,
      posts: { title: true },
    },
  });
  // data.user の型: { id: string; name: string; posts: { title: string }[] } | null
  return data.user;
}

type User = Awaited<ReturnType<typeof fetchUser>>;

export function App() {
  const [user, setUser] = useState<User>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchUser().then(setUser, (e: Error) => setError(e.message));
  }, []);

  async function rename() {
    try {
      const data = await client.mutate({
        renameUser: { $args: { id: "1", name: user?.name === "Taro" ? "Hanako" : "Taro" }, name: true,id:true },
      });
      // data.renameUser の型: { name: string }
      setUser((current) => (current ? { ...current, name: data.renameUser.name,id:data.renameUser.id } : current));
    } catch (e) {
      setError((e as Error).message);
    }
  }

  if (error) return <p>エラー: {error}</p>;
  if (!user) return <p>読み込み中...</p>;

  return (
    <main>
      <h1>{user.id}:{user.name}</h1>
      <button onClick={rename}>名前を変更する</button>
      <h2>投稿</h2>
      <ul>
        {user.posts.map((post) => (
          <li key={post.title}>{post.title}</li>
        ))}
      </ul>
    </main>
  );
}
