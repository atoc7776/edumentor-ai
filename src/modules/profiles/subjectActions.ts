import {
  addCustomSubject,
  findStandardSubjectByLabel,
  getSubjectById,
  listCustomSubjects,
  renameCustomSubject,
} from '@/src/modules/textbookBase';
import type { GradeLevel, SubjectId, UiLanguage } from '@/src/shared/types';
import { updateCloudStudentSubjects } from './cloudService';
import {
  getProfileActiveSubjectIds,
  listStudentProfiles,
  updateStudentProfileSubjects,
} from './service';
import type { CustomSubjectMeta, StudentProfile } from './types';

function collectOwnerCustomMeta(parentUid: string | null): CustomSubjectMeta[] {
  if (!parentUid || parentUid === 'local' || parentUid === 'demo') return [];
  return listCustomSubjects(parentUid).map((item) => ({
    id: item.id,
    titleRu: item.titleRu,
    titleRo: item.titleRo,
  }));
}

function getCurrentProfile(profileId: string): StudentProfile | null {
  return listStudentProfiles().find((item) => item.id === profileId) ?? null;
}

export interface SubjectMutationResult {
  nextIds: SubjectId[];
  nextCustom: CustomSubjectMeta[];
  targetSubjectId: SubjectId;
  profiles: StudentProfile[];
  alreadyExists?: boolean;
  blockedLast?: boolean;
}

export async function addStudentSubjectManual(params: {
  profileId: string;
  parentUid: string | null;
  syncCloud: boolean;
  grade: GradeLevel;
  uiLang: UiLanguage;
  rawInput?: string;
  explicitSubjectId?: SubjectId;
}): Promise<SubjectMutationResult | null> {
  const { profileId, parentUid, syncCloud, grade, uiLang } = params;
  const profile = getCurrentProfile(profileId);
  if (!profile) return null;

  const currentIds = getProfileActiveSubjectIds(profile);
  let targetId: SubjectId | null = params.explicitSubjectId ?? null;

  if (!targetId) {
    const trimmed = (params.rawInput ?? '').trim();
    if (!trimmed) return null;

    const matchedStandard = findStandardSubjectByLabel(trimmed);
    if (matchedStandard) {
      targetId = matchedStandard.id;
    } else if (parentUid && parentUid !== 'local' && parentUid !== 'demo') {
      const created = addCustomSubject(parentUid, {
        titleRu: uiLang === 'ru' ? trimmed : trimmed,
        titleRo: uiLang === 'ro' ? trimmed : trimmed,
      });
      if (!created) return null;
      targetId = created.id;
    } else {
      return null;
    }
  }

  const alreadyExists = currentIds.includes(targetId);
  const nextIds = alreadyExists ? currentIds : [...currentIds, targetId];
  const nextCustom = collectOwnerCustomMeta(parentUid);
  const profiles = updateStudentProfileSubjects(profileId, nextIds, nextCustom);

  if (!alreadyExists && syncCloud && parentUid && parentUid !== 'local' && parentUid !== 'demo') {
    await updateCloudStudentSubjects(parentUid, profileId, nextIds, nextCustom, grade).catch(() => {});
  }

  return {
    nextIds,
    nextCustom,
    targetSubjectId: targetId,
    profiles,
    alreadyExists,
  };
}

export async function renameStudentSubjectManual(params: {
  profileId: string;
  parentUid: string | null;
  syncCloud: boolean;
  grade: GradeLevel;
  uiLang: UiLanguage;
  subjectId: SubjectId;
  newTitle: string;
}): Promise<SubjectMutationResult | null> {
  const { profileId, parentUid, syncCloud, grade, subjectId } = params;
  const trimmed = params.newTitle.trim();
  if (!trimmed || !parentUid || parentUid === 'local' || parentUid === 'demo') return null;

  const profile = getCurrentProfile(profileId);
  if (!profile) return null;
  const currentIds = getProfileActiveSubjectIds(profile);
  const existing = getSubjectById(subjectId, parentUid);

  let targetId = subjectId;
  let nextIds = [...currentIds];

  if (existing?.isCustom) {
    const renamed = renameCustomSubject(parentUid, subjectId, {
      titleRu: trimmed,
      titleRo: trimmed,
    });
    if (!renamed) return null;
  } else {
    const matchedStandard = findStandardSubjectByLabel(trimmed);
    if (matchedStandard && matchedStandard.id !== subjectId) {
      targetId = matchedStandard.id;
      nextIds = Array.from(
        new Set(currentIds.map((id) => (id === subjectId ? targetId : id))),
      );
    } else {
      const created = addCustomSubject(parentUid, {
        titleRu: trimmed,
        titleRo: trimmed,
      });
      if (!created) return null;
      targetId = created.id;
      nextIds = Array.from(
        new Set(currentIds.map((id) => (id === subjectId ? targetId : id))),
      );
    }
  }

  const nextCustom = collectOwnerCustomMeta(parentUid);
  const profiles = updateStudentProfileSubjects(profileId, nextIds, nextCustom);

  if (syncCloud) {
    await updateCloudStudentSubjects(parentUid, profileId, nextIds, nextCustom, grade).catch(() => {});
  }

  return {
    nextIds,
    nextCustom,
    targetSubjectId: targetId,
    profiles,
  };
}

export async function removeStudentSubjectManual(params: {
  profileId: string;
  parentUid: string | null;
  syncCloud: boolean;
  grade: GradeLevel;
  subjectId: SubjectId;
}): Promise<SubjectMutationResult | null> {
  const { profileId, parentUid, syncCloud, grade, subjectId } = params;
  const profile = getCurrentProfile(profileId);
  if (!profile) return null;
  const currentIds = getProfileActiveSubjectIds(profile);
  const nextCustom = collectOwnerCustomMeta(parentUid);

  if (!currentIds.includes(subjectId)) {
    return {
      nextIds: currentIds,
      nextCustom,
      targetSubjectId: currentIds[0] ?? subjectId,
      profiles: listStudentProfiles(),
    };
  }

  if (currentIds.length <= 1) {
    return {
      nextIds: currentIds,
      nextCustom,
      targetSubjectId: currentIds[0],
      profiles: listStudentProfiles(),
      blockedLast: true,
    };
  }

  const nextIds = currentIds.filter((id) => id !== subjectId);
  const profiles = updateStudentProfileSubjects(profileId, nextIds, nextCustom);

  if (syncCloud && parentUid && parentUid !== 'local' && parentUid !== 'demo') {
    await updateCloudStudentSubjects(parentUid, profileId, nextIds, nextCustom, grade).catch(() => {});
  }

  return {
    nextIds,
    nextCustom,
    targetSubjectId: nextIds[0],
    profiles,
  };
}
