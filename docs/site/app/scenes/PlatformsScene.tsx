// Copyright 2026 Adobe. All rights reserved.
import { Choice } from "../components/Choice";
import { Cell, SectionHead, SheetGrid } from "../components/Sheet";
import { loadPlatforms, loadReleases, useLoaded } from "../data";
import type { Navigate, SiteLocation, PlatformsView } from "../location";
import s from "../site.module.css";
import p from "./PlatformsScene.module.css";
import { AlignmentView } from "./platforms/AlignmentView";
import { ReleasesView } from "./platforms/ReleasesView";

interface PlatformsSceneProps {
  location: Extract<SiteLocation, { scene: "platforms" }>;
  navigate: Navigate;
}

const VIEW_OPTIONS = [
  { value: "alignment", label: "Alignment" },
  { value: "releases", label: "Release history" },
] as const;

export default function PlatformsScene({
  location,
  navigate,
}: PlatformsSceneProps) {
  const view: PlatformsView =
    location.view === "releases" ? "releases" : "alignment";
  const platforms = useLoaded(loadPlatforms, view === "alignment");
  const releases = useLoaded(loadReleases, view === "releases");

  const onViewChange = (next: PlatformsView) => {
    navigate(
      {
        scene: "platforms",
        view: next === "releases" ? "releases" : undefined,
      },
      { replace: true },
    );
  };

  return (
    <SheetGrid>
      <SectionHead
        as="h1"
        title="Platforms"
        order={0}
        aside={
          <div className={p.headAside}>
            <Choice<PlatformsView>
              legend="View"
              labelPosition="side"
              value={view}
              options={VIEW_OPTIONS}
              onChange={onViewChange}
              size="s"
            />
          </div>
        }
      />

      {view === "alignment" ? (
        platforms ? (
          <AlignmentView snapshots={platforms} />
        ) : (
          <Cell className={s.loading} order={1}>
            <swc-progress-circle
              size="s"
              label="Loading platform alignment data"
            />
          </Cell>
        )
      ) : releases ? (
        <ReleasesView
          data={releases}
          selectedTag={location.release}
          navigate={navigate}
        />
      ) : (
        <Cell className={s.loading} order={1}>
          <swc-progress-circle size="s" label="Loading release history" />
        </Cell>
      )}
    </SheetGrid>
  );
}
