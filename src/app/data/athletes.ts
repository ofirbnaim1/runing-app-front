export interface AthleteStats {
  avgPace: number; // min/km
  paceConsistency: number; // 0-100, higher is better
  avgHeartRate: number;
  weeklyVolume: number; // km per week
  preferredTypes: ('easy' | 'tempo' | 'interval' | 'long')[];
}

export interface Athlete {
  id: string;
  name: string;
  age: number;
  stats: AthleteStats;
}

export const athletes: Athlete[] = [
  {
    id: 'a1',
    name: 'Sarah Johnson',
    age: 28,
    stats: {
      avgPace: 4.5,
      paceConsistency: 85,
      avgHeartRate: 165,
      weeklyVolume: 52,
      preferredTypes: ['tempo', 'interval'],
    },
  },
  {
    id: 'a2',
    name: 'Mike Chen',
    age: 32,
    stats: {
      avgPace: 4.8,
      paceConsistency: 82,
      avgHeartRate: 162,
      weeklyVolume: 48,
      preferredTypes: ['tempo', 'long'],
    },
  },
  {
    id: 'a3',
    name: 'Emma Rodriguez',
    age: 25,
    stats: {
      avgPace: 4.3,
      paceConsistency: 88,
      avgHeartRate: 168,
      weeklyVolume: 58,
      preferredTypes: ['interval', 'tempo'],
    },
  },
  {
    id: 'a4',
    name: 'James Wilson',
    age: 35,
    stats: {
      avgPace: 5.2,
      paceConsistency: 78,
      avgHeartRate: 155,
      weeklyVolume: 42,
      preferredTypes: ['easy', 'long'],
    },
  },
  {
    id: 'a5',
    name: 'Olivia Martinez',
    age: 29,
    stats: {
      avgPace: 5.0,
      paceConsistency: 80,
      avgHeartRate: 158,
      weeklyVolume: 45,
      preferredTypes: ['easy', 'tempo'],
    },
  },
  {
    id: 'a6',
    name: 'David Kim',
    age: 27,
    stats: {
      avgPace: 4.6,
      paceConsistency: 84,
      avgHeartRate: 164,
      weeklyVolume: 50,
      preferredTypes: ['tempo', 'interval'],
    },
  },
  {
    id: 'a7',
    name: 'Sophia Anderson',
    age: 31,
    stats: {
      avgPace: 5.5,
      paceConsistency: 75,
      avgHeartRate: 152,
      weeklyVolume: 38,
      preferredTypes: ['easy', 'long'],
    },
  },
  {
    id: 'a8',
    name: 'Carlos Garcia',
    age: 26,
    stats: {
      avgPace: 4.4,
      paceConsistency: 86,
      avgHeartRate: 166,
      weeklyVolume: 55,
      preferredTypes: ['interval', 'tempo'],
    },
  },
  {
    id: 'a9',
    name: 'Ava Thompson',
    age: 30,
    stats: {
      avgPace: 5.1,
      paceConsistency: 79,
      avgHeartRate: 156,
      weeklyVolume: 44,
      preferredTypes: ['easy', 'tempo'],
    },
  },
  {
    id: 'a10',
    name: 'Ryan Foster',
    age: 33,
    stats: {
      avgPace: 4.9,
      paceConsistency: 81,
      avgHeartRate: 160,
      weeklyVolume: 47,
      preferredTypes: ['tempo', 'long'],
    },
  },
  {
    id: 'a11',
    name: 'Isabella Lee',
    age: 24,
    stats: {
      avgPace: 4.2,
      paceConsistency: 90,
      avgHeartRate: 170,
      weeklyVolume: 60,
      preferredTypes: ['interval', 'tempo'],
    },
  },
  {
    id: 'a12',
    name: 'Nathan Brooks',
    age: 36,
    stats: {
      avgPace: 5.4,
      paceConsistency: 76,
      avgHeartRate: 153,
      weeklyVolume: 40,
      preferredTypes: ['easy', 'long'],
    },
  },
];
