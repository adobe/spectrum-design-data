// Copyright 2026 Adobe. All rights reserved.
// The Modes page in View mode. Follow the `view-mode-pages` skill.
import { Badge, ColorSwatch } from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import { useAtomValue } from "jotai";
import { CategoryIcon } from "../../components/CategoryIcon";
import { ModeSetPreview } from "../../components/ModeSetPreview";
import { effectiveParameterOwnersAtom } from "../../features/modes/adaptiveSelectors";
import { foundationDocumentsAtom } from "../../features/modes/foundationDocuments";
import type { Mode, ModeSet } from "../../features/modes/model";
import { FOUNDATIONS } from "../../features/modes/parameters";
import {
  changedFoundationLabels,
  listText,
  modeChanges,
  modeSetFoundationSelection,
  modeSetSummary,
  type ModeChange,
} from "../../features/modes/presentation";
import {
  FOUNDATION_MODE_ATTACHMENT_DEFAULTS,
  foundationModeAttachmentsAtom,
} from "../../state/view/foundationModeAttachments";
import { Term } from "../view-mode/parts";
import { ViewModePage, type ViewModeSection } from "../view-mode/ViewModePage";
import "./ModesViewPage.css";

const textStyles = style({ font: "body", margin: 0 });
const subduedStyles = style({
  font: "body-sm",
  color: "neutral-subdued",
  margin: 0,
});

function ModeSummary({
  modeSet,
  mode,
  changes,
}: {
  modeSet: ModeSet;
  mode: Mode;
  changes: readonly ModeChange[];
}) {
  if (mode.description.trim())
    return <p className={textStyles}>{mode.description}</p>;
  if (mode.id === modeSet.defaultModeId)
    return (
      <p className={textStyles}>
        The default mode. The other modes in this set are changes from it.
      </p>
    );
  const defaultMode = modeSet.modes.find(
    (item) => item.id === modeSet.defaultModeId,
  );
  if (!defaultMode) return null;
  const foundations = changedFoundationLabels(changes);
  return (
    <p className={textStyles}>
      {foundations.length > 0 ? (
        <>
          Changes {listText(foundations)} from <Term name={defaultMode.name} />.
        </>
      ) : (
        <>
          Uses the same values as <Term name={defaultMode.name} />.
        </>
      )}
    </p>
  );
}

/**
 * Mode sets as a documentation page: one section per set, with a subsection
 * for each of its modes showing its preview and what it changes.
 */
export function ModesViewPage({ modeSets }: { modeSets: readonly ModeSet[] }) {
  const attachments = useAtomValue(foundationModeAttachmentsAtom);
  const owners = useAtomValue(effectiveParameterOwnersAtom);
  const documents = useAtomValue(foundationDocumentsAtom);
  const sections: ViewModeSection[] = modeSets.map((modeSet) => {
    const foundations = modeSetFoundationSelection(
      modeSet,
      attachments[modeSet.id] ??
        FOUNDATION_MODE_ATTACHMENT_DEFAULTS[modeSet.id] ??
        [],
    );
    const summary = modeSetSummary(modeSet);
    return {
      id: `mode-set-${modeSet.id}`,
      title: <Term name={modeSet.name} />,
      label: modeSet.name,
      content: (
        <div className="modesViewSet">
          {summary && <p className={textStyles}>{summary}</p>}
          {foundations.length > 0 && (
            <div className="modesViewFoundations">
              <span className={subduedStyles}>Affects</span>
              <ul aria-label={`Foundations ${modeSet.name} affects`}>
                {FOUNDATIONS.filter((item) =>
                  foundations.includes(item.id),
                ).map((item) => (
                  <li key={item.id}>
                    <CategoryIcon category={item.id} />
                    {item.label}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      ),
      subsections: modeSet.modes.map((mode) => {
        const changes = modeChanges(modeSet, mode, documents, owners);
        return {
          id: `mode-${modeSet.id}-${mode.id}`,
          title: <Term name={mode.name} />,
          label: mode.name,
          content: (
            <div className="modesViewMode" data-component="ModesViewMode">
              <div className="modesViewPreview">
                <ModeSetPreview
                  modeSet={{ ...modeSet, modes: [mode] }}
                  foundations={foundations}
                  fillWidth
                  framed
                  showMultipleColorScales
                />
              </div>
              <div className="modesViewDetails">
                {mode.id === modeSet.defaultModeId && (
                  <Badge
                    variant="neutral"
                    fillStyle="subtle"
                    styles={style({ width: "fit" })}
                  >
                    Default
                  </Badge>
                )}
                <ModeSummary modeSet={modeSet} mode={mode} changes={changes} />
                {changes.length > 0 && (
                  <ul
                    className="modesViewChanges"
                    aria-label={
                      mode.id === modeSet.defaultModeId
                        ? `${mode.name} starting values`
                        : `What ${mode.name} changes`
                    }
                  >
                    {changes.map((change) => (
                      <li key={change.id}>
                        {change.swatch && (
                          <ColorSwatch
                            color={change.swatch}
                            size="XS"
                            aria-hidden
                          />
                        )}
                        <span>
                          {change.text}
                          {change.items && (
                            <ul>
                              {change.items.map((item) => (
                                <li key={item}>{item}</li>
                              ))}
                            </ul>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ),
        };
      }),
    };
  });
  return (
    <ViewModePage
      id="modes"
      title="Modes"
      description="Modes change parts of the system, like color or text size, for different settings and needs. Each mode set lists its modes and what each one changes."
      sections={sections}
      empty={modeSets.length === 0 ? "No mode sets yet." : undefined}
    />
  );
}
