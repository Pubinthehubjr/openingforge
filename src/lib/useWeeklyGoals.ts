import { WeeklyGoals, weeklyGoals } from './dailyGoal';
import { useScan } from './gamesService';
import { usePractice } from './practiceService';
import { useTraining } from './trainingService';

/** The week's goals: the app's choice, or the user's own with a fixed daily goal. Null until loaded. */
export function useWeeklyGoals(): WeeklyGoals | null {
  const training = useTraining();
  const practice = usePractice();
  const scan = useScan();
  if (!training || !practice) return null;
  return training.goals.mode === 'fixed' ? training.goals : weeklyGoals(practice, scan, new Date());
}
