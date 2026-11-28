import React, { useEffect, useState, useRef } from 'react';
import {
  AdminUser,
  FounderPhotoPosition,
  FounderProfile,
  SitePageContent,
} from '../../types/ipo';
import { api } from '../../lib/api';
import { DEFAULT_SITE_PAGES } from '../../lib/defaultPageContent';
import {
  Plus,
  Edit2,
  Trash2,
  X,
  CheckCircle2,
  AlertCircle,
  ArrowUp,
  ArrowDown,
  Upload,
  Image as ImageIcon,
  Eye,
  EyeOff,
  RotateCcw,
  ExternalLink,
} from 'lucide-react';

interface AdminFoundersPageProps {
  adminUser: AdminUser;
  onPagesChanged?: () => void;
  navigate?: (route: string) => void;
}

/**
 * Optimizes an uploaded portrait photograph client-side without altering
 * subject identity or cropping the image: scales down oversized camera files
 * cleanly to at most 1100px max dimension and compresses to JPEG/WebP under
 * ~250 KB so it saves reliably in Cloud Firestore and loads instantaneously.
 */
async function optimizePortraitFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a JPG, PNG, or WebP image file.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Selected file exceeds 15 MB. Please choose a smaller photograph.');
  }

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode the selected image.'));
    el.src = dataUrl;
  });

  const maxEdge = 1100;
  let targetW = img.naturalWidth || img.width;
  let targetH = img.naturalHeight || img.height;
  if (targetW > maxEdge || targetH > maxEdge) {
    const scale = maxEdge / Math.max(targetW, targetH);
    targetW = Math.max(1, Math.round(targetW * scale));
    targetH = Math.max(1, Math.round(targetH * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas is unavailable to process this image.');
  }
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  // Step down JPEG quality gracefully until comfortably under 400 KB Data URL limit
  let quality = 0.86;
  let output = canvas.toDataURL('image/jpeg', quality);
  while (output.length > 380000 && quality > 0.5) {
    quality = Number((quality - 0.08).toFixed(2));
    output = canvas.toDataURL('image/jpeg', quality);
  }

  // If still oversized (extremely detailed photo), reduce dimensions slightly
  if (output.length > 420000) {
    const smallerCanvas = document.createElement('canvas');
    smallerCanvas.width = Math.max(1, Math.round(targetW * 0.72));
    smallerCanvas.height = Math.max(1, Math.round(targetH * 0.72));
    const sCtx = smallerCanvas.getContext('2d');
    if (sCtx) {
      sCtx.fillStyle = '#FFFFFF';
      sCtx.fillRect(0, 0, smallerCanvas.width, smallerCanvas.height);
      sCtx.drawImage(img, 0, 0, smallerCanvas.width, smallerCanvas.height);
      output = smallerCanvas.toDataURL('image/jpeg', 0.8);
    }
  }

  if (output.length > 445000) {
    throw new Error(
      'This photograph is still too large after optimization. Please choose a smaller portrait or paste an https:// image URL.'
    );
  }

  return output;
}

function getPreviewPositionClass(pos: FounderPhotoPosition): string {
  if (pos === 'center') return 'object-center';
  if (pos === 'upper') return 'object-[50%_20%]';
  return 'object-top';
}

export const AdminFoundersPage: React.FC<AdminFoundersPageProps> = ({
  adminUser,
  onPagesChanged,
  navigate,
}) => {
  const [founders, setFounders] = useState<FounderProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Section-level editorial copy (stored in /site_pages/founders)
  const [sectionEyebrow, setSectionEyebrow] = useState('');
  const [sectionTitle, setSectionTitle] = useState('Our Founders');
  const [sectionSubtitle, setSectionSubtitle] = useState('');
  const [closingStatement, setClosingStatement] = useState('');
  const [noticeBannerTitle, setNoticeBannerTitle] = useState('');
  const [noticeBannerBody, setNoticeBannerBody] = useState('');
  const [sectionSaving, setSectionSaving] = useState(false);

  // Founder editor modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingFounder, setEditingFounder] = useState<FounderProfile | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  // Founder form fields
  const [name, setName] = useState('');
  const [designation, setDesignation] = useState('');
  const [credentials, setCredentials] = useState('');
  const [bio, setBio] = useState('');
  const [quote, setQuote] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoPosition, setPhotoPosition] = useState<FounderPhotoPosition>('top');
  const [linkedinUrl, setLinkedinUrl] = useState('');
  const [email, setEmail] = useState('');
  const [sortOrder, setSortOrder] = useState('1');
  const [visibility, setVisibility] = useState<'public' | 'hidden'>('public');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [previewBroken, setPreviewBroken] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const applySectionState = (page: SitePageContent) => {
    setSectionEyebrow(page.eyebrow || '');
    setSectionTitle(page.title || 'Our Founders');
    setSectionSubtitle(page.subtitle || '');
    setClosingStatement(page.custom_fields?.closing_statement || '');
    setNoticeBannerTitle(page.notice_banner_title || '');
    setNoticeBannerBody(page.notice_banner_body || '');
  };

  const loadData = async () => {
    setLoading(true);
    try {
      const [founderList, pages] = await Promise.all([
        api.getFounders(true),
        api.getSitePages(),
      ]);
      setFounders(founderList);
      applySectionState(pages.founders || DEFAULT_SITE_PAGES.founders);
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Failed to load founders section data.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSaveSectionSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSectionSaving(true);
    try {
      const pages = await api.getSitePages();
      const current = pages.founders || DEFAULT_SITE_PAGES.founders;
      await api.adminSaveSitePage(
        'founders',
        {
          eyebrow: sectionEyebrow.trim(),
          title: sectionTitle.trim() || 'Our Founders',
          subtitle: sectionSubtitle.trim(),
          notice_banner_title: noticeBannerTitle.trim(),
          notice_banner_body: noticeBannerBody.trim(),
          custom_fields: {
            ...current.custom_fields,
            closing_statement: closingStatement.trim(),
            show_on_home: 'false',
            show_on_about: 'false',
          },
          extra_sections: current.extra_sections || [],
        },
        adminUser
      );
      onPagesChanged?.();
      showToast('success', 'Our Founders page heading and editorial copy saved.');
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Failed to save section settings.'
      );
    } finally {
      setSectionSaving(false);
    }
  };

  const handleLoadDefaultSectionCopy = () => {
    applySectionState(DEFAULT_SITE_PAGES.founders);
  };

  const openCreateModal = () => {
    const nextOrder =
      founders.length > 0 ? Math.max(...founders.map((f) => f.sort_order || 0)) + 1 : 1;
    setEditingFounder(null);
    setName('');
    setDesignation('');
    setCredentials('');
    setBio('');
    setQuote('');
    setPhotoUrl('');
    setPhotoCaption('');
    setPhotoPosition('top');
    setLinkedinUrl('');
    setEmail('');
    setSortOrder(String(nextOrder));
    setVisibility('public');
    setFormError('');
    setPreviewBroken(false);
    setModalOpen(true);
  };

  const openEditModal = (founder: FounderProfile) => {
    setEditingFounder(founder);
    setName(founder.name);
    setDesignation(founder.designation);
    setCredentials(founder.credentials || '');
    setBio(founder.bio);
    setQuote(founder.quote || '');
    setPhotoUrl(founder.photo_url || '');
    setPhotoCaption(founder.photo_caption || '');
    setPhotoPosition(founder.photo_position || 'top');
    setLinkedinUrl(founder.linkedin_url || '');
    setEmail(founder.email || '');
    setSortOrder(String(founder.sort_order ?? 1));
    setVisibility(founder.visibility === 'hidden' ? 'hidden' : 'public');
    setFormError('');
    setPreviewBroken(false);
    setModalOpen(true);
  };

  const handlePhotoFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError('');
    setUploadingPhoto(true);
    try {
      const optimizedDataUrl = await optimizePortraitFile(file);
      setPhotoUrl(optimizedDataUrl);
      setPreviewBroken(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not process photograph.');
    } finally {
      setUploadingPhoto(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleSaveFounder = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const trimmedName = name.trim();
    const trimmedDesignation = designation.trim();
    const trimmedBio = bio.trim();
    if (!trimmedName) {
      setFormError('Founder name is required.');
      return;
    }
    if (!trimmedDesignation) {
      setFormError('Founder designation is required.');
      return;
    }
    if (!trimmedBio) {
      setFormError('Short professional biography is required.');
      return;
    }

    const parsedOrder = Number(sortOrder);
    const cleanOrder = Number.isFinite(parsedOrder) ? Math.max(0, Math.round(parsedOrder)) : 1;

    setSaving(true);
    try {
      const payload = {
        name: trimmedName,
        designation: trimmedDesignation,
        credentials: credentials.trim(),
        bio: trimmedBio,
        quote: quote.trim(),
        photo_url: photoUrl.trim(),
        photo_caption: photoCaption.trim(),
        photo_position: photoPosition,
        linkedin_url: linkedinUrl.trim(),
        email: email.trim(),
        sort_order: cleanOrder,
        visibility,
      };

      if (editingFounder) {
        await api.adminUpdateFounder(editingFounder.id, payload, adminUser);
        showToast('success', `Updated founder profile for ${trimmedName}.`);
      } else {
        await api.adminCreateFounder(payload, adminUser);
        showToast('success', `Added founder profile for ${trimmedName}.`);
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save founder profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteFounder = async (founder: FounderProfile) => {
    setDeletingId(founder.id);
    try {
      await api.adminDeleteFounder(founder.id, adminUser);
      setConfirmDeleteId(null);
      showToast('success', `Deleted founder profile for ${founder.name}.`);
      await loadData();
    } catch (err) {
      showToast(
        'error',
        err instanceof Error ? err.message : 'Failed to delete founder profile.'
      );
    } finally {
      setDeletingId(null);
    }
  };

  const handleMoveFounder = async (idx: number, direction: -1 | 1) => {
    const targetIdx = idx + direction;
    if (targetIdx < 0 || targetIdx >= founders.length) return;
    const current = founders[idx];
    const swap = founders[targetIdx];
    try {
      await Promise.all([
        api.adminUpdateFounder(
          current.id,
          {
            name: current.name,
            designation: current.designation,
            credentials: current.credentials,
            bio: current.bio,
            quote: current.quote,
            photo_url: current.photo_url,
            photo_caption: current.photo_caption,
            photo_position: current.photo_position,
            linkedin_url: current.linkedin_url,
            email: current.email,
            sort_order: targetIdx + 1,
            visibility: current.visibility,
          },
          adminUser
        ),
        api.adminUpdateFounder(
          swap.id,
          {
            name: swap.name,
            designation: swap.designation,
            credentials: swap.credentials,
            bio: swap.bio,
            quote: swap.quote,
            photo_url: swap.photo_url,
            photo_caption: swap.photo_caption,
            photo_position: swap.photo_position,
            linkedin_url: swap.linkedin_url,
            email: swap.email,
            sort_order: idx + 1,
            visibility: swap.visibility,
          },
          adminUser
        ),
      ]);
      await loadData();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Could not reorder founders.');
    }
  };

  const handleToggleVisibility = async (founder: FounderProfile) => {
    const nextVis = founder.visibility === 'public' ? 'hidden' : 'public';
    try {
      await api.adminUpdateFounder(
        founder.id,
        {
          name: founder.name,
          designation: founder.designation,
          credentials: founder.credentials,
          bio: founder.bio,
          quote: founder.quote,
          photo_url: founder.photo_url,
          photo_caption: founder.photo_caption,
          photo_position: founder.photo_position,
          linkedin_url: founder.linkedin_url,
          email: founder.email,
          sort_order: founder.sort_order,
          visibility: nextVis,
        },
        adminUser
      );
      showToast(
        'success',
        `${founder.name} is now ${nextVis === 'public' ? 'visible on the website' : 'hidden as a draft'}.`
      );
      await loadData();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Could not change visibility.');
    }
  };

  const trimmedPreviewUrl = photoUrl.trim();
  const hasValidPreview =
    Boolean(trimmedPreviewUrl) &&
    !previewBroken &&
    (/^https?:\/\/\S+$/i.test(trimmedPreviewUrl) ||
      /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmedPreviewUrl));

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold text-[#1C1917] tracking-tight">
            Our Founders — Editorial Feature Manager
          </h1>
          <p className="text-sm text-[#57534E] mt-0.5">
            Super Admin only — upload full-portrait founder photographs, edit biographies and titles, and manage editorial copy for the dedicated /founders page (linked from the website footer).
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {navigate && (
            <button
              type="button"
              onClick={() => navigate('/founders')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-[#DFD6C7] hover:border-[#14532D] text-[#1C1917] rounded-lg transition-colors"
            >
              <span>Preview Public Page</span>
              <ExternalLink className="w-3.5 h-3.5 text-[#78716C]" />
            </button>
          )}
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#14532D] hover:bg-[#0F3F22] text-white rounded-lg transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Add Founder</span>
          </button>
        </div>
      </div>

      {/* Toast Feedback */}
      {notice && (
        <div
          className={`p-3.5 rounded-xl border text-sm flex items-center gap-2.5 ${
            notice.type === 'success'
              ? 'bg-[#EEF6F0] border-[#C6E2CE] text-[#14532D]'
              : 'bg-red-50 border-red-200 text-[#B91C1C]'
          }`}
        >
          {notice.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" />
          )}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Founders Profiles List */}
      <div className="bg-white border border-[#E6DFD3] rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[#EFE9DE] flex flex-wrap items-center justify-between gap-3 bg-[#FAF8F4]">
          <div>
            <h2 className="text-sm font-semibold text-[#1C1917]">
              Founder Profiles ({founders.length})
            </h2>
            <p className="text-xs text-[#78716C]">
              Photographs render in large, sharp-edged rectangular portraits (3:4) in an alternating asymmetrical editorial layout.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreateModal}
            className="px-3 py-1.5 text-xs font-medium bg-white border border-[#DFD6C7] hover:border-[#14532D] text-[#1C1917] rounded-lg inline-flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Founder</span>
          </button>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-[#78716C]">Loading founder profiles...</div>
        ) : founders.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-medium text-[#1C1917]">No founder profiles configured yet.</p>
            <p className="text-xs text-[#57534E] max-w-md mx-auto">
              Add your founders with their full-portrait photographs, designations, and biographies.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2 text-xs font-semibold bg-[#14532D] hover:bg-[#0F3F22] text-white rounded-lg inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add First Founder</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#EFE9DE]">
            {founders.map((founder, idx) => {
              const hasPhoto = Boolean(founder.photo_url && founder.photo_url.trim().length > 0);
              return (
                <div
                  key={founder.id}
                  className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-5 hover:bg-[#FCFBF8] transition-colors"
                >
                  <div className="flex items-start gap-4 min-w-0">
                    {/* Sharp-edged rectangular portrait thumbnail matching public aesthetic */}
                    <div className="w-20 h-26 shrink-0 bg-[#F3F4F6] border border-[#DCE1E8] overflow-hidden flex items-center justify-center">
                      {hasPhoto ? (
                        <img
                          src={founder.photo_url}
                          alt={founder.name}
                          referrerPolicy="no-referrer"
                          className={`w-full h-full object-cover ${getPreviewPositionClass(
                            founder.photo_position || 'top'
                          )}`}
                        />
                      ) : (
                        <div className="text-center px-1">
                          <ImageIcon className="w-5 h-5 text-[#94A3B8] mx-auto mb-1" />
                          <span className="text-[10px] text-[#64748B] block leading-tight">
                            No Photo
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-[#0F2544] font-semibold">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <h3 className="text-base font-display font-semibold text-[#1C1917] truncate">
                          {founder.name}
                        </h3>
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 border ${
                            founder.visibility === 'public'
                              ? 'bg-[#EEF6F0] border-[#C6E2CE] text-[#14532D]'
                              : 'bg-[#F5F5F4] border-[#E7E5E4] text-[#57534E]'
                          }`}
                        >
                          {founder.visibility === 'public' ? 'Published' : 'Hidden Draft'}
                        </span>
                        {!hasPhoto && (
                          <span className="text-[11px] font-medium text-[#9A5B13]">
                            · Portrait not uploaded yet
                          </span>
                        )}
                      </div>

                      <div className="text-xs font-medium text-[#0F2544]">
                        {founder.designation}
                        {founder.credentials ? (
                          <span className="text-[#78716C] font-normal">
                            {' '}
                            · {founder.credentials}
                          </span>
                        ) : null}
                      </div>

                      <p className="text-xs text-[#57534E] line-clamp-2 max-w-2xl leading-relaxed">
                        {founder.bio}
                      </p>
                    </div>
                  </div>

                  {/* Action Controls */}
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleMoveFounder(idx, -1)}
                      disabled={idx === 0}
                      title="Move up"
                      className="p-2 text-[#57534E] hover:text-[#1C1917] hover:bg-[#F4EFE6] rounded-lg border border-[#E6DFD3] disabled:opacity-30"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveFounder(idx, 1)}
                      disabled={idx === founders.length - 1}
                      title="Move down"
                      className="p-2 text-[#57534E] hover:text-[#1C1917] hover:bg-[#F4EFE6] rounded-lg border border-[#E6DFD3] disabled:opacity-30"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleVisibility(founder)}
                      title={founder.visibility === 'public' ? 'Hide from public' : 'Publish'}
                      className="p-2 text-[#57534E] hover:text-[#1C1917] hover:bg-[#F4EFE6] rounded-lg border border-[#E6DFD3]"
                    >
                      {founder.visibility === 'public' ? (
                        <EyeOff className="w-3.5 h-3.5" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(founder)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white hover:bg-[#FAF6EE] border border-[#DFD6C7] text-[#1C1917] rounded-lg transition-colors"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-[#14532D]" />
                      <span>{hasPhoto ? 'Edit / Change Photo' : 'Add Photo & Edit'}</span>
                    </button>

                    {confirmDeleteId === founder.id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={deletingId === founder.id}
                          onClick={() => handleDeleteFounder(founder)}
                          className="px-2.5 py-2 text-xs font-semibold bg-[#B91C1C] hover:bg-[#991B1B] text-white rounded-lg disabled:opacity-50"
                        >
                          {deletingId === founder.id ? 'Removing...' : 'Confirm'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-2 text-xs text-[#57534E] hover:text-[#1C1917]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(founder.id)}
                        title="Delete founder"
                        className="p-2 text-[#B91C1C] hover:bg-red-50 rounded-lg border border-transparent hover:border-red-200"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Section Editorial Copy & Placement Settings */}
      <form
        onSubmit={handleSaveSectionSettings}
        className="bg-white border border-[#E6DFD3] rounded-xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-[#EFE9DE] bg-[#FAF8F4] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#1C1917]">
              Editorial Copy &amp; Page Metadata (/founders)
            </h2>
            <p className="text-xs text-[#78716C]">
              Edit the kicker, heading, institutional introduction, and closing note displayed on the dedicated Our Founders page (accessible from the Footer About section).
            </p>
          </div>
          <button
            type="button"
            onClick={handleLoadDefaultSectionCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#9A5B13] hover:bg-[#FDF8EE] border border-[#EBDCC3] rounded-lg"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Load Default Copy</span>
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-medium text-[#1C1917] mb-1">
                Editorial Eyebrow / Kicker
              </label>
              <input
                type="text"
                maxLength={240}
                value={sectionEyebrow}
                onChange={(e) => setSectionEyebrow(e.target.value)}
                placeholder="Leadership & Governance"
                className="w-full h-9.5 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm"
              />
            </div>

            <div>
              <label className="block font-medium text-[#1C1917] mb-1">
                Section Headline *
              </label>
              <input
                type="text"
                required
                maxLength={280}
                value={sectionTitle}
                onChange={(e) => setSectionTitle(e.target.value)}
                placeholder="Our Founders"
                className="w-full h-9.5 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm font-medium"
              />
            </div>
          </div>

          <div>
            <label className="block font-medium text-[#1C1917] mb-1">
              Editorial Introduction
            </label>
            <textarea
              rows={3}
              maxLength={1900}
              value={sectionSubtitle}
              onChange={(e) => setSectionSubtitle(e.target.value)}
              placeholder="Institutional overview introducing the founders and platform mandate..."
              className="w-full p-2.5 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm leading-relaxed"
            />
          </div>

          <div>
            <label className="block font-medium text-[#1C1917] mb-1">
              Closing Institutional Statement (Optional)
            </label>
            <textarea
              rows={2}
              maxLength={1000}
              value={closingStatement}
              onChange={(e) => setClosingStatement(e.target.value)}
              placeholder="Optional closing note displayed below the founder portraits..."
              className="w-full p-2.5 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm leading-relaxed"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <label className="block font-medium text-[#1C1917] mb-1">
                Optional Notice Banner Title
              </label>
              <input
                type="text"
                maxLength={280}
                value={noticeBannerTitle}
                onChange={(e) => setNoticeBannerTitle(e.target.value)}
                placeholder="Leave blank to hide notice banner"
                className="w-full h-9.5 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm"
              />
            </div>
            <div>
              <label className="block font-medium text-[#1C1917] mb-1">
                Optional Notice Banner Message
              </label>
              <input
                type="text"
                maxLength={4800}
                value={noticeBannerBody}
                onChange={(e) => setNoticeBannerBody(e.target.value)}
                placeholder="Optional note displayed below the header"
                className="w-full h-9.5 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-[#EFE9DE] text-xs text-[#57534E]">
            Public visibility: The <span className="font-medium text-[#1C1917]">Our Founders</span> page is accessible exclusively via the <span className="font-medium text-[#1C1917]">About</span> section in the website footer (<span className="font-mono">/founders</span>) and does not appear on the homepage.
          </div>

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={sectionSaving}
              className="px-4 py-2 text-xs font-semibold bg-[#14532D] hover:bg-[#0F3F22] text-white rounded-lg disabled:opacity-50 transition-colors"
            >
              {sectionSaving ? 'Saving Section Settings...' : 'Save Section Settings'}
            </button>
          </div>
        </div>
      </form>

      {/* =================================================================== */}
      {/* ADD / EDIT FOUNDER MODAL WITH PORTRAIT UPLOADER & LIVE PREVIEW      */}
      {/* =================================================================== */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="bg-white rounded-xl border border-[#E6DFD3] shadow-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto p-6 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#EFE9DE] pb-3">
              <div>
                <h3 className="text-lg font-display font-semibold text-[#1C1917]">
                  {editingFounder ? `Edit Founder: ${editingFounder.name}` : 'Add Founder Profile'}
                </h3>
                <p className="text-xs text-[#78716C] mt-0.5">
                  Upload an authentic full-portrait photograph or paste a direct image URL. Portraits display with sharp, clean rectangular edges.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-[#78716C] hover:text-[#1C1917] rounded-lg"
                aria-label="Close modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div className="p-3 bg-red-50 border border-red-200 text-[#B91C1C] text-xs rounded-lg">
                {formError}
              </div>
            )}

            <form onSubmit={handleSaveFounder} className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs">
              {/* Left Column: Live Sharp-Edged Full-Portrait Preview & Upload */}
              <div className="lg:col-span-5 space-y-3.5">
                <div className="font-semibold text-[#1C1917]">
                  Founder Portrait (Sharp 3:4 Editorial Frame)
                </div>

                <div className="bg-[#F3F4F6] border border-[#DCE1E8] aspect-[3/4] w-full overflow-hidden flex items-center justify-center relative">
                  {hasValidPreview ? (
                    <img
                      src={trimmedPreviewUrl}
                      alt={name || 'Founder portrait preview'}
                      referrerPolicy="no-referrer"
                      onError={() => setPreviewBroken(true)}
                      className={`w-full h-full object-cover ${getPreviewPositionClass(
                        photoPosition
                      )}`}
                    />
                  ) : (
                    <div className="text-center p-6 space-y-2 text-[#64748B]">
                      <ImageIcon className="w-8 h-8 mx-auto text-[#94A3B8]" />
                      <div className="text-xs font-medium text-[#334155]">
                        No photograph uploaded
                      </div>
                      <p className="text-[11px] leading-relaxed">
                        Upload a high-resolution vertical portrait (JPG, PNG, WebP) from your device.
                      </p>
                    </div>
                  )}
                </div>

                {/* Upload Controls */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePhotoFileSelected}
                  className="hidden"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => fileInputRef.current?.click()}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-[#0F2544] hover:bg-[#0A192F] text-white font-medium rounded-lg transition-colors disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>
                      {uploadingPhoto
                        ? 'Optimizing Photo...'
                        : photoUrl
                        ? 'Replace Photograph'
                        : 'Upload Photograph'}
                    </span>
                  </button>
                  {photoUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        setPhotoUrl('');
                        setPreviewBroken(false);
                      }}
                      className="px-3 py-2 text-[#B91C1C] bg-white border border-red-200 hover:bg-red-50 rounded-lg font-medium transition-colors"
                    >
                      Remove
                    </button>
                  )}
                </div>

                {/* Portrait Framing Selector */}
                <div>
                  <span className="block font-medium text-[#1C1917] mb-1.5">
                    Portrait Framing Focus
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'top', label: 'Top (Headroom)' },
                        { id: 'upper', label: 'Upper Center' },
                        { id: 'center', label: 'Center' },
                      ] as Array<{ id: FounderPhotoPosition; label: string }>
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPhotoPosition(opt.id)}
                        className={`py-1.5 px-2 text-[11px] font-medium border transition-colors ${
                          photoPosition === opt.id
                            ? 'bg-[#0F2544] text-white border-[#0F2544]'
                            : 'bg-white text-[#475569] border-[#DFD6C7] hover:border-[#0F2544]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Direct URL Alternative */}
                <div>
                  <label className="block font-medium text-[#1C1917] mb-1">
                    Or Paste Direct Image URL (Optional)
                  </label>
                  <input
                    type="text"
                    value={photoUrl.startsWith('data:image/') ? '' : photoUrl}
                    onChange={(e) => {
                      setPhotoUrl(e.target.value);
                      setPreviewBroken(false);
                    }}
                    placeholder={
                      photoUrl.startsWith('data:image/')
                        ? 'Uploaded image stored (paste URL here to override)'
                        : 'https://example.com/founder-portrait.jpg'
                    }
                    className="w-full h-9 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-xs"
                  />
                </div>

                <div>
                  <label className="block font-medium text-[#1C1917] mb-1">
                    Editorial Figure Caption (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={240}
                    value={photoCaption}
                    onChange={(e) => setPhotoCaption(e.target.value)}
                    placeholder="e.g. Milan Patadia — Founder, Mumbai"
                    className="w-full h-9 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-xs"
                  />
                </div>
              </div>

              {/* Right Column: Editorial Biography & Metadata */}
              <div className="lg:col-span-7 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block font-medium text-[#1C1917] mb-1">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={140}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Milan Patadia"
                      className="w-full h-9.5 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm font-medium"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#1C1917] mb-1">
                      Designation / Title *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={160}
                      value={designation}
                      onChange={(e) => setDesignation(e.target.value)}
                      placeholder="e.g. Founder & Managing Director"
                      className="w-full h-9.5 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-[#1C1917] mb-1">
                    Credentials / Domain Focus (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={200}
                    value={credentials}
                    onChange={(e) => setCredentials(e.target.value)}
                    placeholder="e.g. Indian Primary Markets · Capital Markets Research"
                    className="w-full h-9.5 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm"
                  />
                </div>

                <div>
                  <label className="block font-medium text-[#1C1917] mb-1">
                    Short Professional Biography *
                  </label>
                  <textarea
                    rows={6}
                    required
                    maxLength={3000}
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Write a concise, authoritative biography. Separate paragraphs with a blank line."
                    className="w-full p-2.5 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm leading-relaxed"
                  />
                </div>

                <div>
                  <label className="block font-medium text-[#1C1917] mb-1">
                    Editorial Pull Quote (Optional)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={600}
                    value={quote}
                    onChange={(e) => setQuote(e.target.value)}
                    placeholder="Optional brief perspective on primary-market investing or governance..."
                    className="w-full p-2.5 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm leading-relaxed"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block font-medium text-[#1C1917] mb-1">
                      LinkedIn URL (Optional)
                    </label>
                    <input
                      type="url"
                      maxLength={300}
                      value={linkedinUrl}
                      onChange={(e) => setLinkedinUrl(e.target.value)}
                      placeholder="https://www.linkedin.com/in/..."
                      className="w-full h-9.5 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#1C1917] mb-1">
                      Direct Email (Optional)
                    </label>
                    <input
                      type="email"
                      maxLength={254}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="founder@ipoinsiders.in"
                      className="w-full h-9.5 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <label className="block font-medium text-[#1C1917] mb-1">
                      Display Order
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={1000}
                      value={sortOrder}
                      onChange={(e) => setSortOrder(e.target.value)}
                      className="w-full h-9.5 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#1C1917] mb-1">
                      Visibility
                    </label>
                    <select
                      value={visibility}
                      onChange={(e) =>
                        setVisibility(e.target.value === 'hidden' ? 'hidden' : 'public')
                      }
                      className="w-full h-9.5 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm"
                    >
                      <option value="public">Public (Shown on Website)</option>
                      <option value="hidden">Hidden Draft</option>
                    </select>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-[#EFE9DE]">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="px-4 py-2 text-xs font-medium bg-white border border-[#DFD6C7] text-[#57534E] hover:text-[#1C1917] rounded-lg"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving || uploadingPhoto}
                    className="px-5 py-2 text-xs font-semibold bg-[#14532D] hover:bg-[#0F3F22] text-white rounded-lg disabled:opacity-50"
                  >
                    {saving
                      ? 'Saving...'
                      : editingFounder
                      ? 'Save Founder Changes'
                      : 'Publish Founder'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
