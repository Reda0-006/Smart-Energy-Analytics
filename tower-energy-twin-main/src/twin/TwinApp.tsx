import { useEffect } from "react";
import { TwinCanvas } from "./scene/TwinCanvas";
import { tick, useTwin } from "./store";
import { TopBar } from "./ui/TopBar";
import { KpiPanel } from "./ui/KpiPanel";
import { FloorPanel } from "./ui/FloorPanel";
import { ControlDock } from "./ui/ControlDock";
import { FloorStrip } from "./ui/FloorStrip";
import { AnalyticsOverlay } from "./ui/AnalyticsOverlay";

export function TwinApp() {
  const activeTab = useTwin((s) => s.activeTab);

  useEffect(() => {
    tick();
    const id = setInterval(tick, 2500);
    return () => clearInterval(id);
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-background text-foreground">
      <TwinCanvas />
      <div className="pointer-events-none absolute inset-0 flex flex-col">
        <TopBar />
        {activeTab === "twin" ? (
          <div className="flex min-h-0 flex-1 gap-3 px-4 pb-4">
            <KpiPanel />
            <div className="relative flex min-w-0 flex-1 flex-col items-center justify-end">
              <ControlDock />
            </div>
            <FloorStrip />
            <FloorPanel />
          </div>
        ) : (
          <AnalyticsOverlay />
        )}
      </div>
    </main>
  );
}
