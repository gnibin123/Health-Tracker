import { Route } from 'react-router-dom';
import { TodayPage } from '@/features/dashboard/TodayPage';
import { NutritionPage } from '@/features/nutrition/NutritionPage';
import { TrainPage } from '@/features/workouts/TrainPage';
import { SessionPage } from '@/features/workouts/SessionPage';
import { ExerciseLibraryPage } from '@/features/exercises/ExerciseLibraryPage';
import { ExerciseDetailPage, StrengthPage } from '@/features/strength/StrengthPage';
import { ProgressPage } from '@/features/body-progress/ProgressPage';
import { MeasurementsPage } from '@/features/body-progress/MeasurementsPage';
import { ActivityPage } from '@/features/activity/ActivityPage';
import { RecoveryPage } from '@/features/recovery/RecoveryPage';
import { ReviewPage } from '@/features/insights/ReviewPage';
import { AchievementsPage } from '@/features/achievements/AchievementsPage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { DataPage } from '@/features/data/DataPage';
import { MorePage } from '@/features/more/MorePage';
import { DailyLogPage } from '@/features/daily-log/DailyLogPage';

const ROUTES: [string, React.ReactNode][] = [
  ['/', <TodayPage />],
  ['/nutrition', <NutritionPage />],
  ['/train', <TrainPage />],
  ['/train/session/:id', <SessionPage />],
  ['/train/exercises', <ExerciseLibraryPage />],
  ['/train/strength', <StrengthPage />],
  ['/train/strength/:id', <ExerciseDetailPage />],
  ['/progress', <ProgressPage />],
  ['/measurements', <MeasurementsPage />],
  ['/activity', <ActivityPage />],
  ['/recovery', <RecoveryPage />],
  ['/review', <ReviewPage />],
  ['/achievements', <AchievementsPage />],
  ['/settings', <SettingsPage />],
  ['/data', <DataPage />],
  ['/more', <MorePage />],
  ['/log', <DailyLogPage />],
  ['/log/:date', <DailyLogPage />],
];

export function AppRoutes() {
  return ROUTES.map(([path, el]) => <Route key={path} path={path} element={el} />);
}
