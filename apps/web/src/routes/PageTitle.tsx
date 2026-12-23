/** React 19 hoists <title> into <head>: every section names itself (WCAG 2.4.2). */
export function PageTitle({ children }: { children: string }) {
  return <title>{`${children} · Krikbuzz Live`}</title>;
}
