"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.ScrapeError = void 0;
exports.scrapeRecipeTextAndImage = scrapeRecipeTextAndImage;
exports.extractPinterestBoardLinks = extractPinterestBoardLinks;
const cheerio = __importStar(require("cheerio"));
/**
 * Validates that a user-supplied URL is a safe public HTTP(S) URL (mitigates SSRF).
 */
function assertSafePublicUrl(rawUrl) {
    let parsed;
    try {
        parsed = new URL(rawUrl);
    }
    catch (_a) {
        throw new Error('Invalid URL format.');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Only http and https URLs are supported.');
    }
    const hostname = parsed.hostname.toLowerCase();
    const isPrivateOrLocal = hostname === 'localhost' ||
        hostname === 'metadata.google.internal' ||
        hostname.endsWith('.local') ||
        hostname.endsWith('.internal') ||
        /^127\./.test(hostname) ||
        /^10\./.test(hostname) ||
        /^169\.254\./.test(hostname) ||
        /^192\.168\./.test(hostname) ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(hostname) ||
        hostname === '::1' ||
        hostname === '0.0.0.0';
    if (isPrivateOrLocal) {
        throw new Error('URL host is not allowed.');
    }
    return parsed.toString();
}
class ScrapeError extends Error {
    constructor(message, status) {
        super(message);
        this.name = 'ScrapeError';
        this.status = status;
    }
}
exports.ScrapeError = ScrapeError;
/**
 * Strips HTML to basic text while isolating structured Recipe JSON-LD and the OpenGraph Image.
 */
async function scrapeRecipeTextAndImage(url) {
    const safeUrl = assertSafePublicUrl(url);
    try {
        const res = await fetch(safeUrl, {
            redirect: 'follow',
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                'Accept-Language': 'en-US,en;q=0.9',
                'Upgrade-Insecure-Requests': '1',
            }
        });
        if (!res.ok) {
            throw new ScrapeError(`HTTP ${res.status}`, res.status);
        }
        const html = await res.text();
        const $ = cheerio.load(html);
        // Extract OpenGraph Image
        const ogImage = $('meta[property="og:image"]').attr('content');
        // Extract Recipe JSON-LD structured data if present (most food blogs embed clean Schema.org Recipe JSON-LD)
        const jsonLdBlocks = [];
        $('script[type="application/ld+json"]').each((_i, el) => {
            var _a;
            const content = (_a = $(el).html()) === null || _a === void 0 ? void 0 : _a.trim();
            if (content && content.toLowerCase().includes('recipe')) {
                jsonLdBlocks.push(content);
            }
        });
        // Remove noisy text elements
        $('script, style, nav, footer, header, aside, .ad, .ads, .sidebar, iframe, noscript').remove();
        const cleanText = $('body').text().replace(/\s+/g, ' ').trim();
        const combinedText = jsonLdBlocks.length > 0
            ? `STRUCTURED RECIPE JSON-LD:\n${jsonLdBlocks.join('\n')}\n\nPAGE TEXT:\n${cleanText}`
            : cleanText;
        return { text: combinedText, imageUrl: ogImage };
    }
    catch (error) {
        console.error(`Error scraping ${url}:`, error);
        if (error instanceof ScrapeError) {
            throw error;
        }
        throw new ScrapeError('Failed to scrape the provided URL.');
    }
}
/**
 * Extracts outbound links securely from a Pinterest Board using the internal __PWS_DATA__ configuration
 */
async function extractPinterestBoardLinks(boardUrl) {
    var _a, _b;
    const safeUrl = assertSafePublicUrl(boardUrl);
    try {
        const res = await fetch(safeUrl, {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
                'Accept-Language': 'en-US,en;q=0.5',
            }
        });
        const html = await res.text();
        // 1. Try to parse the modern __PWS_INITIAL_PROPS__ JSON payload
        let rawUrls = [];
        try {
            const match = html.match(/<script id="__PWS_INITIAL_PROPS__" type="application\/json">([\s\S]*?)<\/script>/);
            if (match && match[1]) {
                const data = JSON.parse(match[1]);
                const pins = ((_a = data.initialReduxState) === null || _a === void 0 ? void 0 : _a.pins) || {};
                for (const key of Object.keys(pins)) {
                    if ((_b = pins[key]) === null || _b === void 0 ? void 0 : _b.link) {
                        rawUrls.push(pins[key].link);
                    }
                }
            }
        }
        catch (_c) {
            console.warn("Failed to parse __PWS_INITIAL_PROPS__, falling back to regex.");
        }
        // 2. Fallback regex if JSON parsing fails (handles JSON escaped slashes and quotes)
        if (rawUrls.length === 0) {
            const regexUrls = html.match(/https?:\\?\/\\?\/[^\s"'><\\]+/g) || [];
            rawUrls = regexUrls.map(u => u.replace(/\\/g, ''));
        }
        // 3. Filter out internal domains, assets, and standard tracking origins
        const uniqueRaw = Array.from(new Set(rawUrls)).filter((u) => {
            const L = u.toLowerCase();
            return !L.includes('pinterest.') &&
                !L.includes('pinimg.') &&
                !L.includes('w3.org') &&
                !L.includes('apple.com') &&
                !L.includes('google.com') &&
                !L.includes('amazon-adsystem') &&
                !L.includes('schema.org') &&
                !L.includes('github.com');
        });
        // 4. Clean up any escaped JSON entities from the Regex match
        const externalLinks = uniqueRaw.map((u) => u.replace(/\\u0026/g, '&').replace(/u0026/g, '&'));
        return externalLinks;
    }
    catch (error) {
        console.error(`Error processing Pinterest board ${boardUrl}:`, error);
        return [];
    }
}
//# sourceMappingURL=scrapers.js.map