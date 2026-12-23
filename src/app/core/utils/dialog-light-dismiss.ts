/**
 * Progressive-enhancement light-dismiss fallback for `<dialog closedby="any">`
 * (Modern Web Guidance `dialog` / `light-dismiss-a-dialog`).
 */
export function attachDialogLightDismissFallback(dialog: HTMLDialogElement): () => void {
  if (typeof HTMLDialogElement === 'undefined' || 'closedBy' in HTMLDialogElement.prototype) {
    return () => {};
  }

  const isOutside = (e: PointerEvent): boolean => {
    const r = dialog.getBoundingClientRect();
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };

  let pressedOutside = false;
  const onPointerDown = (e: PointerEvent): void => {
    pressedOutside = isOutside(e);
  };
  const onPointerUp = (e: PointerEvent): void => {
    if (pressedOutside && isOutside(e)) {
      dialog.close();
    }
    pressedOutside = false;
  };

  dialog.addEventListener('pointerdown', onPointerDown);
  dialog.addEventListener('pointerup', onPointerUp);

  return () => {
    dialog.removeEventListener('pointerdown', onPointerDown);
    dialog.removeEventListener('pointerup', onPointerUp);
  };
}
