// Copyright 2026 Adobe. All rights reserved.
import {
  ActionButton,
  Button,
  Image,
  Picker,
  PickerItem,
  Text,
  TextField,
  SearchField,
  ToggleButton,
  Tooltip,
  TooltipTrigger,
  type TextFieldRef,
} from "@react-spectrum/s2";
import { style } from "@react-spectrum/s2/style" with { type: "macro" };
import Search from "@react-spectrum/s2/icons/Search";
import { PreviewToolbar } from "./PreviewToolbar";
import Edit from "@react-spectrum/s2/icons/Edit";
import Saturation from "@react-spectrum/s2/icons/Saturation";
import appLogo from "../assets/Adobe_logo.svg";
import { useAtom, useAtomValue, useSetAtom } from "jotai";
import { useLayoutEffect, useRef, useState } from "react";
import { Dialog, Modal, ModalOverlay } from "react-aria-components";
import { modeSetsAtom } from "../features/modes/state";
import { enterEditModeAtom } from "../features/edit-session/state";
import { editModeAtom } from "../state/view/editMode";
import { EditModeActions } from "./EditModeActions";
import { AppStatusButton } from "./AppStatusButton";
import { InstallAppButton } from "./InstallAppButton";
import {
  applyPendingModeParameterAtom,
  pendingModeParameterAtom,
} from "../features/modes/selection";
import { appColorSchemeAtom } from "../features/modes/capabilities";
import { spectrumChromeClassName } from "../utils/spectrumChrome";
import { setTitleBarColor } from "../features/app-status/titleBar";
import { activePageAtom } from "../state/view/navigation";

