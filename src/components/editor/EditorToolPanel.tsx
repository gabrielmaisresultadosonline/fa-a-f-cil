import type { ReactNode } from "react";
import { ChevronDown, type LucideIcon } from "lucide-react";

/** One controlled item in the editor's right-hand tool accordion. */
export function EditorToolPanel({ id, title, icon: Icon, open, onOpen, children, status }: {
  id: string;
  title: string;
  icon: LucideIcon;
  open: boolean;
  onOpen: (id: string) => void;
  children: ReactNode;
  status?: ReactNode;
}) {
  const contentId = `editor-tool-${id}`;
  return (
    <section data-open={open} className="overflow-hidden rounded-lg border border-border bg-card data-[open=true]:border-primary/45">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={contentId}
          onClick={() => onOpen(id)}
          className="flex w-full items-center gap-2.5 px-3 py-3 text-left text-sm font-medium hover:bg-secondary/70"
        >
          <Icon className="h-4 w-4 shrink-0 text-primary" />
          <span className="min-w-0 flex-1 truncate">{title}</span>
          {status}
          <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </h2>
      {open && <div id={contentId} className="border-t border-border p-3">{children}</div>}
    </section>
  );
}
