import { AskAiPanel } from "./components/AskAiPanel";
import { AuditionBar } from "./components/AuditionBar";
import { ModulationList } from "./components/ModulationList";
import { PerformanceBar } from "./components/PerformanceBar";
import { OscillatorPanel } from "./components/OscillatorPanel";
import { PatchesPanel } from "./components/PatchesPanel";
import { PatchHeading } from "./components/PatchHeading";
import { SavePanel } from "./components/SavePanel";
import { SideDialog } from "./components/SideDialog";
import { StudioHeader } from "./components/StudioHeader";
import { WaveDisplay } from "./components/WaveDisplay";
import { useSynthStudio } from "./hooks/useSynthStudio";

export function SynthStudioPage() {
  const studio = useSynthStudio();
  const { server, session, open, dialog } = studio;

  return (
    <div className="studio flex min-h-dvh flex-col bg-ivory font-sans text-ink lg:h-dvh lg:min-h-0">
      <a href="#studio" className="absolute -top-40 left-4 z-50 bg-ink px-4 py-[0.6rem] text-ivory focus:top-3">
        Skip to the studio
      </a>
      <StudioHeader
        server={server}
        username={session?.username ?? null}
        onOpenPatches={() => studio.openDialog("patches")}
        onOpenAi={() => studio.openDialog("ai")}
        onRetry={studio.check}
      />

      <main id="studio" tabIndex={-1} className="grid flex-1 grid-cols-1 focus:outline-none max-lg:order-1 lg:min-h-0 lg:grid-cols-[minmax(0,45fr)_minmax(0,55fr)]">
        <section aria-labelledby="patch-title" className="min-w-0 px-5 pb-10 pt-7 sm:px-8 lg:overflow-y-auto lg:px-10 lg:pt-9">
          <PatchHeading
            open={open}
            dirty={studio.dirty}
            server={server}
            username={session?.username ?? null}
            onRetry={studio.check}
          />

          <OscillatorPanel
            active={studio.active}
            editor={studio.editor}
            serverErrors={studio.serverErrors}
            onSelect={studio.setActive}
            onDraft={studio.onDraft}
            onApply={studio.onApply}
            onRevert={studio.onRevert}
            onSource={studio.onSource}
          />

          <SavePanel
            open={open}
            dirty={studio.dirty}
            changeCount={studio.changes.length}
            save={studio.save}
            server={server}
            signedIn={session !== null}
            onSave={studio.saveChanges}
            onDiscard={studio.discard}
            onReload={studio.reload}
            onOpenPatches={() => studio.openDialog("patches")}
          />

          <ModulationList routes={open.graph.routes} slot={studio.active} />
        </section>

        <WaveDisplay
          slot={studio.active}
          source={studio.source}
          table={studio.table}
          wtPos={studio.edit.osc.wtPos}
          draftHasError={studio.draftHasError}
          onWtPos={studio.onWtPos}
        />
      </main>

      <PerformanceBar audition={studio.audition} />
      <AuditionBar audition={studio.audition} />

      <SideDialog
        open={dialog === "patches"}
        side="left"
        title="Patches"
        titleId="patches-title"
        onClose={() => studio.closeDialog("patches")}
      >
        <PatchesPanel
          visible={dialog === "patches"}
          server={server}
          session={session}
          current={open}
          sound={studio.working}
          onSession={studio.changeSession}
          onOpenPatch={studio.openPatch}
          onRetry={studio.check}
        />
      </SideDialog>

      <SideDialog
        open={dialog === "ai"}
        side="right"
        title="Ask AI"
        titleId="ask-ai-title"
        onClose={() => studio.closeDialog("ai")}
      >
        <AskAiPanel blocker={studio.blocker} patchName={open.name} revisionId={open.revisionId} onAsk={studio.ask} />
      </SideDialog>
    </div>
  );
}

export default SynthStudioPage;
