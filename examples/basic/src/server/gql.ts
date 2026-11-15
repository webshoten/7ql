// context の型を宣言し、その型を知っている defineApi・field・type を受け取る(決定事項 #2)。
import { init } from "7ql/server";
import type { Db } from "./db.ts";

export type Ctx = { db: Db };
export const { defineApi, field, type } = init<Ctx>();
