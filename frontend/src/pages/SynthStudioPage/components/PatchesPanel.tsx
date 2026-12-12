import { useCallback, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { LoginAPI, RegisterUserAPI } from "@/apis";
import type { AuthResponse } from "@/objects/auth";
import type { CompiledDspGraph, PatchSummary } from "@/objects/synth";
import { createPatch, listPatches, loadServerPatch } from "../functions/server";
import { starterPatches } from "../functions/starters";
import { isUnauthorized, openStarter, requestMessage, revisionLabel } from "../functions/studio";
import type { OpenPatch, ServerStatus } from "../objects/studio";

interface Props {
  visible: boolean;
  server: ServerStatus;
  session: AuthResponse | null;
  current: OpenPatch;
  /** The sound currently playing (opened graph plus applied oscillator edits). */
  sound: CompiledDspGraph;
  onSession(next: AuthResponse | null): void;
  onOpenPatch(patch: OpenPatch, keepsEdits?: boolean): void;
  onRetry(): void;
}

const heading = "text-[1.3rem] font-semibold tracking-[-0.01em]";
const input = "mt-1.5 block w-full border-[1.5px] border-ink bg-ivory px-3 py-2 text-[1.05rem]";
const primary =
  "bg-ink px-6 py-2.5 text-[1rem] font-medium text-ivory transition-colors hover:bg-vermilion hover:text-ink disabled:cursor-not-allowed disabled:bg-ink/10 disabled:text-ink/40";
const link = "text-[0.95rem] underline underline-offset-4 hover:text-ink/70";

export function PatchesPanel({ visible, server, session, current, sound, onSession, onOpenPatch, onRetry }: Props) {
  const [notice, setNotice] = useState<string | null>(null);

  const expire = () => {
    setNotice("Your session has ended. Sign in again to see your saved patches.");
    onSession(null);
  };

  return (
    <div className="space-y-10">
      <section aria-labelledby="starters-heading">
        <h3 id="starters-heading" className={heading}>Local starters</h3>
        <p className="mt-1 text-sm text-ink/70">Play offline in this browser. They are never sent to the server.</p>
        <ul className="mt-3 border-t border-ink/20">
          {starterPatches.map(starter => {
            const isOpen = current.origin === "local" && current.id === starter.id;
            return (
              <li key={starter.id} className="border-b border-ink/20">
                <button
                  type="button"
                  onClick={() => onOpenPatch(openStarter(starter))}
                  aria-current={isOpen ? "true" : undefined}
                  className="flex w-full items-baseline justify-between gap-4 px-1 py-3 text-left hover:bg-ink/5"
                >
                  <span className="min-w-0">
                    <span className="block text-[1.1rem] font-semibold">{starter.name}</span>
                    <span className="block text-sm text-ink/70">{starter.description}</span>
                  </span>
                  {isOpen && <span className="shrink-0 text-xs uppercase tracking-[0.14em]">Open</span>}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="saved-heading">
        <h3 id="saved-heading" className={heading}>Saved patches</h3>
        {server === "checking" && <p className="mt-2 text-[0.95rem] text-ink/75">Connecting to the server…</p>}
        {server === "offline" && (
          <div className="mt-2">
            <p className="text-[0.95rem] text-ink/75">
              The server is offline, so saved patches are unavailable. Local starters still play.
            </p>
            <button type="button" onClick={onRetry} className={`mt-3 ${link}`}>Retry connection</button>
          </div>
        )}
        {server === "online" && !session && (
          <>
            {notice && <p role="status" className="mt-2 text-[0.95rem] text-alert">{notice}</p>}
            <SignIn
              onSession={auth => {
                setNotice(null);
                onSession(auth);
              }}
            />
          </>
        )}
        {server === "online" && session && (
          <div className="mt-2">
            <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[0.95rem] text-ink/75">
              <span>Signed in as <span className="font-semibold text-ink">{session.username}</span></span>
              <button type="button" onClick={() => onSession(null)} className={link}>Sign out</button>
            </p>
            <SavedPatches
              key={session.userId}
              visible={visible}
              current={current}
              sound={sound}
              onOpenPatch={onOpenPatch}
              onExpired={expire}
            />
          </div>
        )}
      </section>
    </div>
  );
}

function SignIn({ onSession }: { onSession(auth: AuthResponse): void }) {
  const [mode, setMode] = useState<"signin" | "register">("signin");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const userId = useId();
  const passwordId = useId();
  const registering = mode === "register";

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    if (!username || !password) {
      setError("Enter a username and a password.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const auth = registering
        ? await new RegisterUserAPI(username, password).send()
        : await new LoginAPI(username, password).send();
      onSession(auth);
    } catch (failure) {
      setError(requestMessage(failure, "auth"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} aria-busy={busy} className="mt-3">
      <p className="text-[0.95rem] text-ink/75">
        {registering
          ? "Create an account to save patches and ask AI to edit them."
          : "Sign in to open your saved patches and ask AI to edit them."}
      </p>
      <label htmlFor={userId} className="mt-4 block text-[0.95rem] font-semibold">Username</label>
      <input
        id={userId}
        value={username}
        onChange={event => setUsername(event.currentTarget.value)}
        autoComplete="username"
        autoCapitalize="off"
        spellCheck={false}
        className={input}
      />
      <label htmlFor={passwordId} className="mt-4 block text-[0.95rem] font-semibold">Password</label>
      <input
        id={passwordId}
        type="password"
        value={password}
        onChange={event => setPassword(event.currentTarget.value)}
        autoComplete={registering ? "new-password" : "current-password"}
        className={input}
      />
      {registering && <p className="mt-1.5 text-xs text-ink/65">Usernames are 3–80 characters; passwords 6–1024.</p>}
      {error && <p role="alert" className="mt-3 text-[0.95rem] text-alert">{error}</p>}
      <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
        <button type="submit" disabled={busy} className={primary}>
          {busy ? (registering ? "Creating account…" : "Signing in…") : registering ? "Create account" : "Sign in"}
        </button>
        <button
          type="button"
          onClick={() => {
            setMode(registering ? "signin" : "register");
            setError(null);
          }}
          className={link}
        >
          {registering ? "I already have an account" : "Create an account"}
        </button>
      </div>
    </form>
  );
}

type ListState =
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "ready"; patches: PatchSummary[] };

interface SavedProps {
  visible: boolean;
  current: OpenPatch;
  sound: CompiledDspGraph;
  onOpenPatch(patch: OpenPatch, keepsEdits?: boolean): void;
  onExpired(): void;
}

function SavedPatches({ visible, current, sound, onOpenPatch, onExpired }: SavedProps) {
  const [list, setList] = useState<ListState>({ kind: "loading" });
  const [opening, setOpening] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);
  const expired = useRef(onExpired);
  useEffect(() => {
    expired.current = onExpired;
  });

  const seq = useRef(0);
  const refresh = useCallback(() => {
    const request = ++seq.current;
    setList(previous => (previous.kind === "ready" ? previous : { kind: "loading" }));
    listPatches().then(
      patches => {
        if (request === seq.current) setList({ kind: "ready", patches });
      },
      (error: unknown) => {
        if (request !== seq.current) return;
        if (isUnauthorized(error)) expired.current();
        else setList({ kind: "error", message: requestMessage(error) });
      },
    );
  }, []);

  useEffect(() => {
    if (visible) refresh();
  }, [visible, refresh]);

  const open = async (summary: PatchSummary) => {
    setOpening(summary.patchId);
    setOpenError(null);
    try {
      onOpenPatch(await loadServerPatch(summary.patchId));
    } catch (error) {
      if (isUnauthorized(error)) expired.current();
      else setOpenError(requestMessage(error, "patch"));
    } finally {
      setOpening(null);
    }
  };

  return (
    <>
      <NewPatch
        soundName={current.name}
        sound={sound}
        onCreated={refresh}
        onOpenPatch={onOpenPatch}
        onExpired={() => expired.current()}
      />

      <div className="mt-8 flex items-baseline justify-between gap-4">
        <h4 className="text-[1.05rem] font-semibold">Your patches</h4>
        <button type="button" onClick={refresh} className="text-sm underline underline-offset-4 hover:text-ink/70">Refresh</button>
      </div>
      {openError && <p role="alert" className="mt-2 text-[0.95rem] text-alert">{openError}</p>}
      <div aria-live="polite">
        {list.kind === "loading" && <p className="mt-2 text-[0.95rem] text-ink/75">Loading your patches…</p>}
        {list.kind === "error" && <p className="mt-2 text-[0.95rem] text-alert">{list.message}</p>}
        {list.kind === "ready" && list.patches.length === 0 && (
          <p className="mt-2 text-[0.95rem] text-ink/75">No saved patches yet. Create one above to save edits and ask AI.</p>
        )}
      </div>
      {list.kind === "ready" && list.patches.length > 0 && (
        <ul className="mt-3 border-t border-ink/20">
          {list.patches.map(patch => {
            const isOpen = current.origin === "server" && current.id === patch.patchId;
            const busy = opening === patch.patchId;
            return (
              <li key={patch.patchId} className="border-b border-ink/20">
                <button
                  type="button"
                  onClick={() => void open(patch)}
                  disabled={opening !== null}
                  aria-current={isOpen ? "true" : undefined}
                  aria-busy={busy}
                  className="flex w-full items-baseline justify-between gap-4 px-1 py-3 text-left hover:bg-ink/5 disabled:cursor-wait"
                >
                  <span className="min-w-0">
                    <span className="block break-words text-[1.1rem] font-semibold">{patch.name}</span>
                    <span className="block text-sm text-ink/65">Revision {revisionLabel(patch.revisionId)}</span>
                  </span>
                  <span className="shrink-0 text-xs uppercase tracking-[0.14em]">{busy ? "Opening…" : isOpen ? "Open" : ""}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

interface NewPatchProps {
  soundName: string;
  sound: CompiledDspGraph;
  onCreated(): void;
  onOpenPatch(patch: OpenPatch, keepsEdits?: boolean): void;
  onExpired(): void;
}

function NewPatch({ soundName, sound, onCreated, onOpenPatch, onExpired }: NewPatchProps) {
  const [name, setName] = useState("");
  const [copy, setCopy] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; patch: OpenPatch | null } | null>(null);
  const nameId = useId();

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (busy) return;
    if (!trimmed) {
      setMessage({ text: "Give the new patch a name.", patch: null });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const result = await createPatch(trimmed, copy ? sound : null);
      onCreated();
      if (result.kind === "opened") {
        setName("");
        onOpenPatch(result.patch, copy);
      } else {
        setMessage({ text: result.message, patch: result.patch });
      }
    } catch (error) {
      if (isUnauthorized(error)) onExpired();
      else setMessage({ text: requestMessage(error, "patch"), patch: null });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} aria-busy={busy} className="mt-5 border-y border-ink/20 py-5">
      <label htmlFor={nameId} className="block text-[1.05rem] font-semibold">New patch</label>
      <input
        id={nameId}
        value={name}
        onChange={event => setName(event.currentTarget.value)}
        placeholder="Patch name"
        autoComplete="off"
        className={input}
      />
      <label className="mt-3 flex items-start gap-2.5 text-[0.95rem]">
        <input type="checkbox" checked={copy} onChange={event => setCopy(event.currentTarget.checked)} className="mt-1 size-4 accent-ink" />
        <span>Start from the current sound ({soundName}, with applied oscillator edits)</span>
      </label>
      {message && (
        <div role="alert" className="mt-3 text-[0.95rem] text-alert">
          <p>{message.text}</p>
          {message.patch && (
            <button type="button" onClick={() => message.patch && onOpenPatch(message.patch)} className={`mt-2 text-ink ${link}`}>
              Open “{message.patch.name}” anyway
            </button>
          )}
        </div>
      )}
      <button type="submit" disabled={busy} className={`mt-4 ${primary}`}>{busy ? "Creating…" : "Create patch"}</button>
    </form>
  );
}
