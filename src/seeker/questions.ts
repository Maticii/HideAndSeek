export type QuestionCategory = 'RADAR' | 'THERMOMETER' | 'MATCHING' | 'MEASURING' | 'PHOTO';

export interface SeekerQuestion {
  id: string;
  category: QuestionCategory;
  title: string;
  detail: string;
  hiderDrawReward: string;
  radarRadiusKm?: number;
}

export const CATEGORY_LABELS: Record<QuestionCategory, string> = {
  RADAR: 'Radar (Razdalja od tebe)',
  THERMOMETER: 'Termometer (Toplo / Hladno)',
  MATCHING: 'Ujemanje (Ali sta v istem...)',
  MEASURING: 'Primerjava (Višje / Bližje...)',
  PHOTO: 'Fotografije (Dokaz okolice)',
};

export const SEEKER_QUESTIONS: SeekerQuestion[] = [
  // RADAR
  { id: 'rad_0.5', category: 'RADAR', title: 'Radar: 500 m', detail: 'Ali si znotraj 500 metrov od moje trenutne lokacije?', hiderDrawReward: 'Draw 2, Keep 1', radarRadiusKm: 0.5 },
  { id: 'rad_1', category: 'RADAR', title: 'Radar: 1 km', detail: 'Ali si znotraj 1 km od moje trenutne lokacije?', hiderDrawReward: 'Draw 2, Keep 1', radarRadiusKm: 1 },
  { id: 'rad_3', category: 'RADAR', title: 'Radar: 3 km', detail: 'Ali si znotraj 3 km od moje trenutne lokacije?', hiderDrawReward: 'Draw 2, Keep 1', radarRadiusKm: 3 },
  { id: 'rad_5', category: 'RADAR', title: 'Radar: 5 km', detail: 'Ali si znotraj 5 km od moje trenutne lokacije?', hiderDrawReward: 'Draw 2, Keep 1', radarRadiusKm: 5 },
  { id: 'rad_10', category: 'RADAR', title: 'Radar: 10 km', detail: 'Ali si znotraj 10 km od moje trenutne lokacije?', hiderDrawReward: 'Draw 2, Keep 1', radarRadiusKm: 10 },
  { id: 'rad_25', category: 'RADAR', title: 'Radar: 25 km', detail: 'Ali si znotraj 25 km od moje trenutne lokacije?', hiderDrawReward: 'Draw 2, Keep 1', radarRadiusKm: 25 },
  { id: 'rad_50', category: 'RADAR', title: 'Radar: 50 km', detail: 'Ali si znotraj 50 km od moje trenutne lokacije?', hiderDrawReward: 'Draw 2, Keep 1', radarRadiusKm: 50 },

  // TERMOMETER
  { id: 'therm_1', category: 'THERMOMETER', title: 'Termometer: 1 km', detail: 'Premaknem se za 1 km. Sem zdaj bližje ali dlje kot prej?', hiderDrawReward: 'Draw 2, Keep 1' },
  { id: 'therm_5', category: 'THERMOMETER', title: 'Termometer: 5 km', detail: 'Premaknem se za 5 km. Sem zdaj bližje ali dlje kot prej?', hiderDrawReward: 'Draw 2, Keep 1' },
  { id: 'therm_15', category: 'THERMOMETER', title: 'Termometer: 15 km', detail: 'Premaknem se za 15 km. Sem zdaj bližje ali dlje kot prej?', hiderDrawReward: 'Draw 2, Keep 1' },

  // UJEMANJE (MATCHING)
  {
    id: 'match_center_type',
    category: 'MATCHING',
    title: 'Tip središča (Cerkev / PGD)',
    detail: 'Ali je središče tvoje hiding cone cerkev ali gasilski dom (PGD)?',
    hiderDrawReward: 'Draw 3, Keep 1',
  },
  {
    id: 'match_region',
    category: 'MATCHING',
    title: 'Statistična regija',
    detail: 'Ali si v isti statistični regiji kot jaz (npr. Savinjska, Gorenjska, Osrednjeslovenska ...)?',
    hiderDrawReward: 'Draw 3, Keep 1',
  },
  {
    id: 'match_admin_unit',
    category: 'MATCHING',
    title: 'Upravna enota',
    detail: 'Ali je tvoja upravna enota ista kot moja?',
    hiderDrawReward: 'Draw 3, Keep 1',
  },
  {
    id: 'match_muni',
    category: 'MATCHING',
    title: 'Občina',
    detail: 'Ali si v isti občini kot jaz?',
    hiderDrawReward: 'Draw 3, Keep 1',
  },
  { id: 'match_postal', category: 'MATCHING', title: 'Prva števka poštne št.', detail: 'Ali ima tvoja pošta enako prvo števko (1–9) kot moja?', hiderDrawReward: 'Draw 3, Keep 1' },
  { id: 'match_station', category: 'MATCHING', title: 'Najbližja žel. postaja', detail: 'Ali nama je najbližja ista železniška postaja?', hiderDrawReward: 'Draw 3, Keep 1' },
  { id: 'match_city_muni', category: 'MATCHING', title: 'Najbližja mestna občina', detail: 'Ali nama je najbližja ista mestna občina (od 12)?', hiderDrawReward: 'Draw 3, Keep 1' },
  { id: 'match_river', category: 'MATCHING', title: 'Najbližja reka', detail: 'Ali nama je najbližja ista večja slovenska reka?', hiderDrawReward: 'Draw 3, Keep 1' },
  { id: 'match_highway', category: 'MATCHING', title: 'Najbližja avtocesta', detail: 'Ali nama je najbližja ista avtocesta (A1, A2, A4, A5)?', hiderDrawReward: 'Draw 3, Keep 1' },

  // PRIMERJAVA (MEASURING)
  { id: 'meas_elev', category: 'MEASURING', title: 'Nadmorska višina', detail: 'Ali si na višji nadmorski višini kot jaz?', hiderDrawReward: 'Draw 3, Keep 1' },
  { id: 'meas_border', category: 'MEASURING', title: 'Oddaljenost od državne meje', detail: 'Ali si bližje državni meji kot jaz?', hiderDrawReward: 'Draw 3, Keep 1' },
  { id: 'meas_lj', category: 'MEASURING', title: 'Oddaljenost od Ljubljane', detail: 'Ali si zračno bližje centru Ljubljane kot jaz?', hiderDrawReward: 'Draw 3, Keep 1' },
  { id: 'meas_river', category: 'MEASURING', title: 'Oddaljenost od reke', detail: 'Ali si bližje poimenovani reki kot jaz?', hiderDrawReward: 'Draw 3, Keep 1' },

  // FOTOGRAFIJE
  { id: 'photo_tree', category: 'PHOTO', title: 'Slika najbližjega drevesa', detail: 'Pošlji fotografijo celotnega najbližjega drevesa.', hiderDrawReward: 'Draw 1, Keep 1' },
  { id: 'photo_sky', category: 'PHOTO', title: 'Slika neba naravnost navzgor', detail: 'Kamera obrnjena naravnost v nebo s tvoje pozicije.', hiderDrawReward: 'Draw 1, Keep 1' },
  { id: 'photo_street', category: 'PHOTO', title: 'Najbližja ulica / pot', detail: 'Pošlji sliko ceste ali poti, ki ti je najbližje.', hiderDrawReward: 'Draw 1, Keep 1' },
  { id: 'photo_building', category: 'PHOTO', title: 'Najbližja stavba', detail: 'Pošlji sliko stavbe, ki ti je najbližje.', hiderDrawReward: 'Draw 1, Keep 1' },
  { id: 'photo_selfie', category: 'PHOTO', title: 'Selfie z roko v zraku', detail: 'Hiter selfie s tvoje lokacije (brez očitnih napisov).', hiderDrawReward: 'Draw 1, Keep 1' },
];
