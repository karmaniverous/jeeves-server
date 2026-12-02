/** A Markdown file imported as its text (inlined at build time by `markdownPlugin`). */
declare module '*.md' {
  const content: string;
  export default content;
}
