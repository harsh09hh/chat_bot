import { isValidElement, useState, type CSSProperties, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark, oneLight } from "react-syntax-highlighter/dist/esm/styles/prism";
import { Check, Copy } from "lucide-react";
import { useTheme } from "../lib/theme";

interface MarkdownRendererProps {
  markdown: string;
}

/** A fenced block arrives as <pre><code className="language-x">…</code></pre>. */
function extractCode(children: ReactNode): { code: string; language: string } {
  if (isValidElement<{ className?: string; children?: ReactNode }>(children)) {
    const language = /language-([\w-]+)/.exec(children.props.className ?? "")?.[1] ?? "";
    return { code: String(children.props.children ?? "").replace(/\n$/, ""), language };
  }
  return { code: String(children ?? "").replace(/\n$/, ""), language: "" };
}

function CodeBlock({ code, language }: { code: string; language: string }) {
  const [copied, setCopied] = useState(false);
  const { resolved: theme } = useTheme();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };

  return (
    <div className="not-prose my-4 overflow-hidden rounded-lg border border-secondary/60 bg-code-background text-sm">
      <div className="flex items-center justify-between bg-secondary/50 px-3 py-1.5 text-xs text-muted-foreground">
        <span className="font-mono">{language || "text"}</span>
        <button
          type="button"
          onClick={copy}
          aria-label="Copy code"
          className="flex items-center gap-1 rounded px-1.5 py-0.5 transition-colors hover:bg-muted/40 hover:text-foreground"
        >
          {copied ? <Check className="size-3.5" aria-hidden="true" /> : <Copy className="size-3.5" aria-hidden="true" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <SyntaxHighlighter
        language={language || "text"}
        style={(theme === "dark" ? oneDark : oneLight) as Record<string, CSSProperties>}
        PreTag="div"
        customStyle={{
          margin: 0,
          padding: "0.875rem 1rem",
          background: "transparent",
          fontSize: "0.85rem",
          lineHeight: 1.6,
        }}
        codeTagProps={{ style: { fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" } }}
      >
        {code}
      </SyntaxHighlighter>
    </div>
  );
}

const components: Components = {
  // Fenced code: render our own block so the inner <code> never hits the inline renderer.
  pre({ children }) {
    const { code, language } = extractCode(children);
    return <CodeBlock code={code} language={language} />;
  },
  // Everything else reaching `code` is inline.
  code(props) {
    const { children, className } = props;
    return (
      <code
        className={["rounded-md bg-secondary/60 px-1.5 py-0.5 font-mono text-[0.875em] text-foreground", className]
          .filter(Boolean)
          .join(" ")}
      >
        {children}
      </code>
    );
  },
  a(props) {
    const { children, href } = props;
    return (
      <a href={href} target="_blank" rel="noreferrer noopener">
        {children}
      </a>
    );
  },
};

const MarkdownRenderer = ({ markdown }: MarkdownRendererProps) => (
  <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
    {markdown}
  </ReactMarkdown>
);

export default MarkdownRenderer;
