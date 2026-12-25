/** A run of Latin words inside an Arabic sentence, such as "Lec 7". */
const LATIN = /(\d*[A-Za-z][A-Za-z0-9'+-]*(?: [A-Za-z0-9][A-Za-z0-9'+-]*)*)/;

/** Arabic text from the content files, with its English terms isolated. */
export function Mixed({ text }: { text: string }) {
  return text.split(LATIN).map((piece, i) => (i % 2 === 1 ? <bdi key={i}>{piece}</bdi> : piece));
}
