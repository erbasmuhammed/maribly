import { createContext, useContext, useRef, type CSSProperties, type ReactNode } from "react";
import { DndContext, KeyboardSensor, MouseSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { cn } from "@/lib/utils";
import { moved } from "@/lib/useOrder";

/** `grip` goes on the small grip (keyboard + screen reader); `drag` on whatever should start a mouse/touch drag
 * when the list is `handleOnly` (empty otherwise, as the whole item already does). */
export type Handle = { ref: (el: HTMLElement | null) => void; grip: Record<string, unknown>; drag: Record<string, unknown> };
const Recent = createContext<{ current: boolean }>({ current: false });

/** A vertical list the user can reorder by holding and dragging an item (mouse: move a few pixels;
 * touch: press and hold; keyboard: the grip, then arrows). Clicks still work as before.
 * With `handleOnly`, only the element given the handle props starts a drag (used for whole sections). */
export function SortableList<T>({ items, id, onReorder, children, handleOnly, label = "Drag to reorder" }: {
  items: readonly T[]; id: (x: T) => string; onReorder: (ids: string[]) => void;
  children: (item: T, handle: Handle) => ReactNode; handleOnly?: boolean; label?: string;
}) {
  const recent = useRef(false);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 280, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = items.map(id);
  const end = (e: DragEndEvent) => {
    setTimeout(() => { recent.current = false; }, 0);
    if (e.over && e.active.id !== e.over.id) onReorder(moved(ids, String(e.active.id), String(e.over.id)));
  };
  return (
    <Recent.Provider value={recent}>
      <DndContext sensors={sensors} collisionDetection={closestCenter} modifiers={[restrictToVerticalAxis, restrictToParentElement]}
        onDragStart={() => { recent.current = true; }} onDragEnd={end} onDragCancel={() => setTimeout(() => { recent.current = false; }, 0)}
        accessibility={{ screenReaderInstructions: { draggable: "Press space or enter on the grip to pick an item up, use the arrow keys to move it and press space or enter again to drop it." } }}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          {items.map((x) => <Item key={id(x)} id={id(x)} handleOnly={handleOnly} label={label}>{(h) => children(x, h)}</Item>)}
        </SortableContext>
      </DndContext>
    </Recent.Provider>
  );
}

function Item({ id, children, handleOnly, label }: { id: string; children: (h: Handle) => ReactNode; handleOnly?: boolean | undefined; label: string }) {
  const recent = useContext(Recent);
  const s = useSortable({ id });
  const style: CSSProperties = { transform: CSS.Translate.toString(s.transform), transition: s.transition, position: "relative", zIndex: s.isDragging ? 20 : undefined };
  const { onKeyDown, ...pointer } = (s.listeners ?? {}) as Record<string, (e: unknown) => void>;
  // Keyboard sorting lives on the grip so Enter/Space keep working on the row's own buttons.
  const handle: Handle = { ref: s.setActivatorNodeRef, grip: { ...s.attributes, onKeyDown, "aria-label": label, title: label }, drag: handleOnly ? pointer : {} };
  return (
    <div ref={s.setNodeRef} style={style} {...(handleOnly ? {} : pointer)}
      onClickCapture={(e) => { if (recent.current) { e.preventDefault(); e.stopPropagation(); } }}
      className={cn("group/sort select-none [-webkit-touch-callout:none]", s.isDragging && "rounded-lg opacity-90 shadow-lg ring-1 ring-primary/40 [&>*]:bg-card")}>
      {children(handle)}
    </div>
  );
}

/** The small grip shown on hover/focus; it is also the keyboard way to move an item. */
export function Grip({ handle, className }: { handle: Handle; className?: string }) {
  return (
    <span ref={handle.ref} {...handle.grip}
      className={cn("grid w-3 shrink-0 cursor-grab place-items-center rounded text-muted-foreground/70 opacity-0 outline-none ease-ui hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-primary/40 group-hover/sort:opacity-100 active:cursor-grabbing [@media(hover:none)]:hidden", className)}>
      <GripVertical className="h-3.5 w-3.5" />
    </span>
  );
}
