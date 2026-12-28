import { createCloudStore } from '../utils/createCloudStore';
import type { Market } from '../types/market';

const store = createCloudStore<Market>('app-alimentacao:markets', 'markets');

export const getMarkets = store.getAll;
export const getMarket = store.getById;
export const upsertMarket = store.upsert;
export const deleteMarket = store.remove;
export const replaceMarkets = store.replace;
export const useMarkets = store.useAll;
