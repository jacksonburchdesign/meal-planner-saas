import { PageWrapper } from '../components/layout/PageWrapper';
import { SnapRecipeCamera } from '../components/recipe/SnapRecipeCamera';
import { ImportRecipeUrl } from '../components/recipe/ImportRecipeUrl';
import { ImportPinterestBoard } from '../components/recipe/ImportPinterestBoard';
import { ImportTikTokRecipe } from '../components/recipe/ImportTikTokRecipe';
import { ManualRecipeInput } from '../components/recipe/ManualRecipeInput';
import { useNavigate, type NavigateFunction } from 'react-router-dom';
import { useState, useMemo } from 'react';
import { useTenantData } from '../../context/TenantDataContext';
import { useTheme } from '../../context/ThemeContext';
import { doc, updateDoc } from 'firebase/firestore';
import { db } from '../services/firebase/config';
import { motion } from 'framer-motion';
import type { Variants } from 'framer-motion';
import { Clock, Search, Xmark } from 'iconoir-react';
import type { Recipe } from '../types';

// Generates a beautiful deterministic dual-tone gradient based on the recipe title using COMPLEMENTARY colors
// Teal (#0097b2) Complement -> Coral/Red-Orange
// Lime Green (#7ed957) Complement -> Violet/Purple
const GRADIENTS = [
  'linear-gradient(135deg, var(--color-rose-400), var(--color-rose-600))',
  'linear-gradient(135deg, var(--color-orange-400), var(--color-orange-600))',
  'linear-gradient(135deg, var(--color-purple-400), var(--color-purple-600))',
  'linear-gradient(135deg, var(--color-rose-400), var(--color-orange-500))',
  'linear-gradient(135deg, var(--color-fuchsia-400), var(--color-rose-500))',
];

