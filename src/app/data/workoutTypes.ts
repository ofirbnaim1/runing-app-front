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
