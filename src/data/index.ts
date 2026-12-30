import type { Loc, Restaurant } from '../lib/types';
import json from './restaurants.json';

// restaurants.json holds invented restaurants until you run the notebooks, which replace it with real ones.
const data = json as unknown as { invented: boolean; towns: Loc[]; cuisines: string[]; restaurants: Restaurant[] };

export const REAL = !data.invented;
export const TOWNS = data.towns;
export const CUISINES = data.cuisines;
export const PLACES = data.restaurants;
