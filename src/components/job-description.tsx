import { inlineParts, parseDescription } from "@/lib/jobs/description";

function Inline({ text }: { text: string }) {
  return (
    <>
      {inlineParts(text).map((p, i) => (p.bold ? <strong key={i} className="font-semibold">{p.text}</strong> : <span key={i}>{p.text}</span>))}
    </>
  );
}

/** A job description as headings, paragraphs and lists (see lib/jobs/description). */
export function JobDescription({ text, className = "" }: { text: string; className?: string }) {
  const blocks = parseDescription(text);
  return (
    <div className={`space-y-4 leading-7 ${className}`}>
      {blocks.map((b, i) => {
        if (b.type === "heading") {
          return <h2 key={i} className="pt-2 text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100"><Inline text={b.text} /></h2>;
        }
        if (b.type === "list") {
          const List = b.ordered ? "ol" : "ul";
          return (
            <List key={i} className={`space-y-1.5 pl-5 ${b.ordered ? "list-decimal" : "list-disc"} marker:text-zinc-400`}>
              {b.items.filter(Boolean).map((item, j) => <li key={j} className="pl-1"><Inline text={item} /></li>)}
            </List>
          );
        }
        return (
          <p key={i} className="text-zinc-700 dark:text-zinc-300">
            {b.lines.map((line, j) => <span key={j}>{j > 0 && <br />}<Inline text={line} /></span>)}
          </p>
        );
      })}
    </div>
  );
}
