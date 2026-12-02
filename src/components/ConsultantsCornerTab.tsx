import React, { memo } from 'react';
import { 
  Award, 
  Scale, 
  Smile, 
  Heart,
  ShieldCheck,
  Sliders
} from 'lucide-react';
import { ElvisBadge } from './ElvisBadge';
import { PoolSetupConfig, getSavedPoolConfig, MAX_UMPIRE_POOL_CONTENDERS } from '../config/leagueConfig';
import { Player, FineItem } from '../types';

interface ConsultantsCornerTabProps {
  poolConfig?: PoolSetupConfig;
  players?: Player[];
  fines?: FineItem[];
  onOpenSetupWizard?: () => void;
}

export const ConsultantsCornerTab: React.FC<ConsultantsCornerTabProps> = memo(({
  poolConfig,
  players = [],
  fines = [],
  onOpenSetupWizard
}) => {
  const cfg = poolConfig || getSavedPoolConfig();
  const activeHumanCount = players.filter(p => p.isActive !== false && !p.isElvis).length;
  const targetUnits = cfg.equipmentUnitsTarget || 12;
  const strikesLogged = fines.reduce((sum, f) => sum + (f.amount || 1), 0);

  return (
    <div className="max-w-4xl mx-auto py-6 px-4 space-y-6">
      {/* Live Youth Officiating Equipment Wishlist Card */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border-2 border-emerald-700/80 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-emerald-800">
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
            <span>{cfg.associationName} • Youth Officiating Equipment Wishlist</span>
          </div>
          <h3 className="text-lg sm:text-xl font-black text-slate-900">
            Gear Needed: {cfg.equipmentGoalDescription}
          </h3>
          <p className="text-xs text-slate-600">
            Free community spirit organizer supporting volunteer youth sports umpires &amp; referees (zero in-app fees, wagers, or monetary payouts).
          </p>
        </div>

        <div className="flex items-center gap-3 self-stretch sm:self-center justify-between sm:justify-end bg-emerald-950 text-white px-4 py-3 rounded-xl border border-emerald-700 shrink-0">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-emerald-300 font-bold">
              Protective Gear Goal
            </div>
            <div className="text-2xl font-mono font-black text-amber-300 tabular-nums">
              {targetUnits} Items
            </div>
            <div className="text-[10px] text-emerald-200">
              {activeHumanCount}/{MAX_UMPIRE_POOL_CONTENDERS} Contenders{strikesLogged > 0 ? ` • ${strikesLogged} Strikes` : ''}
            </div>
          </div>
          {onOpenSetupWizard && (
            <button
              type="button"
              onClick={onOpenSetupWizard}
              className="px-3 py-2 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs inline-flex items-center gap-1.5 cursor-pointer"
              title="Open Pool Setup Wizard"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Setup</span>
            </button>
          )}
        </div>
      </div>

      {/* Hero Origin Story Card */}
      <div className="bg-gradient-to-br from-[#1b3a2b] to-[#142d21] text-white rounded-2xl p-6 sm:p-8 shadow-md border border-emerald-800">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6 pb-6 border-b border-emerald-800/80">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-amber-400 text-[#1b3a2b] flex items-center justify-center text-3xl sm:text-4xl font-extrabold shadow-inner shrink-0">
              ⚾
            </div>
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-400/20 text-amber-300 border border-amber-400/30 mb-1">
                <Award className="w-3.5 h-3.5" />
                <span>Est. 1986 • A 40-Year Volunteer Tradition</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                Why This Pool Exists: Backing Youth Sports Officials
              </h2>
              <p className="text-emerald-200 text-sm font-medium">
                Founded in 1986 by Little League Volunteer Umpires
              </p>
            </div>
          </div>

          <div className="text-left sm:text-right bg-emerald-900/60 p-3 rounded-xl border border-emerald-700/50 shrink-0">
            <div className="text-xs text-emerald-300 uppercase font-bold tracking-wider">
              Your Crew Leadership
            </div>
            <div className="text-sm font-bold text-white">
              {cfg.crewChiefName && cfg.crewChiefName.trim().toLowerCase() !== (cfg.crewChiefTitle || 'Umpire-in-Chief').trim().toLowerCase()
                ? `${cfg.crewChiefName}: ${cfg.crewChiefTitle || 'Umpire-in-Chief'}`
                : `${cfg.adminName || 'Pool Admin'}: ${cfg.crewChiefTitle || 'Umpire-in-Chief'}`}
            </div>
            <div className="text-xs text-emerald-200">{cfg.adminName || 'Pool Admin'}: Pool Admin</div>
          </div>
        </div>

        <div className="space-y-4 text-emerald-100/90 text-sm sm:text-base leading-relaxed font-normal">
          <p>
            Forty years ago in <strong>1986</strong>, a dedicated crew of volunteer Little League parents and umpires faced a familiar reality in youth sports: league budgets are tight, and volunteer officiating crews rarely get updated chest protectors, masks, or shin guards.
          </p>
          <p>
            To keep the officiating crew connected all autumn and rally community awareness around youth umpire safety equipment, <strong>20 volunteer umpires, coaches, and supporters</strong> launched a friendly straight-up NFL Pick&rsquo;em tradition—no point spreads, no gambling payouts, and pure weekly bragging rights.
          </p>

          <div className="p-4 bg-emerald-950/70 rounded-xl border border-emerald-700/40 text-sm mt-4">
            <div className="font-bold text-amber-300 flex items-center gap-1.5 mb-1">
              <Heart className="w-4 h-4 text-amber-400" />
              <span>Free Community Software for Officiating Crews (Up to 20 Contenders)</span>
            </div>
            <p className="text-xs sm:text-sm text-emerald-100 leading-relaxed">
              Published free and open-source by 49Caliber Labs so Little League umpire crews, youth soccer/basketball referees, and volunteer officials everywhere can run a camaraderie pick&rsquo;em league and coordinate protective gear wishlists with zero ads and zero fees.
            </p>
          </div>
        </div>
      </div>

      {/* Official Pool Rules */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs">
        <div className="flex items-center gap-2 mb-4 pb-3 border-b border-slate-100">
          <Scale className="w-5 h-5 text-emerald-800" />
          <h3 className="text-lg font-bold text-slate-900">
            The Official Umpire Pool Rules
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm text-slate-700">
          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80">
            <h4 className="font-bold text-slate-900 mb-1 flex items-center gap-1.5">
              <span>1. Straight-Up Winners Only (No Point Spreads)</span>
            </h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              Every game, every week, simply pick the team you think will win outright. Earn <strong>1 point</strong> per correct pick and 0 points for a loss or tie.
            </p>
          </div>

          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80">
            <h4 className="font-bold text-slate-900 mb-1 flex items-center gap-1.5">
              <span>2. Monday Night Tiebreaker (1st Place Weekly Ties Only)</span>
            </h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              Enter your prediction for combined total points scored in Monday Night Football. Closest prediction breaks 1st-place weekly ties with zero bonus points added to season totals.
            </p>
          </div>

          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80">
            <h4 className="font-bold text-slate-900 mb-1 flex items-center gap-1.5">
              <span>3. Individual Kickoff Lockout</span>
            </h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              Each game locks automatically at its scheduled kickoff time. If you miss Thursday Night Football, Sunday and Monday games remain open until kickoff.
            </p>
          </div>

          <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/80">
            <h4 className="font-bold text-slate-900 mb-1 flex items-center gap-1.5">
              <span>4. Strictly Non-Monetary &amp; Zero Gambling (20-Contender Crew)</span>
            </h4>
            <p className="text-xs text-slate-600 leading-relaxed">
              This app processes zero entry fees, wagers, donations, or payouts. Contenders compete strictly for weekly bragging rights while spotlighting protective equipment needed by local youth officials.
            </p>
          </div>
        </div>
      </div>

      {/* Vegas Favorites Bot */}
      <div className="bg-gradient-to-r from-amber-50 to-yellow-50 rounded-2xl p-6 border border-amber-200 shadow-xs">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <span className="text-2xl">🕶️</span>
            <h3 className="text-lg font-bold text-amber-950">
              Why &ldquo;{cfg.elvisBotName || 'Elvis'}&rdquo; Is in the Pool (Consensus Benchmark)
            </h3>
          </div>
          <ElvisBadge compact={true} botName={cfg.elvisBotName} />
        </div>
        <p className="text-xs sm:text-sm text-amber-900/90 leading-relaxed">
          Honoring our 1986 volunteer crew tradition, <strong>{cfg.elvisBotName || 'Elvis'}</strong> serves as an automated honorary contender that locks in consensus favorites every week—giving all 20 human contenders a weekly benchmark to beat!
        </p>
      </div>

      {/* Umpire Philosophies */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-xs">
        <div className="flex items-center gap-2 mb-4 pb-2 border-b border-slate-100">
          <Smile className="w-5 h-5 text-emerald-800" />
          <h3 className="text-lg font-bold text-slate-900">
            Diamond &amp; Gridiron Umpire Wisdom
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 italic">
            &ldquo;My strike zone wasn&rsquo;t small—your swing was just late. Pick your games on time and don&rsquo;t ask for an extension after kickoff.&rdquo;
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 italic">
            &ldquo;If you want to argue a call from the dugout, expect an honorary Strike Citation in the Locker Room.&rdquo;
          </div>

          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 italic">
            &ldquo;If you finish behind {cfg.elvisBotName || 'Elvis'} in the standings, you carry the chest protectors and shin guards out to the field.&rdquo;
          </div>
        </div>
      </div>
    </div>
  );
});
