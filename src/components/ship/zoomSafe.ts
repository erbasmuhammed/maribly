// The page is scaled with CSS `zoom` on large screens (see src/lib/uiScale.ts). Canvas sizing and pointer picking
// must then use layout sizes and on-screen coordinates consistently:
// - resize.offsetSize: size the canvas from offsetWidth/offsetHeight (layout px) instead of getBoundingClientRect
//   (on-screen px), otherwise the zoom is applied twice and the scene overflows its box.
// - compute: map the pointer from clientX/Y against the canvas's on-screen rectangle, which stays correct whatever
//   the zoom (the default uses offsetX/offsetY against the layout size).
import { events as createPointerEvents } from "@react-three/fiber";

type Store = Parameters<typeof createPointerEvents>[0];

export const zoomSafeResize = { offsetSize: true } as const;

export function zoomSafeEvents(store: Store) {
  return {
    ...createPointerEvents(store),
    compute(event: { clientX: number; clientY: number }, state: { gl: { domElement: HTMLCanvasElement }; pointer: { set: (x: number, y: number) => unknown }; raycaster: { setFromCamera: (p: never, c: never) => void }; camera: unknown }) {
      const r = state.gl.domElement.getBoundingClientRect();
      if (!r.width || !r.height) return;
      state.pointer.set(((event.clientX - r.left) / r.width) * 2 - 1, -((event.clientY - r.top) / r.height) * 2 + 1);
      state.raycaster.setFromCamera(state.pointer as never, state.camera as never);
    },
  };
}
