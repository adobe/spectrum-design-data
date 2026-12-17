// Copyright 2026 Adobe. All rights reserved.
import { useEffect, useRef, type RefObject } from "react";

// Manages native <dialog> modal lifecycle: showModal(), close sync with returnValue reset,
// optional Escape cancel interception, and the Safari pointerdown+pointerup backdrop fallback
// for closedby="any".
export function useNativeModalDialog(
  dialogRef: RefObject<HTMLDialogElement | null>,
  onClose: () => void,
  options?: {
    onCancel?: (event: Event) => void;
    onOpen?: (dialog: HTMLDialogElement) => void;
  },
) {
  const onCloseRef = useRef(onClose);
  const onCancelRef = useRef(options?.onCancel);
  const onOpenRef = useRef(options?.onOpen);
  useEffect(() => {
    onCloseRef.current = onClose;
    onCancelRef.current = options?.onCancel;
    onOpenRef.current = options?.onOpen;
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (!dialog.open) dialog.showModal();
    onOpenRef.current?.(dialog);

    const handleClose = () => {
      if (dialog.open) return;
      dialog.returnValue = "";
      onCloseRef.current();
    };
    const handleCancel = (event: Event) => {
      onCancelRef.current?.(event);
    };
    dialog.addEventListener("close", handleClose);
    dialog.addEventListener("cancel", handleCancel);

    // Safari fallback for closedby="any": require both pointerdown and pointerup outside
    // the dialog box so text-selection drags ending on the backdrop do not dismiss.
    let cleanupBackdrop: (() => void) | undefined;
    if (!("closedBy" in HTMLDialogElement.prototype)) {
      const outside = (event: PointerEvent) => {
        const rect = dialog.getBoundingClientRect();
        return (
          event.clientX < rect.left ||
          event.clientX > rect.right ||
          event.clientY < rect.top ||
          event.clientY > rect.bottom
        );
      };
      let pressedOutside = false;
      const onPointerDown = (event: PointerEvent) => {
        pressedOutside = outside(event);
      };
      const onPointerUp = (event: PointerEvent) => {
        if (pressedOutside && outside(event)) dialog.close();
        pressedOutside = false;
      };
      dialog.addEventListener("pointerdown", onPointerDown);
      dialog.addEventListener("pointerup", onPointerUp);
      cleanupBackdrop = () => {
        dialog.removeEventListener("pointerdown", onPointerDown);
        dialog.removeEventListener("pointerup", onPointerUp);
      };
    }

    return () => {
      dialog.removeEventListener("close", handleClose);
      dialog.removeEventListener("cancel", handleCancel);
      cleanupBackdrop?.();
      if (dialog.open) dialog.close();
    };
  }, [dialogRef]);
}
