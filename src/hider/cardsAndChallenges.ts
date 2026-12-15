export type CardType = 'TIME' | 'CURSE' | 'POWERUP';

export type SpecialCardEffect =
  | 'NONE'
  | 'DUPLICATE_CARD'
  | 'EXPAND_HAND'
  | 'EXPAND_ZONE'
  | 'RANDOMIZE_QUESTION';

export interface HiderCardDefinition {
  id: string;
  title: string;
  type: CardType;
  badge: string;
  description: string;
  cost: number; // Casting cost v točkah (0 = brezplačno / pasivno)
  weight: number; // Relativna verjetnost v kupčku (višja = pogostejša)
  maxCopiesInDeck?: number; // Npr. 1 za unikatne močne karte (npr. trajna prepoved AC)
  timeBonusMinutes?: number; // Za TIME karte: samodejno sešteva bonus minut
  effect?: SpecialCardEffect; // Poseben učinek v aplikaciji ob aktivaciji
}

export type ChallengeDifficulty = 'EASY' | 'MEDIUM' | 'HARD';

export interface HiderChallengeDefinition {
  id: string;
  title: string;
  difficulty: ChallengeDifficulty;
  points: number;
  description: string;
  weight: number;
}

/**
 * Hitre nastavitve ravnovesja igre – tukaj lahko kadarkoli prilagodiš pravila.
 */
export const HIDER_GAME_CONFIG = {
  initialMaxHand: 6,
  absoluteMaxHand: 8,
  activeChallengesCount: 3,
  rerollChallengeCost: 5, // Cena zamenjave izziva v točkah (0 = brezplačno)
  zoneExpandStepMeters: 250, // Koliko metrov doda karta "Razširi hiding cono"
};

/**
 * KUPČEK KART ZA HIDERJA (Time, Powerups, Curses za Seekerje)
 * Za dodajanje nove karte preprosto dodaj nov objekt v ta seznam.
 */
