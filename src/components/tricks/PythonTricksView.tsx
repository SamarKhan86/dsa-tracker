import type {
  AddPythonTrickInput,
  AddPythonTrickResult,
  RatePythonTrickResult,
} from '../../hooks/usePythonTricksStore';
import {
  PYTHON_TRICK_CATEGORIES,
  type JavaTrickRevisionInput,
} from '../../lib/javaTricksEngine';
import type { PythonTrickCategory, PythonTrickRecord } from '../../types/models';
import type { ToastTone } from '../shared/ToastRegion';
import { TricksView } from './TricksView';

export interface PythonTricksViewProps {
  tricks: PythonTrickRecord[];
  today: string;
  loading?: boolean;
  onAddTrick: (input: AddPythonTrickInput) => Promise<AddPythonTrickResult>;
  onUpdateTrick: (updated: PythonTrickRecord) => Promise<PythonTrickRecord>;
  onDeleteTrick: (id: string) => Promise<void>;
  onRateTrick: (
    trickId: string,
    input: JavaTrickRevisionInput,
  ) => Promise<RatePythonTrickResult>;
  onRestoreTrick: (snapshot: PythonTrickRecord) => Promise<void>;
  onNotify: (msg: string, tone?: ToastTone) => void;
}

export function PythonTricksView(props: PythonTricksViewProps) {
  return (
    <TricksView<PythonTrickCategory>
      language="python"
      languageLabel="Python"
      title="Python DSA Tricks"
      subtitle="Reusable Python idioms revised separately from DSA patterns"
      categories={PYTHON_TRICK_CATEGORIES}
      defaultCategory="Dict / Counter"
      methodPlaceholder="Method / idiom, e.g. defaultdict(list), Counter(s), heapq.heappush"
      examplePlaceholder="groups = defaultdict(list)\ngroups[key].append(val)"
      notesPlaceholder="e.g. heapq is a min-heap — negate values for a max-heap"
      emptyTitle="No Python tricks saved yet"
      emptyDescription="Add reusable Python methods and idioms above to revise them separately from full DSA problems."
      {...props}
    />
  );
}
