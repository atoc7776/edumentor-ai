export type StudentGender = 'male' | 'female' | 'unspecified';

export const STUDENT_GENDERS: readonly StudentGender[] = [
  'male',
  'female',
  'unspecified',
] as const;

const FEMALE_NAMES = new Set<string>([
  // RU full & common diminutives
  'юля', 'юлия', 'юлечка', 'юленька',
  'мария', 'маша', 'маруся', 'машенька',
  'анна', 'аня', 'анечка', 'анюта',
  'анастасия', 'настя', 'настенька',
  'софия', 'софья', 'соня',
  'дарья', 'даша',
  'полина', 'поля',
  'екатерина', 'катя', 'катерина',
  'виктория', 'вика',
  'алиса', 'милана', 'ева', 'варвара', 'варя', 'вероника', 'ника',
  'алина', 'кристина', 'ольга', 'оля', 'елена', 'лена',
  'наталья', 'наталия', 'наташа', 'татьяна', 'таня', 'ирина', 'ира',
  'ксения', 'ксюша', 'александра', 'валерия', 'лера', 'диана',
  'камила', 'марина', 'светлана', 'света', 'оксана', 'людмила', 'люда',
  'надежда', 'надя', 'вера', 'любовь', 'люба', 'лиза', 'елизавета',
  'зоя', 'нина', 'лариса', 'раиса', 'инна', 'алла', 'галина', 'галя',
  'маргарита', 'рита', 'ульяна', 'яна', 'кира', 'таисия', 'тася',
  'арина', 'злата', 'стефания', 'мирослава', 'дарина', 'карина', 'эмилия',
  'амелия', 'олеся', 'снежана', 'ангелина', 'василиса', 'виолетта',
  'жанна', 'тамара', 'майя', 'нелли', 'лидия', 'лида', 'роза',
  'эвелина', 'элина', 'милена', 'элиза', 'рената', 'сабина',
  // RO / Latin spellings
  'iulia', 'julia', 'iuliana', 'maria', 'ana', 'anna', 'anastasia',
  'sofia', 'sophia', 'daria', 'polina', 'ecaterina', 'catarina', 'victoria',
  'alisa', 'milana', 'eva', 'varvara', 'veronica', 'alina', 'cristina',
  'christina', 'elena', 'olga', 'natalia', 'tatiana', 'irina', 'xenia',
  'alexandra', 'valeria', 'diana', 'camila', 'camelia', 'marina', 'svetlana',
  'oxana', 'ludmila', 'liudmila', 'nadejda', 'vera', 'elizabeta', 'eliza',
  'zoia', 'zoe', 'nina', 'larisa', 'raisa', 'ina', 'alla', 'galina',
  'margareta', 'uliana', 'iana', 'chira', 'arina', 'zlata', 'stefania',
  'ștefania', 'carina', 'karina', 'emilia', 'amelia', 'madalina', 'mădălina',
  'ilinca', 'adelina', 'ioana', 'andreea', 'mihaela', 'gabriela', 'daniela',
  'nicoleta', 'doina', 'corina', 'bianca', 'teodora', 'roxy', 'roxana',
  'raluca', 'simona', 'sorina', 'florentina', 'georgiana', 'larissa',
  'dumitrița', 'dumitrita', 'catalinа', 'cătălina', 'catalina', 'lavinia',
  'mira', 'milena', 'evelina', 'elina', 'renata', 'sabina', 'olivia',
  'sabrina', 'natalie', 'laura', 'claudia', 'monica', 'beatrice', 'letitia',
  'letiția', 'smaranda', 'ruth', 'mirela', 'mariana', 'viorica', 'liliana',
  'lidia', 'tamara', 'maia', 'maya', 'angelina', 'vasilisa', 'violeta',
]);

