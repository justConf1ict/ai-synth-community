import { revisionLabel } from "../functions/studio";
import type { OpenPatch, SaveState, ServerStatus } from "../objects/studio";

const primaryButton =
  "bg-ink px-7 py-2.5 text-[1.05rem] font-medium text-ivory transition-colors hover:bg-vermilion hover:text-ink disabled:cursor-not-allowed disabled:bg-ink/10 disabled:text-ink/40";
const secondaryButton =
  "border-[1.5px] border-ink px-5 py-2 text-[0.95rem] transition-colors hover:bg-ink hover:text-ivory";
const linkButton = "text-[0.95rem] underline underline-offset-4 hover:text-ink/70";

interface Props {
  open: OpenPatch;
  dirty: boolean;
  changeCount: number;
  save: SaveState;
  server: ServerStatus;
  signedIn: boolean;
  onSave(): void;
  onDiscard(): void;
  onReload(): void;
  onOpenPatches(): void;
}

function saveMessage({ open, dirty, changeCount, save, server, signedIn }: Props): string {
  if (save.kind === "saving") return "Saving to the server…";
  if (save.kind === "conflict") {
    return "This patch changed on the server after the revision you opened. Reload it to continue; unsaved edits will be discarded.";
  }
  if (save.kind === "error") return save.message;
  if (!dirty) {
    return save.kind === "saved"
      ? `Saved as revision ${revisionLabel(save.revisionId)}.`
      : `Matches saved revision ${revisionLabel(open.revisionId)}.`;
  }
  const count = `${changeCount} unsaved ${changeCount === 1 ? "change" : "changes"}.`;
  if (server === "offline") return `${count} The server is offline. Your edits keep playing here but cannot be saved yet.`;
  if (server === "checking") return `${count} Connecting to the server…`;
  if (!signedIn) return `${count} Sign in from Patches to save.`;
  return `${count} Saving creates a new revision.`;
}

/** Save controls for a saved patch, or the session note for a local starter. */
export function SavePanel(props: Props) {
  const { open, dirty, save, server, signedIn, onSave, onDiscard, onReload, onOpenPatches } = props;

  if (open.origin === "local") {
    return (
      <section aria-labelledby="save-heading" className="mt-9">
        <h2 id="save-heading" className="text-[1.3rem] font-semibold tracking-[-0.01em]">Session</h2>
        <p className="mt-2 text-[0.95rem] text-ink/75">
          This starter plays entirely in your browser and is not saved. Edits last until you reload the page or open another patch.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
          {dirty && <button type="button" onClick={onDiscard} className={secondaryButton}>Reset starter</button>}
          <button type="button" onClick={onOpenPatches} className={linkButton}>
            {server !== "online" ? "Browse local starters" : signedIn ? "Open or create a saved patch" : "Sign in to save patches"}
          </button>
        </div>
      </section>
    );
  }

  const canSave = dirty && server === "online" && signedIn && save.kind !== "saving";
  const problem = save.kind === "error" || save.kind === "conflict";

  return (
    <section aria-labelledby="save-heading" className="mt-9">
      <h2 id="save-heading" className="text-[1.3rem] font-semibold tracking-[-0.01em]">Save</h2>
      <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-3">
        <button type="button" onClick={onSave} disabled={!canSave} aria-busy={save.kind === "saving"} className={primaryButton}>
          {save.kind === "saving" ? "Saving…" : "Save changes"}
        </button>
        {dirty && save.kind !== "saving" && (
          <button type="button" onClick={onDiscard} className={linkButton}>Discard edits</button>
        )}
        {save.kind === "conflict" && (
          <button type="button" onClick={onReload} className={secondaryButton}>Reload patch</button>
        )}
      </div>
      <p aria-live="polite" className={`mt-3 text-[0.95rem] ${problem ? "text-alert" : "text-ink/75"}`}>
        {saveMessage(props)}
      </p>
    </section>
  );
}
