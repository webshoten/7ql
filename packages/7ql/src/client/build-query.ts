// buildQuery: 選択のオブジェクトを、GraphQL のクエリの文字列に変換する。
// 責務はこの変換だけで、通信はしない。入力だけで出力が決まる関数にして、サーバーなしでテストと測定ができるようにする。
// 例: buildQuery("query", { user: { $args: { id: "1" }, name: true, posts: { title: true } } })
//   → 'query { user(id: "1") { name posts { title } } }'

// 選択のオブジェクトの実行時の形。値は true か、入れ子の選択(引数は $args に入る)。
type SelectionObject = { readonly [key: string]: unknown };

export function buildQuery(operation: "query" | "mutation", selection: SelectionObject): string {
  return `${operation} ${buildSelectionSet(selection)}`;
}

// { name: true, posts: { title: true } } → "{ name posts { title } }"
// $args はフィールドではないので、ここでは飛ばす(buildField が引数として扱う)。
function buildSelectionSet(selection: SelectionObject): string {
  let text = "{";
  for (const key in selection) {
    if (key === "$args") continue;
    const value = selection[key];
    if (value === undefined) continue;
    text += " " + buildField(key, value);
  }
  return text + " }";
}

// 1つのフィールドを文字列にする。選択の書き方ごとに4通り。
//   name: true                                → name
//   hello: { $args: { name: "Taro" } }        → hello(name: "Taro")     $args だけなら scalar(決定事項 #15)
//   posts: { title: true }                    → posts { title }
//   user: { $args: { id: "1" }, name: true }  → user(id: "1") { name }  (決定事項 #3)
// 実行時には型の情報がないので、$args 以外のキーがあるかどうかで、scalar かオブジェクト型かを判断する。
function buildField(name: string, value: unknown): string {
  if (value === true) return name;

  const selection = value as SelectionObject;
  const args = selection.$args === undefined ? "" : buildArgs(selection.$args as SelectionObject);

  // hasField: 選択のオブジェクトに、$args 以外のキー(中で取得するフィールド)が1つでもあれば true。
  //   例: { $args: { id: "1" }, name: true } → true
  //   例: { $args: { name: "Taro" } }        → false
  let hasField = false;
  for (const key in selection) {
    if (key !== "$args" && selection[key] !== undefined) {
      hasField = true;
      break;
    }
  }
  // hasField で、返す文字列の形を2通りに分ける。
  //   hasField が true : オブジェクト型のフィールド(中で取得するフィールドがある)
  //                      名前 + 引数 + 空白 + { 中のフィールド }   例: user(id: "1") { name }
  //   hasField が false: 引数ありの scalar($args しかない)
  //                      名前 + 引数                              例: hello(name: "Taro")
  // 実行時には型の情報がないので、$args しかないオブジェクトを scalar と判断して { } を付けない(決定事項 #15)。
  return hasField ? `${name}${args} ${buildSelectionSet(selection)}` : name + args;
}

// { id: "1", size: 20 } → '(id: "1", size: 20)'
// 引数の値は GraphQL の変数を使わず、クエリの文字列に直接書き込む(決定事項 #11)。
// JSON.stringify は、文字列を " で囲んで " や改行をエスケープし、数値・真偽値・null を GraphQL と同じ表記で出力する。
// undefined の引数(省略した nullable の引数)は書かない(決定事項 #7)。引数が1つも残らなければ ( ) も書かない。
function buildArgs(args: SelectionObject): string {
  let text = "";
  for (const key in args) {
    const value = args[key];
    if (value === undefined) continue;
    text += (text === "" ? "" : ", ") + `${key}: ${JSON.stringify(value)}`;
  }
  return text === "" ? "" : `(${text})`;
}