const MALE_NAMES = new Set<string>([
  // RU full & common diminutives
  'михаил', 'миша', 'михай',
  'иван', 'ваня', 'ион',
  'андрей', 'александр', 'дмитрий', 'дима', 'сергей', 'серёжа', 'сережа',
  'владимир', 'вова', 'володя', 'егор', 'денис', 'кирилл', 'тимофей', 'тима',
  'степан', 'стёпа', 'степа', 'богдан', 'глеб', 'владислав', 'влад',
  'игорь', 'олег', 'павел', 'паша', 'роман', 'рома', 'руслан', 'тимур',
  'ярослав', 'марк', 'лев', 'лёва', 'лева', 'антон', 'максим', 'макс',
  'артём', 'артем', 'тёма', 'тема', 'даниил', 'данила', 'данил', 'даня',
  'матвей', 'илья', 'никита', 'алексей', 'лёша', 'леша', 'николай', 'коля',
  'пётр', 'петр', 'петя', 'василий', 'вася', 'константин', 'костя',
  'арсений', 'сеня', 'георгий', 'гоша', 'григорий', 'гриша', 'виктор', 'витя',
  'евгений', 'анатолий', 'толя', 'борис', 'боря', 'вадим', 'валерий',
  'вячеслав', 'слава', 'глеб', 'гордей', 'демид', 'захар', 'иннокентий',
  'леонид', 'макар', 'мирон', 'назар', 'платон', 'родион', 'савелий',
  'савва', 'семён', 'семен', 'святослав', 'станислав', 'стас', 'тарас',
  'фёдор', 'федор', 'федя', 'филипп', 'юрий', 'юра', 'яков', 'яша',
  'давид', 'артур', 'эдуард', 'эдгар', 'альберт', 'герман', 'robert',
  'роберт', 'адам', 'лука', 'кузьма', 'фома', 'елисей', 'клим',
  // RO / Latin spellings
  'mihai', 'ion', 'ioan', 'andrei', 'alexandru', 'dumitru', 'dmitrii',
  'sergiu', 'serghei', 'vladimir', 'dan', 'daniel', 'david', 'matei',
  'luca', 'stefan', 'ștefan', 'gheorghe', 'vasile', 'nicolae', 'tudor',
  'petru', 'victor', 'cristian', 'florin', 'bogdan', 'marius', 'rares',
  'rareș', 'vlad', 'vladislav', 'gabriel', 'alin', 'darius', 'eduard',
  'edward', 'maxim', 'artem', 'artemii', 'denis', 'kirill', 'chiril',
  'ivan', 'oleg', 'igor', 'pavel', 'roman', 'ruslan', 'timur', 'maximilian',
  'marco', 'mark', 'marcu', 'leon', 'anton', 'ilias', 'ilie', 'nichita',
  'alexei', 'constantin', 'arsenie', 'grigore', 'anatol', 'anatolie',
  'boris', 'vadim', 'valeriu', 'veaceslav', 'eugen', 'eugeniu', 'catalin',
  'cătălin', 'cosmin', 'razvan', 'răzvan', 'ciprian', 'cornel', 'corneliu',
  'dorin', 'emil', 'emilian', 'fiodor', 'george', 'horia', 'iurie', 'lucian',
  'mihail', 'mircea', 'octavian', 'radu', 'sebastian', 'silviu', 'sorin',
  'teodor', 'tudor', 'valentin', 'viorel', 'adam', 'arthur', 'artur',
]);

function normalizeFirstNameToken(raw: string): string {
  const first = raw
    .trim()
    .split(/[\s-]+/)[0] ?? '';
  return first.toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-яăâîșțşţ]/gu, '');
}

function normalizeRoDiacritics(value: string): string {
  return value.replace(/ş/g, 'ș').replace(/ţ/g, 'ț');
}

export function normalizeStudentGender(value: unknown): StudentGender {
  if (value === 'male' || value === 'female' || value === 'unspecified') {
    return value;
  }
  return 'unspecified';
}

export function inferStudentGenderFromName(name: string): StudentGender {
  const token = normalizeRoDiacritics(normalizeFirstNameToken(name));
  if (!token || token.length < 2) return 'unspecified';
  if (FEMALE_NAMES.has(token)) return 'female';
  if (MALE_NAMES.has(token)) return 'male';
  // Check without RO diacritics as secondary lookup (e.g., "Stefania" vs "Ștefania")
  const ascii = token
    .replace(/ă|â/g, 'a')
    .replace(/î/g, 'i')
    .replace(/ș/g, 's')
    .replace(/ț/g, 't');
  if (FEMALE_NAMES.has(ascii)) return 'female';
  if (MALE_NAMES.has(ascii)) return 'male';
  return 'unspecified';
}

/**
 * Resolves effective gender for UI & AI prompts:
 * - If parent explicitly set male/female/unspecified, honor that choice.
 * - For legacy profiles where gender is missing (undefined/null), safely infer
 *   from first name so e.g. "Юля" doesn't fall back to masculine.
 */
export function resolveStudentGender(
  explicitGender: unknown,
  displayName?: string,
): StudentGender {
  if (explicitGender === 'male' || explicitGender === 'female' || explicitGender === 'unspecified') {
    return explicitGender;
  }
  return inferStudentGenderFromName(displayName ?? '');
}

export function getStudentGenderLabel(gender: StudentGender, lang: 'ru' | 'ro'): string {
  if (lang === 'ru') {
    if (gender === 'male') return 'Мальчик';
    if (gender === 'female') return 'Девочка';
    return 'Не указывать';
  }
  if (gender === 'male') return 'Băiat';
  if (gender === 'female') return 'Fată';
  return 'Nespecificat';
}
