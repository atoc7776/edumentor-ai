import type { GradeLevel, SubjectId, UiLanguage } from './types';

export const MOLDOVA_CURRICULUM_ID = 'moldova_mec' as const;

export const MOLDOVA_CURRICULUM_LABEL: Record<UiLanguage, string> = {
  ru: 'Молдова — Национальный куррикулум (MEC)',
  ro: 'Moldova — Curriculumul Național (MEC)',
};

export const MOLDOVA_CURRICULUM_SHORT: Record<UiLanguage, string> = {
  ru: 'Куррикулум Молдовы (MEC)',
  ro: 'Curriculum MEC (Moldova)',
};

export function getLanguageBadgeLabel(lang: UiLanguage): string {
  return lang === 'ro' ? 'RO' : 'RU';
}

export function getLanguageFullLabel(lang: UiLanguage, uiLang: UiLanguage): string {
  if (uiLang === 'ro') {
    return lang === 'ro' ? 'Română (RO)' : 'Rusă (RU)';
  }
  return lang === 'ro' ? 'Румынский (RO)' : 'Русский (RU)';
}

interface BilingualTopic {
  ru: string;
  ro: string;
}

const TOPICS_BY_SUBJECT_AND_BAND: Record<
  string,
  {
    low: BilingualTopic[]; // 5–6 grades
    mid: BilingualTopic[]; // 7–9 grades
    high: BilingualTopic[]; // 10–12 grades
  }
