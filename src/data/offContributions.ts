import { createCloudStore } from '../utils/createCloudStore';
import type { OffContributionDraft } from '../types/offContribution';

const store = createCloudStore<OffContributionDraft>(
  'app-alimentacao:off-contributions',
  'offContributions',
);

export const getOffContributions = store.getAll;
export const getOffContribution = store.getById;
export const upsertOffContribution = store.upsert;
export const deleteOffContribution = store.remove;
export const replaceOffContributions = store.replace;
export const useOffContributions = store.useAll;
