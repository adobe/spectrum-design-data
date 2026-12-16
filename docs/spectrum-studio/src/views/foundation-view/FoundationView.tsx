// Copyright 2026 Adobe. All rights reserved.
import type { ComponentType } from "react";
import { ColorView } from "./ColorView";
import { RadiusView, SizeView, SpacingView } from "./DimensionViews";
import { ElevationView } from "./ElevationView";
import { FoundationViewPage } from "./FoundationViewPage";
import { IconsView } from "./IconsView";
import { OpacityView } from "./OpacityView";
import { TypographyView } from "./TypographyView";
import type { FoundationViewProps } from "./types";
import "./FoundationViewPage.css";

const VIEWS: Partial<Record<string, ComponentType<FoundationViewProps>>> = {
  colors: ColorView,
  opacity: OpacityView,
  typography: TypographyView,
  icons: IconsView,
  spacing: SpacingView,
  size: SizeView,
  radius: RadiusView,
  elevation: ElevationView,
};

/** The read-only documentation page for one foundation. */
export function FoundationView({
  id,
  ...props
}: FoundationViewProps & { id: string }) {
  const View = VIEWS[id];
  return View ? (
    <View {...props} />
  ) : (
    <FoundationViewPage
      id={id}
      header={props.header}
      title={props.title}
      description={props.description}
      empty="Coming soon"
      sections={[]}
    />
  );
}
