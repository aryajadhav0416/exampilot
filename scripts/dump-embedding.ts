import { embedText } from "../lib/embed";
const text = process.argv[2];
embedText(text).then((v) => console.log(JSON.stringify(v)));