> = {
  istorie: {
    low: [
      { ru: 'Древняя Греция и демократия в Афинах', ro: 'Grecia Antică și democrația ateniană' },
      { ru: 'Древний Рим: Республика и Империя', ro: 'Roma Antică: Republica și Imperiul' },
      { ru: 'Гето-даки и романизация', ro: 'Geto-dacii și procesul de romanizare' },
      { ru: 'Великие географические открытия', ro: 'Marile descoperiri geografice' },
      { ru: 'Гуманизм и Возрождение', ro: 'Umanismul și Renașterea' },
    ],
    mid: [
      { ru: 'Штефан чел Маре и защита Молдовы', ro: 'Ștefan cel Mare și apărarea Moldovei' },
      { ru: 'Промышленная революция XVIII–XIX вв.', ro: 'Revoluția industrială în sec. XVIII–XIX' },
      { ru: 'Объединение княжеств (1859)', ro: 'Unirea Principatelor (1859)' },
      { ru: 'Первая мировая война и 1918 год', ro: 'Primul Război Mondial și anul 1918' },
      { ru: 'Вторая мировая война', ro: 'Al Doilea Război Mondial' },
    ],
    high: [
      { ru: 'Молдавское княжество в системе международных отношений', ro: 'Țara Moldovei în relațiile internaționale' },
      { ru: 'Холодная война и биполярный мир', ro: 'Războiul Rece și lumea bipolară' },
      { ru: 'Распад СССР и независимость Республики Молдова', ro: 'Destrămarea URSS și independența Republicii Moldova' },
      { ru: 'Европейская интеграция после 1991 года', ro: 'Integrarea europeană după anul 1991' },
      { ru: 'Демократия и права человека в XX–XXI вв.', ro: 'Democrația și drepturile omului în sec. XX–XXI' },
    ],
  },
  limba_romana: {
    low: [
      { ru: 'Синонимы, антонимы и омонимы', ro: 'Sinonime, antonime și omonime' },
      { ru: 'Существительное и прилагательное', ro: 'Substantivul și adjectivul' },
      { ru: 'Глагол: времена изъявительного наклонения', ro: 'Verbul: timpurile modului indicativ' },
      { ru: 'Главная мысль и план текста', ro: 'Ideea principală și planul textului' },
      { ru: 'Эпитет и сравнение', ro: 'Epitetul și comparația' },
    ],
    mid: [
      { ru: 'Стилистические фигуры: метафора и олицетворение', ro: 'Figuri de stil: metafora și personificarea' },
      { ru: 'Главные и второстепенные члены предложения', ro: 'Părțile principale și secundare de propoziție' },
      { ru: 'Сложносочинённое и сложноподчинённое предложение', ro: 'Fraza: coordonarea și subordonarea' },
      { ru: 'Литературный портрет и характеристика героя', ro: 'Caracterizarea personajului literar' },
      { ru: 'Эссе-рассуждение по тексту', ro: 'Eseul argumentativ pe baza textului' },
    ],
    high: [
      { ru: 'Функциональные стили румынского языка', ro: 'Stilurile funcționale ale limbii române' },
      { ru: 'Творчество Михая Эминеску', ro: 'Creația lui Mihai Eminescu' },
      { ru: 'Ион Крянгэ и народный колорит', ro: 'Ion Creangă și universul popular' },
      { ru: 'Анализ поэтического текста', ro: 'Analiza textului poetic' },
      { ru: 'Структура аргументативного эссе (BAC)', ro: 'Structura eseului argumentativ (BAC)' },
    ],
  },
  matematica: {
    low: [
      { ru: 'Обыкновенные и десятичные дроби', ro: 'Fracții ordinare și zecimale' },
      { ru: 'Проценты и пропорции', ro: 'Procente și proporții' },
      { ru: 'Целые числа и действия с ними', ro: 'Numere întregi și operații' },
      { ru: 'Периметр и площадь треугольника и прямоугольника', ro: 'Perimetrul și aria triunghiului și dreptunghiului' },
      { ru: 'Углы и параллельные прямые', ro: 'Unghiuri și drepte paralele' },
    ],
    mid: [
      { ru: 'Формулы сокращённого умножения', ro: 'Formule de calcul prescurtat' },
      { ru: 'Линейные уравнения и неравенства', ro: 'Ecuații și inecuații de gradul I' },
      { ru: 'Теорема Пифагора', ro: 'Teorema lui Pitagora' },
      { ru: 'Квадратные уравнения', ro: 'Ecuații de gradul al II-lea' },
      { ru: 'Подобие треугольников и синус/косинус', ro: 'Asemănarea triunghiurilor și raporturi trigonometrice' },
    ],
    high: [
      { ru: 'Показательная и логарифмическая функции', ro: 'Funcția exponențială și logaritmică' },
      { ru: 'Тригонометрические уравнения', ro: 'Ecuații trigonometrice' },
      { ru: 'Производная и исследование функций', ro: 'Derivata și studiul funcțiilor' },
      { ru: 'Определённый интеграл и площади', ro: 'Integrala definită și calculul ariilor' },
      { ru: 'Элементы комбинаторики и вероятностей', ro: 'Elemente de combinatorică și probabilități' },
    ],
  },
  biologia: {
    low: [
      { ru: 'Строение растительной и животной клетки', ro: 'Structura celulei vegetale și animale' },
      { ru: 'Фотосинтез и дыхание растений', ro: 'Fotosinteza și respirația plantelor' },
      { ru: 'Пищевые цепи и экосистемы', ro: 'Lanțurile trofice și ecosistemele' },
      { ru: 'Здоровое питание и обмен веществ', ro: 'Alimentația sănătoasă și metabolismul' },
      { ru: 'Группы позвоночных животных', ro: 'Grupele de animale vertebrate' },
    ],
    mid: [
      { ru: 'Пищеварительная система человека', ro: 'Sistemul digestiv la om' },
      { ru: 'Кровеносная и дыхательная системы', ro: 'Sistemele circulator și respirator' },
      { ru: 'Нервная система и органы чувств', ro: 'Sistemul nervos și organele de simț' },
      { ru: 'Митоз и мейоз', ro: 'Mitoza și meioza' },
      { ru: 'Охрана биоразнообразия Молдовы', ro: 'Protecția biodiversității din Moldova' },
    ],
    high: [
      { ru: 'Строение ДНК и синтез белка', ro: 'Structura ADN-ului și sinteza proteinelor' },
      { ru: 'Законы Менделя и наследование признаков', ro: 'Legile lui Mendel și ereditatea' },
      { ru: 'Иммунитет и профилактика заболеваний', ro: 'Imunitatea și profilaxia bolilor' },
      { ru: 'Эволюция и естественный отбор', ro: 'Evoluția și selecția naturală' },
      { ru: 'Глобальные экологические проблемы', ro: 'Problemele ecologice globale' },
    ],
  },
  geografia: {
    low: [
      { ru: 'Форма Земли, глобус и масштаб карты', ro: 'Forma Pământului, globul și scara hărții' },
      { ru: 'Оболочки Земли: атмосфера, гидросфера, литосфера', ro: 'Învelișurile Pământului: atmosfera, hidrosfera, litosfera' },
      { ru: 'Материки и океаны', ro: 'Continentele și oceanele' },
      { ru: 'Погода, климат и осадки', ro: 'Vremea, clima și precipitațiile' },
    ],
    mid: [
      { ru: 'Рельеф и воды Европы', ro: 'Relieful și apele Europei' },
      { ru: 'Географическое положение Республики Молдова', ro: 'Poziția geografică a Republicii Moldova' },
      { ru: 'Реки Днестр и Прут', ro: 'Fluviul Nistru și râul Prut' },
      { ru: 'Почвы, флора и фауна Молдовы', ro: 'Solurile, flora și fauna Republicii Moldova' },
    ],
    high: [
      { ru: 'Население и урбанизация мира', ro: 'Populația și urbanizarea mondială' },
      { ru: 'Природные ресурсы и устойчивое развитие', ro: 'Resursele naturale și dezvoltarea durabilă' },
      { ru: 'Экономика Республики Молдова', ro: 'Economia Republicii Moldova' },
      { ru: 'Географическая среда и изменение климата', ro: 'Mediul geografic și schimbările climatice' },
    ],
  },
  fizica: {
    low: [
      { ru: 'Движение, скорость и путь', ro: 'Mișcarea, viteza și distanța' },
      { ru: 'Масса и плотность вещества', ro: 'Masa și densitatea substanțelor' },
      { ru: 'Силы в природе: тяжесть, трение, упругость', ro: 'Forțe în natură: greutatea, frecarea, elasticitatea' },
      { ru: 'Давление и закон Паскаля', ro: 'Presiunea și legea lui Pascal' },
    ],
    mid: [
      { ru: 'Работа, мощность и энергия', ro: 'Lucrul mecanic, puterea și energia' },
      { ru: 'Закон Ома для участка цепи', ro: 'Legea lui Ohm pentru o porțiune de circuit' },
      { ru: 'Тепловые явления и количество теплоты', ro: 'Fenomene termice și cantitatea de căldură' },
      { ru: 'Отражение и преломление света', ro: 'Reflexia și refracția luminii' },
    ],
    high: [
      { ru: 'Законы Ньютона и импульс', ro: 'Legile lui Newton și impulsul' },
      { ru: 'Электромагнитная индукция', ro: 'Inducția electromagnetică' },
      { ru: 'Колебания и механические волны', ro: 'Oscilații și unde mecanice' },
      { ru: 'Основы атомной и ядерной физики', ro: 'Elemente de fizică atomică și nucleară' },
    ],
  },
  chimia: {
    low: [
      { ru: 'Чистые вещества и смеси', ro: 'Substanțe pure și amestecuri' },
      { ru: 'Физические и химические явления', ro: 'Fenomene fizice și chimice' },
      { ru: 'Атом, молекула и химический элемент', ro: 'Atomul, molecula și elementul chimic' },
    ],
    mid: [
      { ru: 'Периодическая таблица Д. И. Менделеева', ro: 'Tabelul periodic al elementelor' },
      { ru: 'Оксиды, кислоты, основания и соли', ro: 'Oxizi, acizi, baze și săruri' },
      { ru: 'Типы химических реакций и моль', ro: 'Tipuri de reacții chimice și molul' },
      { ru: 'Растворы и массовая доля', ro: 'Soluții și concentrația procentuală' },
    ],
    high: [
      { ru: 'Углеводороды: алканы, алкены, алкины', ro: 'Hidrocarburi: alcani, alchene, alchine' },
      { ru: 'Спирты и карбоновые кислоты', ro: 'Alcooli și acizi carboxilici' },
      { ru: 'Скорость реакции и химическое равновесие', ro: 'Viteza de reacție și echilibrul chimic' },
      { ru: 'Белки, жиры и углеводы', ro: 'Proteine, lipide și glucide' },
    ],
  },
  informatica: {
    low: [
      { ru: 'Информация и её представление', ro: 'Informația și reprezentarea ei' },
      { ru: 'Линейные алгоритмы и блок-схемы', ro: 'Algoritmi liniari și scheme logice' },
      { ru: 'Устройство компьютера и файлы', ro: 'Structura calculatorului și fișierele' },
    ],
    mid: [
      { ru: 'Условия (if/else) и циклы (for/while)', ro: 'Structuri alternative și repetitive' },
      { ru: 'Одномерные массивы и обработка списков', ro: 'Tablouri unidimensionale' },
      { ru: 'Цифровая безопасность и работа с таблицами', ro: 'Siguranța digitală și calcul tabelar' },
    ],
    high: [
      { ru: 'Рекурсия и алгоритмы сортировки', ro: 'Recursivitate și algoritmi de sortare' },
      { ru: 'Реляционные базы данных и SQL', ro: 'Baze de date relaționale și SQL' },
      { ru: 'Графы и базовые алгоритмы обхода', ro: 'Grafuri și algoritmi de parcurgere' },
    ],
  },
  limba_engleza: {
    low: [
      { ru: 'Present Simple vs. Present Continuous', ro: 'Present Simple vs. Present Continuous' },
      { ru: 'Past Simple: правильные и неправильные глаголы', ro: 'Past Simple: verbe regulate și neregulate' },
      { ru: 'Модальные глаголы can, must, should', ro: 'Verbele modale can, must, should' },
    ],
    mid: [
      { ru: 'Present Perfect vs. Past Simple', ro: 'Present Perfect vs. Past Simple' },
      { ru: 'Условные предложения (First & Second Conditional)', ro: 'Propoziții condiționale (Type 1 & 2)' },
      { ru: 'Пассивный залог (Passive Voice)', ro: 'Diateza pasivă (Passive Voice)' },
    ],
    high: [
      { ru: 'Косвенная речь (Reported Speech)', ro: 'Vorbirea indirectă (Reported Speech)' },
      { ru: 'Структура эссе-мнения (Opinion Essay)', ro: 'Structura eseului de opinie' },
      { ru: 'Сложные времена и словообразование (BAC)', ro: 'Timpuri verbale complexe și formarea cuvintelor' },
    ],
  },
  stiinte: {
    low: [
      { ru: 'Живая и неживая природа', ro: 'Natura vie și natura nevie' },
      { ru: 'Вода, воздух и почва', ro: 'Apa, aerul și solul' },
      { ru: 'Человек и здоровый образ жизни', ro: 'Omul și modul sănătos de viață' },
      { ru: 'Охрана окружающей среды в Молдове', ro: 'Protecția mediului în Moldova' },
    ],
    mid: [
      { ru: 'Взаимосвязь физических и биологических явлений', ro: 'Legătura dintre fenomenele fizice și biologice' },
      { ru: 'Круговорот воды и веществ в природе', ro: 'Circuitul apei și al substanțelor în natură' },
      { ru: 'Экосистемы и природный баланс', ro: 'Ecosistemele și echilibrul natural' },
    ],
    high: [
      { ru: 'Экологическая устойчивость и энергия', ro: 'Sustenabilitate ecologică și energie' },
      { ru: 'Изменение климата и биоразнообразие', ro: 'Schimbările climatice și biodiversitatea' },
      { ru: 'Научный метод и эксперимент', ro: 'Metoda științifică și experimentul' },
    ],
  },
};

