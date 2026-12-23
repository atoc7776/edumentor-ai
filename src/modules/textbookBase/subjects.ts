import type { SubjectDefinition } from './types';

export const SUBJECTS: SubjectDefinition[] = [
  {
    id: 'istorie',
    grade: 6,
    titleRo: 'Istorie',
    shortTitleRo: 'Istorie',
    titleRu: 'История',
    descriptionRo: 'Clasa a VI-a · Structură pregătită pentru manualul și lecțiile tale.',
    descriptionRu: '6 класс · Активный предмет, готовый к подключению учебника и тем.',
    status: 'active',
    statusLabelRo: 'Activ',
    statusLabelRu: 'Активен',
  },
  {
    id: 'limba_romana',
    grade: 6,
    titleRo: 'Limba și literatura română',
    shortTitleRo: 'Română',
    titleRu: 'Румынский язык и литература',
    descriptionRo: 'Clasa a VI-a · Secțiunea este pregătită pentru conectarea bazei de manuale.',
    descriptionRu: '6 класс · Заглушка для последующего подключения базы учебников.',
    status: 'coming_soon',
    statusLabelRo: 'În curând / Pregătire',
    statusLabelRu: 'Скоро / Подготовка',
  },
];
