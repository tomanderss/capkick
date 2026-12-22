// i18n.js — alle sichtbaren Texte. Neue Sprache = neuer Block mit denselben Schlüsseln.
export const TEXT = {
  de: {
    bot: 'Gegen Bot', duo: 'Zu zweit', duoSub: 'An einem Gerät', botSub: 'Drei Stufen',
    howto: 'Anleitung', settings: 'Einstellungen', back: 'Zurück', close: 'Schließen', start: 'Anstoß',
    you: 'Du', opponent: 'Bot', below: 'Unten', above: 'Oben',
    level: 'Stufe', easy: 'Leicht', medium: 'Mittel', hard: 'Schwer',
    rule: 'Sieg', g1: '1 Tor', g2: '2 Tore', g3: '3 Tore', t3: '3 Min.',
    turnTime: 'Zeit pro Zug', noLimit: 'Ohne', formation: 'Formation', team: 'Team', prev: 'Vorheriges', next: 'Nächstes',
    crown: 'Krone', lemon: 'Limone', bolt: 'Blitz', anchor: 'Anker', comet: 'Komet', pine: 'Tanne', rocket: 'Rakete', moon: 'Mond',
    yourTurn: 'Du bist dran', botTurn: 'Bot zielt', theirTurn: 'Am Zug', wait: '',
    goal: 'Tor!', ownGoal: 'Eigentor!', timeout: 'Zeit abgelaufen', lastShot: 'Letzter Schuss', golden: 'Nächstes Tor gewinnt',
    pause: 'Pause', resume: 'Weiter', restart: 'Neu starten', quit: 'Zum Menü',
    won: 'Gewonnen!', lost: 'Verloren', wins: '{team} gewinnt', again: 'Nochmal', shots: 'Schüsse',
    sound: 'Ton', haptics: 'Vibration', language: 'Sprache', on: 'An', off: 'Aus',
    how1: 'Setz den Finger auf einen deiner Korken, zieh zurück und lass los. Je weiter du ziehst, desto härter der Schuss.',
    how2: 'Pro Zug ein Schuss. Danach ist der Gegner dran, sobald alles liegt.',
    how3: 'Zum Abbrechen den Finger zurück auf den Korken schieben.',
    how4: 'Der Ball muss ganz über die Linie. Wer das Tor kassiert, stößt an.',
    how5: 'Bei „3 Min.“ läuft die Uhr nur beim Zielen. Steht es am Ende gleich, gewinnt das nächste Tor.',
    rotate: 'Capkick spielt man im Hochformat.',
  },
  en: {
    bot: 'Play the bot', duo: 'Two players', duoSub: 'On one device', botSub: 'Three levels',
    howto: 'How to play', settings: 'Settings', back: 'Back', close: 'Close', start: 'Kick off',
    you: 'You', opponent: 'Bot', below: 'Bottom', above: 'Top',
    level: 'Level', easy: 'Easy', medium: 'Medium', hard: 'Hard',
    rule: 'Win at', g1: '1 goal', g2: '2 goals', g3: '3 goals', t3: '3 min',
    turnTime: 'Time per turn', noLimit: 'None', formation: 'Formation', team: 'Team', prev: 'Previous', next: 'Next',
    crown: 'Crown', lemon: 'Lemon', bolt: 'Bolt', anchor: 'Anchor', comet: 'Comet', pine: 'Pine', rocket: 'Rocket', moon: 'Moon',
    yourTurn: 'Your turn', botTurn: 'Bot is aiming', theirTurn: 'To play', wait: '',
    goal: 'Goal!', ownGoal: 'Own goal!', timeout: 'Out of time', lastShot: 'Last shot', golden: 'Next goal wins',
    pause: 'Paused', resume: 'Resume', restart: 'Restart', quit: 'Main menu',
    won: 'You win!', lost: 'You lose', wins: '{team} wins', again: 'Play again', shots: 'Shots',
    sound: 'Sound', haptics: 'Vibration', language: 'Language', on: 'On', off: 'Off',
    how1: 'Put your finger on one of your caps, pull back and let go. The further you pull, the harder the shot.',
    how2: 'One shot per turn. Your opponent plays once everything has stopped.',
    how3: 'To cancel, slide your finger back onto the cap.',
    how4: 'The whole ball has to cross the line. Whoever concedes kicks off.',
    how5: 'In “3 min” the clock only runs while aiming. If it ends level, the next goal wins.',
    rotate: 'Capkick is played upright.',
  },
};
let lang = 'de';
export function setLang(l) { lang = TEXT[l] ? l : (typeof navigator !== 'undefined' && !/^de/i.test(navigator.language || '') ? 'en' : 'de'); return lang; }
export const getLang = () => lang;
export const t = (key, vars) => (TEXT[lang][key] ?? TEXT.de[key] ?? key).replace(/\{(\w+)\}/g, (_, k) => vars?.[k] ?? '');
