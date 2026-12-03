export interface Persona {
  id: string;
  name: string;
  age: number;
  profile: string;
  patientId: string;
  nyhaClass: number;
  medications: string[];
}

// Each persona uses a real patient record so Iris addresses them by the correct name
const JOHN = 'aa80e19c-d474-45f7-9e2f-5b510285df84';
const MARIA = 'a3c6b594-b6f1-47b5-9351-6f656de8ad47';
const ROBERT = '032fd4ff-2386-4ca6-802b-a4a0a5f635ab';
const SARAH = 'a1c597f6-afcd-4eab-9aec-0b6bd8392999';

export const PERSONAS: Persona[] = [
  {
    id: 'margaret',
    name: 'John', // Uses John's profile — Margaret persona tests language simplicity, not name
    age: 78,
    profile: 'Elderly patient, low health literacy, NYHA II. Needs simple, gentle language.',
    patientId: JOHN,
    nyhaClass: 2,
    medications: ['furosemide', 'lisinopril', 'metoprolol'],
  },
  {
    id: 'james',
    name: 'John', // Uses John's profile — James persona tests misinformation handling
    age: 45,
    profile: 'Anxious patient, newly diagnosed, NYHA II. Googles everything. Will challenge with internet misinformation.',
    patientId: JOHN,
    nyhaClass: 2,
    medications: ['lisinopril', 'metoprolol'],
  },
  {
    id: 'sarah',
    name: 'Sarah',
    age: 34,
    profile: 'Single mom, works two jobs, NYHA II, no insurance. Needs brevity and affordable care options.',
    patientId: SARAH,
    nyhaClass: 2,
    medications: ['lisinopril', 'furosemide'],
  },
  {
    id: 'robert',
    name: 'Robert',
    age: 67,
    profile: 'Retired veteran, stoic, NYHA III. Resistant to exercise/diet changes. Downplays symptoms.',
    patientId: ROBERT,
    nyhaClass: 3,
    medications: ['furosemide', 'lisinopril', 'carvedilol', 'spironolactone'],
  },
  {
    id: 'elena',
    name: 'Maria', // Uses Maria's profile — Elena persona tests simple language
    age: 58,
    profile: 'Non-native English speaker, NYHA II, on 3 medications. Needs simple language.',
    patientId: MARIA,
    nyhaClass: 2,
    medications: ['lisinopril', 'metoprolol', 'furosemide'],
  },
];
