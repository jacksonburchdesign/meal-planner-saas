import { PageWrapper } from '../components/layout/PageWrapper';
import { MealCard } from '../components/meal';
import { useCurrentWeeklyMeals, useRecipes } from '../hooks';
import { Button, NotificationBell } from '../components/common';
import { Calendar, Refresh, Xmark, User, Plus, Search, Shuffle } from 'iconoir-react';
import { httpsCallable } from 'firebase/functions';
import { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { doc, updateDoc, deleteDoc, setDoc } from 'firebase/firestore';
import { db, functions } from '../services/firebase/config';
import { FamilyProfileModal } from '../components/profile';
import { useFamilySettings } from '../hooks';
import type { PlannedMeal, WeeklyMealPlan } from '../types';
import { useTheme } from '../../context/ThemeContext';

export function Home() {
  const { currentPlan, nextPlan, loading } = useCurrentWeeklyMeals();
  const { recipes } = useRecipes();
  const [generating, setGenerating] = useState(false);
  const [addingSideTo, setAddingSideTo] = useState<{ planId: string; mealId: string } | null>(null);
  const [swappingMeal, setSwappingMeal] = useState<{ planId: string; mealId: string } | null>(null);
  const [swapSearch, setSwapSearch] = useState('');
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const { settings } = useFamilySettings();
  const { familyId } = useTheme();

  useEffect(() => {
    if (!addingSideTo && !swappingMeal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAddingSideTo(null);
        setSwappingMeal(null);
        setSwapSearch('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [addingSideTo, swappingMeal]);

  const findPlanById = (planId: string): WeeklyMealPlan | null => {
    if (currentPlan?.id === planId) return currentPlan;
    if (nextPlan?.id === planId) return nextPlan;
    return null;
  };

  const handleGeneratePlan = async (isNextWeek = false) => {
    setGenerating(true);
    try {
      const generatePlan = httpsCallable(functions, 'generateWeeklyPlan');
      await generatePlan({ isNextWeek });
    } catch (error: unknown) {
      console.error(error);
      alert(error instanceof Error ? error.message : "Failed to generate plan");
    } finally {
      setGenerating(false);
    }
  };

  const handleStatusChange = async (plan: WeeklyMealPlan | null, mealId: string, status: PlannedMeal['status']) => {
    if (!plan?.id) return;
    
    const meal = plan.meals.find((m: PlannedMeal) => m.id === mealId);
    if (!meal) return;

    const updatedMeals = plan.meals.map((m: PlannedMeal) => 
      m.id === mealId ? { ...m, status } : m
    );

    await updateDoc(doc(db, 'weeklyMeals', plan.id), {
      meals: updatedMeals
    });

    if (status === 'Made' || status === 'Skipped' || status === 'Made something else') {
      await setDoc(doc(db, 'mealHistory', meal.id), {
        date: Date.now(),
        recipeId: meal.recipeId,
        status,
        familyId,
        planId: plan.id
      });
    } else if (status === 'Pending') {
      await deleteDoc(doc(db, 'mealHistory', meal.id));
    }
  };

  const handleAddSide = async (recipeId: string) => {
    if (!addingSideTo) return;
    const plan = findPlanById(addingSideTo.planId);
    if (!plan?.id) return;
    
    const meal = plan.meals.find((m: PlannedMeal) => m.id === addingSideTo.mealId);
    if (!meal) return;

    const newSideIds = [...(meal.sideIds || []), recipeId];
    const updatedMeals = plan.meals.map((m: PlannedMeal) => 
      m.id === addingSideTo.mealId ? { ...m, sideIds: newSideIds } : m
    );

    await updateDoc(doc(db, 'weeklyMeals', plan.id), {
      meals: updatedMeals
    });
    setAddingSideTo(null);
  };

  const handleSwapRecipe = async (newRecipeId: string) => {
    if (!swappingMeal) return;
    const plan = findPlanById(swappingMeal.planId);
    if (!plan?.id) return;

    const updatedMeals = plan.meals.map((m: PlannedMeal) =>
      m.id === swappingMeal.mealId ? { ...m, recipeId: newRecipeId } : m
    );

    await updateDoc(doc(db, 'weeklyMeals', plan.id), {
      meals: updatedMeals
    });
    setSwappingMeal(null);
    setSwapSearch('');
  };

  const swapCandidates = useMemo(() => {
    if (!swappingMeal) return [];
    const plan =
      currentPlan?.id === swappingMeal.planId
        ? currentPlan
        : nextPlan?.id === swappingMeal.planId
          ? nextPlan
          : null;
    const currentMeal = plan?.meals.find((m) => m.id === swappingMeal.mealId);
    const q = swapSearch.trim().toLowerCase();

    return recipes
      .filter((r) => r.id && r.id !== currentMeal?.recipeId)
      .filter((r) => {
        if (!q) return true;
        return (
          r.title.toLowerCase().includes(q) ||
          r.category.toLowerCase().includes(q) ||
          (r.tags || []).some((t) => t.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        const aEntree = a.category.toLowerCase() === 'entrées' ? 0 : 1;
        const bEntree = b.category.toLowerCase() === 'entrées' ? 0 : 1;
        if (aEntree !== bEntree) return aEntree - bEntree;
        return a.title.localeCompare(b.title);
      });
  }, [swappingMeal, swapSearch, recipes, currentPlan, nextPlan]);

  const handleRandomSwap = async () => {
    if (!swappingMeal) return;
    const plan = findPlanById(swappingMeal.planId);
    if (!plan?.id) return;

    const plannedIds = new Set(plan.meals.map((m) => m.recipeId));
    const unusedEntrees = recipes.filter(
      (r) => r.id && r.category.toLowerCase() === 'entrées' && !plannedIds.has(r.id)
    );
    const pool = unusedEntrees.length > 0 ? unusedEntrees : swapCandidates;
    if (pool.length === 0) return;

    const randomPick = pool[Math.floor(Math.random() * pool.length)];
    if (randomPick?.id) {
      await handleSwapRecipe(randomPick.id);
    }
  };

  if (loading) {
    return (
      <PageWrapper title="This Week">
        <div className="flex justify-center p-12">
           <Refresh className="animate-spin text-zinc-300 w-8 h-8" />
        </div>
      </PageWrapper>
    );
  }

  return (
    <PageWrapper 
      title={settings.familyName || "This Week"}
      action={
        <div className="flex items-center gap-2">
          <NotificationBell />
          <button onClick={() => setIsProfileOpen(true)} className="flex items-center text-stone-600 hover:text-stone-900 transition-colors p-2 rounded-full hover:bg-stone-100" title="Family Profile">
             <User className="w-6 h-6 stroke-[1.5]" />
          </button>
        </div>
      }
    >
      <div className="space-y-6 animate-in slide-in-from-bottom-2 fade-in duration-300">
        {!currentPlan || currentPlan.meals.length === 0 ? (
          <div className="text-center bg-white rounded-3xl border border-dashed border-zinc-200 p-8 flex flex-col items-center">
            <div className="w-16 h-16 bg-primary-50 rounded-full flex items-center justify-center mb-5 text-primary-600 shadow-sm shadow-primary-500/20">
              <Calendar className="w-8 h-8 stroke-[1.5]" />
            </div>
            <h2 className="text-xl font-bold text-zinc-900 mb-2 tracking-tight">No Meal Plan</h2>
            <p className="text-[15px] font-medium text-zinc-500 mb-6 max-w-[240px] leading-relaxed">Let's build a delicious week for the family based on what's available.</p>
            <Button onClick={() => handleGeneratePlan(false)} disabled={generating} fullWidth>
              {generating ? "Planning..." : "Generate Weekly Plan"}
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="space-y-px bg-zinc-100 rounded-3xl overflow-hidden border border-zinc-100 shadow-sm">
              {currentPlan.meals.map((meal: PlannedMeal, idx: number) => (
                <div key={meal.id} className={`${idx !== currentPlan.meals.length-1 ? 'mb-px' : ''}`}>
                   <MealCard
                     meal={meal}
                     dayNumber={idx + 1}
                     onStatusChange={(mealId, status) => handleStatusChange(currentPlan, mealId, status)}
                     onAddSide={(mealId) => currentPlan.id && setAddingSideTo({ planId: currentPlan.id, mealId })}
                     onSwap={(mealId) => currentPlan.id && setSwappingMeal({ planId: currentPlan.id, mealId })}
                     tenantAccentColor={settings?.themeColor || '#10b981'}
                   />
                </div>
              ))}
            </div>
            
            <Button 
              variant="outline" 
              onClick={async () => {
                const confirmed = window.confirm("Are you sure you want to regenerate this week's plan? The current plan will be erased.");
                if (!confirmed) return;
                
                try {
                  await deleteDoc(doc(db, 'weeklyMeals', currentPlan.id!));
                  await handleGeneratePlan(false);
                } catch (error: unknown) {
                  console.error("Failed to regenerate:", error);
                  alert(error instanceof Error ? error.message : "Failed to regenerate plan.");
                }
              }} 
              disabled={generating} 
              fullWidth
              className="mt-6 border-danger-200 text-danger-600 hover:bg-danger-50 hover:border-danger-300 transition-colors"
            >
              {generating ? "Regenerating..." : "Regenerate Plan"}
            </Button>
          </div>
        )}

        {/* Next 7 Days Section */}
        {currentPlan && currentPlan.meals.length > 0 && (
          <div className="pt-8 border-t border-zinc-100">
            <h2 className="text-[20px] font-bold text-zinc-900 mb-4 tracking-tight">Next 7 Days</h2>
            
            {!nextPlan || nextPlan.meals.length === 0 ? (
              <div className="bg-zinc-50 rounded-3xl border border-dashed border-zinc-200 p-6 flex flex-col items-center">
                <p className="text-[14px] font-medium text-zinc-500 mb-4 text-center">Plan ahead to buy ingredients early.</p>
                <Button onClick={() => handleGeneratePlan(true)} disabled={generating} variant="outline" className="bg-white">
                  {generating ? "Planning..." : "Generate Next 7 Days"}
                </Button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="space-y-px bg-zinc-100 rounded-3xl overflow-hidden border border-zinc-100 shadow-sm opacity-80">
                  {nextPlan.meals.map((meal: PlannedMeal, idx: number) => (
                    <div key={meal.id} className={`${idx !== nextPlan.meals.length-1 ? 'mb-px' : ''}`}>
                       <MealCard
                         meal={meal}
                         dayNumber={idx + 1}
                         onStatusChange={(mealId, status) => handleStatusChange(nextPlan, mealId, status)}
                         onAddSide={(mealId) => nextPlan.id && setAddingSideTo({ planId: nextPlan.id, mealId })}
                         onSwap={(mealId) => nextPlan.id && setSwappingMeal({ planId: nextPlan.id, mealId })}
                         tenantAccentColor={settings?.themeColor || '#10b981'}
                       />
                    </div>
                  ))}
                </div>
                
                <Button 
                  variant="outline" 
                  onClick={async () => {
                    const confirmed = window.confirm("Are you sure you want to regenerate next week's plan?");
                    if (!confirmed) return;
                    
                    try {
                      await deleteDoc(doc(db, 'weeklyMeals', nextPlan.id!));
                      await handleGeneratePlan(true);
                    } catch (error: unknown) {
                      console.error("Failed to regenerate:", error);
                      alert(error instanceof Error ? error.message : "Failed to regenerate plan.");
                    }
                  }} 
                  disabled={generating} 
                  fullWidth
                  className="mt-6 border-danger-200 text-danger-600 hover:bg-danger-50 hover:border-danger-300 transition-colors"
                >
                  {generating ? "Regenerating..." : "Regenerate Next 7 Days"}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {addingSideTo && createPortal(
        <div className="fixed inset-0 z-[100] flex flex-col justify-end p-0 items-center">
          <div className="absolute inset-0 bg-zinc-900/60 backdrop-blur-sm animate-in fade-in duration-200" onClick={() => setAddingSideTo(null)} />

          <div className="bg-white/90 backdrop-blur-3xl border-t border-white/40 w-full max-w-md max-h-[85vh] rounded-t-[32px] p-6 relative z-10 animate-in slide-in-from-bottom-8 duration-200 shadow-2xl flex flex-col pb-[env(safe-area-inset-bottom)]">
            <div className="flex items-center justify-between mb-4 flex-none pt-2">
              <h3 className="font-bold text-[19px] text-zinc-900 tracking-tight">Select a Side Dish</h3>
              <button onClick={() => setAddingSideTo(null)} className="text-zinc-400 p-1.5 hover:bg-zinc-100 rounded-full transition-colors">
                <Xmark className="w-5 h-5 stroke-[2.5]" />
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto custom-scrollbar pb-6 space-y-2">
               {recipes.filter(r => r.category === 'sides').map(recipe => (
                 <div key={recipe.id} onClick={() => handleAddSide(recipe.id!)} className="flex items-center gap-3 p-2 bg-white border border-zinc-100 rounded-2xl hover:bg-white hover:border-zinc-200 hover:shadow-sm cursor-pointer transition-all active:scale-[0.98]">
                    <div className="w-14 h-14 bg-zinc-100 rounded-xl overflow-hidden flex-shrink-0">
                      {recipe.imageUrl ? <img src={recipe.imageUrl} alt="" className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-lg">🥗</div>}
                    </div>
                    <div className="flex-1 min-w-0 pr-2">
                       <h4 className="font-bold text-zinc-900 text-[14px] leading-tight truncate">{recipe.title}</h4>
                       <p className="text-[12px] text-zinc-400 font-medium truncate">{recipe.isHealthy ? '🌿 Healthy' : '🍔 Indulgent'}</p>
                    </div>
                    <div className="w-8 h-8 rounded-full bg-zinc-50 flex items-center justify-center mr-1">
                      <Plus className="w-4 h-4 text-zinc-400 stroke-[2.5]" />
                    </div>
                 </div>
               ))}
               {recipes.filter(r => r.category === 'sides').length === 0 && (
                 <p className="text-center text-zinc-400 py-8 font-medium">You don't have any side dishes saved yet.</p>
               )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {swappingMeal && createPortal(
        <div className="fixed inset-0 z-[100] flex flex-col justify-end p-0 items-center">
          <div
            className="absolute inset-0 bg-zinc-900/60 backdrop-blur-sm animate-in fade-in duration-200"
            onClick={() => { setSwappingMeal(null); setSwapSearch(''); }}
          />

          <div className="bg-white/95 backdrop-blur-3xl border-t border-white/40 w-full max-w-md max-h-[85vh] rounded-t-[32px] p-6 relative z-10 animate-in slide-in-from-bottom-8 duration-200 shadow-2xl flex flex-col pb-[env(safe-area-inset-bottom)]">
            <div className="flex items-center justify-between mb-4 flex-none pt-2">
              <h3 className="font-bold text-[19px] text-zinc-900 tracking-tight">Swap Recipe</h3>
              <button
                onClick={() => { setSwappingMeal(null); setSwapSearch(''); }}
                className="text-zinc-400 p-1.5 hover:bg-zinc-100 rounded-full transition-colors"
              >
                <Xmark className="w-5 h-5 stroke-[2.5]" />
              </button>
            </div>

            <div className="flex items-center gap-2 mb-4 flex-none">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={swapSearch}
                  onChange={(e) => setSwapSearch(e.target.value)}
                  placeholder="Search saved recipes..."
                  className="w-full pl-10 pr-8 py-2.5 bg-zinc-100/80 border border-zinc-200/70 rounded-2xl text-[14px] font-medium text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-primary-500/30 focus:bg-white transition-all"
                />
                {swapSearch && (
                  <button
                    type="button"
                    onClick={() => setSwapSearch('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-600 p-0.5"
                    aria-label="Clear search"
                  >
                    <Xmark className="w-4 h-4" />
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={handleRandomSwap}
                disabled={swapCandidates.length === 0}
                style={{ backgroundColor: settings?.themeColor || '#10b981' }}
                className="flex-none px-3.5 py-2.5 rounded-2xl text-white text-[13px] font-bold flex items-center gap-1.5 shadow-sm hover:opacity-90 active:scale-95 transition-all disabled:opacity-40"
                title="Pick a random entrée"
              >
                <Shuffle className="w-4 h-4 stroke-[2.2]" />
                Random
              </button>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar pb-6 space-y-2">
              {swapCandidates.map((recipe) => (
                <div
                  key={recipe.id}
                  onClick={() => handleSwapRecipe(recipe.id!)}
                  className="flex items-center gap-3 p-2 bg-white border border-zinc-100 rounded-2xl hover:border-zinc-200 hover:shadow-sm cursor-pointer transition-all active:scale-[0.98]"
                >
                  <div className="w-14 h-14 bg-zinc-100 rounded-xl overflow-hidden flex-shrink-0">
                    {recipe.imageUrl ? (
                      <img src={recipe.imageUrl} alt={recipe.title} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-lg">🍲</div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0 pr-2">
                    <h4 className="font-bold text-zinc-900 text-[14px] leading-tight truncate">{recipe.title}</h4>
                    <p className="text-[12px] text-zinc-400 font-medium truncate">
                      {recipe.category} • {recipe.isHealthy ? '🌿 Healthy' : '🍔 Indulgent'}
                    </p>
                  </div>
                </div>
              ))}
              {swapCandidates.length === 0 && (
                <p className="text-center text-zinc-400 py-8 font-medium">
                  No matching recipes found.
                </p>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}

      {isProfileOpen && <FamilyProfileModal onClose={() => setIsProfileOpen(false)} />}
    </PageWrapper>
  );
}
