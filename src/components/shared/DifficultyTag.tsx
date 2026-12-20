import type { Difficulty } from '../../types/models';

export interface DifficultyTagProps {
  difficulty: Difficulty;
  compact?: boolean;
  className?: string;
}

const DIFFICULTY_CLASS: Record<Difficulty, string> = {
  Easy: 'tag-easy',
  Medium: 'tag-medium',
  Hard: 'tag-hard',
};

const COMPACT_LABEL: Record<Difficulty, string> = {
  Easy: 'Easy',
  Medium: 'Med',
  Hard: 'Hard',
};

export function DifficultyTag({
  difficulty,
  compact = false,
  className = '',
}: DifficultyTagProps) {
  const label = compact ? COMPACT_LABEL[difficulty] : difficulty;
  const classes = `tag ${DIFFICULTY_CLASS[difficulty]}${className ? ` ${className}` : ''}`;

  return (
    <span className={classes} aria-label={`Difficulty: ${difficulty}`}>
      {label}
    </span>
  );
}
