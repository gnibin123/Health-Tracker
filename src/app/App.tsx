import { useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { db, describeDbError } from "@/database/db";
import { AppShell } from "@/components/layout/AppShell";
import { QuickActionsProvider } from "@/components/layout/QuickActions";
import { ToastProvider } from "@/components/feedback/Toast";
import { ErrorBoundary } from "@/components/feedback/ErrorBoundary";
import { Logo } from "@/components/layout/Logo";
import { SettingsProvider } from "@/hooks/useSettings";
import { DataProvider } from "@/hooks/useData";
import { QuickSheets } from "@/features/checkin/QuickSheets";
import { Onboarding } from "@/features/onboarding/Onboarding";
import { AppRoutes } from "./routes";

/** Matches Vite's `base` (e.g. /Health-Tracker on GitHub Pages). */
const ROUTER_BASENAME = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';

function Splash() {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <Logo className="animate-pulse-dot text-2xl" />
    </div>
  );
}

function DbErrorScreen({ message }: { message: string }) {
  return (
    <div className="mx-auto max-w-md p-6 pt-24 text-center">
      <Logo className="text-2xl" />
      <h1 className="mt-6 text-xl font-bold">Local storage isn't available</h1>
      <p className="mt-2 text-sm text-muted">{message}</p>
      <button
        type="button"
        onClick={() => location.reload()}
        className="mt-6 min-h-11 rounded-xl bg-lime px-5 font-semibold text-lime-ink"
      >
        Try again
      </button>
    </div>
  );
}

export function App() {
  const [dbError, setDbError] = useState<string>();
  useEffect(() => {
    db.open().catch((e) => setDbError(describeDbError(e)));
  }, []);
  const settings = useLiveQuery(
    () => db.settings.get("user").then((s) => s ?? null),
    [],
  );

  if (dbError) return <DbErrorScreen message={dbError} />;

  return (
    <ErrorBoundary>
      <ToastProvider>
        {!settings ? (
          <Splash />
        ) : (
          <SettingsProvider settings={settings}>
            {!settings.onboarded ? (
              <Onboarding />
            ) : (
              <BrowserRouter basename={ROUTER_BASENAME}>
                <QuickActionsProvider>
                  <DataProvider fallback={<Splash />}>
                    <AppShell>
                      <ErrorBoundary>
                        <Routes>
                          {AppRoutes()}
                          <Route
                            path="*"
                            element={<Navigate to="/" replace />}
                          />
                        </Routes>
                      </ErrorBoundary>
                    </AppShell>
                    <QuickSheets />
                  </DataProvider>
                </QuickActionsProvider>
              </BrowserRouter>
            )}
          </SettingsProvider>
        )}
      </ToastProvider>
    </ErrorBoundary>
  );
}
