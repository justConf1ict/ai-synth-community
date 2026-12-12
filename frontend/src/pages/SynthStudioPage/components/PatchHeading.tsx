import { starterPatches } from "../functions/starters";
import { revisionLabel } from "../functions/studio";
import type { OpenPatch, ServerStatus } from "../objects/studio";

const statusLine: Record<ServerStatus, string> = {
  checking: "Connecting…",
  online: "Online",
  offline: "Offline · local sounds",
};

interface Props {
  open: OpenPatch;
  dirty: boolean;
  server: ServerStatus;
  username: string | null;
  onRetry(): void;
}

/** Patch title block, with the compact server status shown on small screens in place of the header's. */
export function PatchHeading({ open, dirty, server, username, onRetry }: Props) {
  const starter = open.origin === "local" ? starterPatches.find(item => item.id === open.id) : undefined;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-xs uppercase tracking-[0.18em] text-ink/70">
          {open.origin === "local" ? "Local starter" : "Saved patch"}
        </p>
        <p className="flex items-center gap-2 text-xs text-ink/75 md:hidden">
          <span aria-hidden="true" className={`size-2 ${server === "online" ? "bg-ink" : server === "offline" ? "bg-vermilion" : "bg-ink/30"}`} />
          {statusLine[server]}
          {server === "online" && ` · ${username ?? "signed out"}`}
          {server === "offline" && (
            <button type="button" onClick={onRetry} className="underline underline-offset-2">Retry</button>
          )}
        </p>
      </div>
      <h1 id="patch-title" className="mt-2 break-words font-serif text-[2.6rem] font-bold leading-[0.95] tracking-[-0.03em] sm:text-[3.4rem] lg:text-[clamp(3.4rem,7vw,7rem)]">
        {open.name}
      </h1>
      <p className="mt-3 text-[0.95rem] text-ink/75">
        {open.origin === "local"
          ? starter?.description ?? "Runs in this browser."
          : `Revision ${revisionLabel(open.revisionId)}${dirty ? " · unsaved changes" : ""}`}
      </p>
    </>
  );
}
