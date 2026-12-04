import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useLibraryStore } from '../../stores/libraryStore';
import GlassModal from '../ui/GlassModal';
import GlassSelect from '../ui/GlassSelect';
import { LiquidGlassToggle } from '../ui/LiquidGlassToggle';
import { triggerAndroidHaptic } from '../../services/nativeAndroid';
import type { Playlist } from '../../types';

interface CreatePlaylistProps {
  isOpen: boolean;
  onClose: () => void;
  editPlaylist?: Playlist;
}

const TAG_SUGGESTIONS = [
  'chill',
  'workout',
  'focus',
  'vibes',
  'night',
  'travel',
  'party',
  'study',
  'favorites',
  'acoustic',
  'lofi',
  'electronic'
];

const GRADIENT_PALETTES = [
  { id: 'sunset', label: 'Sunset', gradient: 'from-rose-500 via-pink-500 to-purple-600' },
  { id: 'violet', label: 'Violet', gradient: 'from-violet-600 via-indigo-600 to-blue-500' },
  { id: 'cyan', label: 'Cyber', gradient: 'from-cyan-400 via-blue-500 to-indigo-600' },
  { id: 'emerald', label: 'Mint', gradient: 'from-emerald-400 via-teal-500 to-cyan-600' },
  { id: 'amber', label: 'Amber', gradient: 'from-amber-400 via-orange-500 to-rose-500' },
  { id: 'midnight', label: 'Dark', gradient: 'from-slate-700 via-purple-900 to-slate-950' }
];

