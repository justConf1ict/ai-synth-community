import { useEffect, useRef, type ReactNode } from "react";

interface Props {
  open: boolean;
  side: "left" | "right";
  title: string;
  titleId: string;
  onClose(): void;
  children: ReactNode;
}

/** A modal side sheet on the native dialog element: focus containment, Escape and the backdrop come for free. */
export function SideDialog({ open, side, title, titleId, onClose, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
      className={`fixed inset-y-0 m-0 h-dvh max-h-dvh w-[min(32rem,100vw)] max-w-[100vw] bg-ivory p-0 font-sans text-ink backdrop:bg-ink/50 ${
        side === "left" ? "side-sheet-left start-0 end-auto border-r-[1.5px] border-ink" : "side-sheet-right start-auto end-0 border-l-[1.5px] border-ink"
      }`}
    >
      <div className="flex h-full flex-col">
        <div className="flex items-center justify-between border-b border-ink/20 px-6 py-5 sm:px-8">
          <h2 id={titleId} className="font-serif text-[2.1rem] font-bold leading-none tracking-[-0.02em]">{title}</h2>
          <button type="button" onClick={onClose} className="px-1 py-1 text-[0.95rem] underline underline-offset-4 hover:text-ink/70">
            Close<span className="sr-only"> {title}</span>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6 sm:px-8">{children}</div>
      </div>
    </dialog>
  );
}
