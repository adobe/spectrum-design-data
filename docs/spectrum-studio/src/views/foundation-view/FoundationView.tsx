// Copyright 2026 Adobe. All rights reserved.
import { Text } from "@react-spectrum/s2";
import type { ComponentType } from "react";
import { centeredPageStyles } from "../../components/pageLayout";
import { ColorView } from "./ColorView";
import { RadiusView, SizeView, SpacingView } from "./DimensionViews";
import { ElevationView } from "./ElevationView";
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
    <div className="foundationView">
      <div className={`foundationViewWrap ${centeredPageStyles}`}>
        <div>
          {props.header}
          <Text>Coming soon</Text>
        </div>
      </div>
    </div>
  );
}
