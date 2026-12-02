export type DispatchType = 'friday_morning' | 'sunday_night' | 'tuesday_morning';
export type DispatchCadence = 1 | 2 | 3;

export const MAX_UMPIRE_POOL_CONTENDERS = 20;

export interface PoolSetupConfig {
  isConfigured: boolean;
  zeroWageringCharterAccepted?: boolean;
  leagueName: string;
  associationName: string;
  seasonYear: number;
  maxContenders: number;
  equipmentUnitsTarget: number;
  buyInAmount: number;
  equipmentGoalDescription: string;
  equipmentGoalTarget: number;
  adminName: string;
  adminEmail: string;
  adminPin: string;
  crewChiefTitle: string;
  crewChiefName: string;
  dispatchCadence: DispatchCadence;
  dispatchTypes?: DispatchType[];
  enableElvisBot: boolean;
  elvisBotName: string;
  enableFineJar: boolean;
  fineJarTitle: string;
  enableAutoVegasFavoritesFallback: boolean;
  autoVegasCrownProtection: boolean;
  startingWeek: number;
  updatedAt?: string;
}

export const DEFAULT_POOL_CONFIG: PoolSetupConfig = {
  isConfigured: false,
  zeroWageringCharterAccepted: false,
  leagueName: 'Umpire Gear NFL Pool',
  associationName: 'Youth Sports Officiating Equipment Crew',
  seasonYear: new Date().getFullYear(),
  maxContenders: MAX_UMPIRE_POOL_CONTENDERS,
  equipmentUnitsTarget: 12,
  buyInAmount: 0,
  equipmentGoalDescription: 'Chest protectors, masks, shin guards & indicators for volunteer youth umpires',
  equipmentGoalTarget: 12,
  adminName: 'Pool Admin',
  adminEmail: '',
  adminPin: '2233',
  crewChiefTitle: 'Umpire-in-Chief',
  crewChiefName: 'Umpire-in-Chief',
  dispatchCadence: 1,
  dispatchTypes: ['tuesday_morning'],
  enableElvisBot: true,
  elvisBotName: 'Elvis',
  enableFineJar: true,
  fineJarTitle: "Official's Strike & Call Jar",
  enableAutoVegasFavoritesFallback: true,
  autoVegasCrownProtection: true,
  startingWeek: 1,
};

export const CONFIG_STORAGE_KEY = 'umpire_pool_setup_config_v6';

export function getSavedPoolConfig(): PoolSetupConfig {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = localStorage.getItem(CONFIG_STORAGE_KEY) || localStorage.getItem('umpire_pool_setup_config_v5');
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          ...DEFAULT_POOL_CONFIG,
          ...parsed,
          maxContenders: MAX_UMPIRE_POOL_CONTENDERS,
          buyInAmount: 0,
          fineJarTitle:
            typeof parsed.fineJarTitle === 'string' && !parsed.fineJarTitle.includes('$')
              ? parsed.fineJarTitle
              : DEFAULT_POOL_CONFIG.fineJarTitle,
        };
      }
    }
  } catch (e) {
    // fallback
  }
  return DEFAULT_POOL_CONFIG;
}

export function savePoolConfig(config: PoolSetupConfig): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      localStorage.setItem(
        CONFIG_STORAGE_KEY,
        JSON.stringify({
          ...config,
          maxContenders: MAX_UMPIRE_POOL_CONTENDERS,
          buyInAmount: 0,
        })
      );
    }
  } catch (e) {
    // ignore
  }
}
