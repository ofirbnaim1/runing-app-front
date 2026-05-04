import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../ui/alert-dialog';
import type { AthleteProfileDto } from '../../api/planning-contracts';

type DeleteAthleteDialogProps = {
  athlete: AthleteProfileDto | null;
  open: boolean;
  loading: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => Promise<void>;
};

export function DeleteAthleteDialog({
  athlete,
  open,
  loading,
  onOpenChange,
  onConfirm,
}: DeleteAthleteDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="bg-zinc-950 border-zinc-800 text-white">
        <AlertDialogHeader>
          <AlertDialogTitle>Delete athlete</AlertDialogTitle>
          <AlertDialogDescription className="text-zinc-400">
            {athlete
              ? `Delete ${athlete.displayName || athlete.email}? This permanently removes the athlete from the app and deletes the athlete record.`
              : 'Delete this athlete permanently?'}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="border-zinc-700 bg-zinc-900 text-zinc-200 hover:bg-zinc-800">
            Cancel
          </AlertDialogCancel>
          <AlertDialogAction
            className="bg-red-500 text-white hover:bg-red-600"
            onClick={(event) => {
              event.preventDefault();
              void onConfirm();
            }}
            disabled={loading}
          >
            {loading ? 'Deleting...' : 'Delete athlete'}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
