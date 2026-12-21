import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { BoardItem, BoardRow } from "@/lib/feedStore";

export function BoardPicker({ itemId, title, boards, boardItems, onClose, onSave }: {
  itemId: string | null; title: string; boards: BoardRow[]; boardItems: BoardItem[]; onClose: () => void;
  onSave: (sel: { boardIds: string[]; newBoard: string; note: string }) => Promise<void>;
}) {
  const current = boardItems.filter((b) => b.item_id === itemId);
  const [sel, setSel] = useState<string[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [newBoard, setNewBoard] = useState("");
  const chosen = sel ?? current.map((b) => b.board_id);
  const noteVal = note ?? current[0]?.note ?? "";
  const close = () => { setSel(null); setNote(null); setNewBoard(""); onClose(); };
  return (
    <Dialog open={!!itemId} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Save to boards</DialogTitle></DialogHeader>
        <p className="line-clamp-2 text-xs text-muted-foreground">{title}</p>
        <div className="space-y-1.5 text-sm">
          {boards.map((b) => (
            <label key={b.id} className="flex items-center gap-2"><input type="checkbox" checked={chosen.includes(b.id)} onChange={(e) => setSel(e.target.checked ? [...chosen, b.id] : chosen.filter((x) => x !== b.id))} />{b.name}</label>
          ))}
          <Input placeholder="New board, e.g. Paper evidence" value={newBoard} onChange={(e) => setNewBoard(e.target.value)} />
          <Input placeholder="Optional note" value={noteVal} onChange={(e) => setNote(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={close}>Cancel</Button>
          <Button onClick={async () => { await onSave({ boardIds: chosen, newBoard: newBoard.trim(), note: noteVal }); close(); }}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
