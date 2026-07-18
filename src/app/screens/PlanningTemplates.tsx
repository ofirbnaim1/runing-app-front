import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { Loader2, MoreHorizontal, Plus, RefreshCw } from 'lucide-react';
import { BottomNav } from '../components/BottomNav';
import { Card } from '../components/ui/card';
import { Button } from '../components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '../components/ui/dropdown-menu';
import { Input } from '../components/ui/input';
import { Label } from '../components/ui/label';
import { Textarea } from '../components/ui/textarea';
import { Badge } from '../components/ui/badge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../components/ui/dialog';
import { BasicWorkoutStepEditor } from '../components/planning/BasicWorkoutStepEditor';
import {
  calculateStepSummaries,
  cloneStepsWithNewKeys,
  formatCoachTargetDisplay,
  formatDistance,
  formatDuration,
  formatPace,
  generateStepKey,
} from '../components/planning/workout-step-utils';
import {
  createWorkoutTemplate,
  deleteWorkoutTemplate,
  duplicateWorkoutTemplate,
  getWorkoutTemplates,
  updateWorkoutTemplate,
} from '../api/coach';
import type { CreateWorkoutTemplateRequest, WorkoutStep, WorkoutTemplate } from '../api/planning-contracts';
import { getPlanningSession } from '../planning-session';
import { toApiError } from '../api/client';
import { formatAppDateTime } from '../utils/formatters';

type TemplateFormState = {
  name: string;
  notes: string;
  steps: WorkoutStep[];
};

type PreviewItem = {
  label: string;
  details: string;
  nested?: boolean;
};

function createDefaultStep(): WorkoutStep {
  return {
    stepKey: generateStepKey('run'),
    stepType: 'run',
    advancementType: 'automatic',
    durationKind: 'time',
    durationValue: 60,
    durationUnit: 'seconds',
    plannedNotes: '',
    repeatCount: null,
    children: [],
  };
}

function emptyForm(): TemplateFormState {
  return {
    name: '',
    notes: '',
    steps: [createDefaultStep()],
  };
}

function toForm(template: WorkoutTemplate): TemplateFormState {
  return {
    name: template.name,
    notes: template.notes,
    steps: cloneStepsWithNewKeys(template.steps),
  };
}

function statusClass(status: string) {
  if (status === 'active') return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30';
  if (status === 'archived') return 'bg-zinc-700/40 text-zinc-300 border-zinc-600';
  return 'bg-blue-500/20 text-blue-300 border-blue-500/30';
}

function summarizeStep(step: WorkoutStep): string {
  if (step.stepType === 'repeat') {
    return `Repeat x${step.repeatCount ?? 2}`;
  }
  const duration =
    step.durationValue == null || Number.isNaN(step.durationValue)
      ? 'No duration'
      : `${step.durationValue} ${step.durationUnit}`;
  return `${duration} - ${formatCoachTargetDisplay(step.plannedNotes || '')}`;
}

function formatInlineDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '';
  const rounded = Math.round(totalSeconds);
  const minutes = Math.floor(rounded / 60);
  const seconds = rounded % 60;
  if (minutes >= 60) return formatDuration(rounded);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function summarizeWithCalculated(
  step: WorkoutStep,
  calc?: { inferredTimeSeconds: number; inferredDistanceMeters: number; resolvedPaceSecondsPerKm: number | null },
): string {
  const base = summarizeStep(step);
  if (!calc) return base;

  const extras: string[] = [];
  if (calc.inferredTimeSeconds > 0) extras.push(`est. ${formatInlineDuration(calc.inferredTimeSeconds)}`);
  if (calc.inferredDistanceMeters > 0) extras.push(`est. ${formatDistance(calc.inferredDistanceMeters)}`);
  if (calc.resolvedPaceSecondsPerKm && Number.isFinite(calc.resolvedPaceSecondsPerKm) && calc.resolvedPaceSecondsPerKm > 0) {
    extras.push(formatPace(calc.resolvedPaceSecondsPerKm));
  }
  return extras.length > 0 ? `${base} · ${extras.join(' · ')}` : base;
}

function buildPreviewItems(steps: WorkoutStep[]): PreviewItem[] {
  const summaries = calculateStepSummaries(steps);
  const items: PreviewItem[] = [];
  steps.forEach((step, index) => {
    const summary = summaries[index];
    items.push({
      label: `${index + 1}. ${step.stepType[0].toUpperCase()}${step.stepType.slice(1)}`,
      details: summarizeWithCalculated(step, summary),
    });
    if (step.stepType === 'repeat' && (step.children ?? []).length > 0) {
      step.children.forEach((child, childIndex) => {
        const childSummary = summary?.children?.[childIndex];
        items.push({
          label: `${index + 1}.${childIndex + 1} ${child.stepType[0].toUpperCase()}${child.stepType.slice(1)}`,
          details: summarizeWithCalculated(child, childSummary),
          nested: true,
        });
      });
    }
  });
  return items;
}

