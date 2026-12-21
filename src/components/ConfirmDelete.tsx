import { Trash2 } from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";

export function ConfirmDelete({ title, onConfirm, compact }: { title: string; onConfirm: () => void; compact?: boolean }) {
  const t = useT();
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        {compact
          ? <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-destructive" aria-label={t("Delete report")}><Trash2 className="h-3.5 w-3.5" /></Button>
          : <Button size="sm" variant="outline" className="text-destructive hover:text-destructive"><Trash2 className="h-3.5 w-3.5" />{t("Delete")}</Button>}
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("Delete this report?")}</AlertDialogTitle>
          <AlertDialogDescription>{t("“{title}” and its analysis and reviews will be permanently removed.", { title })}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("Cancel")}</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">{t("Delete")}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
