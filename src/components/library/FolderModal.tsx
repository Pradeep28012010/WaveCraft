import React, { useState, useEffect } from 'react';
import { useLibraryStore } from '../../stores/libraryStore';
import GlassModal from '../ui/GlassModal';
import GlassButton from '../ui/GlassButton';
import type { PlaylistFolder } from '../../types';

interface FolderModalProps {
  isOpen: boolean;
  onClose: () => void;
  editFolder?: PlaylistFolder | null;
}

const PRESET_COLORS = [
  { name: 'Indigo', hex: '#6366f1' },
  { name: 'Purple', hex: '#8b5cf6' },
  { name: 'Pink', hex: '#ec4899' },
  { name: 'Rose', hex: '#f43f5e' },
  { name: 'Emerald', hex: '#10b981' },
  { name: 'Cyan', hex: '#06b6d4' },
  { name: 'Blue', hex: '#3b82f6' },
  { name: 'Amber', hex: '#f59e0b' },
  { name: 'Lime', hex: '#84cc16' },
  { name: 'Ruby', hex: '#e11d48' },
];

const PRESET_ICONS = [
  '📁', '🎧', '⚡', '🏋️', '💻', '🌙', 
  '🚗', '🔥', '☕', '🎮', '🪐', '🌴', 
  '📚', '💖', '🎸', '🚀', '✨', '🔮'
];