export type AgeGroup = '1-4' | '5-8' | '9-12';

export function getAgeGroupForGrade(grade: number): AgeGroup {
  const safe = Math.max(1, Math.min(12, Math.round(Number(grade) || 6)));
  if (safe <= 4) return '1-4';
  if (safe <= 8) return '5-8';
  return '9-12';
}

export function getDefaultSubjectIdsForGrade(grade: number): SubjectId[] {
  const safe = Math.max(1, Math.min(12, Math.round(Number(grade) || 6)));
  if (safe <= 4) {
    return ['matematica', 'limba_rusa', 'limba_romana', 'stiinte'];
  }
  return ['matematica', 'istorie', 'limba_romana', 'biologia'];
}

export function getGradeAppropriateSubjectIds(grade: GradeLevel): SubjectId[] {
  if (grade <= 4) {
    return [
      'matematica',
      'limba_rusa',
      'limba_romana',
      'stiinte',
      'educatie_digitala',
      'educatie_plastica',
      'educatie_muzicala',
      'educatie_fizica',
      'limba_engleza',
    ];
  }
  if (grade <= 5) {
    return [
      'matematica',
      'istorie',
      'limba_romana',
      'limba_rusa',
      'stiinte',
      'biologia',
      'geografia',
      'educatie_digitala',
      'educatie_civica',
      'informatica',
      'limba_engleza',
      'limba_franceza',
      'educatie_plastica',
      'educatie_muzicala',
      'educatie_fizica',
    ];
  }
  if (grade === 6) {
    return [
      'matematica',
      'istorie',
      'limba_romana',
      'limba_rusa',
      'biologia',
      'geografia',
      'fizica',
      'educatie_civica',
      'informatica',
      'limba_engleza',
      'limba_franceza',
      'educatie_plastica',
      'educatie_muzicala',
      'educatie_fizica',
    ];
  }
  return [
    'matematica',
    'istorie',
    'limba_romana',
    'limba_rusa',
    'biologia',
    'geografia',
    'fizica',
    'chimia',
    'educatie_civica',
    'informatica',
    'limba_engleza',
    'limba_franceza',
    'educatie_fizica',
  ];
}

