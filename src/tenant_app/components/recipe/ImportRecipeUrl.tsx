import { useState } from 'react';
import { createPortal } from 'react-dom';
import { functions } from '../../services/firebase/config';
import { httpsCallable } from 'firebase/functions';
import { Link, Xmark } from 'iconoir-react';
import { Button, Input } from '../common';
import { useNavigate } from 'react-router-dom';
import { useTheme } from '../../../context/ThemeContext';

export function ImportRecipeUrl() {
  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<'url' | 'text'>('url');
  const [url, setUrl] = useState('');
  const [rawText, setRawText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  const { familyId } = useTheme();

  const handleImport = async () => {
    if (mode === 'url' && !url.trim()) return;
    if (mode === 'text' && !rawText.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const importRecipe = httpsCallable<
        { url?: string; rawText?: string; familyId: string },
        { id: string }
      >(functions, 'importRecipeFromUrl');

      const response = await importRecipe(
        mode === 'url'
          ? { url: url.trim(), familyId }
          : { url: url.trim() || undefined, rawText: rawText.trim(), familyId }
      );

      setIsOpen(false);
      setUrl('');
      setRawText('');
      setMode('url');
      navigate(`/recipes/${response.data.id}`);
    } catch (err: unknown) {
      console.error(err);
      const message = err instanceof Error ? err.message : 'Failed to import recipe.';
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        title="Import recipe from URL or text"
        aria-label="Import recipe from URL or text"
        className="w-10 h-10 rounded-full flex items-center justify-center text-stone-600 hover:bg-stone-100 transition-colors active:scale-95"
      >
        <Link className="w-[22px] h-[22px] stroke-[2]" />
      </button>

      {isOpen && createPortal(
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-zinc-900/60 backdrop-blur-sm animate-in fade-in duration-200" onClick={() => !loading && setIsOpen(false)} />

          <div className="bg-white/95 backdrop-blur-3xl border-t border-white/40 w-full max-w-sm rounded-[32px] p-6 relative z-10 animate-in zoom-in-95 duration-200 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-[19px] text-zinc-900 tracking-tight">Import Recipe</h3>
              <button onClick={() => !loading && setIsOpen(false)} className="text-zinc-400 p-1.5 hover:bg-zinc-100 rounded-full transition-colors">
                <Xmark className="w-5 h-5 stroke-[2.5]" />
              </button>
            </div>

            <div className="flex gap-2 p-1 bg-zinc-100 rounded-2xl mb-4">
              <button
                type="button"
                disabled={loading}
                onClick={() => { setMode('url'); setError(null); }}
                className={`flex-1 py-2 rounded-xl text-[13px] font-bold transition-all ${mode === 'url' ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-700'}`}
              >
                From URL
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => { setMode('text'); setError(null); }}
                className={`flex-1 py-2 rounded-xl text-[13px] font-bold transition-all ${mode === 'text' ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-700'}`}
              >
                Paste Text
              </button>
            </div>

            <p className="text-[14px] text-zinc-500 mb-4 font-medium leading-relaxed">
              {mode === 'url'
                ? 'Extract only the ingredients and instructions from any food blog. (Skip the ads and life stories!)'
                : 'If a blog blocks automatic importing, copy and paste the recipe text below and AI will format it for you.'}
            </p>

            {error && (
              <div className="p-3 bg-danger-50 text-danger-700 text-[13.5px] font-semibold rounded-xl mb-4 text-center border border-danger-100 space-y-2">
                <p>{error}</p>
                {mode === 'url' && (
                  <button
                    type="button"
                    onClick={() => { setMode('text'); setError(null); }}
                    className="text-[13px] font-bold underline text-danger-800 hover:opacity-80"
                  >
                    Switch to Paste Text →
                  </button>
                )}
              </div>
            )}

            {mode === 'url' ? (
              <Input
                type="url"
                placeholder="https://www.example.com/..."
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                disabled={loading}
                className="mb-5 !text-[15px]"
              />
            ) : (
              <textarea
                rows={6}
                placeholder="Paste recipe title, ingredients, and instructions here..."
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                disabled={loading}
                className="w-full mb-5 p-3.5 rounded-2xl border border-zinc-200 bg-white text-[14px] text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-primary-500/25 resize-none"
              />
            )}

            <Button
              variant="primary"
              className="w-full h-[52px] text-[16px] !rounded-2xl"
              onClick={handleImport}
              disabled={loading || (mode === 'url' ? !url.trim() : !rawText.trim())}
            >
              {loading ? 'Extracting Recipe...' : 'Import Recipe'}
            </Button>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
