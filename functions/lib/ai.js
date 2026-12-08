"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.extractRecipeFromText = extractRecipeFromText;
exports.extractRecipeFromImages = extractRecipeFromImages;
const genai_1 = require("@google/genai");
const RECIPE_EXTRACTION_MODEL = process.env.GEMINI_RECIPE_MODEL || 'gemini-3.8-flash';
// Initialize the API using Application Default Credentials through Vertex AI.
// Gemini 3.x models on Vertex AI are served via the 'global' endpoint (us-central1 returns 404).
// If GEMINI_API_KEY is explicitly provided (e.g. local dev), use the Gemini Developer API.
const getAI = () => {
    if (process.env.GEMINI_API_KEY) {
        return new genai_1.GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    }
    return new genai_1.GoogleGenAI({
        vertexai: true,
        project: process.env.GCLOUD_PROJECT || 'meal-house-saas',
        location: process.env.VERTEX_AI_LOCATION || 'global',
    });
};
const JSON_SCHEMA = {
    type: "object",
    properties: {
        title: { type: "string" },
        cookTime: { type: "string", description: "The total cook time or prep time for the recipe (e.g. '30 mins', '1 hour'). If none is specified, estimate it based on the recipe steps, or output a blank string." },
        category: { type: "string", enum: ["entrées", "sides", "sauces", "snacks", "desserts", "smoothies", "dips"] },
        isHealthy: { type: "boolean" },
        imageUrl: { type: "string", description: "The high-resolution hero image URL of the recipe." },
        ingredients: {
            type: "array",
            items: {
                type: "object",
                properties: {
                    amount: { type: "string", description: "Numeric amount (e.g., 2, 1/2)" },
                    unit: { type: "string", description: "Measurement unit (e.g., cups, tsp)" },
                    name: { type: "string", description: "Ingredient name" }
                },
                required: ["amount", "unit", "name"]
            }
        },
        instructions: {
            type: "array",
            items: { type: "string" }
        }
    },
    required: ["title", "cookTime", "category", "isHealthy", "imageUrl", "ingredients", "instructions"]
};
async function extractRecipeFromText(text, ogImageUrl) {
    let prompt = `You are an expert recipe extractor. Read the following text and extract the recipe strictly in JSON.\n\nText: ${text.substring(0, 30000)}`; // safeguard token limits
    if (ogImageUrl) {
        prompt += `\n\nNote: The source page has this hero image URL available: ${ogImageUrl}. You should prioritize using this for the imageUrl field if it looks like a valid food/recipe image.`;
    }
    const response = await getAI().models.generateContent({
        model: RECIPE_EXTRACTION_MODEL,
        contents: prompt,
        config: {
            responseMimeType: "application/json",
            responseSchema: JSON_SCHEMA,
            temperature: 0.1
        }
    });
    if (!response.text) {
        throw new Error("Failed to generate content from AI");
    }
    return JSON.parse(response.text);
}
async function extractRecipeFromImages(images) {
    const parts = images.map(img => ({
        inlineData: {
            data: img.base64,
            mimeType: img.mimeType
        }
    }));
    const prompt = `You are a culinary expert AI. Extract the recipe from these images. Look for the title, ingredients, and step-by-step instructions. Output strictly in JSON format matching the schema. If there is no specific recipe hero image, output a blank string or null.`;
    const response = await getAI().models.generateContent({
        model: RECIPE_EXTRACTION_MODEL,
        contents: [
            ...parts,
            prompt
        ],
        config: {
            responseMimeType: "application/json",
            responseSchema: JSON_SCHEMA,
            temperature: 0.1
        }
    });
    if (!response.text) {
        throw new Error("Failed to generate content from AI");
    }
    return JSON.parse(response.text);
}
//# sourceMappingURL=ai.js.map