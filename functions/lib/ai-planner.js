"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.generateWeeklyPlanWithAI = generateWeeklyPlanWithAI;
const genai_1 = require("@google/genai");
const MEAL_PLANNER_MODEL = process.env.GEMINI_PLANNER_MODEL || "gemini-3.8-flash";
// Prefer Vertex AI ADC in Cloud Functions (global endpoint for Gemini 3.x);
// allow GEMINI_API_KEY override for local development.
const getAI = () => {
    if (process.env.GEMINI_API_KEY) {
        return new genai_1.GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    }
    return new genai_1.GoogleGenAI({
        vertexai: true,
        project: process.env.GCLOUD_PROJECT || "meal-house-saas",
        location: process.env.VERTEX_AI_LOCATION || "global",
    });
};
const weeklyPlanSchema = {
    type: genai_1.Type.ARRAY,
    description: "Exactly 7 weekly meal selections, each with a main entrée recipeId and up to 3 sideIds.",
    items: {
        type: genai_1.Type.OBJECT,
        properties: {
            recipeId: { type: genai_1.Type.STRING, description: "ID of the selected entrée recipe." },
            sideIds: {
                type: genai_1.Type.ARRAY,
                items: { type: genai_1.Type.STRING },
                description: "0 to 3 complementary side recipe IDs.",
            },
        },
        required: ["recipeId", "sideIds"],
    },
};
async function generateWeeklyPlanWithAI(recipes, history, currentPlanRecipes, healthyTarget, indulgentTarget) {
    const prompt = `
You are an expert meal planner AI.
I am providing you with:
1. A list of available recipes with their IDs, titles, categories, healthiness, and cook times.
2. A history of recipes the family has eaten in the last 30 days.
3. The recipes they are already eating this current week.

Your task is to select exactly 7 unique main entrées from the available recipes to form a meal plan for the upcoming 7 days.
Additionally, you should select up to 3 complementary side dishes for each entrée.

RULES:
1. ONLY select recipes with the category "entrées" as the main meal (recipeId).
2. ONLY select recipes with the category "sides" for the sideIds array.
3. EXCLUDE any recipes that are in the 'current week' list.
4. HEAVILY FAVOR recipes that do NOT appear in the recent 30-day history.
5. If possible, select exactly ${healthyTarget} "healthy" recipes and ${indulgentTarget} "indulgent" recipes.
6. Ensure variety in categories (don't pick 7 pasta dishes).
7. Intelligently pair sides with the entrée. For example, pair a rich entrée with a light vegetable side, or serve bread with pasta.
8. Ensure the combined cook time of the entrée and sides is reasonable.
9. Output ONLY a valid JSON array of objects, where each object has a 'recipeId' (string) and 'sideIds' (array of strings). Example: [{"recipeId": "entree1", "sideIds": ["side1", "side2"]}, {"recipeId": "entree2", "sideIds": []}].
10. Do not include markdown formatting or backticks in the response. Ensure there are exactly 7 objects in the array.

DATA:
Available Recipes: ${JSON.stringify(recipes.map(r => ({ id: r.id, title: r.title, category: r.category, isHealthy: r.isHealthy, cookTime: r.cookTime })))}
30-Day History Recipe IDs: ${JSON.stringify(history)}
Current Week Recipe IDs: ${JSON.stringify(currentPlanRecipes)}
  `;
    try {
        const response = await getAI().models.generateContent({
            model: MEAL_PLANNER_MODEL,
            contents: prompt,
            config: {
                temperature: 0.7,
                responseMimeType: "application/json",
                responseSchema: weeklyPlanSchema,
            }
        });
        const text = response.text;
        if (!text) {
            throw new Error("No response from AI");
        }
        const selectedIds = JSON.parse(text);
        const validEntreeIds = new Set(recipes.filter((r) => { var _a; return ((_a = r.category) === null || _a === void 0 ? void 0 : _a.toLowerCase()) === "entrées"; }).map((r) => r.id));
        const validSideIds = new Set(recipes.filter((r) => { var _a; return ((_a = r.category) === null || _a === void 0 ? void 0 : _a.toLowerCase()) === "sides"; }).map((r) => r.id));
        if (!Array.isArray(selectedIds) ||
            selectedIds.length !== 7 ||
            selectedIds.some((item) => !(item === null || item === void 0 ? void 0 : item.recipeId) || !validEntreeIds.has(item.recipeId))) {
            console.error("AI returned malformed JSON, invalid recipe IDs, or not exactly 7 IDs:", text);
            return fallbackSelection(recipes, healthyTarget, indulgentTarget);
        }
        return selectedIds.map((item) => ({
            recipeId: item.recipeId,
            sideIds: Array.isArray(item.sideIds)
                ? item.sideIds.filter((sid) => validSideIds.has(sid)).slice(0, 3)
                : [],
        }));
    }
    catch (error) {
        console.error("Error calling Gemini:", error);
        // Fallback to random selection if AI fails
        return fallbackSelection(recipes, healthyTarget, indulgentTarget);
    }
}
function fallbackSelection(recipes, healthyTarget, indulgentTarget) {
    // Simple random fallback - only entrees
    const entrees = recipes.filter(r => r.category === 'entrées');
    const healthyRecipes = entrees.filter(r => r.isHealthy).map(r => r.id);
    const indulgentRecipes = entrees.filter(r => !r.isHealthy).map(r => r.id);
    // Shuffle arrays
    healthyRecipes.sort(() => Math.random() - 0.5);
    indulgentRecipes.sort(() => Math.random() - 0.5);
    const selected = [
        ...healthyRecipes.slice(0, healthyTarget),
        ...indulgentRecipes.slice(0, indulgentTarget)
    ];
    // Fill any gaps if they don't have enough
    if (selected.length < 7) {
        const remaining = entrees.map(r => r.id).filter(id => !selected.includes(id)).sort(() => Math.random() - 0.5);
        selected.push(...remaining.slice(0, 7 - selected.length));
    }
    return selected.slice(0, 7).map(id => ({ recipeId: id, sideIds: [] }));
}
//# sourceMappingURL=ai-planner.js.map