export default function CreatePlaylist({ isOpen, onClose, editPlaylist }: CreatePlaylistProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [coverUrl, setCoverUrl] = useState('');
  const [selectedGradient, setSelectedGradient] = useState(GRADIENT_PALETTES[0].gradient);
  const [useCustomUrl, setUseCustomUrl] = useState(false);
  const [folderId, setFolderId] = useState('');
  const [tagInput, setTagInput] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [isPinned, setIsPinned] = useState(false);

  const folders = useLibraryStore((state) => state.folders);
  const createPlaylist = useLibraryStore((state) => state.createPlaylist);
  const updatePlaylist = useLibraryStore((state) => state.updatePlaylist);

  useEffect(() => {
    if (editPlaylist) {
      setName(editPlaylist.name);
      setDescription(editPlaylist.description || '');
      const initialCover = editPlaylist.coverUrl || editPlaylist.coverImage || '';
      setCoverUrl(initialCover);
      setUseCustomUrl(Boolean(initialCover && initialCover.startsWith('http')));
      setFolderId(editPlaylist.folderId || '');
      setTags(editPlaylist.tags || []);
      setIsPinned(Boolean(editPlaylist.isPinned));
    } else {
      setName('');
      setDescription('');
      setCoverUrl('');
      setUseCustomUrl(false);
      setFolderId('');
      setTags([]);
      setIsPinned(false);
      // Pick a random gradient for new playlist
      const randIdx = Math.floor(Math.random() * GRADIENT_PALETTES.length);
      setSelectedGradient(GRADIENT_PALETTES[randIdx].gradient);
    }
    setTagInput('');
  }, [editPlaylist, isOpen]);

  const handleAddTag = (rawTag: string) => {
    const clean = rawTag.trim().replace(/^#+/, '').toLowerCase();
    if (clean && !tags.includes(clean)) {
      triggerAndroidHaptic('light');
      setTags([...tags, clean]);
    }
    setTagInput('');
  };

  const handleRemoveTag = (tagToRemove: string) => {
    triggerAndroidHaptic('light');
    setTags(tags.filter((t) => t !== tagToRemove));
  };

  const handleTagKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      handleAddTag(tagInput);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    triggerAndroidHaptic('medium');
    const selectedFolder = folders.find((f) => f.id === folderId);

    let finalTags = [...tags];
    const pendingTag = tagInput.trim().replace(/^#+/, '').toLowerCase();
    if (pendingTag && !finalTags.includes(pendingTag)) {
      finalTags.push(pendingTag);
    }

    const finalCover = useCustomUrl ? coverUrl.trim() : '';

    if (editPlaylist) {
      updatePlaylist(editPlaylist.id, {
        name: name.trim(),
        description: description.trim(),
        coverUrl: finalCover,
        coverImage: finalCover,
        folderId: folderId || undefined,
        folder: selectedFolder ? selectedFolder.name : undefined,
        tags: finalTags,
        isPinned
      });
    } else {
      createPlaylist(name.trim(), description.trim(), finalCover, {
        folderId: folderId || undefined,
        folder: selectedFolder ? selectedFolder.name : undefined,
        tags: finalTags,
        isPinned
      });
    }

    onClose();
  };

  return (
    <GlassModal
      isOpen={isOpen}
      onClose={onClose}
      title={editPlaylist ? 'Edit Playlist' : 'New Playlist'}
      size="md"
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 text-white select-none">
        {/* ── Spatial Cover Stage & Identity Split ── */}
        <div className="relative p-5 rounded-3xl bg-gradient-to-br from-white/[0.07] via-white/[0.02] to-transparent ring-1 ring-white/15 overflow-hidden shadow-[0_24px_48px_rgba(0,0,0,0.45)]">
          {/* Specular Top Edge */}
          <div className="absolute inset-x-6 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/45 to-transparent pointer-events-none" />
          {/* Ambient Artwork Color Bleed */}
          <div
            className={`absolute -top-12 -left-12 w-56 h-56 rounded-full bg-gradient-to-br ${selectedGradient} opacity-25 blur-3xl pointer-events-none transition-all duration-500`}
          />

          <div className="relative z-10 flex flex-col sm:flex-row items-center sm:items-stretch gap-5">
            {/* Cover Artwork Stage */}
            <div className="flex flex-col items-center gap-3 flex-shrink-0">
              <div
                className={`relative w-32 h-32 sm:w-36 sm:h-36 rounded-2xl bg-gradient-to-br ${
                  useCustomUrl && coverUrl ? 'bg-black' : selectedGradient
                } ring-1 ring-white/25 flex items-center justify-center overflow-hidden shadow-[0_18px_40px_rgba(0,0,0,0.65)] transition-all duration-300`}
              >
                {/* Glass Sheen */}
                <div className="absolute inset-0 bg-gradient-to-tr from-black/25 via-transparent to-white/25 pointer-events-none" />
                {useCustomUrl && coverUrl ? (
                  <img
                    src={coverUrl}
                    alt="Playlist Cover"
                    className="w-full h-full object-cover"
                    onError={() => setUseCustomUrl(false)}
                  />
                ) : (
                  <div className="relative z-10 flex flex-col items-center justify-center p-2 text-center">
                    <span className="text-5xl font-black text-white drop-shadow-[0_4px_12px_rgba(0,0,0,0.45)]">
                      {name ? name.charAt(0).toUpperCase() : '♪'}
                    </span>
                    <span className="text-[9px] font-bold text-white/75 tracking-[0.22em] uppercase mt-1.5">
                      {tags[0] ? `#${tags[0]}` : 'MIX'}
                    </span>
                  </div>
                )}
              </div>

              {!useCustomUrl && (
                <div className="flex items-center gap-1.5 p-1.5 rounded-full bg-black/30 ring-1 ring-white/10">
                  {GRADIENT_PALETTES.map((pal) => (
                    <button
                      key={pal.id}
                      type="button"
                      onClick={() => {
                        triggerAndroidHaptic('light');
                        setSelectedGradient(pal.gradient);
                      }}
                      title={pal.label}
                      className={`w-4 h-4 rounded-full bg-gradient-to-br ${pal.gradient} transition-all cursor-pointer ${
                        selectedGradient === pal.gradient
                          ? 'ring-2 ring-white scale-115 shadow-md'
                          : 'opacity-65 hover:opacity-100 hover:scale-110'
                      }`}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* Title & Description */}
            <div className="flex flex-col justify-center gap-3 flex-1 w-full min-w-0">
              <div className="p-3.5 rounded-2xl bg-black/25 ring-1 ring-white/10 focus-within:ring-white/30 transition-all">
                <label className="block text-[10px] font-bold uppercase tracking-widest text-white/45 mb-1">
                  Title <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  placeholder="Midnight Resonance..."
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-transparent text-base sm:text-lg text-white font-black tracking-tight placeholder:text-white/25 focus:outline-none"
                  required
                  autoFocus
                />
              </div>

              <div className="p-3.5 rounded-2xl bg-black/25 ring-1 ring-white/10 focus-within:ring-white/30 transition-all flex-1">
                <label className="block text-[10px] font-bold uppercase tracking-widest text-white/45 mb-1">
                  Liner Notes
                </label>
                <textarea
                  placeholder="Describe the mood, tempo, or story behind this mix..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={2}
                  className="w-full bg-transparent text-xs text-white/90 placeholder:text-white/30 focus:outline-none resize-none leading-relaxed"
                />
              </div>
            </div>
          </div>
        </div>

        {/* ── Custom Cover Image URL Toggle ── */}
        <div className="p-3.5 rounded-2xl liquid-glass ring-1 ring-white/10 space-y-2.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex flex-col">
              <span className="text-xs font-bold text-white">Custom Artwork Image URL</span>
              <span className="text-[10px] text-white/50">Override the dynamic gradient with your own cover art</span>
            </div>
            <LiquidGlassToggle
              checked={useCustomUrl}
              onChange={(val) => {
                triggerAndroidHaptic('light');
                setUseCustomUrl(val);
              }}
              size="sm"
              activeColor="cyan"
            />
          </div>

          <AnimatePresence>
            {useCustomUrl && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden pt-1"
              >
                <input
                  type="url"
                  placeholder="https://example.com/cover.jpg"
                  value={coverUrl}
                  onChange={(e) => setCoverUrl(e.target.value)}
                  className="w-full h-10 px-3.5 rounded-xl bg-black/25 ring-1 ring-white/10 focus:ring-cyan-400/70 text-xs text-white placeholder:text-white/35 focus:outline-none transition-all"
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* ── Folder Shelf Selection ── */}
        {folders.length > 0 && (
          <div className="p-3.5 rounded-2xl liquid-glass ring-1 ring-white/10">
            <label className="block text-[10px] font-bold uppercase tracking-widest text-white/55 mb-2">
              Folder Shelf
            </label>
            <GlassSelect
              className="w-full"
              buttonClassName="w-full h-10 px-3.5 rounded-xl bg-black/25 ring-1 ring-white/10 text-xs text-white cursor-pointer flex items-center justify-between"
              value={folderId}
              onChange={(val) => {
                triggerAndroidHaptic('light');
                setFolderId(String(val));
              }}
              options={[
                { value: '', label: 'General Library (No Shelf)', icon: '📚' },
                ...folders.map((f) => ({
                  value: f.id,
                  label: f.name,
                  icon: f.icon || '📁'
                }))
              ]}
            />
          </div>
        )}

        {/* ── Smart Mood & Vibe Tags ── */}
        <div className="p-3.5 rounded-2xl liquid-glass ring-1 ring-white/10 space-y-2.5">
          <label className="block text-[10px] font-bold uppercase tracking-widest text-white/55">
            Vibe & Mood Tags
          </label>

          <div className="flex gap-2">
            <input
              type="text"
              placeholder="Type tag (e.g. chill, workout) and press Enter"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={handleTagKeyDown}
              className="flex-1 h-10 px-3.5 rounded-xl bg-black/25 ring-1 ring-white/10 focus:ring-cyan-400/70 text-xs text-white placeholder:text-white/35 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => handleAddTag(tagInput)}
              disabled={!tagInput.trim()}
              className="px-4 h-10 rounded-xl text-xs font-bold glass-button text-white disabled:opacity-40 cursor-pointer active:scale-95 transition-all"
            >
              + Add
            </button>
          </div>

          {/* Active Tags */}
          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {tags.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/20 ring-1 ring-indigo-400/30 text-indigo-200 text-xs font-semibold shadow-sm"
                >
                  #{tag}
                  <button
                    type="button"
                    onClick={() => handleRemoveTag(tag)}
                    className="hover:text-white ml-0.5 cursor-pointer text-indigo-300"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* Preset Suggestions */}
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[10px] text-white/40 uppercase font-semibold mr-1">Suggestions:</span>
            {TAG_SUGGESTIONS.filter((s) => !tags.includes(s)).slice(0, 7).map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => handleAddTag(suggestion)}
                className="px-2.5 py-1 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] ring-1 ring-white/10 text-[11px] text-white/75 hover:text-white transition-all cursor-pointer active:scale-95"
              >
                +{suggestion}
              </button>
            ))}
          </div>
        </div>

        {/* ── Pin to Top Switch ── */}
        <div
          className="flex items-center justify-between p-3.5 rounded-2xl liquid-glass ring-1 ring-white/10 hover:bg-white/[0.04] transition-colors cursor-pointer"
          onClick={() => {
            triggerAndroidHaptic('light');
            setIsPinned(!isPinned);
          }}
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-500/20 ring-1 ring-amber-400/30 flex items-center justify-center text-sm">
              📌
            </div>
            <div>
              <span className="text-xs font-bold text-white block">
                Pin to Top of Library
              </span>
              <span className="text-[10px] text-white/50 block">
                Keep prominently pinned on the top shelf of your library
              </span>
            </div>
          </div>

          <LiquidGlassToggle
            checked={isPinned}
            onChange={(val) => {
              triggerAndroidHaptic('light');
              setIsPinned(val);
            }}
            size="sm"
            activeColor="amber"
          />
        </div>

        {/* ── Footer Actions ── */}
        <div className="pt-3.5 pb-1 mt-2 border-t border-white/10 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/15 text-xs font-semibold text-white/80 hover:text-white transition-all cursor-pointer active:scale-95"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-5 py-2 rounded-full glass-button-primary border border-white/25 text-xs font-bold text-white inline-flex items-center gap-1.5 transition-all shadow-[0_4px_12px_rgba(250,45,72,0.28)] hover:scale-[1.02] active:scale-95 cursor-pointer"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4}>
              {editPlaylist ? (
                <polyline strokeLinecap="round" strokeLinejoin="round" points="20 6 9 17 4 12" />
              ) : (
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 5v14M5 12h14" />
              )}
            </svg>
            <span>{editPlaylist ? 'Save Changes' : 'Create Playlist'}</span>
          </button>
        </div>
      </form>
    </GlassModal>
  );
}