export const CARD_POOL: HiderCardDefinition[] = [
  // =========================================================================
  // 1. ČASOVNI BONUSI (TIME) – pasivne karte v roki (cost: 0)
  // =========================================================================
  {
    id: 'time_5',
    title: '+5 minut',
    type: 'TIME',
    badge: 'ČASOVNI BONUS',
    description: 'Doda 5 minut k tvojemu končnemu času skrivanja.',
    cost: 0,
    weight: 12,
    timeBonusMinutes: 5,
  },
  {
    id: 'time_10',
    title: '+10 minut',
    type: 'TIME',
    badge: 'ČASOVNI BONUS',
    description: 'Doda 10 minut k tvojemu končnemu času skrivanja.',
    cost: 0,
    weight: 7,
    timeBonusMinutes: 10,
  },
  {
    id: 'time_15',
    title: '+15 minut',
    type: 'TIME',
    badge: 'REDKI ČAS',
    description: 'Doda 15 minut k tvojemu končnemu času skrivanja.',
    cost: 0,
    weight: 4,
    timeBonusMinutes: 15,
  },
  {
    id: 'time_25',
    title: '+25 minut',
    type: 'TIME',
    badge: 'LEGENDARNI ČAS',
    description: 'Doda 25 minut k tvojemu končnemu času skrivanja.',
    cost: 0,
    weight: 2,
    timeBonusMinutes: 25,
  },

  // =========================================================================
  // 2. POWERUPI (taktične prednosti za Hiderja)
  // =========================================================================
  {
    id: 'pow_expand_hand',
    title: 'Večja roka (+1)',
    type: 'POWERUP',
    badge: 'POWERUP',
    description: 'Trajno poveča največje število kart v tvoji roki za +1 (do največ 8).',
    cost: 25,
    weight: 4,
    effect: 'EXPAND_HAND',
  },
  {
    id: 'pow_random_q',
    title: 'Naključno vprašanje',
    type: 'POWERUP',
    badge: 'POWERUP',
    description: 'Zamenja zadnje vprašanje Seekerjev z naključnim drugim vprašanjem iz iste kategorije.',
    cost: 35,
    weight: 5,
    effect: 'RANDOMIZE_QUESTION',
  },
  {
    id: 'pow_duplicate',
    title: 'Podvoji karto',
    type: 'POWERUP',
    badge: 'POWERUP',
    description: 'Ustvari kopijo poljubne druge karte, ki jo imaš trenutno v roki.',
    cost: 40,
    weight: 4,
    effect: 'DUPLICATE_CARD',
  },
  {
    id: 'pow_veto',
    title: 'Veto vprašanja',
    type: 'POWERUP',
    badge: 'POWERUP',
    description: 'Zavrni zadnje vprašanje Seekerjev brez odgovora. Vprašanje je porabljeno.',
    cost: 45,
    weight: 5,
  },
  {
    id: 'pow_expand_zone',
    title: 'Razširi hiding cono',
    type: 'POWERUP',
    badge: 'POWERUP',
    description: 'Poveča radij tvoje hiding cone za +250 m okoli izbranega središča.',
    cost: 55,
    weight: 3,
    effect: 'EXPAND_ZONE',
  },
  {
    id: 'pow_move_spot',
    title: 'Prestavi skrivališče',
    type: 'POWERUP',
    badge: 'REDKI POWERUP',
    description: 'Če Seekerji niso v krogu 3 km, imaš 15 min časa, da izbereš novo cerkev ali PGD.',
    cost: 85,
    weight: 1,
    maxCopiesInDeck: 1,
  },

  // =========================================================================
  // 3. CURSI – TAKTIČNI IN NAVIGACIJSKI (časovne ali gibalne omejitve)
  // =========================================================================
  {
    id: 'curse_rest',
    title: 'Počitek (5 min)',
    type: 'CURSE',
    badge: 'CURSE · ČAS',
    description: 'Seekerja morata nemudoma ustaviti gibanje in stati na mestu 5 minut.',
    cost: 25,
    weight: 5,
  },
  {
    id: 'curse_no_nav',
    title: 'Brez navigacije (10 min)',
    type: 'CURSE',
    badge: 'CURSE · NAVIGACIJA',
    description: 'Seekerja 10 minut ne smeta uporabljati Google Maps ali navigacije (dovoljena le igra in prometni znaki).',
    cost: 35,
    weight: 4,
  },
  {
    id: 'curse_no_left',
    title: 'Brez levega ovinka',
    type: 'CURSE',
    badge: 'CURSE · GIBANJE',
    description: 'Seekerja naslednjih 10 minut (ali naslednja 3 križišča) ne smeta zaviti levo.',
    cost: 35,
    weight: 4,
  },
  {
    id: 'curse_double_q',
    title: 'Dvojna cena vprašanja',
    type: 'CURSE',
    badge: 'CURSE · TAKTIKA',
    description: 'Naslednje vprašanje Seekerjev stane dvojno (Hider vleče 2x več kart).',
    cost: 40,
    weight: 5,
  },
  {
    id: 'curse_ban_muni',
    title: 'Prepoved občine (20 min)',
    type: 'CURSE',
    badge: 'CURSE · CONA',
    description: 'Izberi eno občino (ne svoje!) – Seekerja vanjo ne smeta vstopiti naslednjih 20 minut.',
    cost: 50,
    weight: 3,
  },
  {
    id: 'curse_lock_muni',
    title: 'Karantena v občini (15 min)',
    type: 'CURSE',
    badge: 'CURSE · CONA',
    description: 'Seekerja ne smeta zapustiti občine, v kateri sta trenutno, naslednjih 15 minut.',
    cost: 55,
    weight: 3,
  },
  {
    id: 'curse_no_hw_temp',
    title: 'Prepoved AC/HC (20 min)',
    type: 'CURSE',
    badge: 'CURSE · PROMET',
    description: 'Seekerja naslednjih 20 minut ne smeta voziti po avtocesti ali hitri cesti.',
    cost: 50,
    weight: 3,
  },
  {
    id: 'curse_no_hw_perm',
    title: 'Trajna prepoved AC/HC',
    type: 'CURSE',
    badge: 'LEGENDARNI CURSE',
    description: 'Seekerja do konca igre sploh ne smeta več uporabljati avtocest in hitrih cest!',
    cost: 85,
    weight: 1,
    maxCopiesInDeck: 1,
  },

  // =========================================================================
  // 4. CURSI – TERENSKI IZZIVI (pogoj pred naslednjim vprašanjem)
  // =========================================================================
  {
    id: 'curse_color_car',
    title: 'Barvni lov',
    type: 'CURSE',
    badge: 'CURSE · OPAŽANJE',
    description: 'Pred naslednjim vprašanjem morata Seekerja slikati avto ali predmet barve, ki jo določi Hider (npr. rumena, vijolična, oranžna).',
    cost: 25,
    weight: 5,
  },
  {
    id: 'curse_tractor',
    title: 'Lov na traktor',
    type: 'CURSE',
    badge: 'CURSE · OPAŽANJE',
    description: 'Seekerja ne smeta zastaviti novega vprašanja, dokler ne slikata traktorja.',
    cost: 25,
    weight: 5,
  },
  {
    id: 'curse_transit',
    title: 'Javni prevoz',
    type: 'CURSE',
    badge: 'CURSE · OPAŽANJE',
    description: 'Pred naslednjim vprašanjem morata slikati avtobus, vlak ali postajališče javnega prevoza.',
    cost: 25,
    weight: 4,
  },
  {
    id: 'curse_sports_hoop',
    title: 'Koš ali gol',
    type: 'CURSE',
    badge: 'CURSE · OPAŽANJE',
    description: 'Pred naslednjim vprašanjem morata slikati košarkarski koš ali nogometni gol.',
    cost: 25,
    weight: 4,
  },
  {
    id: 'curse_same_animal',
    title: 'Žival iste vrste',
    type: 'CURSE',
    badge: 'CURSE · OPAŽANJE',
    description: 'Hider pošlje sliko živali (pes, mačka, krava, konj, ptič ...). Seekerja morata slikati žival iste vrste.',
    cost: 30,
    weight: 4,
  },
  {
    id: 'curse_town_sign',
    title: 'Krajevna tabla (1 / 2 / 3 besede)',
    type: 'CURSE',
    badge: 'CURSE · LOKACIJA',
    description: 'Hider določi število besed (1, 2 ali 3). Seekerja morata pred naslednjim vprašanjem slikati krajevno tablo s toliko besedami.',
    cost: 35,
    weight: 4,
  },
  {
    id: 'curse_cemetery',
    title: 'Obisk pokopališča',
    type: 'CURSE',
    badge: 'CURSE · LOKACIJA',
    description: 'Pred naslednjim vprašanjem morata Seekerja priti do najbližjega pokopališča in slikati vhod.',
    cost: 35,
    weight: 3,
  },
  {
    id: 'curse_school',
    title: 'Vrtec ali podružnična OŠ',
    type: 'CURSE',
    badge: 'CURSE · LOKACIJA',
    description: 'Pred naslednjim vprašanjem morata Seekerja priti do vrtca ali podružnične osnovne šole.',
    cost: 35,
    weight: 3,
  },
  {
    id: 'curse_detour_shop',
    title: 'Obvoz: Pekarna / Trgovina',
    type: 'CURSE',
    badge: 'CURSE · OBVOZ',
    description: 'Pred naslednjim vprašanjem morata kupiti pijačo ali pecivo v pekarni/trgovini (če v 15 min nobena ni odprta, curse poteče).',
    cost: 40,
    weight: 4,
  },
  {
    id: 'curse_city_muni',
    title: 'V mestno občino',
    type: 'CURSE',
    badge: 'CURSE · LOKACIJA',
    description: 'Pred naslednjim vprašanjem morata Seekerja vstopiti na območje katerekoli mestne občine.',
    cost: 45,
    weight: 2,
  },
  {
    id: 'curse_hangman',
    title: 'Vislice',
    type: 'CURSE',
    badge: 'CURSE · MINI IGRA',
    description: 'Hiderja izbereta slovensko besedo (6–9 črk). Seekerja morata uganiti besedo v vislicah, preden vprašata naprej.',
    cost: 30,
    weight: 4,
  },
  {
    id: 'curse_wordle',
    title: 'Krillion / Wordle izziv',
    type: 'CURSE',
    badge: 'CURSE · MINI IGRA',
    description: 'Oba Seekerja morata rešiti dnevni Krillion ali Wordle v največ 4 poskusih (če ne uspe, čakata 5 min).',
    cost: 35,
    weight: 3,
  },
  {
    id: 'curse_stone_skip',
    title: 'Žabica (vsaj 3 odboji)',
    type: 'CURSE',
    badge: 'CURSE · SPRETNOST',
    description: 'Pred naslednjim vprašanjem morata posneti kamenček, ki na vodi naredi vsaj 3 odboje.',
    cost: 40,
    weight: 3,
  },
  {
    id: 'curse_bird_video',
    title: 'Ptičji paparaco',
    type: 'CURSE',
    badge: 'CURSE · OPAŽANJE',
    description: 'Hiderja posnameta ptico (do 15 s). Seekerja morata posneti ptico vsaj tako dolgo kot Hiderja.',
    cost: 35,
    weight: 4,
  },
  {
    id: 'curse_poem',
    title: 'Pesem na pamet',
    type: 'CURSE',
    badge: 'CURSE · SPOMIN',
    description: 'Hiderja pošljeta 1–2 kitici slovenske pesmi. Seekerja jo morata zdeklamirati na video brez branja.',
    cost: 35,
    weight: 3,
  },
  {
    id: 'curse_third_member',
    title: 'Tretji član ekipe',
    type: 'CURSE',
    badge: 'CURSE · SOCIALNO',
    description: 'Prepričajta mimoidočega, da vaju fotografira ali v kamero reče: "Pozdravljeni Hiderji!"',
    cost: 40,
    weight: 3,
  },
  {
    id: 'curse_spp_stamp',
    title: 'Žig Slovenske planinske poti',
    type: 'CURSE',
    badge: 'LEGENDARNI CURSE',
    description: 'Seekerja morata pred naslednjim vprašanjem pridobiti žig SPP ali vpisne knjige na planinski točki!',
    cost: 65,
    weight: 1,
    maxCopiesInDeck: 1,
  },
];

