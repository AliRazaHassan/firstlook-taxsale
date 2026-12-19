"use client";

import { AuctionDay } from "@/components/AuctionDay";
import { Holdings } from "@/components/Holdings";
import { ListImport } from "@/components/ListImport";
import { TopBar } from "./_components/TopBar";
import { OsNav } from "./_components/OsNav";
import { OsWorkspace } from "./_components/OsWorkspace";
import { TaxSaleSidebar } from "./_components/TaxSaleSidebar";
import { TaxSaleMain } from "./_components/TaxSaleMain";
import { ParcelDetail } from "./_components/ParcelDetail";
import { Copilot } from "./_components/Copilot";
import { AppProvider } from "./AppContext";
import { useFirstLookApp } from "./useFirstLookApp";
import { SyncGate } from "@/components/SyncGate";
import styles from "./app.module.css";

/** Signed-in users get their account's data merged in before the workspace reads browser storage. */
export default function AppPage() {
  return (
    <SyncGate>
      <AppWorkspace />
    </SyncGate>
  );
}

function AppWorkspace() {
  const app = useFirstLookApp();
  const {
    data,
    osModule,
    setOsModule,
    loading,
    error,
    setSelected,
    csvText,
    csvName,
    importOpen,
    setImportOpen,
    runLiveResearch,
  } = app;

  return (
    <AppProvider value={app}>
      <main className={styles.shell}>
        <TopBar />

        <OsNav />

        <div className={styles.content}>

        {importOpen ? (
          <ListImport
            sourceText={csvText}
            sourceName={csvName}
            busy={loading}
            error={error}
            onCancel={() => setImportOpen(false)}
            onResearch={(csv, label) => void runLiveResearch(csv, label)}
          />
        ) : null}

        {osModule === "auction" ? (
          <AuctionDay
            properties={data?.properties ?? []}
            onOpenParcel={(p) => {
              setSelected(p);
              setOsModule("taxsale");
            }}
          />
        ) : null}

        {osModule === "holdings" ? <Holdings /> : null}

        {osModule !== "taxsale" && osModule !== "auction" && osModule !== "holdings" ? <OsWorkspace /> : null}

        {osModule === "taxsale" ? (
          <div className={styles.layout}>
            <TaxSaleSidebar />
            <TaxSaleMain />
            <ParcelDetail />
          </div>
        ) : null}
        </div>

        <Copilot />
      </main>
    </AppProvider>
  );
}
