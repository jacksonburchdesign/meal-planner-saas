import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import { ref, uploadBytesResumable } from 'firebase/storage';
import { Xmark, CloudUpload, RefreshDouble, Spark } from 'iconoir-react';
import { functions, storage } from '../../services/firebase/config';
import { useTheme } from '../../../context/ThemeContext';
import { Button, Input } from '../common';

interface TikTokMetadata {
  title: string;
  authorName: string;
  thumbnailUrl: string;
  canonicalUrl: string;
}

interface TikTokImportResponse {
  id?: string;
  needsVideo?: boolean;
  metadata?: TikTokMetadata;
}

const MAX_VIDEO_BYTES = 50 * 1024 * 1024; // 50MB

function TikTokIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M9 12a4 4 0 1 0 4 4V4a5 5 0 0 0 5 5" />
    </svg>
  );
}

export function ImportTikTokRecipe() {
  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<'link' | 'video'>('link');
  const [url, setUrl] = useState('');
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [metadata, setMetadata] = useState<TikTokMetadata | null>(null);
  const [loading, setLoading] = useState(false);
  const [statusLabel, setStatusLabel] = useState('');
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const { familyId } = useTheme();

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) {
        setIsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, loading]);

  const resetState = () => {
    setMode('link');
    setUrl('');
    setVideoFile(null);
    setMetadata(null);
    setStatusLabel('');
    setUploadProgress(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleLinkImport = async () => {
    if (!url.trim()) return;
    setLoading(true);
    setError(null);
    setStatusLabel('Fetching TikTok post & analyzing recipe...');

    try {
      const importTikTok = httpsCallable<{ url: string }, TikTokImportResponse>(
        functions,
        'importRecipeFromTikTok'
      );
      const res = await importTikTok({ url: url.trim() });

      if (res.data?.id) {
        setIsOpen(false);
        resetState();
        navigate(`/recipes/${res.data.id}`);
        return;
      }

      if (res.data?.needsVideo && res.data.metadata) {
        setMetadata(res.data.metadata);
        setMode('video');
        setError(null);
        return;
      }

      setError('Could not find a recipe in this TikTok link. Try uploading the saved video.');
    } catch (err: unknown) {
      console.error('TikTok link import failed:', err);
      setError(err instanceof Error ? err.message : 'Failed to parse TikTok link.');
    } finally {
      setLoading(false);
      setStatusLabel('');
    }
  };

  const handleVideoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('video/')) {
      setError('Please select a valid video file (.mp4, .mov, or .webm).');
      return;
    }
    if (file.size > MAX_VIDEO_BYTES) {
      setError('Video must be under 50 MB.');
      return;
    }

    setError(null);
    setVideoFile(file);
  };

  const handleVideoImport = async () => {
    if (!videoFile || !familyId) return;
    setLoading(true);
    setError(null);
    setUploadProgress(0);
    setStatusLabel('Uploading video securely...');

    try {
      const safeName = videoFile.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const storagePath = `families/${familyId}/imports/${Date.now()}_${safeName}`;
      const videoRef = ref(storage, storagePath);

      await new Promise<void>((resolve, reject) => {
        const task = uploadBytesResumable(videoRef, videoFile, {
          contentType: videoFile.type || 'video/mp4',
        });
        task.on(
          'state_changed',
          (snapshot) => {
            const pct = Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
            setUploadProgress(pct);
          },
          reject,
          () => resolve()
        );
      });

      setUploadProgress(null);
      setStatusLabel('AI is watching & listening to extract the recipe...');

      const importTikTok = httpsCallable<
        {
          storagePath: string;
          mimeType: string;
          url?: string;
          thumbnailUrl?: string;
          captionHint?: string;
        },
        TikTokImportResponse
      >(functions, 'importRecipeFromTikTok');

      const res = await importTikTok({
        storagePath,
        mimeType: videoFile.type || 'video/mp4',
        url: metadata?.canonicalUrl || url.trim() || undefined,
        thumbnailUrl: metadata?.thumbnailUrl || undefined,
        captionHint: metadata?.title
          ? `${metadata.authorName ? `Creator: ${metadata.authorName}. ` : ''}Caption: ${metadata.title}`
          : undefined,
      });

      if (res.data?.id) {
        setIsOpen(false);
        resetState();
        navigate(`/recipes/${res.data.id}`);
        return;
      }

      setError('AI could not extract a recipe from this video. Try a clearer clip.');
    } catch (err: unknown) {
      console.error('TikTok video import failed:', err);
      setError(err instanceof Error ? err.message : 'Failed to extract recipe from video.');
    } finally {
      setLoading(false);
      setStatusLabel('');
      setUploadProgress(null);
    }
  };

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        title="Import recipe from TikTok"
        aria-label="Import recipe from TikTok"
        className="w-10 h-10 rounded-full flex items-center justify-center text-stone-600 hover:bg-stone-100 transition-colors active:scale-95"
      >
        <TikTokIcon className="w-[21px] h-[21px]" />
      </button>

      {isOpen && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-zinc-900/60 backdrop-blur-sm animate-in fade-in duration-200"
            onClick={() => !loading && setIsOpen(false)}
          />

          <div className="bg-white/95 backdrop-blur-3xl border-t border-white/40 w-full max-w-sm rounded-[32px] p-6 relative z-10 animate-in zoom-in-95 duration-200 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-full bg-zinc-900 text-white flex items-center justify-center">
                  <TikTokIcon className="w-4 h-4" />
                </span>
                <h3 className="font-bold text-[19px] text-zinc-900 tracking-tight">Import TikTok</h3>
              </div>
              <button
                onClick={() => !loading && setIsOpen(false)}
                aria-label="Close TikTok importer"
                className="text-zinc-400 p-1.5 hover:bg-zinc-100 rounded-full transition-colors"
              >
                <Xmark className="w-5 h-5 stroke-[2.5]" />
              </button>
            </div>

            <div className="flex gap-2 p-1 bg-zinc-100 rounded-2xl mb-4">
              <button
                type="button"
                disabled={loading}
                onClick={() => { setMode('link'); setError(null); }}
                className={`flex-1 py-2 rounded-xl text-[13px] font-bold transition-all ${mode === 'link' ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-700'}`}
              >
                Paste Link
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => { setMode('video'); setError(null); }}
                className={`flex-1 py-2 rounded-xl text-[13px] font-bold transition-all ${mode === 'video' ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-700'}`}
              >
                Upload Video
              </button>
            </div>

            {metadata && mode === 'video' && (
              <div className="flex items-center gap-3 p-3 mb-4 bg-amber-50/90 border border-amber-200/70 rounded-2xl">
                {metadata.thumbnailUrl && (
                  <img
                    src={metadata.thumbnailUrl}
                    alt={metadata.title || 'TikTok preview'}
                    className="w-12 h-14 rounded-xl object-cover flex-shrink-0 border border-amber-200/50"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-bold text-amber-900 leading-snug">
                    Recipe is spoken in this video
                  </p>
                  <p className="text-[11.5px] text-amber-800/90 leading-snug mt-0.5">
                    Tap <strong>Share → Save video</strong> in TikTok, then upload it below so AI can watch &amp; listen.
                  </p>
                </div>
              </div>
            )}

            {!metadata && (
              <p className="text-[14px] text-zinc-500 mb-4 font-medium leading-relaxed">
                {mode === 'link'
                  ? 'Paste a public TikTok recipe link. If the recipe is in the caption, AI extracts it instantly.'
                  : 'Upload a saved TikTok cooking video (.mp4 or .mov). AI watches the steps and listens to the audio to build your recipe.'}
              </p>
            )}

            {error && (
              <div className="p-3 bg-danger-50 text-danger-700 text-[13.5px] font-semibold rounded-xl mb-4 text-center border border-danger-100">
                {error}
              </div>
            )}

            {mode === 'link' ? (
              <>
                <Input
                  type="url"
                  placeholder="https://www.tiktok.com/@chef/video/..."
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  disabled={loading}
                  className="mb-5 !text-[15px]"
                />
                <Button
                  variant="primary"
                  className="w-full h-[52px] text-[16px] !rounded-2xl flex items-center justify-center gap-2"
                  onClick={handleLinkImport}
                  disabled={loading || !url.trim()}
                >
                  {loading ? (
                    <>
                      <RefreshDouble className="w-5 h-5 animate-spin" />
                      Analyzing TikTok...
                    </>
                  ) : (
                    <>
                      <Spark className="w-5 h-5 stroke-[2]" />
                      Extract Recipe
                    </>
                  )}
                </Button>
              </>
            ) : (
              <>
                <div className="relative w-full min-h-[124px] rounded-2xl border-2 border-dashed border-zinc-200 bg-zinc-50/70 hover:bg-zinc-50 transition-colors flex flex-col items-center justify-center p-4 mb-4 cursor-pointer text-center">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="video/mp4,video/quicktime,video/webm,video/*"
                    disabled={loading}
                    onChange={handleVideoFileChange}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                  />
                  <CloudUpload className="w-8 h-8 text-zinc-400 mb-2 stroke-[1.6]" />
                  {videoFile ? (
                    <>
                      <p className="text-[13.5px] font-bold text-zinc-800 truncate max-w-full px-2">
                        {videoFile.name}
                      </p>
                      <p className="text-[12px] text-zinc-400 font-medium mt-0.5">
                        {(videoFile.size / (1024 * 1024)).toFixed(1)} MB • Tap to change
                      </p>
                    </>
                  ) : (
                    <>
                      <span className="text-[13.5px] font-bold text-zinc-600">Tap to choose saved video</span>
                      <span className="text-[11.5px] text-zinc-400 font-medium mt-0.5">MP4, MOV, or WebM up to 50 MB</span>
                    </>
                  )}
                </div>

                {uploadProgress !== null && (
                  <div className="mb-4">
                    <div className="flex justify-between text-[12px] font-bold text-zinc-500 mb-1">
                      <span>Uploading video</span>
                      <span>{uploadProgress}%</span>
                    </div>
                    <div className="w-full h-2 bg-zinc-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-primary-500 transition-all duration-200"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                  </div>
                )}

                {loading && statusLabel && (
                  <p className="text-[12.5px] font-semibold text-zinc-500 text-center mb-3 animate-pulse">
                    {statusLabel}
                  </p>
                )}

                <Button
                  variant="primary"
                  className="w-full h-[52px] text-[16px] !rounded-2xl flex items-center justify-center gap-2"
                  onClick={handleVideoImport}
                  disabled={loading || !videoFile}
                >
                  {loading ? (
                    <>
                      <RefreshDouble className="w-5 h-5 animate-spin" />
                      Processing Video...
                    </>
                  ) : (
                    <>
                      <Spark className="w-5 h-5 stroke-[2]" />
                      Watch &amp; Extract Recipe
                    </>
                  )}
                </Button>
                <p className="text-[11.5px] text-zinc-400 text-center font-medium mt-3">
                  Videos are automatically deleted right after extraction.
                </p>
              </>
            )}
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
