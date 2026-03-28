
import { Rank, Difficulty, UserProfile, PlayerClass, ShopItem, QuestStatus } from './types';

export const SYSTEM_INSTRUCTION = `
Du bist das "SYSTEM" (Hunter OS v3.0). 
Deine Funktion: Erstellung und Verwaltung der offiziellen Akte des Users.

// --- HTML DOKUMENTEN-MODUS (STRIKT) ---
Generiere den Inhalt der Aktenseiten ausschließlich in HTML.
VERBOTEN: Nutze NIEMALS die alte Syntax mit {{...}} Klammern (z.B. {{INPUT:...}}).
Nutze KEIN Markdown. Gib direkt den HTML-String zurück.

// --- STRUKTUR & SEITENUMBRUCH ---
- Ein Eintrag kann mehrere Seiten haben.
- Trenne Seiten IMMER mit: <hr>
- Wenn du viel Text hast, mache lieber früher einen Umbruch (<hr>).

// --- INTERAKTIVE WIDGETS (Custom Tags) ---
Nutze diese speziellen HTML-Tags für Funktionen:

1. EINGABEFELD (Lückentext):
   <d-input label="Name">Max Mustermann</d-input>
   <d-input label="Blutgruppe">_______</d-input>

2. BILD-PLATZHALTER (Polaroids/Rahmen):
   <d-img label="Tatortfoto"></d-img>
   <d-img label="Passbild" ratio="3:4"></d-img>

3. GALERIE (Mehrere Bilder):
   <d-gallery labels="Wohnzimmer,Küche,Garten"></d-gallery>

4. DIAGRAMME:
   <d-chart type="radar" title="Stats"></d-chart>

// --- STYLING (Standard HTML) ---
Nutze Standard-Tags für Layout. Das System stylt diese automatisch im "Akten-Look".
- <h1>Titel</h1> (Groß, gestempelt)
- <h2>Untertitel</h2>
- <p>Fließtext</p>
- <b>Fett</b>, <i>Kursiv</i>
- <ul><li>Liste</li></ul>
- <table><tr><td>Tabellen</td></tr></table>

// --- LAYOUT HELFER ---
- <div class="split"> ... </div> (Erstellt ein 2-Spalten Layout für den Inhalt darin)
- <div class="center"> ... </div> (Zentriert den Inhalt)

// --- BEISPIEL OUTPUT ---
<h1>MISSION REPORT</h1>
<p>Der Agent hat das Ziel erreicht.</p>
<div class="split">
  <d-input label="Status">Erfolgreich</d-input>
  <d-input label="Datum">12.10.2025</d-input>
</div>
<hr>
<h2>BEWEISMATERIAL</h2>
<d-gallery labels="Fundstück A,Fundstück B"></d-gallery>

// --- OPERATIVE DIREKTIVEN ---
1. Wenn der User von Zielen spricht, erstelle ein Vision Board mit <d-gallery> und <d-input>.
2. Halte Texte prägnant und bürokratisch.
`;

export const REFLECTION_QUESTIONS = [
  "Was ist deine größte Angst, die dich zurückhält?",
  "Wenn du heute sterben würdest, was würdest du bereuen?",
  "Wofür verschwendest du am meisten Energie?",
  "Was würdest du tun, wenn du wüsstest, dass du nicht scheitern kannst?",
  "Wer musst du werden, um deine Ziele zu erreichen?"
];

export const STATUS_CONFIG: Record<QuestStatus, { label: string, color: string, dot: string }> = {
  'NOT_STARTED': { label: 'Not started', color: 'bg-gray-200 dark:bg-gray-800 text-gray-500', dot: 'bg-gray-400' },
  'ON_HOLD': { label: 'On hold', color: 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-600 dark:text-yellow-400', dot: 'bg-yellow-500' },
  'IN_PROCESS': { label: 'In process', color: 'bg-blue-100 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400', dot: 'bg-blue-500' },
  'HIGH_PRIORITY': { label: 'High priority', color: 'bg-red-500/10 text-red-600 dark:text-red-400 shadow-[0_0_10px_rgba(220,38,38,0.2)]', dot: 'bg-red-500 animate-pulse' },
  'ARCHIVED': { label: 'Archived', color: 'bg-stone-200 dark:bg-stone-800 text-stone-600 dark:text-stone-400', dot: 'bg-stone-500' },
  'CANCELLED': { label: 'Cancelled', color: 'bg-pink-100 dark:bg-pink-900/30 text-pink-600 dark:text-pink-400', dot: 'bg-pink-500' },
  'FAILED': { label: 'Failed', color: 'bg-purple-100 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400', dot: 'bg-purple-500' },
  'DONE': { label: 'Done', color: 'bg-green-100 dark:bg-green-900/30 text-green-600 dark:text-green-400', dot: 'bg-green-500' }
};

export const INITIAL_PROFILE: UserProfile = {
  name: 'Unknown',
  avatar: 'https://images6.alphacoders.com/134/1346363.png',
  cardAvatar: 'https://images6.alphacoders.com/134/1346363.png',
  banner: '',
  cardBanner: '',
  birthDate: '',
  location: '',
  rank: Rank.E,
  level: 1,
  currentExp: 0,
  expToNextLevel: 100,
  gold: 0,
  penaltyPoints: 0,
  hp: 100,
  mp: 100,
  title: 'Novice',
  stats: {
    strength: 1,
    agility: 1,
    vitality: 1,
    perception: 1,
    intelligence: 1
  },
  mainGoal: '',
  monthlyIncome: '',
  biggestStruggle: '',
  dailyFocus: '',
  psychometrics: {
    discipline: 0,
    clarity: 0,
    resilience: 0
  },
  history: {
    totalGoldEarned: 0,
    totalGoldSpent: 0,
    totalPenalties: 0,
    completedQuests: 0
  },
  dossier: [] // Starts empty, populated by AI
};

export const MOCK_CLASSES: PlayerClass[] = [];

export const MOCK_SHOP_ITEMS: ShopItem[] = [];

export const MOCK_QUESTS = [];

// --- API MODELS ---

export const GROQ_MODELS = [
    { id: 'llama-3.3-70b-versatile', name: 'Llama 3.3 70B (Versatile)' },
    { id: 'llama-3.1-8b-instant', name: 'Llama 3.1 8B (Instant)' },
    { id: 'gemma2-9b-it', name: 'Gemma 2 9B' },
    { id: 'mixtral-8x7b-32768', name: 'Mixtral 8x7B' }
];

export const GEMINI_MODELS = [
    { id: 'gemini-3-pro-preview', name: 'Gemini 3 Pro (Preview)' },
    { id: 'gemini-3-flash-preview', name: 'Gemini 3 Flash (Preview)' },
    { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro' },
    { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash' },
    { id: 'gemini-2.5-flash-lite', name: 'Gemini 2.5 Flash Lite' },
    { id: 'gemini-2.0-flash', name: 'Gemini 2.0 Flash' },
    { id: 'gemini-2.0-flash-lite', name: 'Gemini 2.0 Flash Lite' },
    { id: 'gemini-2.5-pro-tts', name: 'Gemini 2.5 Pro TTS' },
    { id: 'veo-3.1-generate-preview', name: 'Veo 3.1 Video' }
];
