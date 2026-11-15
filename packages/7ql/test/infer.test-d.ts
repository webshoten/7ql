// 段階1の型テスト: 型を表す値から、docs/mvp1/design.md の「型の対応」の表どおりの TS の型が取り出せることを確かめる。
// このファイルは実行せず、tsc の型検査だけで確かめる。
import { ID, String, Boolean, Int, Float, nullable, type Infer } from "../src/server/index.ts";

// A と B が完全に同じ型のときだけ true になる。
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type Expect<T extends true> = T;

type _ID = Expect<Equal<Infer<typeof ID>, string>>;
type _String = Expect<Equal<Infer<typeof String>, string>>;
type _Boolean = Expect<Equal<Infer<typeof Boolean>, boolean>>;
type _Int = Expect<Equal<Infer<typeof Int>, number>>;
type _Float = Expect<Equal<Infer<typeof Float>, number>>;

const nickname = nullable(String);
type _Nullable = Expect<Equal<Infer<typeof nickname>, string | null>>;

const tags = [String];
type _List = Expect<Equal<Infer<typeof tags>, string[]>>;

const maybeTags = [nullable(String)];
type _ListOfNullable = Expect<Equal<Infer<typeof maybeTags>, (string | null)[]>>;

const nullableTags = nullable([String]);
type _NullableList = Expect<Equal<Infer<typeof nullableTags>, string[] | null>>;

// @ts-expect-error nullable を二重に指定すると型エラーになる。
nullable(nullable(String));