const getGradientProps = (title: string) => {
  let hash = 0;
  for (let i = 0; i < title.length; i++) {
    hash = title.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % GRADIENTS.length;
  return {
    background: GRADIENTS[index],
  };
};

// Generates a deterministic aspect ratio to enforce staggered masonry layout
const getAspectRatio = (title: string) => {
  let hash = 0;
  for (let i = 0; i < title.length; i++) {
    hash = title.charCodeAt(i) + ((hash << 5) - hash);
  }
  // Mix of tall, slightly tall, and square to emulate pinterest perfectly
  const ratios = ['3/4', '4/5', '1/1', '5/6', '7/9'];
  const index = Math.abs(hash) % ratios.length;
  return ratios[index];
};

// Container variants for staggering children
const containerV: Variants = {
  hidden: { opacity: 0 },
  show: {
    opacity: 1,
    transition: { staggerChildren: 0.08 }
  }
};

const itemV: Variants = {
  hidden: { opacity: 0, y: 20 },
  show: { opacity: 1, y: 0, transition: { type: "spring", stiffness: 300, damping: 24 } }
};

function RecipeCard({ recipe, navigate }: { recipe: Recipe; navigate: NavigateFunction }) {
  return (
    <motion.div 
      variants={itemV}
      onClick={() => navigate(`/recipes/${recipe.id}`)}
      className="break-inside-avoid relative overflow-hidden rounded-[20px] bg-white border border-stone-200/50 shadow-[0_8px_30px_rgb(0,0,0,0.04)] backdrop-blur-lg cursor-pointer group mb-3 w-full"
      whileHover={{ y: -4, scale: 0.98 }}
      whileTap={{ scale: 0.95 }}
      transition={{ type: "spring", stiffness: 400, damping: 25 }}
    >
      <div className="w-full relative bg-stone-50 overflow-hidden" style={{ aspectRatio: getAspectRatio(recipe.title) }}>
         <span className="absolute top-3 right-3 z-20 bg-white/20 backdrop-blur-md text-white border border-white/30 px-3 py-1 rounded-full text-[9px] uppercase font-bold tracking-wider shadow-sm transition-colors duration-300">
            {recipe.category}
         </span>
         {recipe.imageUrl ? (
            <img src={recipe.imageUrl} alt={recipe.title} loading="lazy" decoding="async" className="w-full h-full object-cover transform group-hover:scale-105 transition-transform duration-700 ease-out" />
         ) : (
            <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center transform group-hover:scale-105 transition-transform duration-700 ease-out" style={getGradientProps(recipe.title)}>
               <h4 className="text-xl font-bold text-white/90 shadow-black/10 drop-shadow-md leading-tight mix-blend-overlay line-clamp-4">{recipe.title}</h4>
            </div>
         )}
         <div className="absolute inset-0 z-10 bg-gradient-to-t from-black/80 via-black/20 to-transparent pointer-events-none" />
      </div>
      <div className="absolute bottom-0 left-0 z-20 w-full p-4 flex flex-col gap-1.5 transform translate-y-1 group-hover:translate-y-0 transition-transform duration-300">
         <h3 className="font-bold text-[14px] leading-tight text-white drop-shadow-lg line-clamp-2">{recipe.title}</h3>
         {recipe.cookTime && (
           <div className="flex items-center gap-1 text-[11px] font-bold text-white/90 drop-shadow-md">
             <Clock className="w-3.5 h-3.5 stroke-[3]" /> {recipe.cookTime}
           </div>
         )}
      </div>
    </motion.div>
  );
}

export function AllRecipes() {
  const { recipes, recipesLoading: loading, familySettings } = useTenantData();
  const { familyId, primaryColor } = useTheme();
  const navigate = useNavigate();
  const [activeFilters, setActiveFilters] = useState<string[]>(['All']);
  const [searchQuery, setSearchQuery] = useState('');
  const [displayLimit, setDisplayLimit] = useState(20);

  // Dynamically calculate tags: standard categories + familySettings.customTags + any tags already on recipes
  const availableTags = useMemo(() => {
    const standard = ['All', 'Healthy', 'Indulgent', 'Entrées', 'Sides', 'Sauces', 'Snacks', 'Desserts', 'Smoothies', 'Dips'];
    const custom = familySettings?.customTags || [];
    const recipeTags = recipes.flatMap(r => r.tags || []);
    // merge and deduplicate
    const unique = Array.from(new Set([...standard, ...custom, ...recipeTags]));
    return unique;
  }, [familySettings?.customTags, recipes]);

  const handleCreateGlobalTag = async () => {
    if (!familyId) return;
    const tag = window.prompt("Enter a new recipe tag (e.g. Keto, BBQ):");
    if (!tag || !tag.trim()) return;
    
    const newTag = tag.trim();
    if (availableTags.map(t => t.toLowerCase()).includes(newTag.toLowerCase())) {
       return; // already exists
    }

    try {
       const updatedTags = [...(familySettings?.customTags || []), newTag];
       await updateDoc(doc(db, 'families', familyId), { customTags: updatedTags });
       // Auto-select the newly created tag
       setActiveFilters(prev => prev.includes('All') ? [newTag] : [...prev, newTag]);
       setDisplayLimit(20);
    } catch(err) {
       console.error("Failed to add global tag:", err);
       alert("Failed to add tag. Please try again.");
    }
  };

  const toggleFilter = (tag: string) => {
    setDisplayLimit(20);
    if (tag === 'All') {
      setActiveFilters(['All']);
      return;
    }

    setActiveFilters(prev => {
      const withoutAll = prev.filter(t => t !== 'All');
      if (withoutAll.includes(tag)) {
         const newFilters = withoutAll.filter(t => t !== tag);
         return newFilters.length === 0 ? ['All'] : newFilters;
      }
      return [...withoutAll, tag];
    });
  };

  const filteredRecipes = useMemo(() => {
    const queryText = searchQuery.trim().toLowerCase();

    return recipes.filter(r => {
      // Search query filter (matches title, category, tags, or ingredient names)
      if (queryText) {
        const matchesTitle = r.title.toLowerCase().includes(queryText);
        const matchesCategory = r.category.toLowerCase().includes(queryText);
        const matchesTag = (r.tags || []).some(t => t.toLowerCase().includes(queryText));
        const matchesIngredient = (r.ingredients || []).some(ing =>
          ing.name.toLowerCase().includes(queryText)
        );
        if (!matchesTitle && !matchesCategory && !matchesTag && !matchesIngredient) {
          return false;
        }
      }

      if (activeFilters.includes('All')) return true;

      // Handle "Health" domain logic (OR within domain)
      const healthFilters = activeFilters.filter(f => f === 'Healthy' || f === 'Indulgent');
      let passesHealth = true;
      if (healthFilters.length > 0) {
         passesHealth = healthFilters.some(hf => 
            (hf === 'Healthy' && r.isHealthy) || 
            (hf === 'Indulgent' && !r.isHealthy)
         );
      }

      // Handle "Category" & "Custom Tags" domain logic (OR within domain)
      const categoryFilters = activeFilters.filter(f => f !== 'Healthy' && f !== 'Indulgent');
      let passesCategory = true;
      if (categoryFilters.length > 0) {
         passesCategory = categoryFilters.some(cf => {
           const isBaseCategory = r.category.toLowerCase() === cf.toLowerCase();
           const isCustomTag = r.tags?.some(t => t.toLowerCase() === cf.toLowerCase()) || false;
           return isBaseCategory || isCustomTag;
         });
      }

      // Recipe must pass BOTH domain checks (AND across domains)
      return passesHealth && passesCategory;
    });
  }, [recipes, activeFilters, searchQuery]);

  const displayedRecipes = useMemo(() => {
    return filteredRecipes.slice(0, displayLimit);
  }, [filteredRecipes, displayLimit]);

  return (
    <PageWrapper
      title="All Recipes"
      action={
        <div className="flex items-center gap-0.5">
          <ManualRecipeInput />
          <ImportTikTokRecipe />
          <ImportPinterestBoard />
          <ImportRecipeUrl />
          <SnapRecipeCamera />
        </div>
      }
    >
      {/* Background Mesh */}
      <div className="fixed inset-0 z-0 pointer-events-none bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-primary-50 via-zinc-50 to-zinc-50 opacity-60" />

      {/* Search Bar */}
      <div className="relative z-10 mb-3">
        <Search className="w-4 h-4 text-stone-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none stroke-[2.2]" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            setDisplayLimit(20);
          }}
          placeholder="Search recipes, ingredients, or tags..."
          aria-label="Search saved recipes"
          className="w-full pl-11 pr-10 py-3 bg-white/90 backdrop-blur-md border border-stone-200/70 rounded-2xl text-[14px] font-medium text-stone-900 placeholder:text-stone-400 shadow-sm focus:outline-none focus:ring-2 focus:ring-primary-500/25 focus:border-stone-300 transition-all"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setDisplayLimit(20);
            }}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-700 p-1 rounded-full hover:bg-stone-100 transition-colors"
            aria-label="Clear search"
          >
            <Xmark className="w-4 h-4 stroke-[2.5]" />
          </button>
        )}
      </div>

      {/* Horizontal Tag Cloud */}
      <div className="relative z-10 mb-4 -mx-4 px-4 overflow-x-auto flex items-center gap-2 pb-2 pl-4 pr-4 scrollbar-width-none [&::-webkit-scrollbar]:hidden [-ms-overflow-style:'none']">
        {availableTags.map(tag => {
          const isActive = activeFilters.includes(tag);
          return (
            <button
              key={tag}
              onClick={() => toggleFilter(tag)}
              className={`flex-none px-4 py-1.5 rounded-full text-[13px] font-bold tracking-wide transition-all active:scale-95 ${isActive ? 'text-white border-transparent' : 'bg-white text-stone-600 border border-stone-200/50 shadow-sm'}`}
              style={isActive ? { backgroundColor: primaryColor || '#3b82f6' } : {}}
            >
              {tag}
            </button>
          );
        })}
        <button
          onClick={handleCreateGlobalTag}
          className="flex-none px-3 py-1.5 rounded-full text-[13px] font-bold tracking-wide transition-all active:scale-95 bg-white text-stone-600 border border-stone-200/50 border-dashed shadow-sm"
        >
          + Add
        </button>
      </div>

      <div className="relative z-10 animate-in slide-in-from-bottom-2 fade-in duration-300">
        {loading ? (
           <p className="text-zinc-500 text-center py-8 font-medium">Loading collection...</p>
        ) : filteredRecipes.length === 0 ? (
           <div className="text-center py-16 bg-white/70 backdrop-blur-xl border border-dashed border-zinc-200/60 rounded-3xl mt-4 shadow-xl shadow-zinc-200/20">
             {searchQuery.trim() || !activeFilters.includes('All') ? (
               <>
                 <p className="text-zinc-900 font-semibold mb-2 text-lg">No matching recipes found.</p>
                 <p className="text-[15px] font-medium text-zinc-500 mb-4">Try a different search term or clear your filters.</p>
                 <button
                   type="button"
                   onClick={() => { setSearchQuery(''); setActiveFilters(['All']); setDisplayLimit(20); }}
                   style={{ backgroundColor: primaryColor || '#3b82f6' }}
                   className="px-4 py-2 rounded-full text-white text-sm font-bold shadow-sm hover:opacity-90 transition-opacity"
                 >
                   Clear Search &amp; Filters
                 </button>
               </>
             ) : (
               <>
                 <p className="text-zinc-900 font-semibold mb-2 text-lg">No recipes yet.</p>
                 <p className="text-[15px] font-medium text-zinc-500">Tap the camera icon to snap<br />a photo of a recipe card!</p>
               </>
             )}
           </div>
        ) : (
          <>
            {/* Desktop / Tablet CSS Layout */}
            <motion.div 
              variants={containerV} 
              initial="hidden" 
              animate="show" 
              className="hidden md:block md:columns-3 gap-3 pb-8"
            >
               {displayedRecipes.map(recipe => (
                 <RecipeCard key={recipe.id} recipe={recipe} navigate={navigate} />
               ))}
            </motion.div>

            {/* Mobile Native Flex Split Layout */}
            <motion.div 
              variants={containerV} 
              initial="hidden" 
              animate="show" 
              className="flex md:hidden gap-3 pb-8 items-start"
            >
               <div className="flex-1 flex flex-col gap-3">
                  {displayedRecipes.filter((_, i) => i % 2 === 0).map(recipe => (
                    <RecipeCard key={recipe.id} recipe={recipe} navigate={navigate} />
                  ))}
               </div>
               
               <div className="flex-1 flex flex-col gap-3">
                  {displayedRecipes.filter((_, i) => i % 2 !== 0).map(recipe => (
                    <RecipeCard key={recipe.id} recipe={recipe} navigate={navigate} />
                  ))}
               </div>
             </motion.div>

             {displayLimit < filteredRecipes.length && (
               <div className="flex justify-center pb-12 pt-4">
                 <button 
                   onClick={() => setDisplayLimit(prev => prev + 20)} 
                   className="px-6 py-3 bg-white border border-zinc-200 text-zinc-600 font-bold text-[14px] rounded-full shadow-sm hover:shadow active:scale-95 transition-all"
                 >
                   Load More Recipes
                 </button>
               </div>
             )}
          </>
        )}
      </div>
    </PageWrapper>
  );
}