export function getCoreQuickSubjectIds(grade: GradeLevel): SubjectId[] {
  return getDefaultSubjectIdsForGrade(grade);
}

const PRIMARY_TOPICS_BY_SUBJECT: Record<string, BilingualTopic[]> = {
  matematica: [
    { ru: 'Сложение и вычитание в пределах 100', ro: 'Adunarea și scăderea în concentrul 0–100' },
    { ru: 'Таблица умножения и деления', ro: 'Tabla înmulțirii și a împărțirii' },
    { ru: 'Задачи в два действия', ro: 'Probleme cu două operații' },
    { ru: 'Периметр квадрата и прямоугольника', ro: 'Perimetrul pătratului și dreptunghiului' },
  ],
  limba_rusa: [
    { ru: 'Гласные и согласные звуки, слоги', ro: 'Sunete vocale și consoane, silabe' },
    { ru: 'Части речи: существительное, глагол, прилагательное', ro: 'Părțile de vorbire: substantiv, verb, adjectiv' },
    { ru: 'Безударные гласные в корне слова', ro: 'Vocale neaccentuate în rădăcina cuvântului' },
    { ru: 'Главная мысль текста и пересказ', ro: 'Ideea principală și povestirea textului' },
  ],
  limba_romana: [
    { ru: 'Звуки, буквы и слоги', ro: 'Sunetele, literele și silabele' },
    { ru: 'Предложение и знаки препинания', ro: 'Propoziția și semnele de punctuație' },
    { ru: 'Пересказ короткой сказки или рассказа', ro: 'Povestirea unui text scurt' },
    { ru: 'Слова с близким и противоположным значением', ro: 'Cuvinte cu sens asemănător și opus' },
  ],
  istorie: [
    { ru: 'Моя семья и родной край (Молдова)', ro: 'Familia mea și plaiul natal (Moldova)' },
    { ru: 'Как жили люди в старину', ro: 'Cum trăiau oamenii în trecut' },
    { ru: 'Штефан чел Маре — легенды и факты', ro: 'Ștefan cel Mare — legende și fapte' },
    { ru: 'Праздники и традиции нашего края', ro: 'Sărbători și tradiții din Moldova' },
  ],
  stiinte: [
    { ru: 'Времена года и изменения в природе', ro: 'Anotimpurile și schimbările din natură' },
    { ru: 'Части растения и как оно растёт', ro: 'Părțile plantei și cum crește' },
    { ru: 'Вода и воздух в природе', ro: 'Apa și aerul în natură' },
    { ru: 'Как беречь природу и здоровье', ro: 'Cum protejăm natura și sănătatea' },
  ],
  educatie_digitala: [
    { ru: 'Безопасные правила работы в интернете', ro: 'Reguli de siguranță pe internet' },
    { ru: 'Пошаговые действия и простые алгоритмы', ro: 'Pași ordonați și algoritmi simpli' },
    { ru: 'Устройства компьютера и папки с файлами', ro: 'Dispozitivele calculatorului și fișierele' },
  ],
  educatie_plastica: [
    { ru: 'Основные и составные цвета', ro: 'Culorile primare și binare' },
    { ru: 'Тёплые и холодные оттенки', ro: 'Culorile calde și reci' },
    { ru: 'Пейзаж, портрет и натюрморт', ro: 'Peisajul, portretul și natura statică' },
  ],
  educatie_muzicala: [
    { ru: 'Ритм, темп и динамика в музыке', ro: 'Ritmul, tempoul și dinamica în muzică' },
    { ru: 'Музыкальные инструменты и их звучание', ro: 'Instrumentele muzicale și timbrul lor' },
    { ru: 'Народные песни и традиции Молдовы', ro: 'Cântecele populare și tradițiile Moldovei' },
  ],
  educatie_fizica: [
    { ru: 'Разминка и правильная осанка', ro: 'Încălzirea și postura corectă' },
    { ru: 'Подвижные игры и правила честной игры', ro: 'Jocuri de mișcare și fair-play' },
  ],
  biologia: [
    { ru: 'Времена года и изменения в природе', ro: 'Anotimpurile și schimbările din natură' },
    { ru: 'Части растения: корень, стебель, лист, цветок', ro: 'Părțile plantei: rădăcină, tulpină, frunză, floare' },
    { ru: 'Домашние и дикие животные', ro: 'Animale domestice și sălbatice' },
    { ru: 'Как беречь природу и здоровье', ro: 'Cum protejăm natura și sănătatea' },
  ],
  geografia: [
    { ru: 'Стороны света: север, юг, восток, запад', ro: 'Punctele cardinale: nord, sud, est, vest' },
    { ru: 'Реки, леса и холмы Молдовы', ro: 'Râurile, pădurile și dealurile Moldovei' },
    { ru: 'Погода и наблюдения за природой', ro: 'Vremea și observarea naturii' },
  ],
  informatica: [
    { ru: 'Безопасность за компьютером и в интернете', ro: 'Siguranța la calculator și pe internet' },
    { ru: 'Пошаговые действия (простые алгоритмы)', ro: 'Pași ordonați (algoritmi simpli)' },
  ],
  limba_engleza: [
    { ru: 'Приветствие, семья и цвета', ro: 'Salutări, familie și culori' },
    { ru: 'Числа от 1 до 20 и школьные предметы', ro: 'Numerele 1–20 și obiectele școlare' },
    { ru: 'Животные и простые фразы I like / I have', ro: 'Animale și propoziții simple I like / I have' },
  ],
};

function getGradeBand(grade: GradeLevel): 'low' | 'mid' | 'high' {
  if (grade <= 6) return 'low';
  if (grade <= 9) return 'mid';
  return 'high';
}

export function getSuggestedTopicsForSubject(
  subjectId: SubjectId,
  grade: GradeLevel,
  lang: UiLanguage,
): string[] {
  if (grade <= 4) {
    const primary = PRIMARY_TOPICS_BY_SUBJECT[subjectId];
    if (primary) {
      return primary.map((item) => item[lang]);
    }
    return lang === 'ro'
      ? ['Ideile principale ale lecției', 'Cuvinte noi și explicații simple', 'Exemple din viața de zi cu zi']
      : ['Главные идеи урока', 'Новые слова простыми словами', 'Примеры из повседневной жизни'];
  }
  const band = getGradeBand(grade);
  const entry = TOPICS_BY_SUBJECT_AND_BAND[subjectId];
  if (entry) {
    return entry[band].map((item) => item[lang]);
  }
  return lang === 'ro'
    ? ['Noțiuni de bază din temă', 'Termeni și definiții principale', 'Exemple și aplicații practice']
    : ['Основные понятия темы', 'Главные термины и определения', 'Примеры и практическое применение'];
}
