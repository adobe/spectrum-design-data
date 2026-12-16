// Copyright 2026 Adobe. All rights reserved.
import { lazy, Suspense } from "react";
import { PageSkeleton } from "../components/PageSkeleton";

const AnalysisView = lazy(() => import("../views/analysis/AnalysisView"));

export default function Analysis() {
  return (
    <div className="pageMainContent">
      <Suspense fallback={<PageSkeleton label="Loading Analysis" />}>
        <AnalysisView />
      </Suspense>
    </div>
  );
}
