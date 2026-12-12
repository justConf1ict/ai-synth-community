import type { ServerStatus } from "../objects/studio";

interface Props {
  server: ServerStatus;
  username: string | null;
  onOpenPatches(): void;
  onOpenAi(): void;
  onRetry(): void;
}

const statusText: Record<ServerStatus, string> = {
  checking: "Connecting…",
  online: "Online",
  offline: "Offline · local sounds",
};

export function StudioHeader({ server, username, onOpenPatches, onOpenAi, onRetry }: Props) {
  return (
    <header className="flex min-h-16 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-ink/20 bg-ivory px-4 py-2 sm:gap-4 sm:px-8">
      <span className="text-sm font-black tracking-[0.15em] sm:text-[1.05rem] sm:tracking-[0.2em]">AI&nbsp;SYNTH</span>
      <span aria-hidden="true" className="h-7 w-px bg-ink/30" />
      <nav aria-label="Primary" className="flex items-center gap-3 text-sm sm:gap-8 sm:text-[1.1rem]">
        <a href="#studio" aria-current="page" className="underline decoration-2 underline-offset-[0.4em]">Studio</a>
        <button type="button" aria-haspopup="dialog" onClick={onOpenPatches} className="hover:underline hover:underline-offset-[0.4em]">
          Patches
        </button>
      </nav>
      <div className="ml-auto flex items-center gap-4 sm:gap-6">
        <p role="status" className="hidden items-center gap-2 text-sm text-ink/75 md:flex">
          <span aria-hidden="true" className={`size-2 ${server === "online" ? "bg-ink" : server === "offline" ? "bg-vermilion" : "bg-ink/30"}`} />
          {statusText[server]}
          {server === "online" && <span className="text-ink/55">· {username ? username : "signed out"}</span>}
        </p>
        {server === "offline" && (
          <button type="button" onClick={onRetry} className="hidden text-sm underline underline-offset-4 md:inline">Retry</button>
        )}
        <button type="button" aria-haspopup="dialog" onClick={onOpenAi} className="text-sm hover:underline hover:underline-offset-[0.4em] sm:text-[1.1rem]">
          Ask AI
        </button>
      </div>
    </header>
  );
}
