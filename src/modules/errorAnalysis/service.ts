import { STORAGE_KEYS, readStorage, writeStorage } from '@/src/shared/storage';
import type { ErrorRecord, RecurringErrorGroup } from './types';

export function listErrorRecords(profileId?: string): ErrorRecord[] {
  const records = readStorage<ErrorRecord[]>(STORAGE_KEYS.errorRecords, []);
  if (!profileId) return records;
  return records.filter((item) => item.profileId === profileId);
}

export function listUnresolvedErrors(profileId?: string): ErrorRecord[] {
  return listErrorRecords(profileId).filter((item) => !item.resolved);
}

export function groupRecurringErrors(profileId?: string): RecurringErrorGroup[] {
  const records = listErrorRecords(profileId);
  if (records.length === 0) return [];

  const groups = new Map<string, RecurringErrorGroup>();
  records.forEach((record) => {
    const key = `${record.subjectId}::${record.topicTitle}::${record.category}`;
    const existing = groups.get(key);
    if (existing) {
      existing.count += 1;
      if (!record.resolved) existing.unresolvedCount += 1;
    } else {
      groups.set(key, {
        subjectId: record.subjectId,
        topicTitle: record.topicTitle,
        category: record.category,
        count: 1,
        unresolvedCount: record.resolved ? 0 : 1,
      });
    }
  });

  return Array.from(groups.values()).sort((a, b) => b.count - a.count);
}

export function saveErrorRecords(records: ErrorRecord[]): void {
  writeStorage(STORAGE_KEYS.errorRecords, records);
}
