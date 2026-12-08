"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.assertTikTokUrl = assertTikTokUrl;
exports.fetchTikTokOEmbed = fetchTikTokOEmbed;
exports.fetchOptionalTikTokTranscript = fetchOptionalTikTokTranscript;
const ALLOWED_TIKTOK_HOSTS = new Set([
    'tiktok.com',
    'www.tiktok.com',
    'm.tiktok.com',
    'vm.tiktok.com',
    'vt.tiktok.com',
]);
/**
 * Validates that the supplied URL is a genuine TikTok HTTPS/HTTP URL (prevents SSRF).
 */
function assertTikTokUrl(rawUrl) {
    let parsed;
    try {
        parsed = new URL(rawUrl.trim());
    }
    catch (_a) {
        throw new Error('Invalid TikTok URL format.');
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new Error('Only http and https TikTok URLs are supported.');
    }
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_TIKTOK_HOSTS.has(host)) {
        throw new Error('Please enter a valid TikTok URL (tiktok.com, vm.tiktok.com, or vt.tiktok.com).');
    }
    return parsed.toString();
}
/**
 * Uses TikTok's official public oEmbed endpoint to retrieve caption, creator, and thumbnail.
 * Works reliably from Google Cloud IPs without fragile HTML scraping.
 */
async function fetchTikTokOEmbed(rawUrl) {
    const safeUrl = assertTikTokUrl(rawUrl);
    // Resolve short links (vm.tiktok.com / vt.tiktok.com) if possible
    let canonicalUrl = safeUrl;
    const host = new URL(safeUrl).hostname.toLowerCase();
    if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com') {
        try {
            const headRes = await fetch(safeUrl, {
                method: 'GET',
                redirect: 'follow',
                headers: {
                    'User-Agent': 'Mozilla/5.0 (compatible; MealHouseBot/1.0)',
                },
                signal: AbortSignal.timeout(8000),
            });
            if (headRes.url && headRes.url.includes('tiktok.com')) {
                const resolved = new URL(headRes.url);
                canonicalUrl = `${resolved.origin}${resolved.pathname}`;
            }
        }
        catch (_a) {
            // Fall back to original short URL; TikTok oEmbed also accepts short links
        }
    }
    const oembedUrl = `https://www.tiktok.com/oembed?url=${encodeURIComponent(canonicalUrl)}`;
    const res = await fetch(oembedUrl, {
        headers: {
            'Accept': 'application/json',
            'User-Agent': 'Mozilla/5.0 (compatible; MealHouseBot/1.0)',
        },
        signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
        throw new Error(`TikTok oEmbed returned HTTP ${res.status}. Make sure the video is public.`);
    }
    const data = (await res.json());
    return {
        title: (data.title || '').trim(),
        authorName: (data.author_name || '').trim(),
        thumbnailUrl: data.thumbnail_url || undefined,
        canonicalUrl,
    };
}
/**
 * Optional enterprise transcript adapter (e.g., Supadata).
 * When SUPADATA_API_KEY is configured in functions/.env.<project>, pulls spoken transcripts
 * directly from the TikTok link for 1-click extraction without downloading the video.
 */
async function fetchOptionalTikTokTranscript(tiktokUrl) {
    const apiKey = process.env.SUPADATA_API_KEY;
    if (!apiKey)
        return null;
    try {
        const endpoint = `https://api.supadata.ai/v1/transcript?url=${encodeURIComponent(tiktokUrl)}&text=true`;
        const res = await fetch(endpoint, {
            headers: {
                'x-api-key': apiKey,
                'Accept': 'application/json',
            },
            signal: AbortSignal.timeout(15000),
        });
        if (!res.ok) {
            console.warn(`Optional transcript API returned HTTP ${res.status}`);
            return null;
        }
        const payload = (await res.json());
        if (typeof payload.content === 'string' && payload.content.trim().length > 0) {
            return payload.content.trim();
        }
        if (Array.isArray(payload.content)) {
            const joined = payload.content.map((c) => c.text || '').join(' ').trim();
            return joined.length > 0 ? joined : null;
        }
        return null;
    }
    catch (err) {
        console.warn('Optional transcript API failed, falling back to caption/video flow:', err);
        return null;
    }
}
//# sourceMappingURL=tiktok.js.map