export function PlanningTemplates() {
  const navigate = useNavigate();
  const { clubId, coachEmail } = getPlanningSession();
  const [templates, setTemplates] = useState<WorkoutTemplate[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [editing, setEditing] = useState<WorkoutTemplate | null>(null);
  const [form, setForm] = useState<TemplateFormState>(emptyForm);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [postCreateOpen, setPostCreateOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<WorkoutTemplate | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadTemplates = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const response = await getWorkoutTemplates(clubId);
      setTemplates(response.items);
    } catch (err) {
      setTemplates([]);
      setError(toApiError(err).message);
    } finally {
      setLoading(false);
    }
  }, [clubId]);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  const sortedTemplates = useMemo(
    () => [...templates].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [templates],
  );

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm());
    setFormError('');
    setFormOpen(true);
  };

  const openEdit = (template: WorkoutTemplate) => {
    setEditing(template);
    setForm(toForm(template));
    setFormError('');
    setFormOpen(true);
  };

  const saveTemplate = async () => {
    try {
      setSaving(true);
      setFormError('');
      setError('');
      setSuccess('');

      const name = form.name.trim();
      if (!name) {
        throw new Error('Workout name is required.');
      }
      if (!form.steps || form.steps.length === 0) {
        throw new Error('At least one step is required.');
      }

      const payload: CreateWorkoutTemplateRequest = {
        clubId,
        coachEmail,
        name,
        notes: form.notes.trim(),
        steps: cloneStepsWithNewKeys(form.steps),
      };

      if (editing) {
        await updateWorkoutTemplate(editing.templateId, payload);
        setSuccess('Workout updated.');
      } else {
        await createWorkoutTemplate(payload);
        setSuccess('Workout created.');
        setPostCreateOpen(true);
      }

      setFormOpen(false);
      setEditing(null);
      await loadTemplates();
    } catch (err) {
      setFormError(toApiError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const openPreview = () => {
    setFormError('');
    const name = form.name.trim();
    if (!name) {
      setFormError('Workout name is required.');
      return;
    }
    if (!form.steps || form.steps.length === 0) {
      setFormError('At least one step is required.');
      return;
    }
    setPreviewOpen(true);
  };

  const previewItems = useMemo(() => buildPreviewItems(form.steps), [form.steps]);
  const handleDuplicate = async (templateId: string) => {
    try {
      setError('');
      setSuccess('');
      const duplicated = await duplicateWorkoutTemplate(templateId, { clubId, coachEmail });

      // Ensure duplicated library workouts do not reuse source step keys.
      await updateWorkoutTemplate(duplicated.templateId, {
        clubId,
        coachEmail,
        name: duplicated.name,
        notes: duplicated.notes,
        steps: cloneStepsWithNewKeys(duplicated.steps),
      });

      setSuccess('Workout duplicated.');
      await loadTemplates();
    } catch (err) {
      setError(toApiError(err).message);
    }
  };

  const openDeleteDialog = (template: WorkoutTemplate) => {
    setDeleteTarget(template);
    setDeleteOpen(true);
  };

  const handleDelete = async (template: WorkoutTemplate) => {
    try {
      setDeleting(true);
      setError('');
      setSuccess('');
      await deleteWorkoutTemplate(clubId, coachEmail, template.templateId);
      setDeleteOpen(false);
      setDeleteTarget(null);
      setSuccess('Workout deleted.');
      await loadTemplates();
    } catch (err) {
      setError(toApiError(err).message);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-950 pb-24 text-white">
      <div className="px-4 pb-4 pt-8 pt-safe">
        <h1 className="text-2xl font-bold">Workout Library</h1>
        <p className="mt-2 text-sm text-zinc-400">Library workouts are reusable. Editing them affects future uses only.</p>
      </div>

      <div className="space-y-3 px-4">
        {success ? (
          <Card className="border-emerald-500/30 bg-emerald-500/10 p-3 text-sm text-emerald-300">{success}</Card>
        ) : null}
        {error ? (
          <Card className="border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{error}</Card>
        ) : null}

        <Card className="border-zinc-800 bg-zinc-900/60 p-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-zinc-400">{sortedTemplates.length} library workouts</p>
            <div className="flex gap-2">
              <Button type="button" size="sm" variant="outline" className="border-zinc-700" onClick={() => void loadTemplates()}>
                <RefreshCw className="mr-1 h-3.5 w-3.5" />
                Refresh
              </Button>
              <Button type="button" size="sm" onClick={openCreate}>
                <Plus className="mr-1 h-3.5 w-3.5" />
                Create workout
              </Button>
            </div>
          </div>
        </Card>

        {loading ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-8 text-center">
            <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin text-blue-400" />
            <p className="text-sm text-zinc-400">Loading workout library...</p>
          </Card>
        ) : sortedTemplates.length === 0 ? (
          <Card className="border-zinc-800 bg-zinc-900/60 p-8 text-center">
            <p className="text-sm text-zinc-400">No library workouts yet.</p>
          </Card>
        ) : (
          <div className="space-y-2">
            {sortedTemplates.map((template) => (
              <Card key={template.templateId} className="border-zinc-800 bg-zinc-900/60 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold text-zinc-100">{template.name}</p>
                      <Badge className={statusClass(template.status)}>{template.status}</Badge>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-zinc-400">{template.notes || 'No notes'}</p>
                    <p className="mt-1 text-xs text-zinc-500">
                      {template.steps.length} steps | v{template.version} | updated {formatAppDateTime(template.updatedAt)}
                    </p>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 shrink-0 text-zinc-300"
                        title="More actions"
                        aria-label={`More actions for ${template.name}`}
                      >
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" sideOffset={8} className="w-44">
                      <DropdownMenuItem onClick={() => openEdit(template)}>
                        Edit
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => void handleDuplicate(template.templateId)}>
                        Duplicate
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={() => openDeleteDialog(template)} variant="destructive">
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto border-zinc-800 bg-zinc-950 text-white sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit library workout' : 'Create library workout'}</DialogTitle>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Name</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm((current) => ({ ...current, name: e.target.value }))}
                className="border-zinc-700 bg-zinc-900"
              />
            </div>
            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Textarea
                value={form.notes}
                onChange={(e) => setForm((current) => ({ ...current, notes: e.target.value }))}
                className="border-zinc-700 bg-zinc-900"
              />
            </div>

            <BasicWorkoutStepEditor
              steps={form.steps}
              onChange={(steps) => setForm((current) => ({ ...current, steps }))}
            />
          </div>

          {formError ? (
            <Card className="border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">{formError}</Card>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" className="border-zinc-700" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            {editing ? (
              <Button type="button" onClick={() => void saveTemplate()} disabled={saving}>
                {saving ? 'Saving...' : 'Save workout'}
              </Button>
            ) : (
              <Button type="button" onClick={openPreview} disabled={saving}>
                Preview workout
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="max-h-[calc(100dvh-1rem)] overflow-x-hidden overflow-y-auto border-zinc-800 bg-zinc-950 text-white sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Workout Summary Preview</DialogTitle>
            <DialogDescription className="text-zinc-400">Review before creating this library workout.</DialogDescription>
          </DialogHeader>

          <Card className="space-y-2 border-zinc-800 bg-zinc-900/60 p-3">
            <p className="text-sm font-semibold text-zinc-100">{form.name.trim() || 'Untitled workout'}</p>
            <p className="text-xs text-zinc-400">{form.notes.trim() || 'No notes'}</p>
            <p className="text-xs text-zinc-500">{form.steps.length} steps</p>
            <div className="space-y-1.5 border-t border-zinc-800 pt-2">
              {previewItems.map((item, index) => (
                <div key={`${item.label}-${index}`} className={item.nested ? 'pl-4' : ''}>
                  <p className="text-xs font-medium text-zinc-200">{item.label}</p>
                  <p className="pl-3 text-xs text-zinc-400">{item.details}</p>
                </div>
              ))}
            </div>
            <p className="border-t border-zinc-800 pt-2 text-[11px] text-zinc-500">
              Athlete-specific estimates are shown when scheduling this workout.
            </p>
          </Card>

          <DialogFooter>
            <Button type="button" variant="outline" className="border-zinc-700" onClick={() => setPreviewOpen(false)}>
              Back to editing
            </Button>
            <Button
              type="button"
              onClick={async () => {
                setPreviewOpen(false);
                await saveTemplate();
              }}
              disabled={saving}
            >
              {saving ? 'Creating...' : 'Confirm and create'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={postCreateOpen} onOpenChange={setPostCreateOpen}>
        <DialogContent className="border-zinc-800 bg-zinc-950 text-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Workout created. Go to Planned Workouts?</DialogTitle>
          </DialogHeader>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="border-zinc-700"
              onClick={() => setPostCreateOpen(false)}
            >
              Stay in Library
            </Button>
            <Button
              type="button"
              onClick={() => {
                setPostCreateOpen(false);
                navigate('/planning/planned-workouts');
              }}
            >
              Go to Planned Workouts
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="border-zinc-800 bg-zinc-950 text-white sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete library workout?</DialogTitle>
            <DialogDescription className="text-zinc-400">
              This will permanently delete this workout from the library.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="border-zinc-700"
              onClick={() => {
                setDeleteOpen(false);
                setDeleteTarget(null);
              }}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => deleteTarget ? void handleDelete(deleteTarget) : undefined}
              disabled={deleting || !deleteTarget}
            >
              {deleting ? 'Deleting...' : 'Delete workout'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <BottomNav />
    </div>
  );
}
