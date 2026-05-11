import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Search, Filter, X, Clock, TrendingUp, BookOpen, ChevronRight, ArrowLeft,
  Loader2, Eye, User, Calendar, Tag, Building2
} from 'lucide-react';
import { api } from '../../services/api';
import CardListFooterPager from '../uicontrols/CardListFooterPager';
import { useLanguage } from '../../contexts/useLanguage';
import { useDialog } from '../../hooks/useDialog';
import type { KnowledgeEntry, KnowledgeCategory, KnowledgeTag } from '../../types';

const CustomerqaSearch: React.FC = () => {
  const { t } = useLanguage();
  const { showError } = useDialog();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const [query, setQuery] = useState(searchParams.get('q') || '');
  const [results, setResults] = useState<KnowledgeEntry[]>([]);
  const [categories, setCategories] = useState<KnowledgeCategory[]>([]);
  const [tags, setTags] = useState<KnowledgeTag[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  
  // Filters
  const [selectedCategory, setSelectedCategory] = useState<number | ''>(
    searchParams.get('category') ? Number(searchParams.get('category')) : ''
  );
  const [selectedTags, setSelectedTags] = useState<number[]>(
    searchParams.get('tags') ? searchParams.get('tags')!.split(',').map(Number) : []
  );
  const [showFilters, setShowFilters] = useState(false);
  
  // Pagination
  const [page, setPage] = useState(1);
  const [totalResults, setTotalResults] = useState(0);
  const [limit, setLimit] = useState(10);

  // Recent searches (stored in localStorage)
  const [recentSearches, setRecentSearches] = useState<string[]>([]);

  const returnTo = useMemo(() => {
    const raw = (location.state as { returnTo?: unknown } | null)?.returnTo;
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.length > 2048) return null;
    return trimmed;
  }, [location.state]);

  useEffect(() => {
    loadReferenceData();
    loadRecentSearches();

    // If there's a query in URL, perform search
    const urlQuery = searchParams.get('q');
    if (urlQuery) {
      setQuery(urlQuery);
      // Restore filters from URL params
      const urlCategory = searchParams.get('category');
      const urlTags = searchParams.get('tags');
      if (urlCategory) setSelectedCategory(Number(urlCategory));
      if (urlTags) setSelectedTags(urlTags.split(',').map(Number));
      performSearch(urlQuery);
    }
  }, []);

  const loadReferenceData = async () => {
    try {
      const [categoriesData, tagsData] = await Promise.all([
        api.getKnowledgeCategories(),
        api.getKnowledgeTags()
      ]);
      setCategories(categoriesData || []);
      setTags(tagsData || []);
    } catch (error) {
      console.error('Error loading reference data:', error);
    }
  };

  const loadRecentSearches = () => {
    try {
      const saved = localStorage.getItem('knowledge_recent_searches');
      if (saved) {
        setRecentSearches(JSON.parse(saved).slice(0, 5));
      }
    } catch {
      // Ignore
    }
  };

  const saveRecentSearch = (searchQuery: string) => {
    try {
      const updated = [searchQuery, ...recentSearches.filter(s => s !== searchQuery)].slice(0, 5);
      setRecentSearches(updated);
      localStorage.setItem('knowledge_recent_searches', JSON.stringify(updated));
    } catch {
      // Ignore
    }
  };

  const performSearch = async (
    searchQuery: string = query,
    overrides?: { page?: number; limit?: number },
  ) => {
    if (!searchQuery.trim()) return;

    const pageToUse = overrides?.page ?? page;
    const limitToUse = overrides?.limit ?? limit;

    try {
      setLoading(true);
      setSearched(true);
      saveRecentSearch(searchQuery);

      const result = await api.searchKnowledge(searchQuery, {
        categoryId: selectedCategory || undefined,
        tags: selectedTags.length > 0 ? selectedTags : undefined,
        page: pageToUse,
        limit: limitToUse,
      });

      setResults(result.data || []);
      setTotalResults(result.pagination?.total || 0);
      setPage(result.pagination?.page ?? pageToUse);
      setLimit(result.pagination?.limit ?? limitToUse);

      // Update URL params
      const params = new URLSearchParams();
      params.set('q', searchQuery);
      if (selectedCategory) params.set('category', String(selectedCategory));
      if (selectedTags.length > 0) params.set('tags', selectedTags.join(','));
      // Keep search history compact so browser back returns to previous page.
      setSearchParams(params, { replace: true });
    } catch (error) {
      console.error('Error searching knowledge:', error);
      showError(t('common.error') || 'Search failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = (e?: React.FormEvent) => {
    e?.preventDefault();
    void performSearch(query, { page: 1 });
  };

  const handleQuickSearch = (searchQuery: string) => {
    setQuery(searchQuery);
    void performSearch(searchQuery, { page: 1 });
  };

  const clearFilters = () => {
    setSelectedCategory('');
    setSelectedTags([]);
    setPage(1);
  };

  const toggleTag = (tagId: number) => {
    setSelectedTags(prev =>
      prev.includes(tagId)
        ? prev.filter(id => id !== tagId)
        : [...prev, tagId]
    );
  };

  const handleEntryClick = (entry: KnowledgeEntry) => {
    // Save current search state so we can return to it
    const searchState = {
      query,
      selectedCategory,
      selectedTags,
      page,
      limit,
      results,
      searched,
    };
    sessionStorage.setItem('knowledge_last_search', JSON.stringify(searchState));
    navigate(`/knowledge/${entry.id}`);
  };

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleDateString();
  };

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (selectedCategory) count++;
    if (selectedTags.length > 0) count++;
    return count;
  }, [selectedCategory, selectedTags]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="text-center py-8">
        <div className="mb-4 flex justify-start">
          <button
            type="button"
            onClick={() => {
              if (returnTo) {
                navigate(returnTo);
                return;
              }
              if (window.history.length > 1) {
                navigate(-1);
                return;
              }
              navigate('/knowledge');
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50"
          >
            <ArrowLeft size={16} />
            {t('common.back') || 'Back'}
          </button>
        </div>
        <h1 className="text-3xl font-bold text-gray-900 mb-2">
          {t('knowledge.searchTitle') || 'Search Knowledge Base'}
        </h1>
        <p className="text-gray-500">
          {t('knowledge.searchSubtitle') || 'Find solutions to customer issues quickly'}
        </p>
      </div>

      {/* Search Box */}
      <div className="max-w-3xl mx-auto">
        <form onSubmit={handleSearch} className="relative">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={20} />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('knowledge.searchPlaceholder') || 'Search for issues, solutions, keywords...'}
                className="w-full pl-12 pr-4 py-4 text-lg border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 shadow-sm"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                >
                  <X size={20} />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={loading || !query.trim()}
              className="px-6 py-4 bg-blue-600 text-white rounded-xl hover:bg-blue-700 transition-colors disabled:opacity-50 font-medium"
            >
              {loading ? <Loader2 className="animate-spin" size={20} /> : t('common.search') || 'Search'}
            </button>
          </div>
        </form>

        {/* Filter Toggle */}
        <div className="flex items-center justify-between mt-4">
          <button
            onClick={() => setShowFilters(!showFilters)}
            className="flex items-center gap-2 text-sm text-gray-600 hover:text-gray-900"
          >
            <Filter size={16} />
            {t('knowledge.advancedFilters') || 'Advanced Filters'}
            {activeFiltersCount > 0 && (
              <span className="px-2 py-0.5 bg-blue-100 text-blue-700 rounded-full text-xs">
                {activeFiltersCount}
              </span>
            )}
          </button>
          {activeFiltersCount > 0 && (
            <button
              onClick={clearFilters}
              className="text-sm text-red-600 hover:text-red-700"
            >
              {t('common.clearFilters') || 'Clear filters'}
            </button>
          )}
        </div>

        {/* Filters Panel */}
        {showFilters && (
          <div className="mt-4 p-4 bg-gray-50 rounded-xl space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                {t('knowledge.category') || 'Category'}
              </label>
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value ? Number(e.target.value) : '')}
                className="w-full px-3 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">{t('common.all') || 'All Categories'}</option>
                {categories.map(cat => (
                  <option key={cat.id} value={cat.id}>{cat.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                {t('knowledge.tags') || 'Tags'}
              </label>
              <div className="flex flex-wrap gap-2">
                {tags.map(tag => (
                  <button
                    key={tag.id}
                    type="button"
                    onClick={() => toggleTag(tag.id)}
                    className={`px-3 py-1 rounded-full text-sm transition-colors ${
                      selectedTags.includes(tag.id)
                        ? 'bg-blue-600 text-white'
                        : 'bg-white border border-gray-200 text-gray-700 hover:border-blue-300'
                    }`}
                  >
                    {tag.name}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Recent Searches (show when not searched yet) */}
      {!searched && recentSearches.length > 0 && (
        <div className="max-w-3xl mx-auto">
          <div className="flex items-center gap-2 text-sm text-gray-500 mb-2">
            <Clock size={14} />
            {t('knowledge.recentSearches') || 'Recent searches'}
          </div>
          <div className="flex flex-wrap gap-2">
            {recentSearches.map((search, idx) => (
              <button
                key={idx}
                onClick={() => handleQuickSearch(search)}
                className="px-3 py-1 bg-gray-100 hover:bg-gray-200 rounded-full text-sm text-gray-700 transition-colors"
              >
                {search}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Results */}
      {searched && (
        <div className="max-w-3xl mx-auto">
          {/* Results Header */}
          <div className="flex items-center justify-between mb-4">
            <p className="text-sm text-gray-500">
              {loading ? (
                t('knowledge.searching') || 'Searching...'
              ) : (
                <>
                  {totalResults} {t('knowledge.resultsFound') || 'results found'}
                  {query && ` "${query}"`}
                </>
              )}
            </p>
          </div>

          {/* Results List */}
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="animate-spin text-blue-600" size={32} />
            </div>
          ) : results.length === 0 ? (
            <div className="text-center py-12">
              <BookOpen size={48} className="mx-auto text-gray-300 mb-4" />
              <p className="text-gray-500 mb-2">{t('knowledge.noResults') || 'No results found'}</p>
              <p className="text-sm text-gray-400">
                {t('knowledge.tryDifferent') || 'Try different keywords or filters'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {results.map((entry) => (
                <div
                  key={entry.id}
                  onClick={() => handleEntryClick(entry)}
                  className="bg-white rounded-xl border border-gray-200 p-5 hover:shadow-md hover:border-blue-200 transition-all cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex-1 min-w-0">
                      <h3 className="text-lg font-semibold text-gray-900 mb-1 line-clamp-2">
                        {entry.title}
                      </h3>
                      
                      {entry.problemDescription && (
                        <p className="text-sm text-gray-600 line-clamp-2 mb-3">
                          {entry.problemDescription}
                        </p>
                      )}

                      <div className="flex items-center gap-4 text-sm text-gray-500 flex-wrap">
                        {entry.categoryName && (
                          <span className="inline-flex items-center gap-1">
                            <Tag size={14} />
                            {entry.categoryName}
                          </span>
                        )}
                        {entry.customerName && (
                          <span className="inline-flex items-center gap-1">
                            <Building2 size={14} />
                            {entry.customerShortName || entry.customerName}
                          </span>
                        )}
                        {entry.authorName && (
                          <span className="inline-flex items-center gap-1">
                            <User size={14} />
                            {entry.authorName}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Eye size={14} />
                          {entry.viewCount}
                        </span>
                      </div>

                      {entry.tags && entry.tags.length > 0 && (
                        <div className="flex items-center gap-1 mt-2 flex-wrap">
                          {entry.tags.slice(0, 4).map((tag, idx) => (
                            <span
                              key={idx}
                              className="px-2 py-0.5 bg-gray-100 text-gray-600 rounded text-xs"
                            >
                              {tag}
                            </span>
                          ))}
                          {entry.tags.length > 4 && (
                            <span className="text-xs text-gray-400">+{entry.tags.length - 4}</span>
                          )}
                        </div>
                      )}
                    </div>
                    <ChevronRight size={20} className="text-gray-300 shrink-0" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Pagination */}
          {totalResults > 0 && (
            <CardListFooterPager
              className="mt-8 flex flex-wrap items-center justify-between gap-3 border border-gray-200 rounded-xl bg-gray-50 px-4 py-3"
              totalItems={totalResults}
              currentPage={page}
              pageSize={limit}
              pageSizeOptions={[10, 20, 50]}
              onPageChange={(p) => {
                void performSearch(query, { page: p });
              }}
              onPageSizeChange={(size) => {
                void performSearch(query, { page: 1, limit: size });
              }}
              labels={{
                showing: t('common.showing') || 'Showing',
                to: t('common.to') || 'to',
                of: t('common.of') || 'of',
                results: t('common.results') || 'results',
                page: t('common.page') || 'Page',
                go: t('customerList.pagination.go') || 'Go',
              }}
            />
          )}
        </div>
      )}
    </div>
  );
};

export default CustomerqaSearch;
