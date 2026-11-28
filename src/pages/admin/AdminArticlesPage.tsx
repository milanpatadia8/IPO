import React, { useEffect, useMemo, useState } from 'react';
import {
  FileText,
  Plus,
  Edit2,
  Trash2,
  Search,
  CheckCircle2,
  AlertCircle,
  Globe,
  Check,
  X,
} from 'lucide-react';
import { AdminUser, ArticleStatus, EditorialArticle } from '../../types/ipo';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';

interface AdminArticlesPageProps {
  adminUser: AdminUser;
}

const CATEGORY_LABELS: Record<EditorialArticle['category'], string> = {
  ipo_review: 'IPO Review',
  research: 'Research Note',
  market_update: 'Market Update',
  seo_guide: 'SEO Guide',
};

export const AdminArticlesPage: React.FC<AdminArticlesPageProps> = ({ adminUser }) => {
  const { can } = useAuth();
  const [articles, setArticles] = useState<EditorialArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ArticleStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | EditorialArticle['category']>('all');

  // Editor modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EditorialArticle | null>(null);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [category, setCategory] = useState<EditorialArticle['category']>('research');
  const [summary, setSummary] = useState('');
  const [content, setContent] = useState('');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDesc, setSeoDesc] = useState('');
  const [seoKeywords, setSeoKeywords] = useState('');
  const [relatedIpoSlug, setRelatedIpoSlug] = useState('');
  const [status, setStatus] = useState<ArticleStatus>('draft');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const canCreate = can('articles', 'create');
  const canEditContent = can('articles', 'edit');
  const canEditSeo = can('seo', 'edit') || canEditContent;
  const canPublish = can('articles', 'publish');
  const canApprove = can('articles', 'approve');
  const canDelete = can('articles', 'delete');

  const showToast = (type: 'success' | 'error', text: string) => {
    setNotice({ type, text });
    setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const loadArticles = async () => {
    setLoading(true);
    try {
      const list = await api.adminGetArticles();
      setArticles(list);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to load articles.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadArticles();
  }, []);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return articles.filter((a) => {
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && a.category !== categoryFilter) return false;
      if (q) {
        const hit =
          a.title.toLowerCase().includes(q) ||
          a.slug.toLowerCase().includes(q) ||
          (a.seo_keywords || '').toLowerCase().includes(q) ||
          a.author_name.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [articles, statusFilter, categoryFilter, searchQuery]);

  const openCreateModal = () => {
    setEditing(null);
    setTitle('');
    setSlug('');
    setCategory('research');
    setSummary('');
    setContent('');
    setSeoTitle('');
    setSeoDesc('');
    setSeoKeywords('');
    setRelatedIpoSlug('');
    setStatus('draft');
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (art: EditorialArticle) => {
    setEditing(art);
    setTitle(art.title);
    setSlug(art.slug);
    setCategory(art.category);
    setSummary(art.summary || '');
    setContent(art.content);
    setSeoTitle(art.seo_title || '');
    setSeoDesc(art.seo_description || '');
    setSeoKeywords(art.seo_keywords || '');
    setRelatedIpoSlug(art.related_ipo_slug || '');
    setStatus(art.status);
    setFormError('');
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (canEditContent || !editing) {
      if (title.trim().length < 3) {
        setFormError('Title must be at least 3 characters.');
        return;
      }
      if (content.trim().length < 10) {
        setFormError('Article body must be at least 10 characters.');
        return;
      }
    }

    setSaving(true);
    try {
      if (editing) {
        await api.adminUpdateArticle(
          editing.id,
          {
            title: title.trim(),
            slug: slug.trim(),
            category,
            summary: summary.trim(),
            content: content.trim(),
            seo_title: seoTitle.trim(),
            seo_description: seoDesc.trim(),
            seo_keywords: seoKeywords.trim(),
            related_ipo_slug: relatedIpoSlug.trim(),
            status: canPublish ? status : editing.status,
          },
          adminUser
        );
        showToast('success', `Saved changes to "${title.trim()}".`);
      } else {
        await api.adminCreateArticle(
          {
            title: title.trim(),
            slug: slug.trim() || undefined,
            category,
            summary: summary.trim(),
            content: content.trim(),
            seo_title: seoTitle.trim(),
            seo_description: seoDesc.trim(),
            seo_keywords: seoKeywords.trim(),
            related_ipo_slug: relatedIpoSlug.trim(),
            status: canPublish ? status : 'draft',
          },
          adminUser
        );
        showToast('success', `Created article "${title.trim()}".`);
      }
      setModalOpen(false);
      await loadArticles();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save article.');
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async (art: EditorialArticle) => {
    try {
      await api.adminUpdateArticle(art.id, { approval_status: 'approved' }, adminUser);
      showToast('success', `Approved "${art.title}".`);
      await loadArticles();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to approve article.');
    }
  };

  const handleTogglePublish = async (art: EditorialArticle) => {
    const nextStatus: ArticleStatus = art.status === 'published' ? 'draft' : 'published';
    try {
      await api.adminUpdateArticle(art.id, { status: nextStatus }, adminUser);
      showToast(
        'success',
        nextStatus === 'published'
          ? `Published "${art.title}".`
          : `Moved "${art.title}" back to draft.`
      );
      await loadArticles();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to change publication status.');
    }
  };

  const handleDelete = async (art: EditorialArticle) => {
    try {
      await api.adminDeleteArticle(art.id, adminUser);
      setConfirmDeleteId(null);
      showToast('success', `Deleted "${art.title}".`);
      await loadArticles();
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to delete article.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-display font-bold text-[#1C1917] tracking-tight">
            Articles, Research Notes &amp; SEO Metadata
          </h1>
          <p className="text-sm text-[#57534E] mt-0.5">
            Draft IPO reviews, research analyses, and SEO guides with role-based approval and publishing controls.
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#14532D] hover:bg-[#0F3F22] text-white rounded-lg transition-colors shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>New Article</span>
          </button>
        )}
      </div>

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

      <div className="bg-white border border-[#E6DFD3] rounded-xl overflow-hidden">
        <div className="p-4 border-b border-[#EFE9DE] bg-[#FAF8F4] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#78716C] absolute left-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search articles, keywords, authors..."
              className="w-full h-9 pl-9 pr-3 text-xs bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | EditorialArticle['category'])}
              className="h-9 px-2.5 text-xs font-medium bg-white border border-[#DFD6C7] rounded-lg"
            >
              <option value="all">All Categories</option>
              <option value="ipo_review">IPO Review</option>
              <option value="research">Research Note</option>
              <option value="market_update">Market Update</option>
              <option value="seo_guide">SEO Guide</option>
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | ArticleStatus)}
              className="h-9 px-2.5 text-xs font-medium bg-white border border-[#DFD6C7] rounded-lg"
            >
              <option value="all">All Statuses</option>
              <option value="draft">Draft</option>
              <option value="in_review">In Review</option>
              <option value="published">Published</option>
            </select>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-sm text-[#78716C]">Loading editorial articles...</div>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <FileText className="w-8 h-8 text-[#9A5B13]/60 mx-auto" />
            <p className="text-sm font-medium text-[#1C1917]">No articles yet</p>
            <p className="text-xs text-[#57534E] max-w-md mx-auto">
              Research Analysts, Content Managers, and Marketing Managers can draft IPO notes, manage SEO tags, and publish approved articles here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#F2ECE1]">
            {filtered.map((art) => (
              <div
                key={art.id}
                className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-[#FCFBF8]"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-medium px-2 py-0.5 bg-[#FAF6EE] border border-[#E6DFD3] text-[#9A5B13]">
                      {CATEGORY_LABELS[art.category]}
                    </span>
                    <span
                      className={`text-[11px] font-medium px-2 py-0.5 border ${
                        art.status === 'published'
                          ? 'bg-[#EEF6F0] border-[#C6E2CE] text-[#14532D]'
                          : art.status === 'in_review'
                          ? 'bg-[#FDF6E9] border-[#E6CA9B] text-[#9A5B13]'
                          : 'bg-[#F5F5F4] border-[#E7E5E4] text-[#57534E]'
                      }`}
                    >
                      {art.status === 'published'
                        ? 'Published'
                        : art.status === 'in_review'
                        ? 'In Review'
                        : 'Draft'}
                    </span>
                    <span
                      className={`text-[11px] font-medium px-2 py-0.5 border ${
                        art.approval_status === 'approved'
                          ? 'bg-[#EEF6F0] border-[#C6E2CE] text-[#14532D]'
                          : 'bg-white border-[#E6DFD3] text-[#78716C]'
                      }`}
                    >
                      {art.approval_status === 'approved'
                        ? `Approved${art.approved_by ? ` by ${art.approved_by}` : ''}`
                        : 'Pending Approval'}
                    </span>
                  </div>

                  <h3 className="text-sm sm:text-base font-display font-semibold text-[#1C1917]">
                    {art.title}
                  </h3>

                  <div className="text-xs text-[#78716C] flex flex-wrap items-center gap-2">
                    <span>By {art.author_name}</span>
                    <span>·</span>
                    <span className="font-mono">/{art.slug}</span>
                    {art.seo_title && (
                      <>
                        <span>·</span>
                        <span className="text-[#14532D]">SEO Configured</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {canApprove && art.approval_status !== 'approved' && (
                    <button
                      type="button"
                      onClick={() => handleApprove(art)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-[#EEF6F0] border border-[#C6E2CE] text-[#14532D] hover:bg-[#E2F1E6] rounded-lg"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Approve</span>
                    </button>
                  )}

                  {canPublish && (
                    <button
                      type="button"
                      onClick={() => handleTogglePublish(art)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-[#DFD6C7] hover:border-[#14532D] text-[#1C1917] rounded-lg"
                    >
                      <Globe className="w-3.5 h-3.5 text-[#14532D]" />
                      <span>{art.status === 'published' ? 'Unpublish' : 'Publish'}</span>
                    </button>
                  )}

                  {(canEditContent || canEditSeo) && (
                    <button
                      type="button"
                      onClick={() => openEditModal(art)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium bg-white border border-[#DFD6C7] hover:border-[#14532D] text-[#1C1917] rounded-lg"
                    >
                      <Edit2 className="w-3.5 h-3.5 text-[#14532D]" />
                      <span>{canEditContent ? 'Edit' : 'Edit SEO'}</span>
                    </button>
                  )}

                  {canDelete && (
                    confirmDeleteId === art.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDelete(art)}
                          className="px-2.5 py-1.5 text-xs font-semibold bg-[#B91C1C] text-white rounded-lg"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 text-xs text-[#57534E]"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(art.id)}
                        className="p-1.5 text-[#B91C1C] hover:bg-red-50 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Article & SEO Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="bg-white rounded-xl border border-[#E6DFD3] shadow-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#EFE9DE] pb-3">
              <div>
                <h3 className="text-base font-display font-semibold text-[#1C1917]">
                  {editing ? `Edit: ${editing.title}` : 'New Editorial Article'}
                </h3>
                <p className="text-xs text-[#78716C] mt-0.5">
                  Fields automatically adapt to your role&apos;s Articles and SEO permissions.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-[#78716C] hover:text-[#1C1917]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div className="p-3 bg-red-50 border border-red-200 text-[#B91C1C] text-xs rounded-lg">
                {formError}
              </div>
            )}

            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-medium text-[#1C1917] mb-1">Article Title *</label>
                  <input
                    type="text"
                    required
                    disabled={Boolean(editing && !canEditContent)}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Q3 Mainboard IPO Pipeline & Valuation Outlook"
                    className="w-full h-9.5 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm disabled:bg-[#F5F2EB]"
                  />
                </div>
                <div>
                  <label className="block font-medium text-[#1C1917] mb-1">Category</label>
                  <select
                    disabled={Boolean(editing && !canEditContent)}
                    value={category}
                    onChange={(e) => setCategory(e.target.value as EditorialArticle['category'])}
                    className="w-full h-9.5 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm disabled:bg-[#F5F2EB]"
                  >
                    <option value="ipo_review">IPO Review</option>
                    <option value="research">Research Note</option>
                    <option value="market_update">Market Update</option>
                    <option value="seo_guide">SEO Guide</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-medium text-[#1C1917] mb-1">Summary</label>
                <input
                  type="text"
                  disabled={Boolean(editing && !canEditContent)}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="Concise editorial summary..."
                  className="w-full h-9.5 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm disabled:bg-[#F5F2EB]"
                />
              </div>

              <div>
                <label className="block font-medium text-[#1C1917] mb-1">Article Body *</label>
                <textarea
                  rows={5}
                  required
                  disabled={Boolean(editing && !canEditContent)}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Write original IPO analysis or research commentary..."
                  className="w-full p-2.5 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-sm disabled:bg-[#F5F2EB]"
                />
              </div>

              <div className="pt-3 border-t border-[#EFE9DE] space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#9A5B13]">
                  SEO &amp; Search Metadata
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block font-medium text-[#1C1917] mb-1">SEO Meta Title</label>
                    <input
                      type="text"
                      disabled={!canEditSeo}
                      value={seoTitle}
                      onChange={(e) => setSeoTitle(e.target.value)}
                      maxLength={160}
                      placeholder="Target search title (max 60–70 chars recommended)"
                      className="w-full h-9 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-xs disabled:bg-[#F5F2EB]"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-[#1C1917] mb-1">Related IPO Slug</label>
                    <input
                      type="text"
                      disabled={!canEditSeo}
                      value={relatedIpoSlug}
                      onChange={(e) => setRelatedIpoSlug(e.target.value)}
                      placeholder="e.g. hexaware-technologies-ipo"
                      className="w-full h-9 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-xs disabled:bg-[#F5F2EB]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-[#1C1917] mb-1">SEO Meta Description</label>
                  <textarea
                    rows={2}
                    disabled={!canEditSeo}
                    value={seoDesc}
                    onChange={(e) => setSeoDesc(e.target.value)}
                    maxLength={320}
                    placeholder="Natural search snippet description (140–160 chars recommended)"
                    className="w-full p-2.5 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-xs disabled:bg-[#F5F2EB]"
                  />
                </div>

                <div>
                  <label className="block font-medium text-[#1C1917] mb-1">SEO Keywords</label>
                  <input
                    type="text"
                    disabled={!canEditSeo}
                    value={seoKeywords}
                    onChange={(e) => setSeoKeywords(e.target.value)}
                    maxLength={400}
                    placeholder="Upcoming IPOs, Mainboard IPO Review, Live Subscription Status"
                    className="w-full h-9 px-3 bg-white border border-[#DFD6C7] focus:border-[#14532D] rounded-lg outline-none text-xs disabled:bg-[#F5F2EB]"
                  />
                </div>
              </div>

              {canPublish && (
                <div className="pt-2">
                  <label className="block font-medium text-[#1C1917] mb-1">Publication Status</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ArticleStatus)}
                    className="w-full sm:w-56 h-9.5 px-3 bg-white border border-[#DFD6C7] rounded-lg text-sm"
                  >
                    <option value="draft">Draft</option>
                    <option value="in_review">In Review</option>
                    <option value="published">Published</option>
                  </select>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-3 border-t border-[#EFE9DE]">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-[#57534E] bg-white border border-[#DFD6C7] rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold bg-[#14532D] hover:bg-[#0F3F22] text-white rounded-lg disabled:opacity-50"
                >
                  {saving ? 'Saving...' : editing ? 'Save Changes' : 'Save Article'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
