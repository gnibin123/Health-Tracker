import { lazy, Suspense } from 'react';
import { Route } from 'react-router-dom';
import { TodayPage } from '@/features/dashboard/TodayPage';

// Today loads eagerly; everything else is split so the first screen appears fast.
// All chunks are precached by the service worker, so lazy routes still work offline.
const named = <K extends string>(load: () => Promise<Record<K, React.ComponentType>>, key: K) => lazy(() => load().then((m) => ({ default: m[key] })));

const NutritionPage = named(() => import('@/features/nutrition/NutritionPage'), 'NutritionPage');
const TrainPage = named(() => import('@/features/workouts/TrainPage'), 'TrainPage');
const SessionPage = named(() => import('@/features/workouts/SessionPage'), 'SessionPage');
const ExerciseLibraryPage = named(() => import('@/features/exercises/ExerciseLibraryPage'), 'ExerciseLibraryPage');
const StrengthPage = named(() => import('@/features/strength/StrengthPage'), 'StrengthPage');
const ExerciseDetailPage = named(() => import('@/features/strength/StrengthPage'), 'ExerciseDetailPage');
const ProgressPage = named(() => import('@/features/body-progress/ProgressPage'), 'ProgressPage');
const MeasurementsPage = named(() => import('@/features/body-progress/MeasurementsPage'), 'MeasurementsPage');
const ActivityPage = named(() => import('@/features/activity/ActivityPage'), 'ActivityPage');
const RecoveryPage = named(() => import('@/features/recovery/RecoveryPage'), 'RecoveryPage');
const ReviewPage = named(() => import('@/features/insights/ReviewPage'), 'ReviewPage');
const AchievementsPage = named(() => import('@/features/achievements/AchievementsPage'), 'AchievementsPage');
const SettingsPage = named(() => import('@/features/settings/SettingsPage'), 'SettingsPage');
const DataPage = named(() => import('@/features/data/DataPage'), 'DataPage');
const MorePage = named(() => import('@/features/more/MorePage'), 'MorePage');
const DailyLogPage = named(() => import('@/features/daily-log/DailyLogPage'), 'DailyLogPage');

const ROUTES: [string, React.ComponentType][] = [
  ['/', TodayPage],
  ['/nutrition', NutritionPage],
  ['/train', TrainPage],
  ['/train/session/:id', SessionPage],
  ['/train/exercises', ExerciseLibraryPage],
  ['/train/strength', StrengthPage],
  ['/train/strength/:id', ExerciseDetailPage],
  ['/progress', ProgressPage],
  ['/measurements', MeasurementsPage],
  ['/activity', ActivityPage],
  ['/recovery', RecoveryPage],
  ['/review', ReviewPage],
  ['/achievements', AchievementsPage],
  ['/settings', SettingsPage],
  ['/data', DataPage],
  ['/more', MorePage],
  ['/log', DailyLogPage],
  ['/log/:date', DailyLogPage],
];

const Fallback = () => <div className="h-40" aria-busy="true" />;

export function AppRoutes() {
  return ROUTES.map(([path, C]) => (
    <Route
      key={path}
      path={path}
      element={
        <Suspense fallback={<Fallback />}>
          <C />
        </Suspense>
      }
    />
  ));
}