export function TopBar() {
  const setPage = useSetAtom(activePageAtom);
  const modeSets = useAtomValue(modeSetsAtom);
  const [colorScheme, setColorScheme] = useAtom(appColorSchemeAtom);
  const isEditMode = useAtomValue(editModeAtom);
  const enterEditMode = useSetAtom(enterEditModeAtom);
  const pendingEdit = useAtomValue(pendingModeParameterAtom);
  const clearPending = useSetAtom(pendingModeParameterAtom);
  const applyPending = useSetAtom(applyPendingModeParameterAtom);
  const [destinationId, setDestinationId] = useState("");
  const [newModeName, setNewModeName] = useState("");
  const destinationSet = modeSets.find(
    (modeSet) => modeSet.id === pendingEdit?.modeSetId,
  );
  const [isSearchVisible, setIsSearchVisible] = useState(false);
  const searchFieldRef = useRef<TextFieldRef>(null);
  const headerRef = useRef<HTMLElement>(null);
  const startRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const [sideWidth, setSideWidth] = useState<number>();

  // Both side columns take the wider side's width, so the preview controls stay centered on the app.
  useLayoutEffect(() => {
    const start = startRef.current,
      end = endRef.current;
    if (!start || !end) return;
    const measure = () =>
      setSideWidth(
        Math.ceil(
          Math.max(
            start.getBoundingClientRect().width,
            end.getBoundingClientRect().width,
          ),
        ),
      );
    const observer = new ResizeObserver(measure);
    observer.observe(start);
    observer.observe(end);
    measure();
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (isSearchVisible) searchFieldRef.current?.focus();
  }, [isSearchVisible]);

  // Match the installed app's title bar to this bar in light and dark appearance.
  useLayoutEffect(() => {
    if (!headerRef.current) return;
    setTitleBarColor(
      document.querySelector<HTMLMetaElement>('meta[name="theme-color"]'),
      getComputedStyle(headerRef.current).backgroundColor,
    );
  }, [colorScheme]);

  return (
    <header
      ref={headerRef}
      data-component="TopBar"
      className={style({
        display: "grid",
        gridTemplateColumns: "auto minmax(0, 1fr) auto",
        gridTemplateRows: "auto",
        columnGap: 24,
        alignItems: "center",
        justifyContent: "stretch",
        backgroundColor: "layer-1",
        height: 56,
        boxSizing: "border-box",
        overflowX: "auto",
        paddingTop: 8,
        paddingEnd: 12,
        paddingBottom: 8,
        paddingStart: 12,
      })}
      style={
        sideWidth
          ? {
              gridTemplateColumns: `${sideWidth}px minmax(0, 1fr) ${sideWidth}px`,
            }
          : undefined
      }
    >
      <div
        ref={startRef}
        className={style({
          display: "flex",
          flexDirection: "column",
          alignItems: "start",
          justifyContent: "center",
          justifySelf: "start",
          width: "max",
          minWidth: 176,
          flexShrink: 0,
        })}
      >
        <h1
          className={style({
            display: "flex",
            alignItems: "center",
            margin: 0,
          })}
        >
          <ActionButton
            isQuiet
            aria-label="Spectrum Studio home"
            onPress={() => setPage("home")}
          >
            <Text
              styles={style({
                display: "flex",
                alignItems: "center",
                columnGap: 8,
                font: "heading-xs",
              })}
            >
              <Image
                src={appLogo}
                alt=""
                styles={style({
                  width: 24,
                  height: 24,
                  flexShrink: 0,
                  backgroundColor: "transparent",
                })}
              />
              Spectrum Studio
            </Text>
          </ActionButton>
        </h1>
      </div>

      <PreviewToolbar placement="header" />

      <div
        ref={endRef}
        data-component="TopBarActions"
        className={style({
          display: "flex",
          justifySelf: "end",
          width: "max",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "end",
          flexWrap: "nowrap",
          columnGap: 8,
          rowGap: 8,
        })}
      >
        {isSearchVisible ? (
          <SearchField
            ref={searchFieldRef}
            aria-label="Search design data"
            placeholder="Search design data..."
            styles={style({ width: 160, flexShrink: 0 })}
            onBlur={() => setIsSearchVisible(false)}
          />
        ) : (
          <ActionButton
            isQuiet
            aria-label="Search"
            onPress={() => setIsSearchVisible(true)}
          >
            <Search />
          </ActionButton>
        )}

        {isEditMode ? (
          <EditModeActions />
        ) : (
          <>
            <ActionButton onPress={() => enterEditMode()}>
              <Edit />
              <Text>Edit</Text>
            </ActionButton>
          </>
        )}
        <InstallAppButton />
        <AppStatusButton />
        <TooltipTrigger>
          <ToggleButton
            isQuiet
            aria-label="Dark app appearance"
            isSelected={colorScheme === "dark"}
            onChange={(dark) => setColorScheme(dark ? "dark" : "light")}
          >
            <Saturation />
          </ToggleButton>
          <Tooltip>Change app appearance</Tooltip>
        </TooltipTrigger>
      </div>
      <ModalOverlay
        isOpen={pendingEdit !== null}
        onOpenChange={(open) => {
          if (!open) clearPending(null);
        }}
      >
        <Modal>
          <Dialog
            aria-label="Choose mode for parameter edit"
            className={`${spectrumChromeClassName(colorScheme)} ${style({ display: "flex", flexDirection: "column", gap: 16, padding: 16, width: 320 })}`}
          >
            <h2>Apply adaptive edit</h2>
            <Text>
              The adaptive preview is temporary. Choose where this edit should
              be saved.
            </Text>
            <Picker
              label="Apply to mode"
              selectedKey={destinationId}
              onSelectionChange={(key) => setDestinationId(String(key))}
            >
              {destinationSet?.modes
                .filter((mode) => mode.id !== destinationSet.defaultModeId)
                .map((mode) => (
                  <PickerItem id={mode.id} key={mode.id}>
                    {mode.name}
                  </PickerItem>
                ))}
              <PickerItem id="new">New mode</PickerItem>
            </Picker>
            {destinationId === "new" && (
              <TextField
                label="Mode name"
                value={newModeName}
                onChange={setNewModeName}
              />
            )}
            <div className={style({ display: "flex", gap: 8 })}>
              <Button variant="secondary" onPress={() => clearPending(null)}>
                Dismiss
              </Button>
              <Button
                variant="accent"
                isDisabled={
                  !destinationId ||
                  (destinationId === "new" && !newModeName.trim())
                }
                onPress={() => {
                  applyPending(
                    destinationId === "new"
                      ? { name: newModeName }
                      : { modeId: destinationId },
                  );
                  setDestinationId("");
                  setNewModeName("");
                }}
              >
                Apply edit
              </Button>
            </div>
          </Dialog>
        </Modal>
      </ModalOverlay>
    </header>
  );
}
