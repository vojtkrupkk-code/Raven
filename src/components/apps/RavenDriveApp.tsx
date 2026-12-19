import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  Clock,
  Download,
  File,
  FileImage,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  DriveItem,
  deleteDriveBlob,
  formatBytesCs,
  getDriveBlob,
  loadDriveItems,
  putDriveBlob,
  saveDriveItems,
} from '../../core/driveStorage';

type DriveSection = 'my-drive' | 'starred' | 'recent' | 'trash';
type ViewMode = 'grid' | 'list';

const STORAGE_QUOTA_BYTES = 250 * 1024 * 1024; // 250 MB local browser storage indicator

function isTextEditable(item: DriveItem): boolean {
  return (
    item.kind === 'document' ||
    item.mimeType.startsWith('text/') ||
    item.name.endsWith('.txt') ||
    item.name.endsWith('.md') ||
    item.name.endsWith('.json')
  );
}

export const RavenDriveApp: React.FC = () => {
  const [items, setItems] = useState<DriveItem[]>(() => loadDriveItems());
  const [section, setSection] = useState<DriveSection>('my-drive');
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  // Modals
  const [folderModalOpen, setFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const [renameTarget, setRenameTarget] = useState<DriveItem | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const [activeDoc, setActiveDoc] = useState<DriveItem | null>(null);
  const [docTitle, setDocTitle] = useState('');
  const [docContent, setDocContent] = useState('');

  const [previewItem, setPreviewItem] = useState<{ item: DriveItem; objectUrl: string } | null>(
    null
  );

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    saveDriveItems(items);
  }, [items]);

  useEffect(() => {
    return () => {
      if (previewItem?.objectUrl) {
        URL.revokeObjectURL(previewItem.objectUrl);
      }
    };
  }, [previewItem]);

  const totalUsedBytes = useMemo(
    () => items.reduce((acc, item) => acc + (item.sizeBytes || 0), 0),
    [items]
  );

  const breadcrumbs = useMemo(() => {
    if (section !== 'my-drive') return [];
    const chain: DriveItem[] = [];
    let cursor = currentFolderId;
    const guard = new Set<string>();
    while (cursor && !guard.has(cursor)) {
      guard.add(cursor);
      const found = items.find((i) => i.id === cursor && i.kind === 'folder');
      if (!found) break;
      chain.unshift(found);
      cursor = found.parentId;
    }
    return chain;
  }, [items, currentFolderId, section]);

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let list = items;

    if (section === 'trash') {
      list = list.filter((i) => i.trashed);
    } else {
      list = list.filter((i) => !i.trashed);
      if (section === 'starred') {
        list = list.filter((i) => i.starred);
      } else if (section === 'recent') {
        list = [...list].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 24);
      } else if (!q) {
        list = list.filter((i) => i.parentId === currentFolderId);
      }
    }

    if (q) {
      list = list.filter((i) => i.name.toLowerCase().includes(q));
    }

    return [...list].sort((a, b) => {
      if (a.kind === 'folder' && b.kind !== 'folder') return -1;
      if (a.kind !== 'folder' && b.kind === 'folder') return 1;
      return b.updatedAt - a.updatedAt;
    });
  }, [items, section, currentFolderId, searchQuery]);

  const handleCreateFolder = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newFolderName.trim();
    if (!name) return;
    const now = Date.now();
    const folder: DriveItem = {
      id: `folder-${now}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      kind: 'folder',
      parentId: section === 'my-drive' ? currentFolderId : null,
      mimeType: 'inode/directory',
      sizeBytes: 0,
      starred: false,
      trashed: false,
      createdAt: now,
      updatedAt: now,
    };
    setItems((prev) => [folder, ...prev]);
    setNewFolderName('');
    setFolderModalOpen(false);
    setSection('my-drive');
  };

  const handleCreateDocument = () => {
    const now = Date.now();
    const doc: DriveItem = {
      id: `doc-${now}-${Math.random().toString(36).slice(2, 6)}`,
      name: 'Nová poznámka.txt',
      kind: 'document',
      parentId: section === 'my-drive' ? currentFolderId : null,
      mimeType: 'text/plain',
      sizeBytes: 0,
      starred: false,
      trashed: false,
      createdAt: now,
      updatedAt: now,
      textContent: '',
    };
    setItems((prev) => [doc, ...prev]);
    setActiveDoc(doc);
    setDocTitle(doc.name);
    setDocContent('');
    setNewMenuOpen(false);
    setSection('my-drive');
  };

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const parentId = section === 'my-drive' ? currentFolderId : null;
    const created: DriveItem[] = [];

    for (const file of files) {
      const now = Date.now();
      const id = `file-${now}-${Math.random().toString(36).slice(2, 7)}`;
      const isText =
        file.type.startsWith('text/') ||
        file.name.endsWith('.txt') ||
        file.name.endsWith('.md') ||
        file.name.endsWith('.json');

      if (isText && file.size < 512 * 1024) {
        const text = await file.text();
        created.push({
          id,
          name: file.name,
          kind: 'document',
          parentId,
          mimeType: file.type || 'text/plain',
          sizeBytes: file.size,
          starred: false,
          trashed: false,
          createdAt: now,
          updatedAt: now,
          textContent: text,
        });
      } else {
        const stored = await putDriveBlob(id, file);
        created.push({
          id,
          name: file.name,
          kind: 'file',
          parentId,
          mimeType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
          starred: false,
          trashed: false,
          createdAt: now,
          updatedAt: now,
          hasBlob: stored,
        });
      }
    }

    setItems((prev) => [...created, ...prev]);
    setSection('my-drive');
    setNewMenuOpen(false);
  };

  const handleOpenItem = async (item: DriveItem) => {
    if (item.trashed) return;
    if (item.kind === 'folder') {
      setSection('my-drive');
      setCurrentFolderId(item.id);
      setSearchQuery('');
      return;
    }
    if (isTextEditable(item)) {
      setActiveDoc(item);
      setDocTitle(item.name);
      setDocContent(item.textContent ?? '');
      return;
    }
    if (item.hasBlob) {
      const blob = await getDriveBlob(item.id);
      if (blob) {
        if (previewItem?.objectUrl) URL.revokeObjectURL(previewItem.objectUrl);
        const url = URL.createObjectURL(blob);
        setPreviewItem({ item, objectUrl: url });
      }
    }
  };

  const handleSaveDoc = () => {
    if (!activeDoc) return;
    const cleanName = docTitle.trim() || 'Bez názvu.txt';
    const byteSize = new Blob([docContent]).size;
    setItems((prev) =>
      prev.map((i) =>
        i.id === activeDoc.id
          ? {
              ...i,
              name: cleanName,
              textContent: docContent,
              sizeBytes: byteSize,
              updatedAt: Date.now(),
            }
          : i
      )
    );
    setActiveDoc(null);
  };

  const handleDownloadItem = async (item: DriveItem) => {
    let blob: Blob | null = null;
    if (item.hasBlob) {
      blob = await getDriveBlob(item.id);
    } else if (item.textContent !== undefined) {
      blob = new Blob([item.textContent], { type: item.mimeType || 'text/plain;charset=utf-8' });
    }
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = item.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const toggleStar = (id: string) => {
    setItems((prev) =>
      prev.map((i) => (i.id === id ? { ...i, starred: !i.starred, updatedAt: Date.now() } : i))
    );
  };

  const moveToTrash = (id: string) => {
    setItems((prev) =>
      prev.map((i) => (i.id === id ? { ...i, trashed: true, updatedAt: Date.now() } : i))
    );
  };

  const restoreFromTrash = (id: string) => {
    setItems((prev) =>
      prev.map((i) => (i.id === id ? { ...i, trashed: false, updatedAt: Date.now() } : i))
    );
  };

  const deletePermanently = async (id: string) => {
    const target = items.find((i) => i.id === id);
    if (target?.hasBlob) {
      await deleteDriveBlob(id);
    }
    setItems((prev) => prev.filter((i) => i.id !== id && i.parentId !== id));
  };

  const emptyTrash = async () => {
    const trashed = items.filter((i) => i.trashed);
    for (const item of trashed) {
      if (item.hasBlob) await deleteDriveBlob(item.id);
    }
    setItems((prev) => prev.filter((i) => !i.trashed));
  };

  const handleRenameSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget) return;
    const clean = renameValue.trim();
    if (!clean) return;
    setItems((prev) =>
      prev.map((i) => (i.id === renameTarget.id ? { ...i, name: clean, updatedAt: Date.now() } : i))
    );
    setRenameTarget(null);
  };

  const renderItemIcon = (item: DriveItem) => {
    if (item.kind === 'folder') {
      return <Folder className="w-6 h-6 text-[#4E51C7] dark:text-[#9CA0FF] fill-current/20" />;
    }
    if (item.mimeType.startsWith('image/')) {
      return <FileImage className="w-6 h-6 text-rose-500" />;
    }
    if (isTextEditable(item)) {
      return <FileText className="w-6 h-6 text-sky-600 dark:text-sky-400" />;
    }
    return <File className="w-6 h-6 text-slate-500 dark:text-slate-300" />;
  };

  const storagePercent = Math.min(100, Math.round((totalUsedBytes / STORAGE_QUOTA_BYTES) * 100));

  return (
    <div
      className="min-h-full bg-gradient-to-br from-[#DCE0FC] via-[#F2F0FA] to-[#FDEEE6] dark:from-[#0E1226] dark:via-[#141830] dark:to-[#1E1A2E] text-slate-900 dark:text-slate-100"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        void handleUploadFiles(e.dataTransfer.files);
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          void handleUploadFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
          {/* Left Drive Sidebar */}
          <aside className="md:col-span-3 rounded-3xl bg-white/80 dark:bg-[#191E38]/80 backdrop-blur-xl border border-white/80 dark:border-white/10 shadow-xl shadow-indigo-950/5 p-4">
            <div className="flex items-center gap-2.5 px-2 mb-5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#5B5FD6] to-[#3B3E9C] text-white flex items-center justify-center shadow-md shadow-indigo-500/20">
                <HardDrive className="w-4 h-4" />
              </div>
              <div>
                <h1 className="text-base font-semibold text-slate-900 dark:text-white leading-tight">
                  Raven Disk
                </h1>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Osobní úložiště souborů
                </p>
              </div>
            </div>

            {/* + Nový button */}
            <div className="relative mb-4">
              <button
                type="button"
                onClick={() => setNewMenuOpen((o) => !o)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-[#4E51C7] hover:bg-[#4144B3] text-white text-sm font-semibold shadow-md shadow-indigo-500/25 transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Nový
              </button>

              {newMenuOpen && (
                <div className="absolute left-0 right-0 mt-2 rounded-2xl bg-white dark:bg-[#202647] border border-slate-200 dark:border-white/15 shadow-xl p-1.5 z-20">
                  <button
                    type="button"
                    onClick={() => {
                      setNewMenuOpen(false);
                      setFolderModalOpen(true);
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-slate-700 dark:text-slate-100 hover:bg-indigo-50 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <FolderPlus className="w-4 h-4 text-[#4E51C7] dark:text-[#9CA0FF]" />
                    Nová složka
                  </button>
                  <button
                    type="button"
                    onClick={handleCreateDocument}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-slate-700 dark:text-slate-100 hover:bg-indigo-50 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <FileText className="w-4 h-4 text-sky-500" />
                    Nový textový dokument
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewMenuOpen(false);
                      fileInputRef.current?.click();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm text-slate-700 dark:text-slate-100 hover:bg-indigo-50 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-emerald-500" />
                    Nahrát soubory z PC
                  </button>
                </div>
              )}
            </div>

            <nav className="space-y-1">
              {[
                { id: 'my-drive' as const, label: 'Můj disk', icon: HardDrive },
                { id: 'starred' as const, label: 'S hvězdičkou', icon: Star },
                { id: 'recent' as const, label: 'Nedávné', icon: Clock },
                { id: 'trash' as const, label: 'Koš', icon: Trash2 },
              ].map((nav) => {
                const Icon = nav.icon;
                const active = section === nav.id;
                return (
                  <button
                    key={nav.id}
                    type="button"
                    onClick={() => {
                      setSection(nav.id);
                      if (nav.id !== 'my-drive') setCurrentFolderId(null);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#4E51C7]/12 dark:bg-[#5E62E8]/25 text-[#3739A3] dark:text-[#C9CDFF]'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-white/10'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {nav.label}
                  </button>
                );
              })}
            </nav>

            {/* Storage bar */}
            <div className="mt-6 pt-4 border-t border-slate-200/70 dark:border-white/10 px-1">
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 mb-1.5">
                <span>Využité úložiště</span>
                <span className="font-semibold">{formatBytesCs(totalUsedBytes)}</span>
              </div>
              <div className="h-2 rounded-full bg-slate-200/80 dark:bg-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#4E51C7] to-[#7D82F5] transition-all"
                  style={{ width: `${Math.max(storagePercent, totalUsedBytes > 0 ? 4 : 0)}%` }}
                />
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                Uloženo lokálně v zařízení ({items.filter((i) => !i.trashed).length} položek)
              </p>
            </div>
          </aside>

          {/* Main Workspace */}
          <main className="md:col-span-9 rounded-3xl bg-white/80 dark:bg-[#191E38]/80 backdrop-blur-xl border border-white/80 dark:border-white/10 shadow-xl shadow-indigo-950/5 p-5 sm:p-6 min-h-[540px] relative">
            {isDragging && (
              <div className="absolute inset-3 z-30 rounded-2xl border-2 border-dashed border-[#4E51C7] bg-[#4E51C7]/10 backdrop-blur-sm flex flex-col items-center justify-center pointer-events-none">
                <Upload className="w-10 h-10 text-[#4E51C7] mb-2" />
                <p className="text-base font-semibold text-[#3739A3] dark:text-white">
                  Pusťte soubory pro nahrání na Raven Disk
                </p>
              </div>
            )}

            {/* Search & View Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Hledat na Raven Disku..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-slate-100/80 dark:bg-white/10 border border-transparent focus:border-[#4E51C7]/40 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5">
                {section === 'trash' && visibleItems.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void emptyTrash()}
                    className="px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 dark:bg-rose-500/15 dark:text-rose-300 cursor-pointer"
                  >
                    Vysypat koš
                  </button>
                )}
                <div className="inline-flex rounded-xl bg-slate-100/80 dark:bg-white/10 p-1">
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    aria-label="Mřížka"
                    className={`p-1.5 rounded-lg cursor-pointer ${
                      viewMode === 'grid'
                        ? 'bg-white dark:bg-white/15 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500'
                    }`}
                  >
                    <LayoutGrid className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    aria-label="Seznam"
                    className={`p-1.5 rounded-lg cursor-pointer ${
                      viewMode === 'list'
                        ? 'bg-white dark:bg-white/15 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-500'
                    }`}
                  >
                    <List className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            {/* Breadcrumbs */}
            <div className="flex items-center flex-wrap gap-1 text-sm font-medium text-slate-600 dark:text-slate-300 mb-4">
              <button
                type="button"
                onClick={() => {
                  setCurrentFolderId(null);
                  if (section !== 'my-drive') setSection('my-drive');
                }}
                className="hover:text-[#4E51C7] dark:hover:text-[#A9ADFF] cursor-pointer"
              >
                {section === 'my-drive'
                  ? 'Můj disk'
                  : section === 'starred'
                  ? 'S hvězdičkou'
                  : section === 'recent'
                  ? 'Nedávné'
                  : 'Koš'}
              </button>
              {breadcrumbs.map((folder) => (
                <React.Fragment key={folder.id}>
                  <ChevronRight className="w-4 h-4 text-slate-400" />
                  <button
                    type="button"
                    onClick={() => setCurrentFolderId(folder.id)}
                    className="hover:text-[#4E51C7] dark:hover:text-[#A9ADFF] cursor-pointer"
                  >
                    {folder.name}
                  </button>
                </React.Fragment>
              ))}
            </div>

            {/* Items */}
            {visibleItems.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300/80 dark:border-white/15 py-16 px-4 text-center">
                <HardDrive className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
                <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  {section === 'trash'
                    ? 'Koš je prázdný.'
                    : 'Zatím zde nejsou žádné soubory ani složky.'}
                </p>
                {section !== 'trash' && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Přetáhněte soubory sem nebo použijte tlačítko „+ Nový“.
                  </p>
                )}
              </div>
            ) : viewMode === 'grid' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {visibleItems.map((item) => (
                  <div
                    key={item.id}
                    className="group rounded-2xl bg-white/90 dark:bg-white/5 border border-slate-200/75 dark:border-white/10 hover:border-[#4E51C7]/50 hover:shadow-md transition-all p-3.5 flex flex-col justify-between gap-3"
                  >
                    <button
                      type="button"
                      onClick={() => void handleOpenItem(item)}
                      className="text-left flex items-start gap-3 cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center shrink-0">
                        {renderItemIcon(item)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {item.name}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {item.kind === 'folder' ? 'Složka' : formatBytesCs(item.sizeBytes)}
                        </p>
                      </div>
                    </button>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-white/10">
                      <span className="text-[11px] text-slate-400">
                        {new Date(item.updatedAt).toLocaleDateString('cs-CZ')}
                      </span>
                      <div className="flex items-center gap-1">
                        {!item.trashed ? (
                          <>
                            <button
                              type="button"
                              onClick={() => toggleStar(item.id)}
                              title="Hvězdička"
                              className={`p-1.5 rounded-lg cursor-pointer ${
                                item.starred
                                  ? 'text-amber-500'
                                  : 'text-slate-400 hover:text-amber-500'
                              }`}
                            >
                              <Star className={`w-3.5 h-3.5 ${item.starred ? 'fill-current' : ''}`} />
                            </button>
                            {item.kind !== 'folder' && (
                              <button
                                type="button"
                                onClick={() => void handleDownloadItem(item)}
                                title="Stáhnout"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-[#4E51C7] cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                setRenameTarget(item);
                                setRenameValue(item.name);
                              }}
                              title="Přejmenovat"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveToTrash(item.id)}
                              title="Přesunout do koše"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => restoreFromTrash(item.id)}
                              title="Obnovit"
                              className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-500/15 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void deletePermanently(item.id)}
                              title="Smazat trvale"
                              className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="divide-y divide-slate-200/70 dark:divide-white/10 rounded-2xl border border-slate-200/70 dark:border-white/10 overflow-hidden bg-white/75 dark:bg-white/5">
                {visibleItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-indigo-50/50 dark:hover:bg-white/10 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => void handleOpenItem(item)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      {renderItemIcon(item)}
                      <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                        {item.name}
                      </span>
                    </button>
                    <span className="text-xs text-slate-500 hidden sm:inline w-20 text-right">
                      {item.kind === 'folder' ? 'Složka' : formatBytesCs(item.sizeBytes)}
                    </span>
                    <div className="flex items-center gap-1">
                      {!item.trashed ? (
                        <>
                          <button
                            type="button"
                            onClick={() => toggleStar(item.id)}
                            className={`p-1.5 rounded-lg cursor-pointer ${
                              item.starred ? 'text-amber-500' : 'text-slate-400 hover:text-amber-500'
                            }`}
                          >
                            <Star className={`w-4 h-4 ${item.starred ? 'fill-current' : ''}`} />
                          </button>
                          {item.kind !== 'folder' && (
                            <button
                              type="button"
                              onClick={() => void handleDownloadItem(item)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-[#4E51C7] cursor-pointer"
                            >
                              <Download className="w-4 h-4" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => moveToTrash(item.id)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => restoreFromTrash(item.id)}
                            className="p-1.5 rounded-lg text-emerald-600 cursor-pointer"
                          >
                            <RotateCcw className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void deletePermanently(item.id)}
                            className="p-1.5 rounded-lg text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </main>
        </div>
      </div>

      {/* New Folder Modal */}
      {folderModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-sm"
          onClick={() => setFolderModalOpen(false)}
        >
          <form
            onSubmit={handleCreateFolder}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#1A203A] border border-white/80 dark:border-white/15 shadow-2xl p-6"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-3">
              Nová složka
            </h2>
            <input
              type="text"
              required
              autoFocus
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Název složky"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-white/10 border border-slate-200 dark:border-white/15 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4E51C7]/40"
            />
            <div className="flex justify-end gap-2 mt-4">
              <button
                type="button"
                onClick={() => setFolderModalOpen(false)}
                className="px-4 py-2 rounded-xl text-sm text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Zrušit
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#4E51C7] text-white text-sm font-semibold cursor-pointer"
              >
                Vytvořit
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Rename Modal */}
      {renameTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/45 backdrop-blur-sm"
          onClick={() => setRenameTarget(null)}
        >
          <form
            onSubmit={handleRenameSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#1A203A] border border-white/80 dark:border-white/15 shadow-2xl p-6"
          >
            <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-3">
              Přejmenovat položku
            </h2>
            <input
              type="text"
              required
              autoFocus
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-white/10 border border-slate-200 dark:border-white/15 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#4E51C7]/40"
            />
            <div className="flex justify-end gap-2 mt-4">
              <button
                type="button"
                onClick={() => setRenameTarget(null)}
                className="px-4 py-2 rounded-xl text-sm text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Zrušit
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#4E51C7] text-white text-sm font-semibold cursor-pointer"
              >
                Uložit
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Inline Document Editor Modal */}
      {activeDoc && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50 backdrop-blur-sm"
          onClick={() => setActiveDoc(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-3xl bg-white dark:bg-[#1A203A] border border-white/80 dark:border-white/15 shadow-2xl p-6 flex flex-col max-h-[85vh]"
          >
            <div className="flex items-center justify-between gap-3 mb-4">
              <input
                type="text"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                className="flex-1 text-base font-semibold bg-transparent border-b border-slate-200 dark:border-white/15 pb-1 text-slate-900 dark:text-white focus:outline-none focus:border-[#4E51C7]"
              />
              <button
                type="button"
                onClick={() => setActiveDoc(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <textarea
              value={docContent}
              onChange={(e) => setDocContent(e.target.value)}
              rows={14}
              placeholder="Začněte psát..."
              className="flex-1 w-full p-4 rounded-2xl bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-sm text-slate-800 dark:text-slate-100 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#4E51C7]/40 resize-none"
            />

            <div className="flex items-center justify-between mt-4">
              <span className="text-xs text-slate-400">
                {docContent.length} znaků
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveDoc(null)}
                  className="px-4 py-2 rounded-xl text-sm text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Zavřít
                </button>
                <button
                  type="button"
                  onClick={handleSaveDoc}
                  className="px-5 py-2 rounded-xl bg-[#4E51C7] hover:bg-[#4144B3] text-white text-sm font-semibold cursor-pointer"
                >
                  Uložit dokument
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Binary File Preview Modal */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm"
          onClick={() => setPreviewItem(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl rounded-3xl bg-white dark:bg-[#1A203A] border border-white/80 dark:border-white/15 shadow-2xl p-5 flex flex-col max-h-[85vh]"
          >
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                  {previewItem.item.name}
                </h2>
                <p className="text-xs text-slate-500">{formatBytesCs(previewItem.item.sizeBytes)}</p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleDownloadItem(previewItem.item)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#4E51C7] text-white text-xs font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Stáhnout
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto rounded-2xl bg-slate-100 dark:bg-black/30 flex items-center justify-center p-4">
              {previewItem.item.mimeType.startsWith('image/') ? (
                <img
                  src={previewItem.objectUrl}
                  alt={previewItem.item.name}
                  className="max-h-[65vh] max-w-full rounded-xl object-contain"
                />
              ) : previewItem.item.mimeType === 'application/pdf' ? (
                <iframe
                  src={previewItem.objectUrl}
                  title={previewItem.item.name}
                  className="w-full h-[65vh] rounded-xl border-0"
                />
              ) : (
                <div className="text-center py-12">
                  <File className="w-12 h-12 text-slate-400 mx-auto mb-3" />
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    Náhled tohoto typu souboru není dostupný. Můžete jej stáhnout do počítače.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