/**
 * KUPČEK IZZIVOV ZA HIDERJA (prinašajo točke za aktivacijo kart)
 * Tukaj lahko poljubno dodajaš nove izzive in prilagajaš točke.
 */
export const CHALLENGE_POOL: HiderChallengeDefinition[] = [
  // LAHKI (15–20 točk)
  {
    id: 'ch_nyt_mini',
    title: 'NYT Mini / Connections',
    difficulty: 'EASY',
    points: 15,
    description: 'Skupaj rešita dnevni NYT Mini Crossword ali NYT Connections brez pomoči interneta.',
    weight: 6,
  },
  {
    id: 'ch_plank_90',
    title: 'Deska (Plank) 90 s',
    difficulty: 'EASY',
    points: 15,
    description: 'Oba Hiderja hkrati držita plank vsaj 90 sekund.',
    weight: 5,
  },
  {
    id: 'ch_silence_5',
    title: 'Popolna tišina (5 min)',
    difficulty: 'EASY',
    points: 15,
    description: '5 minut popolne tišine brez pogovora, šepetanja ali tipkanja po telefonu.',
    weight: 5,
  },
  {
    id: 'ch_balance',
    title: 'Ravnotežje z zaprtimi očmi',
    difficulty: 'EASY',
    points: 20,
    description: 'Stoj na eni nogi z zaprtimi očmi polnih 45 sekund brez dotika tal ali opore.',
    weight: 5,
  },
  {
    id: 'ch_map_sketch',
    title: 'Skica hiding zone',
    difficulty: 'EASY',
    points: 20,
    description: 'Nariši natančen zemljevid svoje hiding zone (središče, ceste, poti in ključne stavbe).',
    weight: 5,
  },
  {
    id: 'ch_bird_clip',
    title: 'Posnetek ptice (8 s)',
    difficulty: 'EASY',
    points: 20,
    description: 'Posnemi vsaj 8-sekundni jasen video ptice v bližini (odlično tudi za curse!).',
    weight: 4,
  },

  // SREDNJI (25–35 točk)
  {
    id: 'ch_100_squats',
    title: '100 počepov',
    difficulty: 'MEDIUM',
    points: 30,
    description: 'Skupaj (npr. 50 + 50) ali vsak posebej naredita 100 pravilnih počepov v največ 5 minutah.',
    weight: 6,
  },
  {
    id: 'ch_nyt_crossword',
    title: 'NYT Crossword / Krillion',
    difficulty: 'MEDIUM',
    points: 30,
    description: 'Skupaj rešita dnevni NYT Crossword ali zmagata v Krillionu / Wordlu v največ 4 poskusih.',
    weight: 6,
  },
  {
    id: 'ch_50_pushups',
    title: '50 sklec',
    difficulty: 'MEDIUM',
    points: 30,
    description: 'Skupaj naredita 50 pravilnih sklec v največ 4 minutah.',
    weight: 5,
  },
  {
    id: 'ch_geo_20',
    title: '20 občin iz spomina',
    difficulty: 'MEDIUM',
    points: 25,
    description: 'Brez googlanja v 3 minutah izmenično naštejta 20 slovenskih občin na črko S ali M.',
    weight: 5,
  },
  {
    id: 'ch_blind_guess',
    title: 'Slep opis okolice',
    difficulty: 'MEDIUM',
    points: 25,
    description: 'Eden opiše 6 predmetov v vidnem polju brez omembe imena, drugi jih mora uganiti v 60 s.',
    weight: 4,
  },
  {
    id: 'ch_botany_5',
    title: 'Botanični popis (5 vrst)',
    difficulty: 'MEDIUM',
    points: 25,
    description: 'Znotraj hiding zone poišči in fotografiraj 5 različnih vrst listov ali cvetov.',
    weight: 4,
  },
  {
    id: 'ch_stone_skip',
    title: 'Žabica v coni',
    difficulty: 'MEDIUM',
    points: 30,
    description: 'Če je v hiding zoni voda, posnemi kamenček z vsaj 3 odboji.',
    weight: 3,
  },

  // TEŽKI / TVEGANI (45–55 točk)
  {
    id: 'ch_perimeter_patrol',
    title: 'Patrulja po robu cone (4 točke)',
    difficulty: 'HARD',
    points: 50,
    description: 'Pojdi do zunanjega roba svoje hiding zone na vsaj 4 različnih straneh neba in naredi selfie na vsaki točki.',
    weight: 5,
  },
  {
    id: 'ch_public_statue',
    title: 'Kip na javnem mestu (8 min)',
    difficulty: 'HARD',
    points: 45,
    description: '8 minut ostani popolnoma pri miru v naravni pozi na javnem mestu znotraj cone.',
    weight: 4,
  },
  {
    id: 'ch_stay_10m',
    title: 'Omejen radij 10 m (20 min)',
    difficulty: 'HARD',
    points: 45,
    description: 'Naslednjih 20 minut se ne smeta premakniti za več kot 10 metrov od trenutne točke.',
    weight: 4,
  },
  {
    id: 'ch_alphabet_12',
    title: 'Abecedni lov (12 črk)',
    difficulty: 'HARD',
    points: 55,
    description: 'Znotraj cone fotografiraj predmete ali napise, ki se začnejo na vsaj 12 različnih črk abecede.',
    weight: 3,
  },
];
