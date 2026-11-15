// React の画面の入口。index.html の <div id="root"> に App を表示する。
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";

createRoot(document.getElementById("root")!).render(<App />);
