// Definities van slide-types en standaardwaarden, gedeeld door server en client.
export const SLIDE_TYPES = ['welcome', 'multiple_choice', 'wordcloud', 'open', 'scale', 'content'];
export const QUESTION_TYPES = ['multiple_choice', 'wordcloud', 'open', 'scale'];
export const isQuestion = (type) => QUESTION_TYPES.includes(type);

export const REACTIONS = ['👍', '❤️', '😂', '👏', '🎉', '🤔'];

export const LIMITS = {
  title: 200,
  description: 500,
  optionLabel: 120,
  options: 12,
  statements: 8,
  word: 30,
  openText: 500,
  participantName: 40,
};

export const rid = () => Math.random().toString(36).slice(2, 10);

const common = () => ({
  title: '',
  description: '',
  image: null, // { url, layout: 'right' | 'left' | 'background' | 'top' }
  timer: 0, // seconden, 0 = geen timer
  timerAutoStart: true,
  resultsMode: 'live', // 'live' | 'after_timer' | 'manual'
  allowChange: false,
  showResultsOnPhones: false,
  notes: '',
});

export function defaultSlideData(type, lang = 'en') {
  const nl = lang !== 'en';
  switch (type) {
    case 'welcome':
      return { ...common(), title: nl ? 'Welkom!' : 'Welcome!', description: nl ? 'Pak je telefoon en doe mee' : 'Grab your phone and join in', showQr: true };
    case 'multiple_choice':
      return {
        ...common(),
        title: '',
        options: [
          { id: rid(), label: '' },
          { id: rid(), label: '' },
          { id: rid(), label: '' },
        ],
        chart: 'bars', // 'bars' | 'columns' | 'donut' | 'pie'
        multiple: false,
        maxChoices: 2,
        showPercent: true,
        correct: [],
      };
    case 'wordcloud':
      return { ...common(), maxWords: 1, maxLength: 25 };
    case 'open':
      // askName: 'off' | 'optional' | 'required' — deelnemers kunnen hun naam bij het antwoord zetten
      return { ...common(), maxLength: 280, moderation: true, display: 'cards', resultsMode: 'manual', askName: 'off', showNames: true };
    case 'scale':
      return {
        ...common(),
        statements: [{ id: rid(), label: '' }, { id: rid(), label: '' }],
        min: 1, max: 5,
        minLabel: nl ? 'Helemaal oneens' : 'Strongly disagree',
        maxLabel: nl ? 'Helemaal eens' : 'Strongly agree',
      };
    case 'content':
      return { ...common(), layout: 'center' }; // 'center' | 'left' | 'quote' | 'bignumber'
    default:
      throw new Error('Onbekend slide-type');
  }
}