export default function FolderModal({ isOpen, onClose, editFolder }: FolderModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState('#6366f1');
  const [icon, setIcon] = useState('📁');

  const createFolder = useLibraryStore((state) => state.createFolder);
  const updateFolder = useLibraryStore((state) => state.updateFolder);

  useEffect(() => {
    if (editFolder) {
      setName(editFolder.name);
      setDescription(editFolder.description || '');
      setColor(editFolder.color || '#6366f1');
      setIcon(editFolder.icon || '📁');
    } else {
      setName('');
      setDescription('');
      setColor('#6366f1');
      setIcon('📁');
    }
  }, [editFolder, isOpen]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    if (editFolder) {
      updateFolder(editFolder.id, {
        name: name.trim(),
        description: description.trim(),
        color,
        icon
      });
    } else {
      createFolder(name.trim(), color, icon, description.trim());
    }

    onClose();
  };

  return (
    <GlassModal
      isOpen={isOpen}
      onClose={onClose}
      title={editFolder ? 'Edit Folder' : 'Create New Folder'}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-5 text-white p-1 select-none">
        {/* 3D Layered Glass Folder Silhouette Preview */}
        <div className="relative pt-3">
          {/* Folder Tab Silhouette */}
          <div
            className="ml-4 w-28 h-5 rounded-t-xl backdrop-blur-xl border-t border-x border-white/20 transition-colors duration-300 flex items-center px-3"
            style={{ backgroundColor: `${color}30` }}
          >
            <span className="text-[9px] font-black uppercase tracking-[0.18em] text-white/75">Shelf</span>
          </div>
          {/* Folder Glass Body */}
          <div
            className="relative p-5 rounded-3xl rounded-tl-xl ring-1 ring-white/20 transition-all duration-300 flex items-center gap-4 overflow-hidden backdrop-blur-2xl shadow-[0_24px_48px_rgba(0,0,0,0.55)]"
            style={{
              background: `linear-gradient(135deg, ${color}33 0%, rgba(16, 18, 28, 0.72) 65%, rgba(255, 255, 255, 0.04) 100%)`
            }}
          >
            {/* Specular Top Rim */}
            <div className="absolute inset-x-4 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/50 to-transparent pointer-events-none" />
            {/* Ambient Aura Orb */}
            <div
              className="absolute -right-10 -bottom-10 w-36 h-36 rounded-full blur-2xl opacity-45 pointer-events-none transition-colors duration-300"
              style={{ backgroundColor: color }}
            />
            <div
              className="relative z-10 w-16 h-16 rounded-2xl flex items-center justify-center text-3xl flex-shrink-0 ring-1 ring-white/25 transition-all duration-300"
              style={{
                background: `linear-gradient(145deg, ${color}55, ${color}20)`,
                boxShadow: `0 10px 28px ${color}45, inset 0 1px 0 rgba(255,255,255,0.35)`
              }}
            >
              {icon}
            </div>
            <div className="relative z-10 min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h4 className="text-lg sm:text-xl font-black tracking-tight truncate text-white">
                  {name.trim() || 'Untitled Shelf'}
                </h4>
              </div>
              <p className="text-xs text-white/60 truncate mt-0.5">
                {description.trim() || 'Curated playlist collection'}
              </p>
              <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/[0.08] ring-1 ring-white/10 text-[10px] font-semibold text-white/75">
                <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: color }} />
                <span>Smart Library Shelf</span>
              </div>
            </div>
          </div>
        </div>

        {/* Identity Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="p-3.5 rounded-2xl bg-white/[0.03] ring-1 ring-white/10 focus-within:ring-white/30 transition-all">
            <label className="block text-[10px] font-bold text-white/50 mb-1 uppercase tracking-widest">
              Shelf Name <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              placeholder="e.g., Late Night Drives"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-transparent text-sm text-white font-bold placeholder:text-white/30 focus:outline-none"
              required
              autoFocus
            />
          </div>

          <div className="p-3.5 rounded-2xl bg-white/[0.03] ring-1 ring-white/10 focus-within:ring-white/30 transition-all">
            <label className="block text-[10px] font-bold text-white/50 mb-1 uppercase tracking-widest">
              Subtitle
            </label>
            <input
              type="text"
              placeholder="Optional mood or note..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full bg-transparent text-sm text-white/90 font-medium placeholder:text-white/30 focus:outline-none"
            />
          </div>
        </div>

        {/* Sculpted Icon & Aura Matrix */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <div className="sm:col-span-7 p-3.5 rounded-2xl bg-white/[0.03] ring-1 ring-white/10">
            <label className="block text-[10px] font-bold text-white/50 mb-2.5 uppercase tracking-widest">
              Glyph
            </label>
            <div className="grid grid-cols-6 gap-1.5">
              {PRESET_ICONS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => setIcon(emoji)}
                  className={`h-9 rounded-xl flex items-center justify-center text-base transition-all cursor-pointer ${
                    icon === emoji
                      ? 'ring-2 ring-white scale-105 bg-white/20 shadow-md'
                      : 'bg-white/[0.03] hover:bg-white/[0.1] hover:scale-105'
                  }`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          </div>

          <div className="sm:col-span-5 p-3.5 rounded-2xl bg-white/[0.03] ring-1 ring-white/10 flex flex-col justify-between">
            <label className="block text-[10px] font-bold text-white/50 mb-2.5 uppercase tracking-widest">
              Aura Tint
            </label>
            <div className="grid grid-cols-5 gap-2.5 my-auto">
              {PRESET_COLORS.map((c) => (
                <button
                  key={c.hex}
                  type="button"
                  title={c.name}
                  onClick={() => setColor(c.hex)}
                  className={`w-7 h-7 rounded-full transition-all cursor-pointer mx-auto ${
                    color === c.hex ? 'ring-2 ring-white scale-115' : 'hover:scale-110 opacity-75 hover:opacity-100'
                  }`}
                  style={{
                    backgroundColor: c.hex,
                    boxShadow: color === c.hex ? `0 0 18px ${c.hex}` : undefined
                  }}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex justify-end gap-2.5 pt-2 border-t border-white/[0.08]">
          <GlassButton type="button" variant="ghost" onClick={onClose}>
            Cancel
          </GlassButton>
          <GlassButton type="submit" variant="primary">
            {editFolder ? 'Save Shelf' : 'Create Shelf'}
          </GlassButton>
        </div>
      </form>
    </GlassModal>
  );
}
