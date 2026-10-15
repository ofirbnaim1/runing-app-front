export interface Segment {
  type: 'warmup' | 'main' | 'cooldown';
  distance: number; // km
  duration: number; // minutes
  avgPace: number; // min/km
  avgHeartRate: number;
}

export interface Split {
  splitType: 'distance' | 'time';
  value: number; // km for distance, minutes for time
  label: string; // e.g., "1 km", "400m", "5 min"
  pace: number; // min/km
  avgHeartRate: number;
}

export interface Workout {
  id: string;
  date: string;
  /** The athlete's local day (YYYY-MM-DD) when the API sends it; used for day filters. */
  localDate?: string | null;
  title: string;
  type: 'easy' | 'tempo' | 'interval' | 'long';
  distance: number; // km
  duration: number; // minutes
  avgPace: number; // min/km
  avgHeartRate: number;
  calories: number;
  elevation: number; // meters
  segments: Segment[];
  splits: number[]; // pace for each km (legacy)
  detailedSplits?: Split[]; // New detailed split structure
  splitType: 'distance' | 'time'; // Determines split mode
  origin?: 'planned' | 'garmin';
}

export const workouts: Workout[] = [
  {
    id: '1',
    date: '2026-04-15',
    title: 'Morning Easy Run',
    type: 'easy',
    distance: 8.5,
    duration: 42,
    avgPace: 4.94,
    avgHeartRate: 145,
    calories: 612,
    elevation: 45,
    segments: [
      { type: 'warmup', distance: 1.5, duration: 8, avgPace: 5.33, avgHeartRate: 135 },
      { type: 'main', distance: 6.0, duration: 28, avgPace: 4.67, avgHeartRate: 148 },
      { type: 'cooldown', distance: 1.0, duration: 6, avgPace: 6.0, avgHeartRate: 138 },
    ],
    splits: [5.2, 5.1, 4.9, 4.8, 4.7, 4.9, 4.8, 5.0, 5.5],
    splitType: 'distance',
    detailedSplits: [
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.2, avgHeartRate: 135 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.1, avgHeartRate: 138 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 4.9, avgHeartRate: 142 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 4.8, avgHeartRate: 145 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 4.7, avgHeartRate: 148 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 4.9, avgHeartRate: 150 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 4.8, avgHeartRate: 147 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.0, avgHeartRate: 145 },
      { splitType: 'distance', value: 0.5, label: '500 m', pace: 5.5, avgHeartRate: 140 },
    ],
  },
  {
    id: '2',
    date: '2026-04-13',
    title: 'Tempo Run',
    type: 'tempo',
    distance: 10.0,
    duration: 45,
    avgPace: 4.5,
    avgHeartRate: 165,
    calories: 780,
    elevation: 68,
    segments: [
      { type: 'warmup', distance: 2.0, duration: 11, avgPace: 5.5, avgHeartRate: 142 },
      { type: 'main', distance: 6.5, duration: 27, avgPace: 4.15, avgHeartRate: 172 },
      { type: 'cooldown', distance: 1.5, duration: 7, avgPace: 4.67, avgHeartRate: 155 },
    ],
    splits: [5.5, 5.4, 4.3, 4.2, 4.1, 4.0, 4.1, 4.2, 4.5, 5.0],
    splitType: 'distance',
    detailedSplits: [
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.5, avgHeartRate: 142 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.4, avgHeartRate: 148 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 4.3, avgHeartRate: 158 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 4.2, avgHeartRate: 165 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 4.1, avgHeartRate: 170 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 4.0, avgHeartRate: 175 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 4.1, avgHeartRate: 173 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 4.2, avgHeartRate: 170 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 4.5, avgHeartRate: 165 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.0, avgHeartRate: 158 },
    ],
  },
  {
    id: '3',
    date: '2026-04-11',
    title: 'Interval Training',
    type: 'interval',
    distance: 12.0,
    duration: 52,
    avgPace: 4.33,
    avgHeartRate: 170,
    calories: 895,
    elevation: 92,
    segments: [
      { type: 'warmup', distance: 2.5, duration: 14, avgPace: 5.6, avgHeartRate: 140 },
      { type: 'main', distance: 8.0, duration: 32, avgPace: 4.0, avgHeartRate: 178 },
      { type: 'cooldown', distance: 1.5, duration: 6, avgPace: 4.0, avgHeartRate: 158 },
    ],
    splits: [5.6, 5.5, 3.8, 4.5, 3.7, 4.6, 3.9, 4.4, 4.0, 4.3, 4.2, 4.5],
    splitType: 'time',
    detailedSplits: [
      { splitType: 'time', value: 10, label: '10 min', pace: 5.6, avgHeartRate: 138 },
      { splitType: 'time', value: 4, label: '4 min', pace: 3.8, avgHeartRate: 175 },
      { splitType: 'time', value: 3, label: '3 min', pace: 4.5, avgHeartRate: 155 },
      { splitType: 'time', value: 4, label: '4 min', pace: 3.7, avgHeartRate: 178 },
      { splitType: 'time', value: 3, label: '3 min', pace: 4.6, avgHeartRate: 158 },
      { splitType: 'time', value: 4, label: '4 min', pace: 3.9, avgHeartRate: 180 },
      { splitType: 'time', value: 3, label: '3 min', pace: 4.4, avgHeartRate: 160 },
      { splitType: 'time', value: 4, label: '4 min', pace: 4.0, avgHeartRate: 177 },
      { splitType: 'time', value: 3, label: '3 min', pace: 4.3, avgHeartRate: 162 },
      { splitType: 'time', value: 4, label: '4 min', pace: 4.2, avgHeartRate: 175 },
      { splitType: 'time', value: 6, label: '6 min', pace: 4.5, avgHeartRate: 158 },
    ],
  },
  {
    id: '4',
    date: '2026-04-09',
    title: 'Long Run',
    type: 'long',
    distance: 18.0,
    duration: 95,
    avgPace: 5.28,
    avgHeartRate: 152,
    calories: 1320,
    elevation: 145,
    segments: [
      { type: 'warmup', distance: 2.0, duration: 11, avgPace: 5.5, avgHeartRate: 138 },
      { type: 'main', distance: 14.5, duration: 76, avgPace: 5.24, avgHeartRate: 154 },
      { type: 'cooldown', distance: 1.5, duration: 8, avgPace: 5.33, avgHeartRate: 145 },
    ],
    splits: [5.5, 5.4, 5.3, 5.2, 5.2, 5.3, 5.2, 5.3, 5.3, 5.2, 5.3, 5.2, 5.3, 5.4, 5.3, 5.4, 5.4, 5.5],
    splitType: 'distance',
    detailedSplits: [
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.5, avgHeartRate: 138 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.4, avgHeartRate: 142 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.3, avgHeartRate: 145 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.2, avgHeartRate: 148 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.2, avgHeartRate: 150 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.3, avgHeartRate: 152 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.2, avgHeartRate: 154 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.3, avgHeartRate: 155 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.3, avgHeartRate: 156 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.2, avgHeartRate: 157 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.3, avgHeartRate: 156 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.2, avgHeartRate: 155 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.3, avgHeartRate: 154 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.4, avgHeartRate: 153 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.3, avgHeartRate: 152 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.4, avgHeartRate: 150 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.4, avgHeartRate: 148 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.5, avgHeartRate: 145 },
    ],
  },
  {
    id: '5',
    date: '2026-04-08',
    title: 'Recovery Run',
    type: 'easy',
    distance: 6.0,
    duration: 35,
    avgPace: 5.83,
    avgHeartRate: 135,
    calories: 420,
    elevation: 28,
    segments: [
      { type: 'warmup', distance: 1.0, duration: 6, avgPace: 6.0, avgHeartRate: 128 },
      { type: 'main', distance: 4.5, duration: 26, avgPace: 5.78, avgHeartRate: 137 },
      { type: 'cooldown', distance: 0.5, duration: 3, avgPace: 6.0, avgHeartRate: 132 },
    ],
    splits: [6.0, 5.9, 5.8, 5.7, 5.8, 5.9],
    splitType: 'distance',
    detailedSplits: [
      { splitType: 'distance', value: 1, label: '1 km', pace: 6.0, avgHeartRate: 128 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.9, avgHeartRate: 132 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.8, avgHeartRate: 135 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.7, avgHeartRate: 138 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.8, avgHeartRate: 137 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.9, avgHeartRate: 135 },
    ],
  },
  {
    id: '6',
    date: '2026-04-06',
    title: 'Tempo Session',
    type: 'tempo',
    distance: 11.0,
    duration: 48,
    avgPace: 4.36,
    avgHeartRate: 168,
    calories: 825,
    elevation: 72,
    segments: [
      { type: 'warmup', distance: 2.0, duration: 11, avgPace: 5.5, avgHeartRate: 145 },
      { type: 'main', distance: 7.5, duration: 31, avgPace: 4.13, avgHeartRate: 175 },
      { type: 'cooldown', distance: 1.5, duration: 6, avgPace: 4.0, avgHeartRate: 160 },
    ],
    splits: [5.5, 5.4, 4.2, 4.1, 4.0, 4.1, 4.2, 4.1, 4.3, 4.2, 4.5],
    splitType: 'distance',
    detailedSplits: [
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.5, avgHeartRate: 145 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.4, avgHeartRate: 150 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 4.2, avgHeartRate: 160 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 4.1, avgHeartRate: 168 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 4.0, avgHeartRate: 175 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 4.1, avgHeartRate: 178 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 4.2, avgHeartRate: 177 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 4.1, avgHeartRate: 175 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 4.3, avgHeartRate: 172 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 4.2, avgHeartRate: 168 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 4.5, avgHeartRate: 162 },
    ],
  },
  {
    id: '7',
    date: '2026-04-04',
    title: 'Easy Morning Run',
    type: 'easy',
    distance: 7.5,
    duration: 40,
    avgPace: 5.33,
    avgHeartRate: 142,
    calories: 540,
    elevation: 38,
    segments: [
      { type: 'warmup', distance: 1.5, duration: 9, avgPace: 6.0, avgHeartRate: 132 },
      { type: 'main', distance: 5.5, duration: 28, avgPace: 5.09, avgHeartRate: 145 },
      { type: 'cooldown', distance: 0.5, duration: 3, avgPace: 6.0, avgHeartRate: 138 },
    ],
    splits: [6.0, 5.5, 5.3, 5.2, 5.1, 5.0, 5.2, 5.5],
    splitType: 'distance',
    detailedSplits: [
      { splitType: 'distance', value: 1, label: '1 km', pace: 6.0, avgHeartRate: 132 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.5, avgHeartRate: 138 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.3, avgHeartRate: 142 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.2, avgHeartRate: 145 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.1, avgHeartRate: 147 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.0, avgHeartRate: 148 },
      { splitType: 'distance', value: 1, label: '1 km', pace: 5.2, avgHeartRate: 145 },
      { splitType: 'distance', value: 0.5, label: '500 m', pace: 5.5, avgHeartRate: 140 },
    ],
  },
];

export interface WeeklyData {
  weekStart: string;
  totalDistance: number;
  totalDuration: number;
  avgPace: number;
  workoutCount: number;
  totalElevation: number;
}

export const weeklyStats: WeeklyData[] = [
  {
    weekStart: '2026-04-14',
    totalDistance: 42.5,
    totalDuration: 205,
    avgPace: 4.82,
    workoutCount: 5,
    totalElevation: 285,
  },
  {
    weekStart: '2026-04-07',
    totalDistance: 52.5,
    totalDuration: 260,
    avgPace: 4.95,
    workoutCount: 6,
    totalElevation: 353,
  },
  {
    weekStart: '2026-03-31',
    totalDistance: 48.0,
    totalDuration: 245,
    avgPace: 5.10,
    workoutCount: 5,
    totalElevation: 298,
  },
  {
    weekStart: '2026-03-24',
    totalDistance: 45.5,
    totalDuration: 238,
    avgPace: 5.23,
    workoutCount: 5,
    totalElevation: 275,
  },
];
