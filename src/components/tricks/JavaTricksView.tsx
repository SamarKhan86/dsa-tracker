import type {
  AddJavaTrickInput,
  AddJavaTrickResult,
  RateJavaTrickResult,
} from '../../hooks/useJavaTricksStore';
import {
  JAVA_TRICK_CATEGORIES,
  type JavaTrickRevisionInput,
} from '../../lib/javaTricksEngine';
import type { JavaTrickCategory, JavaTrickRecord } from '../../types/models';
import type { ToastTone } from '../shared/ToastRegion';
import { TricksView } from './TricksView';

export interface JavaTricksViewProps {
  tricks: JavaTrickRecord[];
  today: string;
  loading?: boolean;
  onAddTrick: (input: AddJavaTrickInput) => Promise<AddJavaTrickResult>;
  onUpdateTrick: (updated: JavaTrickRecord) => Promise<JavaTrickRecord>;
  onDeleteTrick: (id: string) => Promise<void>;
  onRateTrick: (
    trickId: string,
    input: JavaTrickRevisionInput,
  ) => Promise<RateJavaTrickResult>;
  onRestoreTrick: (snapshot: JavaTrickRecord) => Promise<void>;
  onNotify: (msg: string, tone?: ToastTone) => void;
}

export function JavaTricksView(props: JavaTricksViewProps) {
  return (
    <TricksView<JavaTrickCategory>
      language="java"
      languageLabel="Java"
      title="Java DSA Tricks"
      subtitle="Reusable Java methods revised separately from DSA patterns"
      categories={JAVA_TRICK_CATEGORIES}
      defaultCategory="HashMap / Map"
      methodPlaceholder="Method, e.g. map.computeIfAbsent(k, ...)"
      examplePlaceholder="map.putIfAbsent(key, new ArrayList<>());"
      notesPlaceholder="e.g. Watch out for NullPointerException when key is missing"
      emptyTitle="No Java tricks saved yet"
      emptyDescription="Add reusable Java methods above to revise them separately from full DSA problems."
      {...props}
    />
  );
}
